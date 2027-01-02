// ---------------------------------------------------------------------------
// 车边定点垂钓 — 纯数学模块（F1a）。
//
// 只描述「鱼种表 / 加权抽取 / 咬钩时序 / 收杆判定」，不碰渲染、输入、DOM 或
// Game。F1b 会直接 import 本模块的函数来驱动咬钩状态机与渔获结算。
// 全部为纯函数：同一个 seed 必然得到同一串结果，便于单测与回放。
//
// 随机源统一用 seedrandom 的 alea。注意 plain node（node --test）下
// seedrandom 是 CommonJS，命名导入 `{ alea }` 会报 “Named export not found”，
// 所以这里走默认导入再解构；浏览器 / vite 构建同样可用。
//
// 时间口径（毫秒）：
//   * baseWaitMs —— 抛竿后到真咬钩的等待区间 [min, max]。
//   * windowMs   —— 真咬钩窗口总宽，窗口中心即最佳时机。
//   * perfectMs  —— 距窗口中心不超过该值即完美收杆。
//   * fakeBites  —— 真咬钩之前的假咬钩（轻触/试探），仅 tier >= 2 出现。
//
// depthBias 口径：pickSpecies(rng, { depthBias })，depthBias 取 [-1, 1]。
//   * +1 完全偏向 deep，-1 完全偏向 shallow，0 不加权。
//   * 有效权重 = weight * (1 + depthBias)  （preferredDepth === 'deep'）
//              = weight * (1 - depthBias)  （preferredDepth === 'shallow'）
//
// pickSpecies 返回的是 FISH_SPECIES 内的对象引用，调用方不应改写它。
// ---------------------------------------------------------------------------

import seedrandom from 'seedrandom'

const { alea } = seedrandom

// 难度梯度：tier1 常见（等待短、窗口宽 900→850、perfect 250→230）；
// tier2 过渡（窗口 620→560、perfect 160→140，开始有假咬钩）；
// tier3 稀有（等待长，窗口收窄到 420→380、perfect 100→90，假咬钩更频繁）。
export const FISH_SPECIES = [
    {
        id: 'crucian',
        name: '鲫鱼',
        tier: 1,
        weight: 40,
        minSizeCm: 10,
        maxSizeCm: 24,
        preferredDepth: 'shallow',
        baseWaitMs: [700, 1800],
        windowMs: 900,
        perfectMs: 250,
    },
    {
        id: 'common-carp',
        name: '鲤鱼',
        tier: 1,
        weight: 30,
        minSizeCm: 25,
        maxSizeCm: 60,
        preferredDepth: 'deep',
        baseWaitMs: [1000, 2400],
        windowMs: 850,
        perfectMs: 230,
    },
    {
        id: 'rainbow-trout',
        name: '虹鳟',
        tier: 2,
        weight: 18,
        minSizeCm: 20,
        maxSizeCm: 45,
        preferredDepth: 'deep',
        baseWaitMs: [2600, 4500],
        windowMs: 620,
        perfectMs: 160,
    },
    {
        id: 'catfish',
        name: '鲶鱼',
        tier: 2,
        weight: 12,
        minSizeCm: 35,
        maxSizeCm: 90,
        preferredDepth: 'deep',
        baseWaitMs: [3200, 5600],
        windowMs: 560,
        perfectMs: 140,
    },
    {
        id: 'golden-koi',
        name: '金鳞鲤',
        tier: 3,
        weight: 6,
        minSizeCm: 30,
        maxSizeCm: 70,
        preferredDepth: 'shallow',
        baseWaitMs: [6000, 9500],
        windowMs: 420,
        perfectMs: 100,
    },
    {
        id: 'lake-king',
        name: '湖底之王',
        tier: 3,
        weight: 2,
        minSizeCm: 80,
        maxSizeCm: 160,
        preferredDepth: 'deep',
        baseWaitMs: [8000, 14000],
        windowMs: 380,
        perfectMs: 90,
    },
]

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const lerp = (start, end, ratio) => start + (end - start) * ratio

// 由 seed 构造确定性随机源；同 seed 多次调用必须给出同一串数值。
export function createFisherRng(seed)
{
    return alea(seed)
}

// 按权重 + 水深偏好随机抽一种鱼。depthBias 为 0 时退化为纯权重抽取；
// 权重被压成 0 的极端情形回退到等概率，保证永远返回一种鱼。
export function pickSpecies(rng, { depthBias = 0 } = {})
{
    const bias = clamp(depthBias, -1, 1)
    let total = 0
    const weights = FISH_SPECIES.map((species) =>
    {
        const depthFactor = species.preferredDepth === 'deep' ? 1 + bias : 1 - bias
        const value = species.weight * Math.max(0, depthFactor)
        total += value
        return value
    })

    if(total <= 0)
        return FISH_SPECIES[Math.floor(rng() * FISH_SPECIES.length)]

    let roll = rng() * total
    for(let i = 0; i < FISH_SPECIES.length; i++)
    {
        roll -= weights[i]
        if(roll < 0)
            return FISH_SPECIES[i]
    }

    return FISH_SPECIES[FISH_SPECIES.length - 1]
}

// 一次咬钩的完整时序计划。waitMs 在 baseWaitMs 内随机；windowMs/perfectMs
// 直接取自鱼种表（保持难度梯度可预测）；fakeBites 只在 tier >= 2 出现。
export function planBite(species, rng)
{
    const waitMs = Math.round(lerp(species.baseWaitMs[0], species.baseWaitMs[1], rng()))
    const fakeBites = planFakeBites(species, rng, waitMs)

    return {
        waitMs,
        windowMs: species.windowMs,
        perfectMs: species.perfectMs,
        fakeBites,
    }
}

// 假咬钩：tier1 永不出现；tier2 触发率 0.5，tier3 触发率 0.9。
// 触发后 1~2 次，发生在真咬钩之前，时长小于真咬钩窗口。
function planFakeBites(species, rng, waitMs)
{
    if(species.tier < 2)
        return []

    const chance = species.tier >= 3 ? 0.9 : 0.5
    if(rng() >= chance)
        return []

    const count = rng() < 0.5 ? 1 : 2
    const bites = []
    for(let i = 0; i < count; i++)
    {
        const atMs = Math.round(waitMs * (0.15 + rng() * 0.7))
        const durationMs = Math.round(60 + rng() * Math.min(140, species.windowMs * 0.4))
        bites.push({ atMs, durationMs })
    }

    bites.sort((a, b) => a.atMs - b.atMs)
    return bites
}

// 收杆判定。timingMs 是相对窗口中心的偏差绝对值：
//   |timingMs| <= perfectMs          -> 'perfect'
//   |timingMs| <= windowMs / 2       -> 'success'
//   其余                            -> 'fail'
// 两个边界都取「包含」：正好压在 perfectMs 或半窗宽上都算成功一侧。
export function evaluateReel({ timingMs, windowMs, perfectMs })
{
    const offset = Math.abs(timingMs)
    const halfWindow = windowMs / 2

    if(offset <= perfectMs)
        return 'perfect'
    if(offset <= halfWindow)
        return 'success'
    return 'fail'
}

// 稀有度文案（tier1/tier2/tier3 -> 常见/少见/稀有）。
export function rarityLabel(tier)
{
    if(tier >= 3)
        return '稀有'
    if(tier === 2)
        return '少见'
    return '常见'
}

// 渔获尺寸：在 [minSizeCm, maxSizeCm] 上均匀取值，保留一位小数。
export function sizeForCatch(species, rng)
{
    const raw = lerp(species.minSizeCm, species.maxSizeCm, rng())
    return Math.round(raw * 10) / 10
}
