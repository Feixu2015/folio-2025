// 车边定点垂钓 — 纯数学模块单测（F1a）。
//
// Run:  npm test                              (node --test tests/*.test.mjs)
//       node --test tests/fishing-math.test.mjs
//
// 被测模块 sources/Game/utilities/fishingMath.js 不依赖 three / DOM / Game，
// 可在 plain node 下直接导入。seedrandom 走默认导入解构（CJS 兼容）。

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
    FISH_SPECIES,
    createFisherRng,
    pickSpecies,
    planBite,
    evaluateReel,
    rarityLabel,
    sizeForCatch,
} from '../sources/Game/utilities/fishingMath.js'

const byId = (id) => FISH_SPECIES.find((species) => species.id === id)
const byTier = (tier) => FISH_SPECIES.filter((species) => species.tier === tier)
const speciesIds = FISH_SPECIES.map((species) => species.id)

// ---------------------------------------------------------------------------
// 鱼种表结构
// ---------------------------------------------------------------------------

test('鱼种表至少有 6 种，且字段完整、取值合法', () =>
{
    assert.ok(FISH_SPECIES.length >= 6, `只有 ${FISH_SPECIES.length} 种`)

    for(const species of FISH_SPECIES)
    {
        assert.equal(typeof species.id, 'string')
        assert.ok(species.id.length > 0)
        assert.equal(typeof species.name, 'string')
        assert.ok(species.name.length > 0, `${species.id} 缺少中文名`)
        assert.ok([1, 2, 3].includes(species.tier), `${species.id} tier=${species.tier}`)
        assert.ok(Number.isFinite(species.weight) && species.weight > 0, `${species.id} weight`)
        assert.ok(Number.isFinite(species.minSizeCm) && species.minSizeCm > 0)
        assert.ok(Number.isFinite(species.maxSizeCm) && species.maxSizeCm > species.minSizeCm)
        assert.ok(['shallow', 'deep'].includes(species.preferredDepth), `${species.id} depth`)
        assert.ok(Array.isArray(species.baseWaitMs) && species.baseWaitMs.length === 2)
        assert.ok(species.baseWaitMs[0] > 0 && species.baseWaitMs[1] >= species.baseWaitMs[0])
        assert.ok(Number.isFinite(species.windowMs) && species.windowMs > 0)
        assert.ok(Number.isFinite(species.perfectMs) && species.perfectMs > 0)
        assert.ok(species.perfectMs <= species.windowMs / 2, `${species.id} perfect 不应超过半窗宽`)
    }
})

test('示例鱼种齐备：鲫鱼 / 鲤鱼 / 虹鳟 / 鲶鱼 / 金鳞鲤 / 湖底之王', () =>
{
    const names = FISH_SPECIES.map((species) => species.name)
    for(const name of ['鲫鱼', '鲤鱼', '虹鳟', '鲶鱼', '金鳞鲤', '湖底之王'])
        assert.ok(names.includes(name), `缺少鱼种 ${name}`)
})

test('权重和为正的有限值，且等于逐项求和（显式口径）', () =>
{
    const total = FISH_SPECIES.reduce((sum, species) => sum + species.weight, 0)
    assert.ok(Number.isFinite(total) && total > 0, `总权重 ${total}`)

    // 独立复算一次，防止表内被写成非数值导致 reduce 悄悄拼接字符串。
    let recomputed = 0
    for(const species of FISH_SPECIES)
        recomputed += species.weight
    assert.equal(recomputed, total)

    // 抽到任何一种鱼的概率都 > 0（等权兜底不参与时的权重覆盖）。
    const rng = createFisherRng('f1a-weight-sum')
    const seen = new Set()
    for(let i = 0; i < 2000; i++)
        seen.add(pickSpecies(rng).id)
    assert.deepEqual([...seen].sort(), [...speciesIds].sort())
})

// ---------------------------------------------------------------------------
// pickSpecies：加权与确定性
// ---------------------------------------------------------------------------

test('pickSpecies：同 seed 必同序列，不同 seed 序列可区分', () =>
{
    const a = createFisherRng('f1a-pick')
    const b = createFisherRng('f1a-pick')
    const seqA = []
    const seqB = []
    for(let i = 0; i < 500; i++)
    {
        seqA.push(pickSpecies(a).id)
        seqB.push(pickSpecies(b).id)
    }
    assert.deepEqual(seqA, seqB)

    const c = createFisherRng('f1a-pick-other')
    const seqC = []
    for(let i = 0; i < 500; i++)
        seqC.push(pickSpecies(c).id)
    assert.notDeepEqual(seqA, seqC)
})

