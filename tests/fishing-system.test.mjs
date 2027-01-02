// F1b 垂钓系统测试：覆盖 Fishing.js 的纯函数与状态机（node --test，无 DOM）。
//
// 运行：node --test tests/fishing-system.test.mjs
// 说明：Fishing.js 顶层只导入 three/webgpu 与 fishingMath，不会在导入期触碰
// DOM / Game.getInstance()，因此可在 plain node 下导入；视觉对象在未安装
// （document/scene 缺失）时全部跳过，状态机逻辑仍可完整驱动。

import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three/webgpu'

import {
    FISHING_CONFIG,
    FISHING_SPOTS,
    clamp01,
    chargeToDistance,
    depthBiasForDistance,
    computeCastTarget,
    isInFakeBite,
    judgeReel,
    createCatalog,
    normalizeCatalog,
    recordCatch,
    uniqueSpeciesCount,
    totalCatchCount,
    findSpot,
    canStartFishing,
    Fishing,
    install,
} from '../sources/Game/Fishing.js'

import {
    FISH_SPECIES,
    createFisherRng,
    pickSpecies,
    planBite,
    evaluateReel,
    sizeForCatch,
} from '../sources/Game/utilities/fishingMath.js'

import achievementsData from '../sources/data/achievements.js'

// ── 蓄力映射 ────────────────────────────────────────────────────────────────

test('chargeToDistance: 单调不减且落在 [minDistance, maxDistance]', () =>
{
    const distances = []
    for(let ms = 0; ms <= FISHING_CONFIG.charge.maxMs; ms += 50)
        distances.push(chargeToDistance(ms))

    for(let i = 1; i < distances.length; i++)
        assert.ok(distances[ i ] >= distances[ i - 1 ], '距离应随蓄力单调不减')

    assert.equal(distances[ 0 ], FISHING_CONFIG.charge.minDistance)
    assert.equal(distances[ distances.length - 1 ], FISHING_CONFIG.charge.maxDistance)
})

test('chargeToDistance: 越界输入被夹取', () =>
{
    assert.equal(chargeToDistance(-500), FISHING_CONFIG.charge.minDistance)
    assert.equal(chargeToDistance(1e6), FISHING_CONFIG.charge.maxDistance)
})

test('depthBiasForDistance: 距离越远越偏深水，且夹在 [-1, 1]', () =>
{
    const near = depthBiasForDistance(2)
    const far = depthBiasForDistance(30)

    assert.ok(far > near, '更远应更偏 deep')
    assert.ok(near >= -1 && near <= 1)
    assert.ok(far >= -1 && far <= 1)
    assert.equal(depthBiasForDistance(1e6), 1)
})

// ── 落点 ────────────────────────────────────────────────────────────────────

test('computeCastTarget: 沿 castTarget 方向、距离收敛于钓点上限', () =>
{
    const spot = FISHING_SPOTS[ 0 ]
    const target = computeCastTarget(spot, FISHING_CONFIG.charge.maxMs)

    assert.equal(target.distance, spot.maxCast, '满蓄力应被 maxCast 截断')
    assert.ok(Math.abs(target.x - spot.position.x) > 0, '落点不应与站位重合')

    // 方向必须与 position→castTarget 同向
    const expected = Math.hypot(spot.castTarget.x - spot.position.x, spot.castTarget.z - spot.position.z)
    const actual = Math.hypot(target.x - spot.position.x, target.z - spot.position.z)
    const dot = ((target.x - spot.position.x) * (spot.castTarget.x - spot.position.x) + (target.z - spot.position.z) * (spot.castTarget.z - spot.position.z)) / (actual * expected)
    assert.ok(dot > 0.999, '方向应一致')
})

test('computeCastTarget: 空蓄力落在 minDistance', () =>
{
    const spot = FISHING_SPOTS[ 1 ]
    const target = computeCastTarget(spot, 0)
    assert.equal(target.distance, FISHING_CONFIG.charge.minDistance)
})

// ── 假咬钩 / 收杆判定 ────────────────────────────────────────────────────────

test('isInFakeBite: 区间边界包含，区间外为 false', () =>
{
    const bites = [ { atMs: 100, durationMs: 80 }, { atMs: 500, durationMs: 60 } ]

    assert.equal(isInFakeBite(bites, 100), true)
    assert.equal(isInFakeBite(bites, 180), true)
    assert.equal(isInFakeBite(bites, 181), false)
    assert.equal(isInFakeBite(bites, 500), true)
    assert.equal(isInFakeBite(bites, 560), true)
    assert.equal(isInFakeBite(bites, 561), false)
    assert.equal(isInFakeBite([], 100), false)
    assert.equal(isInFakeBite(null, 100), false)
})

