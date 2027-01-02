// ---------------------------------------------------------------------------
// F1b 车边定点垂钓管理器（状态机 + 相机 + 浮漂/钓线 + 鱼群 + 成就 + 持久化）
//
// 任务书：docs/plans/2027-01-02-gameplay-features/task-book.md（D1：车停水边 →
// 按 E → 越肩 cinematic 抛竿小游戏；不改 Player / Inputs / index.html）。
//
// 职责边界（V0 约定）：只交付「管理器 + install(game) API」，由 V0 单点装配。
// 本文件不修改 Game.js / index.html / Options.js / Menu / 样式等既有文件；
// 玩家可见的提示/结算界面用自建 DOM（参照 Map.js 动态建元素 append 到 body）。
//
// 数值来源：全部直接消费 F1a `utilities/fishingMath.js`
//   pickSpecies / planBite / evaluateReel / sizeForCatch / rarityLabel /
//   createFisherRng，不另写难度曲线。
//
// 纯函数集中在文件上半部分（无 THREE / DOM 依赖），可被 node --test 直接导入；
// three/webgpu 与 DOM 只在类方法内使用，导入本模块不会触发渲染。
// ---------------------------------------------------------------------------

import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Events } from './Events.js'
import {
    FISH_SPECIES,
    createFisherRng,
    pickSpecies,
    planBite,
    evaluateReel,
    sizeForCatch,
} from './utilities/fishingMath.js'

// ── 配置 ────────────────────────────────────────────────────────────────────

export const FISHING_CONFIG = Object.freeze({
    // 蓄力时长（毫秒）→ 抛竿距离映射区间
    charge: Object.freeze({ minMs: 0, maxMs: 1500, minDistance: 3, maxDistance: 16 }),
    // 进入垂钓的判定半径 / 退出半径（米）
    radius: 7,
    exitRadius: 14,
    // 车辆静止阈值（physicalVehicle.xzSpeed，m/s）
    maxSpeed: 0.5,
    // 咬钩窗口错过后的逃逸宽限（毫秒）
    escapeGraceMs: 900,
    // 结算面板停留（游戏毫秒口径；2× 速下 ≈2.6s 真实时长，保证可读）
    resultMs: 5200,
    // 鱼群可见/更新门控距离（米）
    fishGateDistance: 25,
    // 两个钓点各分一半，数量太少了水面看起来是空的。
    fishCount: 64,
})

// 钓点坐标来自 static/terrain/terrain.png 反解（见 evidence/f1b-fishing.md）：
//   u = x/192 + 0.5, v = z/192 + 0.5（Terrain.js worldPositionToUvNode）
// position 必须是陆地（b 通道低、非路面）；castTarget 必须是水面（b>120）。
export const FISHING_SPOTS = Object.freeze([
    Object.freeze({
        id: 'north-lake',
        name: 'Northwood Lake',
        position: Object.freeze({ x: 45, z: 8 }),
        castTarget: Object.freeze({ x: 50.5, z: 8 }),
        maxCast: 16,
    }),
    Object.freeze({
        id: 'south-lake',
        name: 'Southbay Shore',
        position: Object.freeze({ x: 59, z: 49.5 }),
        castTarget: Object.freeze({ x: 65, z: 49.5 }),
        maxCast: 10,
    }),
])

// 玩家可见文案统一英文（游戏本体为英文）。F1a 只提供数值与内部数据，
// 这里做展示层映射，不改动 F1a 的任何数值或字段。
const UI_TEXT = Object.freeze({
    hintPrefix: 'Press E to fish',
    casting: 'Hold E to charge — release to cast',
    waiting: 'Waiting for a bite… press E as soon as it bites',
    bite: 'Bite! Press E to reel in',
    failTitle: 'No catch',
    perfect: 'Perfect catch!',
    caught: 'Caught!',
    reasons: Object.freeze({
        fake: 'Too soon — that was a fake bite',
        early: 'Reeled in too early',
        missed: 'The hook missed',
        escaped: 'The fish got away',
    }),
})

export const SPECIES_NAME_EN = Object.freeze({
    crucian: 'Crucian',
    'common-carp': 'Common Carp',
    'rainbow-trout': 'Rainbow Trout',
    catfish: 'Catfish',
    'golden-koi': 'Golden Koi',
    'lake-king': 'Lake King',
})

// 展示层英文名：接受 species 对象或 id 字符串；缺失时回退而非崩溃。
export function englishSpeciesName(species)
{
    if(typeof species === 'string')
        return SPECIES_NAME_EN[ species ] ?? species
    if(species && typeof species === 'object')
        return SPECIES_NAME_EN[ species.id ] ?? species.name ?? 'Fish'
    return 'Fish'
}

export function englishRarityLabel(tier)
{
    if(tier >= 3)
        return 'Rare'
    if(tier === 2)
        return 'Uncommon'
    return 'Common'
}

const STORAGE_KEY = 'fishing:catalog'

// ── 纯函数（可单测） ────────────────────────────────────────────────────────

export function clamp01(value)
{
    return Math.min(1, Math.max(0, value))
}

export function finiteOrZero(value)
{
    return Number.isFinite(value) ? value : 0
}

// 蓄力时长（ms）→ 抛竿距离（m）。前段慢、后段快，避免「轻点也飞满距离」。
export function chargeToDistance(chargeMs, config = FISHING_CONFIG.charge)
{
    const t = clamp01((finiteOrZero(chargeMs) - config.minMs) / (config.maxMs - config.minMs))
    const eased = 1 - Math.pow(1 - t, 3)
    return config.minDistance + (config.maxDistance - config.minDistance) * eased
}

// 抛竿距离 → depthBias（喂给 pickSpecies）。投得越远越可能是深水。
export function depthBiasForDistance(distance)
{
    return Math.max(-1, Math.min(1, (finiteOrZero(distance) - 4) / 10))
}