test('pickSpecies：分布近似权重（固定 seed，频率偏差在 30% 以内）', () =>
{
    const total = FISH_SPECIES.reduce((sum, species) => sum + species.weight, 0)
    const rng = createFisherRng('f1a-weight-dist')
    const counts = new Map(FISH_SPECIES.map((species) => [species.id, 0]))
    const samples = 20000
    for(let i = 0; i < samples; i++)
    {
        const species = pickSpecies(rng)
        counts.set(species.id, counts.get(species.id) + 1)
    }

    for(const species of FISH_SPECIES)
    {
        const expected = samples * species.weight / total
        const actual = counts.get(species.id)
        assert.ok(actual > 0, `${species.id} 一次都没抽到`)
        const deviation = Math.abs(actual - expected) / expected
        assert.ok(deviation < 0.3, `${species.id} 频率偏差 ${(deviation * 100).toFixed(2)}%`)
    }
})

test('pickSpecies：depthBias=+1 只出 deep，-1 只出 shallow，0 两种都有', () =>
{
    const rngPos = createFisherRng('f1a-bias-pos')
    for(let i = 0; i < 4000; i++)
        assert.equal(pickSpecies(rngPos, { depthBias: 1 }).preferredDepth, 'deep')

    const rngNeg = createFisherRng('f1a-bias-neg')
    for(let i = 0; i < 4000; i++)
        assert.equal(pickSpecies(rngNeg, { depthBias: -1 }).preferredDepth, 'shallow')

    const rngZero = createFisherRng('f1a-bias-zero')
    const depths = new Set()
    for(let i = 0; i < 4000; i++)
        depths.add(pickSpecies(rngZero).preferredDepth)
    assert.deepEqual([...depths].sort(), ['deep', 'shallow'])
})

test('pickSpecies：depthBias 会实际改变两类鱼的占比', () =>
{
    const sample = (bias, seed) =>
    {
        const rng = createFisherRng(seed)
        let deep = 0
        const n = 6000
        for(let i = 0; i < n; i++)
            if(pickSpecies(rng, { depthBias: bias }).preferredDepth === 'deep')
                deep++
        return deep / n
    }

    const deepAtMinus = sample(-1, 'f1a-bias-share-')
    const deepAtPlus = sample(1, 'f1a-bias-share+')
    assert.equal(deepAtMinus, 0)
    assert.equal(deepAtPlus, 1)
})

test('pickSpecies：越界 depthBias 被夹到 [-1, 1]', () =>
{
    for(const bias of [- 99, - 1, 1, 99])
    {
        const rng = createFisherRng(`f1a-bias-clamp-${bias}`)
        for(let i = 0; i < 500; i++)
        {
            const species = pickSpecies(rng, { depthBias: bias })
            if(bias > 1)
                assert.equal(species.preferredDepth, 'deep')
            else if(bias < - 1)
                assert.equal(species.preferredDepth, 'shallow')
        }
    }
})

// ---------------------------------------------------------------------------
// 难度梯度（窗口 / perfect / 等待逐级收紧）
// ---------------------------------------------------------------------------

test('tier 梯度单调：窗口与 perfect 逐级严格收紧', () =>
{
    const windowByTier = [1, 2, 3].map((tier) => byTier(tier).map((s) => s.windowMs))
    const perfectByTier = [1, 2, 3].map((tier) => byTier(tier).map((s) => s.perfectMs))

    for(let t = 1; t < 3; t++)
    {
        const prevWindowMax = Math.max(...windowByTier[t - 1])
        const currWindowMax = Math.max(...windowByTier[t])
        assert.ok(currWindowMax < prevWindowMax, `tier${t + 1} 最大窗口未收紧`)

        const prevPerfectMax = Math.max(...perfectByTier[t - 1])
        const currPerfectMax = Math.max(...perfectByTier[t])
        assert.ok(currPerfectMax < prevPerfectMax, `tier${t + 1} 最大 perfect 未收紧`)

        // 跨档完全分离：上一档最小值也大于下一档最大值。
        assert.ok(Math.min(...windowByTier[t - 1]) > currWindowMax, `tier${t + 1} 窗口区间与前档重叠`)
        assert.ok(Math.min(...perfectByTier[t - 1]) > currPerfectMax, `tier${t + 1} perfect 区间与前档重叠`)
    }
})