test('judgeReel: 真咬钩前收杆一律 fail（含假咬钩时段）', () =>
{
    const plan = { waitMs: 1000, windowMs: 850, perfectMs: 230, fakeBites: [ { atMs: 400, durationMs: 100 } ] }

    const premature = judgeReel({ elapsedMs: 500, plan })
    assert.equal(premature.verdict, 'fail')
    assert.equal(premature.premature, true)
    assert.equal(premature.inFakeBite, true)

    const early = judgeReel({ elapsedMs: 100, plan })
    assert.equal(early.verdict, 'fail')
    assert.equal(early.premature, true)
})

test('judgeReel: 窗口中心 perfect，边界包含，两侧对称', () =>
{
    const plan = { waitMs: 1000, windowMs: 850, perfectMs: 230, fakeBites: [] }
    const center = plan.waitMs + plan.windowMs / 2

    assert.equal(judgeReel({ elapsedMs: center, plan }).verdict, 'perfect')
    assert.equal(judgeReel({ elapsedMs: center + plan.perfectMs, plan }).verdict, 'perfect')
    assert.equal(judgeReel({ elapsedMs: center - plan.perfectMs, plan }).verdict, 'perfect')
    assert.equal(judgeReel({ elapsedMs: center + plan.windowMs / 2, plan }).verdict, 'success')
    assert.equal(judgeReel({ elapsedMs: center - plan.windowMs / 2, plan }).verdict, 'success')
    assert.equal(judgeReel({ elapsedMs: center + plan.windowMs / 2 + 1, plan }).verdict, 'fail')
})

test('judgeReel 与 evaluateReel 对每条鱼的真实窗口一致', () =>
{
    const rng = createFisherRng('boundary-check')
    for(const species of FISH_SPECIES)
    {
        const plan = planBite(species, rng)
        const center = plan.waitMs + plan.windowMs / 2
        const judgement = judgeReel({ elapsedMs: center + species.perfectMs, plan })

        assert.equal(judgement.verdict, evaluateReel({ timingMs: species.perfectMs, windowMs: species.windowMs, perfectMs: species.perfectMs }))
    }
})

// ── 渔获档案 ────────────────────────────────────────────────────────────────

test('recordCatch: 计数、完美数、唯一鱼种数正确且不改入参', () =>
{
    const start = createCatalog()
    const next = recordCatch(start, { speciesId: 'crucian', sizeCm: 12.3, verdict: 'perfect' })

    assert.equal(start.perfects, 0, '原对象不应被改写')
    assert.equal(next.counts.crucian, 1)
    assert.equal(next.perfects, 1)
    assert.equal(uniqueSpeciesCount(next), 1)

    const more = recordCatch(recordCatch(next, { speciesId: 'catfish', verdict: 'success' }), { speciesId: 'crucian', verdict: 'success' })
    assert.equal(more.counts.crucian, 2)
    assert.equal(more.counts.catfish, 1)
    assert.equal(more.perfects, 1)
    assert.equal(totalCatchCount(more), 3)
    assert.equal(uniqueSpeciesCount(more), 2)
})

test('recordCatch: fail 不计数；normalizeCatalog 清洗脏数据', () =>
{
    const failed = recordCatch(createCatalog(), { speciesId: 'crucian', verdict: 'fail' })
    assert.equal(totalCatchCount(failed), 0)

    const dirty = normalizeCatalog({ v: 1, counts: { crucian: 2.7, bad: -3 }, perfects: 'x' })
    assert.equal(dirty.counts.crucian, 3)
    assert.equal(dirty.counts.bad, 0)
    assert.equal(dirty.perfects, 0)

    assert.deepEqual(normalizeCatalog(null), createCatalog())
})

// ── 钓点选择 ────────────────────────────────────────────────────────────────

test('findSpot: 半径内选最近，半径外返回 null', () =>
{
    const spot = FISHING_SPOTS[ 0 ]
    assert.equal(findSpot(FISHING_SPOTS, { x: spot.position.x + 2, z: spot.position.z })?.id, spot.id)
    assert.equal(findSpot(FISHING_SPOTS, { x: 0, z: 0 }), null)
    assert.equal(findSpot(FISHING_SPOTS, { x: spot.position.x + FISHING_CONFIG.radius + 1, z: spot.position.z }), null)
})