// 落点：从钓点朝 castTarget 方向打 distance 米，并按钓点上限收敛。
export function computeCastTarget(spot, chargeMs, config = FISHING_CONFIG.charge)
{
    const position = spot.position
    const target = spot.castTarget
    const dx = target.x - position.x
    const dz = target.z - position.z
    const span = Math.hypot(dx, dz) || 1
    const maxDistance = typeof spot.maxCast === 'number' ? spot.maxCast : config.maxDistance
    const distance = Math.min(chargeToDistance(chargeMs, config), maxDistance)

    return {
        x: position.x + (dx / span) * distance,
        z: position.z + (dz / span) * distance,
        distance,
    }
}

// 假咬钩判定：elapsedMs 落在任一 fakeBite 的 [atMs, atMs+durationMs] 内。
export function isInFakeBite(fakeBites, elapsedMs)
{
    if(!Array.isArray(fakeBites))
        return false

    for(const bite of fakeBites)
    {
        if(elapsedMs >= bite.atMs && elapsedMs <= bite.atMs + bite.durationMs)
            return true
    }

    return false
}

// 收杆判定。plan 为 planBite 的返回（waitMs/windowMs/perfectMs/fakeBites）。
// 真咬钩窗口中心 = waitMs + windowMs/2；早于 waitMs 收杆一律 fail（含假咬钩期）。
export function judgeReel({ elapsedMs, plan })
{
    const waitMs = finiteOrZero(plan?.waitMs)
    const windowMs = finiteOrZero(plan?.windowMs)
    const perfectMs = finiteOrZero(plan?.perfectMs)

    if(elapsedMs < waitMs)
    {
        return { verdict: 'fail', timingMs: Infinity, premature: true, inFakeBite: isInFakeBite(plan?.fakeBites, elapsedMs) }
    }

    const center = waitMs + windowMs / 2
    const timingMs = elapsedMs - center

    return { verdict: evaluateReel({ timingMs, windowMs, perfectMs }), timingMs, premature: false, inFakeBite: false }
}

// 渔获档案：{ v: 1, counts: { speciesId: n }, perfects: n }
export function createCatalog()
{
    return { v: 1, counts: {}, perfects: 0 }
}

export function normalizeCatalog(raw)
{
    if(!raw || typeof raw !== 'object')
        return createCatalog()

    const counts = raw.counts && typeof raw.counts === 'object' ? { ...raw.counts } : {}
    for(const key of Object.keys(counts))
        counts[key] = Math.max(0, Math.round(finiteOrZero(counts[key])))

    return {
        v: raw.v === 1 ? 1 : 1,
        counts,
        perfects: Math.max(0, Math.round(finiteOrZero(raw.perfects))),
    }
}

// 纯 reducer：返回新对象，不改入参。
export function recordCatch(catalog, { speciesId, sizeCm, verdict } = {})
{
    const next = normalizeCatalog(catalog)
    if(typeof speciesId !== 'string' || speciesId.length === 0)
        return next
    if(verdict === 'fail')
        return next

    next.counts[speciesId] = (next.counts[speciesId] ?? 0) + 1
    if(verdict === 'perfect')
        next.perfects += 1

    return next
}

export function uniqueSpeciesCount(catalog)
{
    return Object.keys(normalizeCatalog(catalog).counts).length
}

export function totalCatchCount(catalog)
{
    const counts = normalizeCatalog(catalog).counts
    return Object.values(counts).reduce((sum, value) => sum + value, 0)
}

// 就近钓点选择；超出半径返回 null。position 只需有 x/z。
export function findSpot(spots, position, radius = FISHING_CONFIG.radius)
{
    let best = null
    let bestDistance = Infinity

    for(const spot of spots)
    {
        const distance = Math.hypot(position.x - spot.position.x, position.z - spot.position.z)
        if(distance <= radius && distance < bestDistance)
        {
            best = spot
            bestDistance = distance
        }
    }

    return best
}

export function canStartFishing(game, position)
{
    if(!game || !game.player)
        return false

    const speed = game.physicalVehicle ? finiteOrZero(game.physicalVehicle.xzSpeed) : 0
    const state = game.player.state
    const defaultState = game.player.constructor ? game.player.constructor.STATE_DEFAULT : 1

    return speed < FISHING_CONFIG.maxSpeed && state === defaultState && !!findSpot(FISHING_SPOTS, position)
}

// ── 管理器 ──────────────────────────────────────────────────────────────────

const STATE_IDLE = 'IDLE'
const STATE_CASTING = 'CASTING'
const STATE_WAITING = 'WAITING'
const STATE_BITE = 'BITE'
const STATE_REEL = 'REEL'
const STATE_RESULT = 'RESULT'

// 鱼群配色：比旧版更亮、彼此区分度更高（旧版灰蓝色系在水面反光下几乎不可辨）。
const SPECIES_COLORS = {
    crucian: 0xd7e6f2,
    'common-carp': 0xe0a85c,
    'rainbow-trout': 0xff7fae,
    catfish: 0xa08a72,
    'golden-koi': 0xffd23e,
    'lake-king': 0x6a86ff,
}

export class Fishing
{
    constructor(game)
    {
        this.game = game

        this.events = new Events()

        this.state = STATE_IDLE
        this.spot = null
        this.session = null
        this.lastResult = null

        this.catalog = createCatalog()
        this.forcedSpecies = null
        this.fishVisible = true

        this.storage = game?.storage ?? null
        this.debug = game?.debug ?? null

        this._filterSnapshot = null
        this._previousPlayerState = null
        this._suppressAbortUntil = 0
        this._rng = createFisherRng(`fishing:${Date.now()}`)
        this._clockMs = 0
        this._bobberDip = 0
        this._bobberDipTarget = 0

        this._restore()
    }

    // ── 装配（V0 调用；幂等）──────────────────────────────────────────────
    static install(game)
    {
        if(game.fishing)
            return game.fishing

        const fishing = new Fishing(game)
        fishing.install()
        game.fishing = fishing

        return fishing
    }