test('tier1 宽窗口 / tier3 窄窗口的具体数值边界', () =>
{
    const tier1Windows = byTier(1).map((s) => s.windowMs)
    const tier3Windows = byTier(3).map((s) => s.windowMs)
    const tier1Perfect = byTier(1).map((s) => s.perfectMs)
    const tier3Perfect = byTier(3).map((s) => s.perfectMs)

    assert.ok(Math.max(...tier1Windows) >= 900, `tier1 窗口应宽到约 900ms`)
    assert.ok(Math.max(...tier3Windows) <= 420, `tier3 窗口应收窄到约 380~420ms`)
    assert.ok(Math.min(...tier3Windows) <= 380, `tier3 最窄窗口应约 380ms`)
    assert.ok(Math.max(...tier1Perfect) >= 250, `tier1 perfect 应约 250ms`)
    assert.ok(Math.max(...tier3Perfect) <= 100, `tier3 perfect 应收窄到约 90~100ms`)
})

test('tier 等待时长逐级变长且区间不重叠', () =>
{
    const waits = [1, 2, 3].map((tier) => byTier(tier).map((s) => s.baseWaitMs))
    const maxOf = (list) => Math.max(...list.map((range) => range[1]))
    const minOf = (list) => Math.min(...list.map((range) => range[0]))

    assert.ok(maxOf(waits[0]) < minOf(waits[1]), 'tier1/tier2 等待区间重叠')
    assert.ok(maxOf(waits[1]) < minOf(waits[2]), 'tier2/tier3 等待区间重叠')
})

// ---------------------------------------------------------------------------
// planBite：时序计划
// ---------------------------------------------------------------------------

test('planBite：同 seed 两次调用结果完全一致', () =>
{
    const species = byId('catfish')
    const first = planBite(species, createFisherRng('f1a-plan'))
    const second = planBite(species, createFisherRng('f1a-plan'))
    assert.deepEqual(first, second)
})

test('planBite：waitMs 落在 baseWaitMs，窗口/perfect 取自鱼种表', () =>
{
    for(const species of FISH_SPECIES)
    {
        for(let i = 0; i < 50; i++)
        {
            const plan = planBite(species, createFisherRng(`f1a-plan-${species.id}-${i}`))
            assert.ok(plan.waitMs >= species.baseWaitMs[0], `${species.id} waitMs 偏低`)
            assert.ok(plan.waitMs <= species.baseWaitMs[1], `${species.id} waitMs 偏高`)
            assert.equal(plan.windowMs, species.windowMs)
            assert.equal(plan.perfectMs, species.perfectMs)
            assert.ok(Array.isArray(plan.fakeBites))
        }
    }
})

test('planBite：tier1 永远没有假咬钩', () =>
{
    for(const species of byTier(1))
        for(let i = 0; i < 200; i++)
        {
            const plan = planBite(species, createFisherRng(`f1a-t1-fake-${species.id}-${i}`))
            assert.equal(plan.fakeBites.length, 0, `${species.id} 出现假咬钩`)
        }
})

test('planBite：tier>=2 的假咬钩数量在 0~2，且时序合法', () =>
{
    for(const species of byTier(2).concat(byTier(3)))
    {
        for(let i = 0; i < 200; i++)
        {
            const plan = planBite(species, createFisherRng(`f1a-fake-${species.id}-${i}`))
            const bites = plan.fakeBites
            assert.ok(bites.length >= 0 && bites.length <= 2, `${species.id} 假咬钩数量 ${bites.length}`)
            for(const bite of bites)
            {
                assert.ok(Number.isFinite(bite.atMs) && bite.atMs >= 0, `${species.id} atMs`)
                assert.ok(bite.atMs < plan.waitMs, `${species.id} 假咬钩晚于真咬钩`)
                assert.ok(Number.isFinite(bite.durationMs) && bite.durationMs > 0, `${species.id} durationMs`)
                assert.ok(bite.durationMs < plan.windowMs, `${species.id} 假咬钩时长超过真窗口`)
            }
        }
    }
})

test('planBite：tier>=2 确实会出现假咬钩（0~2 的上界可达）', () =>
{
    for(const species of byTier(2).concat(byTier(3)))
    {
        let sawFake = false
        for(let i = 0; i < 200; i++)
        {
            const plan = planBite(species, createFisherRng(`f1a-fake-on-${species.id}-${i}`))
            if(plan.fakeBites.length > 0)
                sawFake = true
        }
        assert.ok(sawFake, `${species.id} 从未出现假咬钩`)
    }
})