test('canStartFishing: 需要釣点、低速、默认状态', () =>
{
    const base = {
        player: { position: { ...FISHING_SPOTS[ 0 ].position }, state: 1 },
        physicalVehicle: { xzSpeed: 0 },
    }
    base.player.constructor = { STATE_DEFAULT: 1, STATE_LOCKED: 2 }

    assert.equal(canStartFishing(base, base.player.position), true)
    assert.equal(canStartFishing({ ...base, physicalVehicle: { xzSpeed: 3 } }, base.player.position), false)
    assert.equal(canStartFishing({ ...base, player: { ...base.player, state: 2, constructor: base.player.constructor } }, base.player.position), false)
    assert.equal(canStartFishing({ ...base, player: { ...base.player, position: { x: 0, z: 0 } } }, { x: 0, z: 0 }), false)
})

// ── 状态机集成（伪游戏）────────────────────────────────────────────────────

class FakeEvents
{
    constructor()
    {
        this.handlers = new Map()
    }

    on(name, handler)
    {
        if(!this.handlers.has(name))
            this.handlers.set(name, [])
        this.handlers.get(name).push(handler)
    }

    trigger(name, args = [])
    {
        for(const handler of this.handlers.get(name) ?? [])
            handler(...args)
    }
}

class FakeActions extends Map
{
    addActions(actions)
    {
        for(const action of actions)
            this.set(action.name, { ...action, active: false })
    }
}

function createFakeGame()
{
    const game = {
        events: new FakeEvents(),
        inputs: {
            events: new FakeEvents(),
            actions: new FakeActions(),
            filters: new Set(),
            keyboard: { events: new FakeEvents() },
            addActions(actions)
            {
                this.actions.addActions(actions)
            },
        },
        ticker: { elapsedScaled: 0, events: new FakeEvents() },
        water: { surfaceElevation: -0.3, depthElevation: -1.5 },
        storage: {
            data: new Map(),
            get(key, fallback)
            {
                return this.data.has(key) ? this.data.get(key) : fallback
            },
            set(key, value)
            {
                this.data.set(key, value)
                return true
            },
        },
        achievements: {
            progress: [],
            addProgress(name)
            {
                this.progress.push([ name, 1 ])
            },
            setProgress(name, value)
            {
                this.progress.push([ name, value ])
            },
        },
        cinematicStarted: 0,
        cinematicEnded: 0,
    }

    game.player = {
        position: new THREE.Vector3(FISHING_SPOTS[ 0 ].position.x + 1, 0, FISHING_SPOTS[ 0 ].position.z),
        rotationY: 0,
        state: 1,
    }
    game.player.constructor = { STATE_DEFAULT: 1, STATE_LOCKED: 2 }

    game.physicalVehicle = { xzSpeed: 0 }

    game.view = {
        cinematic: {
            active: false,
            start()
            {
                this.active = true
                game.cinematicStarted++
            },
            end()
            {
                this.active = false
                game.cinematicEnded++
            },
        },
    }

    game.debug = null

    return game
}

function press(fishing)
{
    fishing._onPress()
}

function release(fishing)
{
    fishing._onRelease()
}

function advance(game, fishing, ms)
{
    game.ticker.elapsedScaled += ms / 1000
    fishing.update()
}

test('install 幂等且挂载到 game.fishing', () =>
{
    const game = createFakeGame()
    const a = install(game)
    const b = install(game)

    assert.equal(a, b)
    assert.equal(game.fishing, a)
    assert.ok(a instanceof Fishing)
})

test('完整流程：按住抛竿 → 等待 → 真咬钩 → 完美收杆 → 结算并记档', () =>
{
    const game = createFakeGame()
    const fishing = install(game)

    // 进入
    press(fishing)
    assert.equal(fishing.currentState, 'CASTING')
    assert.equal(game.view.cinematic.active, true)
    assert.deepEqual([ ...game.inputs.filters ], [ 'fishing' ])
    assert.equal(game.player.state, 2, '进入后应锁定玩家')

    // 蓄力 600ms 后松开
    advance(game, fishing, 600)
    release(fishing)
    assert.equal(fishing.currentState, 'WAITING')

    const session = fishing.session
    assert.ok(session.plan && session.species, '抛竿后应有鱼种与时序计划')

    // 等到真咬钩
    advance(game, fishing, session.plan.waitMs + 1)
    assert.equal(fishing.currentState, 'BITE')

    // 在窗口中心收杆 → perfect
    const centerOffset = session.plan.windowMs / 2
    advance(game, fishing, centerOffset)
    press(fishing)

    assert.equal(fishing.currentState, 'RESULT')
    assert.equal(fishing.lastResult.verdict, 'perfect')
    assert.equal(fishing.catalog.perfects, 1)
    assert.ok(fishing.catalog.counts[ fishing.lastResult.species.id ] >= 1)
    assert.ok(game.storage.data.has('fishing:catalog'), '渔获应持久化')

    // 结算超时回到 IDLE 并还原
    const snapshotSize = 0
    advance(game, fishing, FISHING_CONFIG.resultMs + 100)
    assert.equal(fishing.currentState, 'IDLE')
    assert.equal(game.player.state, 1, '退出后应恢复玩家状态')
    assert.equal(game.view.cinematic.active, false)
    assert.equal(game.inputs.filters.size, snapshotSize)
})