    install()
    {
        if(this.installed)
            return this

        this.installed = true
        this.game = this.game

        // 输入：优先复用既有 interact 动作的按键，注册带 fishing 分类的同键动作，
        // 这样进入垂钓、filters 清空后仍能收到 E（interact 的类别不含 fishing）。
        const inputs = this.game?.inputs
        if(inputs)
        {
            if(inputs.actions && !inputs.actions.has('fishingInteract'))
            {
                inputs.addActions([
                    {
                        name: 'fishingInteract',
                        categories: [ 'wandering', 'racing', 'cinematic', 'fishing' ],
                        keys: [ 'Keyboard.KeyE', 'Keyboard.Enter', 'Gamepad.cross' ],
                    },
                ])
            }

            inputs.events.on('actionStart', (action) =>
            {
                if(action && action.name === 'fishingInteract')
                    this._onPress()
            })
            inputs.events.on('actionEnd', (action) =>
            {
                if(action && action.name === 'fishingInteract')
                    this._onRelease()
            })

            if(inputs.keyboard && inputs.keyboard.events)
            {
                inputs.keyboard.events.on('down', (key) =>
                {
                    if(key === 'Escape')
                        this.exit('cancel')
                })
            }
        }

        if(this.game?.ticker && this.game.ticker.events)
        {
            this.game.ticker.events.on('tick', () => this.update(), 4)
        }

        this._buildVisuals()
        this._buildDebug()

        return this
    }

    // ── 对外 API（V0 / debug 用）──────────────────────────────────────────
    get currentState()
    {
        return this.state
    }

    get currentSpot()
    {
        return this.spot
    }

    forceStart(spotId = null)
    {
        const spot = spotId
            ? FISHING_SPOTS.find((item) => item.id === spotId) ?? FISHING_SPOTS[0]
            : findSpot(FISHING_SPOTS, this.game?.player?.position) ?? FISHING_SPOTS[0]

        if(this.state !== STATE_IDLE)
            this.exit('force')

        this._suppressAbortUntil = this._clockMs + 1500
        this._enter(spot)
    }

    skipWait()
    {
        if(this.session && (this.state === STATE_WAITING || this.state === STATE_BITE))
            this.session.biteAt = this._clockMs + 60
    }

    forceSpecies(speciesId)
    {
        this.forcedSpecies = FISH_SPECIES.some((species) => species.id === speciesId) ? speciesId : null
        return this.forcedSpecies
    }

    toggleFish()
    {
        this.fishVisible = !this.fishVisible
        if(this.fishMesh)
            this.fishMesh.visible = this.fishVisible

        return this.fishVisible
    }

    exit(reason = 'manual')
    {
        if(this.state === STATE_IDLE)
            return

        this._teardownSession()
        this.setState(STATE_IDLE)
        this.events.trigger('exit', [ reason ])
    }

    // ── 状态机 ────────────────────────────────────────────────────────────
    setState(state)
    {
        if(this.state === state)
            return

        const previous = this.state
        this.state = state
        this.events.trigger('stateChange', [ state, previous ])
    }

    _enter(spot)
    {
        this.spot = spot
        this.session = { chargeStart: this._clockMs, castAt: null }
        this.setState(STATE_CASTING)
        this._applyLock(true)
        this._startCinematic(spot.position, spot.castTarget)
        this._showPrompt(UI_TEXT.casting)
        this.events.trigger('enter', [ spot ])
    }

    _onPress()
    {
        switch(this.state)
        {
            case STATE_IDLE:
                if(canStartFishing(this.game, this.game.player.position))
                    this._enter(findSpot(FISHING_SPOTS, this.game.player.position))
                break

            case STATE_CASTING:
                // 按住期间只累积蓄力，抛竿在 release 时发生
                break

            case STATE_WAITING:
            case STATE_BITE:
                this._reel()
                break

            case STATE_RESULT:
                this.exit('continue')
                break
        }
    }

    _onRelease()
    {
        if(this.state === STATE_CASTING)
            this._releaseCast()
    }

    _releaseCast()
    {
        const chargeMs = this._clockMs - this.session.chargeStart
        const target = computeCastTarget(this.spot, chargeMs)
        const distance = target.distance

        const species = this.forcedSpecies
            ? FISH_SPECIES.find((item) => item.id === this.forcedSpecies)
            : pickSpecies(this._rng, { depthBias: depthBiasForDistance(distance) })

        const plan = planBite(species, this._rng)

        this.session.species = species
        this.session.plan = plan
        this.session.target = target
        this.session.castAt = this._clockMs
        this.session.biteAt = this._clockMs + plan.waitMs
        this.session.windowEnd = this.session.biteAt + plan.windowMs
        this.session.fakeDipped = false

        this.forcedSpecies = null

        this._placeBobber(target.x, target.z)
        this._spawnRipple(target.x, target.z)
        this.setState(STATE_WAITING)
        this._showPrompt(UI_TEXT.waiting)
        this.events.trigger('cast', [ { spot: this.spot, target, species, plan } ])
    }

    _reel()
    {
        const session = this.session
        if(!session || !session.plan)
            return
        if(this.state !== STATE_WAITING && this.state !== STATE_BITE)
            return

        const elapsed = this._clockMs - session.castAt
        const judgement = judgeReel({ elapsedMs: elapsed, plan: session.plan })

        this.setState(STATE_REEL)

        if(judgement.verdict === 'fail')
        {
            this._finish({
                verdict: 'fail',
                reason: judgement.premature ? (judgement.inFakeBite ? UI_TEXT.reasons.fake : UI_TEXT.reasons.early) : UI_TEXT.reasons.missed,
                species: session.species,
            })
            return
        }

        const sizeCm = sizeForCatch(session.species, this._rng)

        this._finish({
            verdict: judgement.verdict,
            timingMs: judgement.timingMs,
            species: session.species,
            sizeCm,
        })
    }