test('planBite：tier3 的假咬钩触发率明显高于 tier2', () =>
{
    const rate = (species, count) =>
    {
        let triggered = 0
        for(let i = 0; i < count; i++)
        {
            const plan = planBite(species, createFisherRng(`f1a-fake-rate-${species.id}-${i}`))
            if(plan.fakeBites.length > 0)
                triggered++
        }
        return triggered / count
    }

    const trials = 400
    const tier2Rate = rate(byId('rainbow-trout'), trials)
    const tier3Rate = rate(byId('lake-king'), trials)
    assert.ok(tier3Rate > tier2Rate + 0.2, `tier2=${tier2Rate} tier3=${tier3Rate}`)
    assert.ok(tier2Rate < 0.95, `tier2 触发率过高 ${tier2Rate}`)
})

// ---------------------------------------------------------------------------
// evaluateReel：判定边界
// ---------------------------------------------------------------------------

test('evaluateReel：中心为 perfect，perfect 边缘包含', () =>
{
    const args = { windowMs: 900, perfectMs: 250 }
    assert.equal(evaluateReel({ ...args, timingMs: 0 }), 'perfect')
    assert.equal(evaluateReel({ ...args, timingMs: 250 }), 'perfect')
    assert.equal(evaluateReel({ ...args, timingMs: 250.000001 }), 'success')
})

test('evaluateReel：窗口边缘包含，超出即 fail', () =>
{
    const args = { windowMs: 900, perfectMs: 250 }
    assert.equal(evaluateReel({ ...args, timingMs: 450 }), 'success')
    assert.equal(evaluateReel({ ...args, timingMs: 450.000001 }), 'fail')
    assert.equal(evaluateReel({ ...args, timingMs: 900 }), 'fail')
    assert.equal(evaluateReel({ ...args, timingMs: 100000 }), 'fail')
})

test('evaluateReel：负偏差按绝对值处理（与正侧对称）', () =>
{
    const args = { windowMs: 900, perfectMs: 250 }
    assert.equal(evaluateReel({ ...args, timingMs: - 250 }), 'perfect')
    assert.equal(evaluateReel({ ...args, timingMs: - 450 }), 'success')
    assert.equal(evaluateReel({ ...args, timingMs: - 450.000001 }), 'fail')
})

test('evaluateReel：对每种鱼在其真实窗口上复核两条边界', () =>
{
    for(const species of FISH_SPECIES)
    {
        const args = { windowMs: species.windowMs, perfectMs: species.perfectMs }
        assert.equal(evaluateReel({ ...args, timingMs: species.perfectMs }), 'perfect', species.id)
        assert.equal(evaluateReel({ ...args, timingMs: species.windowMs / 2 }), 'success', species.id)
        assert.equal(
            evaluateReel({ ...args, timingMs: species.windowMs / 2 + 0.000001 }),
            'fail',
            species.id
        )
    }
})

// ---------------------------------------------------------------------------
// rarityLabel / sizeForCatch
// ---------------------------------------------------------------------------

test('rarityLabel：三档文案正确', () =>
{
    assert.equal(rarityLabel(1), '常见')
    assert.equal(rarityLabel(2), '少见')
    assert.equal(rarityLabel(3), '稀有')
})

test('sizeForCatch：同 seed 确定、落在区间、保留一位小数', () =>
{
    const species = byId('common-carp')
    const first = sizeForCatch(species, createFisherRng('f1a-size'))
    const second = sizeForCatch(species, createFisherRng('f1a-size'))
    assert.equal(first, second)

    for(const s of FISH_SPECIES)
        for(let i = 0; i < 200; i++)
        {
            const size = sizeForCatch(s, createFisherRng(`f1a-size-${s.id}-${i}`))
            assert.ok(size >= s.minSizeCm, `${s.id} 尺寸低于下限`)
            assert.ok(size <= s.maxSizeCm, `${s.id} 尺寸高于上限`)
            assert.equal(Math.round(size * 10), size * 10, `${s.id} 未保留一位小数`)
        }
    assert.ok(first >= species.minSizeCm && first <= species.maxSizeCm)
})

test('sizeForCatch：多次抽样覆盖到接近上下限的值', () =>
{
    const species = byId('crucian')
    let min = Infinity
    let max = - Infinity
    for(let i = 0; i < 2000; i++)
    {
        const size = sizeForCatch(species, createFisherRng(`f1a-size-span-${i}`))
        min = Math.min(min, size)
        max = Math.max(max, size)
    }
    assert.ok(min <= species.minSizeCm + 1, `最小样本 ${min} 离下限太远`)
    assert.ok(max >= species.maxSizeCm - 1, `最大样本 ${max} 离上限太远`)
})