test('假咬钩 / 提前收杆不得判成功', () =>
{
    const game = createFakeGame()
    const fishing = install(game)

    press(fishing)
    advance(game, fishing, 300)
    release(fishing)

    const session = fishing.session
    assert.equal(fishing.currentState, 'WAITING')

    // 在 waitMs 之前收杆（可能落在假咬钩里）→ 必须 fail
    advance(game, fishing, Math.max(1, session.plan.waitMs - 100))
    press(fishing)

    assert.equal(fishing.currentState, 'RESULT')
    assert.equal(fishing.lastResult.verdict, 'fail')
    assert.equal(totalCatchCount(fishing.catalog), 0, '脱钩不应计入渔获')
})

test('ESC / 超速 / 超出半径均可退出到 IDLE', () =>
{
    const game = createFakeGame()
    const fishing = install(game)

    press(fishing)
    assert.equal(fishing.currentState, 'CASTING')

    game.inputs.keyboard.events.trigger('down', [ 'Escape' ])
    assert.equal(fishing.currentState, 'IDLE')
    assert.equal(game.view.cinematic.active, false)

    press(fishing)
    game.physicalVehicle.xzSpeed = 5
    fishing.update()
    assert.equal(fishing.currentState, 'IDLE')
})

test('debug API：跳过等待 / 强制物种 / 鱼群开关', () =>
{
    const game = createFakeGame()
    const fishing = install(game)

    assert.equal(typeof fishing.forceStart, 'function')
    assert.equal(typeof fishing.skipWait, 'function')
    assert.equal(typeof fishing.toggleFish, 'function')

    fishing.forceStart('south-lake')
    assert.equal(fishing.currentSpot.id, 'south-lake')
    assert.equal(fishing.currentState, 'CASTING')

    advance(game, fishing, 100)
    release(fishing)
    fishing.skipWait()
    assert.ok(fishing.session.biteAt <= game.ticker.elapsedScaled * 1000 + 100)

    fishing.forceSpecies('golden-koi')
    assert.equal(fishing.forcedSpecies, 'golden-koi')
    assert.equal(fishing.forceSpecies('not-a-fish'), null)

    fishing.toggleFish()
    assert.equal(fishing.fishVisible, false)
    fishing.exit('test')
})

test('成就数据追加了 6 条垂钓条目，收集条目为 unique', () =>
{
    const fishingEntries = achievementsData.filter(([ name ]) => String(name).startsWith('fishing'))
    assert.equal(fishingEntries.length, 6)

    const collector = fishingEntries.find(([ name ]) => name === 'fishingCollector')
    assert.ok(collector, '应有全鱼种收集条目')
    assert.equal(collector[ 3 ], FISH_SPECIES.length)
    assert.equal(collector[ 4 ], true, '收集条目必须用 unique:true 机制')

    const names = fishingEntries.map(([ name ]) => name)
    for(const expected of [ 'fishingFirst', 'fishingPerfect', 'fishingRainbowTrout', 'fishingCatfish', 'fishingGoldenKoi' ])
        assert.ok(names.includes(expected), `缺少成就 ${expected}`)
})

test('F1a 接口契约仍然可用（供 F1b 消费）', () =>
{
    const rng = createFisherRng('contract')
    const species = pickSpecies(rng, { depthBias: 0 })
    const plan = planBite(species, rng)

    assert.ok(FISH_SPECIES.includes(species))
    assert.ok(plan.waitMs >= species.baseWaitMs[ 0 ] && plan.waitMs <= species.baseWaitMs[ 1 ])
    assert.equal(plan.windowMs, species.windowMs)
    assert.equal(sizeForCatch(species, rng) >= species.minSizeCm, true)
})