    _finish(result)
    {
        this.lastResult = result
        this.setState(STATE_RESULT)
        this.session.resultAt = this._clockMs

        // 结算期间浮漂与钓线必须回到水面漂浮状态（不再保持咬钩下沉）。
        this._resetBobberDip()
        this._hidePrompt()

        if(result.verdict !== 'fail')
        {
            this.catalog = recordCatch(this.catalog, {
                speciesId: result.species.id,
                sizeCm: result.sizeCm,
                verdict: result.verdict,
            })
            this._persist()

            const achievements = this.game?.achievements
            if(achievements)
            {
                try
                {
                    achievements.addProgress('fishingFirst')
                    if(result.verdict === 'perfect')
                        achievements.addProgress('fishingPerfect')

                    const speciesGroup = {
                        'rainbow-trout': 'fishingRainbowTrout',
                        catfish: 'fishingCatfish',
                        'golden-koi': 'fishingGoldenKoi',
                    }[result.species.id]

                    if(speciesGroup)
                        achievements.addProgress(speciesGroup)

                    if(typeof achievements.setProgress === 'function')
                        achievements.setProgress('fishingCollector', result.species.id)
                }
                catch(error)
                {
                    // 成就系统不可用不得影响垂钓本身
                }
            }
        }

        this._showResult(result)
        this._showCatchFish(result)
        this.events.trigger('catch', [ result ])
    }

    update()
    {
        if(!this.installed)
            return

        const ticker = this.game?.ticker
        this._clockMs = ticker && ticker.elapsedScaled !== undefined ? ticker.elapsedScaled * 1000 : performance.now()

        this._updateAbortConditions()
        this._updateVisuals()
        this._updateSpotHint()

        if(this.state === STATE_WAITING && this.session)
        {
            const elapsed = this._clockMs - this.session.castAt
            const plan = this.session.plan

            if(isInFakeBite(plan.fakeBites, elapsed))
            {
                if(!this.session.fakeDipped)
                {
                    this.session.fakeDipped = true
                    this._dipBobber(0.55)
                    // 假咬钩：明显下沉 + 小涟漪，且涟漪寿命长于窗口本身，避免一闪而过。
                    const fakeXZ = this._bobberXZ()
                    this._spawnRipple(fakeXZ.x, fakeXZ.z, { growth: 3.2, opacity: 0.65, life: 1.15 })
                    this.events.trigger('fakeBite', [])
                }
            }
            else if(this.session.fakeDipped)
            {
                // 假咬钩结束：浮漂必须回浮，不能停在水面下（D3 根因：此前只清了标记）。
                this.session.fakeDipped = false
                this._resetBobberDip()
            }

            if(elapsed >= plan.waitMs)
            {
                this.session.biteStartedAt = this._clockMs
                this.session.lastSplashAt = 0
                this.setState(STATE_BITE)
                this._dipBobber(1)
                // 真咬钩：更深的下沉 + 更大的扩散涟漪。
                const biteXZ = this._bobberXZ()
                this._spawnRipple(biteXZ.x, biteXZ.z, { growth: 5.5, opacity: 0.85, life: 1.25 })
                this._showPrompt(UI_TEXT.bite)
                this.events.trigger('bite', [])
            }
        }

        if(this.state === STATE_BITE && this.session)
        {
            const elapsed = this._clockMs - this.session.castAt
            if(elapsed > this.session.plan.waitMs + this.session.plan.windowMs + FISHING_CONFIG.escapeGraceMs)
            {
                this._finish({ verdict: 'fail', reason: UI_TEXT.reasons.escaped, species: this.session.species })
            }
            else if(elapsed > this.session.plan.waitMs + this.session.plan.windowMs)
            {
                this._resetBobberDip()
            }
            else if(this.session.target && this._clockMs - (this.session.lastSplashAt ?? 0) > 420)
            {
                // 咬钩窗口内持续水花，保证真咬钩视觉足够醒目。
                this.session.lastSplashAt = this._clockMs
                const splashXZ = this._bobberXZ()
                this._spawnRipple(splashXZ.x, splashXZ.z, { growth: 3.4, opacity: 0.6, life: 1 })
            }
        }

        if(this.state === STATE_RESULT && this.session && this._clockMs - this.session.resultAt > FISHING_CONFIG.resultMs)
            this.exit('timeout')
    }

    // ── 中止条件 ──────────────────────────────────────────────────────────
    _updateAbortConditions()
    {
        if(this.state === STATE_IDLE)
            return

        if(this._suppressAbortUntil && this._clockMs < this._suppressAbortUntil)
            return

        const player = this.game?.player
        if(!player)
            return

        const speed = this.game.physicalVehicle ? finiteOrZero(this.game.physicalVehicle.xzSpeed) : 0
        if(speed > 1.5)
        {
            this.exit('moved')
            return
        }

        if(this.spot)
        {
            const distance = Math.hypot(player.position.x - this.spot.position.x, player.position.z - this.spot.position.z)
            if(distance > FISHING_CONFIG.exitRadius)
            {
                this.exit('out-of-range')
                return
            }
        }

        // 输入 filters 并发保护：垂钓期间只允许 fishing 类别
        const filters = this.game?.inputs?.filters
        if(filters && (filters.size !== 1 || !filters.has('fishing')))
        {
            filters.clear()
            filters.add('fishing')
        }
    }

    // ── 相机 / 锁定 / filters ─────────────────────────────────────────────
    _startCinematic(position, target)
    {
        const view = this.game?.view
        if(!view || typeof view.cinematic?.start !== 'function')
            return

        const player = this.game.player
        const rotationY = finiteOrZero(player.rotationY)
        const forward = new THREE.Vector3(Math.cos(rotationY), 0, Math.sin(rotationY))
        const eye = player.position.clone().addScaledVector(forward, -3.2)
        eye.y = Math.max(player.position.y + 2.1, this._waterElevation() + 1.8)

        const lookAt = new THREE.Vector3(target.x, this._waterElevation() + 0.15, target.z)

        view.cinematic.start(eye, lookAt)
    }

    _endCinematic()
    {
        const view = this.game?.view
        if(view && typeof view.cinematic?.end === 'function')
            view.cinematic.end()
    }

    // 越肩机位对准实际浮漂：相机放在浮漂与玩家之间靠近浮漂的位置，
    // 视线锁定浮漂，保证 16m 远投也始终在画面中心且足够大。
    _focusCinematicOnBobber()
    {
        const cinematic = this.game?.view?.cinematic
        if(!cinematic || !cinematic.active || !this.bobber || !this.bobber.visible)
            return

        const player = this.game.player
        if(!player)
            return

        const surface = this._waterElevation()
        const bx = this.bobber.position.x
        const bz = this.bobber.position.z

        let dx = bx - player.position.x
        let dz = bz - player.position.z
        const span = Math.hypot(dx, dz)
        if(span > 1e-3)
        {
            dx /= span
            dz /= span
        }
        else
        {
            const rotationY = finiteOrZero(player.rotationY)
            dx = Math.cos(rotationY)
            dz = Math.sin(rotationY)
        }

        const distance = Math.min(6.5, Math.max(3.0, span * 0.55))
        const height = Math.min(2.6, Math.max(1.6, distance * 0.5))
        const eyeY = Math.max(surface + height, player.position.y + 1.5)

        cinematic.position.set(bx - dx * distance, eyeY, bz - dz * distance)
        cinematic.target.set(bx, surface + 0.05, bz)
    }

    _applyLock(active)
    {
        const player = this.game?.player
        const inputs = this.game?.inputs

        if(active)
        {
            this._previousPlayerState = player ? player.state : null

            if(player && player.constructor && typeof player.constructor.STATE_LOCKED === 'number')
                player.state = player.constructor.STATE_LOCKED

            if(inputs && inputs.filters)
            {
                this._filterSnapshot = [ ...inputs.filters ]
                inputs.filters.clear()
                inputs.filters.add('fishing')
            }
        }
        else if(this._previousPlayerState !== null && this._previousPlayerState !== undefined)
        {
            if(player)
                player.state = this._previousPlayerState

            if(inputs && inputs.filters && this._filterSnapshot)
            {
                inputs.filters.clear()
                for(const category of this._filterSnapshot)
                    inputs.filters.add(category)
            }

            this._filterSnapshot = null
            this._previousPlayerState = null
        }
    }

    _teardownSession()
    {
        this.session = null
        this._applyLock(false)
        this._endCinematic()
        this._hidePrompt()
        this._hideResult()
        this._resetBobber()
    }

    // ── 表现：浮漂 / 钓线 / 涟漪 ───────────────────────────────────────────
    _waterElevation()
    {
        return this.game?.water?.surfaceElevation ?? -0.3
    }

    _buildVisuals()
    {
        if(typeof document === 'undefined')
            return

        const scene = this.game?.scene
        if(!scene || !THREE)
            return

        // 浮漂（加大尺寸 + 白色顶部，保证越肩机位下的对比度与可读性）
        this.bobber = new THREE.Mesh(
            new THREE.SphereGeometry(0.14, 14, 12),
            new THREE.MeshLambertMaterial({ color: 0xff4b3e, emissive: 0x3d0b06 })
        )
        const bobberTip = new THREE.Mesh(
            new THREE.SphereGeometry(0.05, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xffffff })
        )
        bobberTip.position.y = 0.1
        this.bobber.add(bobberTip)
        this.bobber.visible = false
        scene.add(this.bobber)

        // 浮漂光环：贴水面、忽略深度，任何相机角度都能看到浮漂位置（D3）
        const haloGeometry = new THREE.RingGeometry(0.42, 0.55, 32)
        haloGeometry.rotateX(- Math.PI * 0.5)
        this.halo = new THREE.Mesh(
            haloGeometry,
            new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.32, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
        )
        this.halo.renderOrder = 9
        this.halo.visible = false
        scene.add(this.halo)

        // 钓线
        this.lineGeometry = new THREE.BufferGeometry()
        this.linePositions = new Float32Array(6)
        this.lineGeometry.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3))
        this.line = new THREE.Line(this.lineGeometry, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }))
        this.line.frustumCulled = false
        this.line.visible = false
        scene.add(this.line)

        // 涟漪（自建小范围视觉，不改 WaterSurface）
        this.ripples = []
        const rippleGeometry = new THREE.RingGeometry(0.35, 0.5, 24)
        rippleGeometry.rotateX(-Math.PI * 0.5)

        for(let i = 0; i < 4; i++)
        {
            const mesh = new THREE.Mesh(
                rippleGeometry,
                new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })
            )
            mesh.visible = false
            mesh.userData.life = 0
            scene.add(mesh)
            this.ripples.push(mesh)
        }

        this._buildFish()
        this._buildCatchFish()

        // DOM
        const PROMPT_STYLE = 'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);padding:10px 18px;border-radius:10px;background:rgba(20,20,28,.82);color:#fff;font:500 15px/1.4 system-ui,sans-serif;letter-spacing:.02em;pointer-events:none;opacity:0;transition:opacity .18s ease;z-index:60;text-align:center;'

        const prompt = document.createElement('div')
        prompt.id = 'fishing-prompt'
        prompt.className = 'fishing-prompt'
        prompt.style.cssText = PROMPT_STYLE
        document.body.append(prompt)
        this.promptElement = prompt

        // 钓点发现性提示（D13）：与游戏内提示同款样式，独立 id/class 供 E2E 断言。
        const hint = document.createElement('div')
        hint.id = 'fishing-spot-hint'
        hint.className = 'fishing-prompt fishing-spot-hint'
        hint.style.cssText = PROMPT_STYLE
        hint.dataset.state = 'hidden'
        hint.setAttribute('aria-hidden', 'true')
        document.body.append(hint)
        this.hintElement = hint
        this._hintReady = null

        const charge = document.createElement('div')
        charge.style.cssText = 'position:fixed;left:50%;bottom:calc(12% + 46px);transform:translateX(-50%);width:240px;height:8px;border-radius:99px;background:rgba(255,255,255,.18);overflow:hidden;opacity:0;transition:opacity .18s ease;z-index:60;pointer-events:none;'
        const fill = document.createElement('div')
        fill.style.cssText = 'height:100%;width:0%;background:linear-gradient(90deg,#ffd36b,#ff7a45);'
        charge.append(fill)
        document.body.append(charge)
        this.chargeElement = charge
        this.chargeFillElement = fill

        const result = document.createElement('div')
        result.id = 'fishing-result'
        // 放在画面下三分之一：给顶部成就通知与画面中心彩带留出空间，避免遮挡。
        result.style.cssText = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);min-width:240px;padding:20px 24px;border-radius:14px;background:rgba(18,18,26,.9);color:#fff;text-align:center;font:400 14px/1.6 system-ui,sans-serif;opacity:0;pointer-events:none;transition:opacity .2s ease;z-index:61;'
        document.body.append(result)
        this.resultElement = result
    }

    _buildFish()
    {
        if(!mergeGeometries)
            return

        // 体型：纺锤形身体 + 竖直尾鳍 + 背鳍。旧版只有一个圆锥，侧面看像三角箭头，
        // 尾鳍过薄且与身体同色，远处无法辨认「这是鱼」。
        const body = new THREE.SphereGeometry(0.16, 10, 8)
        body.scale(0.75, 0.95, 2.1)

        const tail = new THREE.ConeGeometry(0.14, 0.26, 4)
        tail.rotateX(-Math.PI * 0.5) // 尖朝 -Z（尾部）
        tail.scale(0.25, 1, 1) // 压扁成竖直尾鳍
        tail.translate(0, 0, -0.42)

        const dorsal = new THREE.ConeGeometry(0.09, 0.2, 4)
        dorsal.scale(0.22, 1, 1)
        dorsal.translate(0, 0.17, -0.02)

        const geometry = mergeGeometries([ body, tail, dorsal ])
        this.fishGeometry = geometry

        // 轻微自发光：鱼在水下会被水面的折射/模糊压暗，纯色 diffuse 太容易消失。
        const material = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x1c1c1c })

        this.fishMesh = new THREE.InstancedMesh(geometry, material, FISHING_CONFIG.fishCount)
        this.fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.fishMesh.visible = false
        this.fishMesh.frustumCulled = false
        this.game.scene.add(this.fishMesh)

        // 每条鱼：随机游动中心 / 相位 / 速度 / 物种
        this.fishes = []
        const colors = new THREE.Color()

        for(let i = 0; i < FISHING_CONFIG.fishCount; i++)
        {
            const species = FISH_SPECIES[i % FISH_SPECIES.length]
            // 大小分层：稀有/大型鱼更大，同种内再随机错落。
            const scale = 0.9 + (species.tier - 1) * 0.3 + Math.random() * 0.6
            // 游动中心放在两个钓点的水域附近，避免鱼群出现在陆地下
            const anchor = i % 2 === 0 ? FISHING_SPOTS[ 0 ].castTarget : FISHING_SPOTS[ 1 ].castTarget
            const center = new THREE.Vector3(
                anchor.x + (Math.random() - 0.5) * 6,
                0,
                anchor.z + (Math.random() - 0.5) * 6
            )

            this.fishes.push({
                species,
                scale,
                center,
                angle: Math.random() * Math.PI * 2,
                radius: 1.5 + Math.random() * 2.5,
                speed: 0.35 + Math.random() * 0.5,
                phase: Math.random() * Math.PI * 2,
                // 深度偏浅层（0.55~1.0）：太深会被水面模糊完全吃掉。
                depth: 0.55 + Math.random() * 0.45,
            })

            colors.setHex(SPECIES_COLORS[species.id] ?? 0xffffff)
            this.fishMesh.setColorAt(i, colors)
        }

        if(this.fishMesh.instanceColor)
            this.fishMesh.instanceColor.needsUpdate = true
    }

    // 结算展示鱼：钓到的鱼以足够大的尺寸悬浮在镜头前缓慢旋转，
    // 让「钓到了什么鱼」在结算画面里一目了然（旧版结算只有文字）。
    _buildCatchFish()
    {
        if(!this.fishGeometry)
            return

        this.catchFish = new THREE.Mesh(
            this.fishGeometry,
            new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a2a2a })
        )
        this.catchFish.visible = false
        this.catchFish.frustumCulled = false
        this.catchFishSpin = 0
        this.game.scene.add(this.catchFish)
    }

    _showCatchFish(result)
    {
        if(!this.catchFish || !result || result.verdict === 'fail' || !result.species)
        {
            if(this.catchFish)
                this.catchFish.visible = false
            return
        }

        const hex = SPECIES_COLORS[result.species.id] ?? 0xffffff
        this.catchFish.material.color.setHex(hex)
        // 自发光取同色一半亮度：结算时鱼在镜头前必须清楚，不受背光/阴影影响。
        this.catchFish.material.emissive.setHex(hex).multiplyScalar(0.45)
        const sizeCm = finiteOrZero(result.sizeCm)
        // 展示尺寸：小鱼也够大、大鱼不至于占满画面。
        const scale = Math.min(1.7, Math.max(0.6, sizeCm / 45))
        this.catchFish.userData.scale = scale
        this.catchFish.visible = true
        this.catchFishSpin = 0
    }

    _updateCatchFish()
    {
        if(!this.catchFish)
            return

        if(this.state !== STATE_RESULT || !this.lastResult || this.lastResult.verdict === 'fail')
        {
            if(this.catchFish.visible)
                this.catchFish.visible = false
            return
        }

        const camera = this.game?.view?.camera
        if(!camera)
            return

        this.catchFishSpin += 0.016
        const direction = new THREE.Vector3()
        camera.getWorldDirection(direction)

        const position = camera.position.clone().addScaledVector(direction, 2.8)
        // 放在视线中心略上方，避免被底部结算卡片遮住；始终保持在水面之上，
        // 且不超过水面上方 2.8m——否则相机会从高处过渡时鱼会飘到半空。
        position.y += 0.2 + Math.sin(this.catchFishSpin * 1.7) * 0.06
        const surface = this._waterElevation()
        position.y = Math.min(Math.max(position.y, surface + 0.5), surface + 2.8)

        this.catchFish.position.copy(position)
        this.catchFish.scale.setScalar(this.catchFish.userData.scale ?? 1)
        // 先面向镜头再转约 70°，定格在侧面展示角度（正对镜头时看起来只是个圆球）。
        this.catchFish.lookAt(camera.position)
        this.catchFish.rotateY(1.2 + this.catchFishSpin * 0.45)
    }

    _placeBobber(x, z)
    {
        if(!this.bobber)
            return

        const surface = this._waterElevation()
        this.bobber.position.set(x, surface + 0.08, z)
        this._bobberDip = 0
        this._bobberDipTarget = 0
        this.bobber.visible = true
        this.line.visible = true

        if(this.halo)
        {
            this.halo.position.set(x, surface + 0.012, z)
            this.halo.visible = true
        }
    }

    _resetBobber()
    {
        if(this.bobber)
            this.bobber.visible = false
        if(this.line)
            this.line.visible = false
        if(this.halo)
            this.halo.visible = false
    }

    _dipBobber(amount)
    {
        this._bobberDipTarget = amount
    }

    _resetBobberDip()
    {
        this._bobberDipTarget = 0
    }

    // 浮漂平面坐标的安全读取：无视觉对象（node 测试）时回退到落点。
    _bobberXZ()
    {
        if(this.bobber)
            return { x: this.bobber.position.x, z: this.bobber.position.z }
        const target = this.session?.target
        return { x: target?.x ?? 0, z: target?.z ?? 0 }
    }

    _spawnRipple(x, z, { growth = 5, opacity = 0.55, life = 1 } = {})
    {
        if(!this.ripples)
            return

        const ripple = this.ripples.find((item) => !item.visible)
        if(!ripple)
            return

        ripple.position.set(x, this._waterElevation() + 0.01, z)
        ripple.userData.life = life
        ripple.userData.maxLife = life
        ripple.userData.growth = growth
        ripple.userData.baseOpacity = opacity
        ripple.visible = true
    }

    _updateVisuals()
    {
        const player = this.game?.player
        if(!player)
            return

        // 蓄力条
        if(this.chargeElement)
        {
            if(this.state === STATE_CASTING && this.session)
            {
                const ratio = clamp01((this._clockMs - this.session.chargeStart) / FISHING_CONFIG.charge.maxMs)
                this.chargeElement.style.opacity = '1'
                this.chargeFillElement.style.width = `${ratio * 100}%`
            }
            else
            {
                this.chargeElement.style.opacity = '0'
            }
        }

        // 浮漂随波 + 钓线
        if(this.bobber && this.bobber.visible)
        {
            this._bobberDip = this._bobberDip ?? 0
            this._bobberDipTarget = this._bobberDipTarget ?? 0
            this._bobberDip += (this._bobberDipTarget - this._bobberDip) * 0.12

            // 等待期间清晰可见的随波浮动（双频叠加，幅度足以被肉眼捕捉）
            const wave = Math.sin(this._clockMs * 0.004) * 0.07 + Math.sin(this._clockMs * 0.0095 + 1.7) * 0.02
            this.bobber.position.y = this._waterElevation() + 0.08 + wave - 0.16 * this._bobberDip

            const rotationY = finiteOrZero(player.rotationY)
            const tipX = player.position.x + Math.cos(rotationY) * 0.6
            const tipZ = player.position.z + Math.sin(rotationY) * 0.6
            const tipY = player.position.y + 1.4

            this.linePositions[ 0 ] = tipX
            this.linePositions[ 1 ] = tipY
            this.linePositions[ 2 ] = tipZ
            this.linePositions[ 3 ] = this.bobber.position.x
            this.linePositions[ 4 ] = this.bobber.position.y
            this.linePositions[ 5 ] = this.bobber.position.z
            this.lineGeometry.attributes.position.needsUpdate = true

            // 光环跟随浮漂；咬钩/假咬钩时更亮更大，作为额外的视觉信号。
            if(this.halo && this.halo.visible)
            {
                const surface = this._waterElevation()
                this.halo.position.set(this.bobber.position.x, surface + 0.012, this.bobber.position.z)

                let haloScale = 1 + Math.sin(this._clockMs * 0.006) * 0.06
                let haloOpacity = 0.32
                if(this.state === STATE_BITE)
                {
                    haloScale = 1.28 + Math.sin(this._clockMs * 0.014) * 0.12
                    haloOpacity = 0.72
                }
                else if(this.session && this.session.fakeDipped)
                {
                    haloScale = 1.14
                    haloOpacity = 0.52
                }

                this.halo.scale.setScalar(haloScale)
                this.halo.material.opacity = haloOpacity
            }

            // 越肩 cinematic：把机位与视线对准实际浮漂落点，保证浮漂在画面内且足够大。
            this._focusCinematicOnBobber()
        }

        // 涟漪
        if(this.ripples)
        {
            for(const ripple of this.ripples)
            {
                if(!ripple.visible)
                    continue

                ripple.userData.life -= 0.02
                if(ripple.userData.life <= 0)
                {
                    ripple.visible = false
                    ripple.material.opacity = 0
                    continue
                }

                const life = ripple.userData.life
                const maxLife = ripple.userData.maxLife || 1
                const growth = ripple.userData.growth ?? 5
                const baseOpacity = ripple.userData.baseOpacity ?? 0.55
                ripple.scale.setScalar(1 + (1 - life / maxLife) * growth)
                ripple.material.opacity = (life / maxLife) * baseOpacity
            }
        }

        this._updateFish(player)
        this._updateCatchFish()
    }

    _updateFish(player)
    {
        if(!this.fishMesh)
            return

        // 距离门控：仅当玩家在任一钓点 25m 内才显示并更新
        let nearest = Infinity
        for(const spot of FISHING_SPOTS)
            nearest = Math.min(nearest, Math.hypot(player.position.x - spot.position.x, player.position.z - spot.position.z))

        const active = this.fishVisible && nearest < FISHING_CONFIG.fishGateDistance
        this.fishMesh.visible = active
        if(!active)
            return

        const surface = this._waterElevation()
        const floor = Math.min(this.game?.water?.depthElevation ?? -1.5, surface - 0.2)
        const dummy = new THREE.Object3D()

        for(let i = 0; i < this.fishes.length; i++)
        {
            const fish = this.fishes[ i ]

            // 围绕随机中心徘徊（不穿出水面）
            fish.angle += fish.speed * 0.016
            const x = fish.center.x + Math.cos(fish.angle) * fish.radius
            const z = fish.center.z + Math.sin(fish.angle) * fish.radius * 0.7
            const y = floor + 0.2 + fish.depth * Math.max(0.05, surface - floor - 0.35)
            const clampedY = Math.min(y, surface - 0.12)

            dummy.position.set(x, clampedY, z)
            // 摆尾近似：航向叠加一个随速度变化的偏航摆动，另加轻微侧滚，
            // 让「在游动」而不是「静态悬浮」在截图里也读得出来。
            const wag = Math.sin(this._clockMs * (0.004 + fish.speed * 0.006) + fish.phase)
            dummy.rotation.set(
                Math.sin(this._clockMs * 0.003 + fish.phase) * 0.08,
                - fish.angle + Math.PI * 0.5 + wag * 0.24,
                wag * 0.14
            )
            dummy.scale.setScalar(fish.scale)
            dummy.updateMatrix()
            this.fishMesh.setMatrixAt(i, dummy.matrix)
        }

        this.fishMesh.instanceMatrix.needsUpdate = true
    }

    // ── DOM 文案 ──────────────────────────────────────────────────────────
    _showPrompt(text)
    {
        if(!this.promptElement)
            return
        this.promptElement.textContent = text
        this.promptElement.style.opacity = '1'
    }

    _hidePrompt()
    {
        if(this.promptElement)
            this.promptElement.style.opacity = '0'
    }

    // 钓点发现性（D13）：仅当「IDLE + 停在钓点半径内 + 默认玩家状态」时显示，
    // 行驶中或离开即隐藏。DOM 固定 id/class + data-state 便于 E2E 断言。
    _updateSpotHint()
    {
        const element = this.hintElement
        if(!element || !this.game?.player)
            return

        const ready = this.state === STATE_IDLE && canStartFishing(this.game, this.game.player.position)

        if(ready !== this._hintReady)
        {
            this._hintReady = ready
            element.dataset.state = ready ? 'ready' : 'hidden'
            element.setAttribute('aria-hidden', ready ? 'false' : 'true')

            if(ready)
            {
                const spot = findSpot(FISHING_SPOTS, this.game.player.position)
                element.textContent = `${UI_TEXT.hintPrefix} · ${spot?.name ?? ''}`
            }

            element.style.opacity = ready ? '1' : '0'
        }
    }

    _showResult(result)
    {
        if(!this.resultElement)
            return

        let html
        if(result.verdict === 'fail')
        {
            html = `<div style="font-size:20px;font-weight:700;margin-bottom:6px">${UI_TEXT.failTitle}</div>
                <div style="opacity:.8">${result.reason}</div>`
        }
        else
        {
            const rarity = englishRarityLabel(result.species.tier)
            const verdictText = result.verdict === 'perfect' ? UI_TEXT.perfect : UI_TEXT.caught
            html = `<div style="font-size:20px;font-weight:700;margin-bottom:6px">${verdictText}</div>
                <div style="font-size:17px">${englishSpeciesName(result.species)} <span style="opacity:.7">· ${rarity}</span></div>
                <div style="opacity:.85;margin-top:4px">${result.sizeCm.toFixed(1)} cm</div>`
        }

        this.resultElement.innerHTML = html
        this.resultElement.style.opacity = '1'
    }

    _hideResult()
    {
        if(this.resultElement)
            this.resultElement.style.opacity = '0'
        if(this.catchFish)
            this.catchFish.visible = false
    }

    // ── 持久化 ────────────────────────────────────────────────────────────
    _restore()
    {
        if(!this.storage || typeof this.storage.get !== 'function')
            return

        try
        {
            this.catalog = normalizeCatalog(this.storage.get(STORAGE_KEY, null))
        }
        catch(error)
        {
            this.catalog = createCatalog()
        }
    }

    _persist()
    {
        if(!this.storage || typeof this.storage.set !== 'function')
            return

        try
        {
            this.storage.set(STORAGE_KEY, this.catalog)
        }
        catch(error)
        {
            // 写入失败不影响本局体验
        }
    }

    // ── Debug ────────────────────────────────────────────────────────────
    _buildDebug()
    {
        const debug = this.debug
        if(!debug || !debug.active || !debug.panel)
            return

        const panel = debug.panel.addFolder({ title: '🎣 Fishing', expanded: false })

        debug.addButtons(panel, {
            'Force start': () => this.forceStart(),
            'Skip wait': () => this.skipWait(),
            'Force species': () =>
            {
                const ids = FISH_SPECIES.map((species) => species.id)
                const index = this.forcedSpecies ? (ids.indexOf(this.forcedSpecies) + 1) % ids.length : 0
                this.forceSpecies(ids[ index ])
            },
            'Toggle fish': () => this.toggleFish(),
        })

        panel.addBinding(this, 'state', { readonly: true, label: 'state' })
        panel.addBinding(this.catalog, 'perfects', { readonly: true, label: 'perfects' })
    }
}

export function install(game)
{
    return Fishing.install(game)
}

export default Fishing
