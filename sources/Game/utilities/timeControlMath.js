// F2 时间与天气控制 — 纯函数与预设表
// 任务书：docs/plans/2027-01-02-gameplay-features/task-book.md
//
// 本文件必须是纯 JS（无 DOM / WebGL / gsap 依赖），node --test 可直接导入。
// 运行期由 Game/WeatherControl.js 调用；Cycles.js 只用到其中的进度推进公式。
//
// ── 时间倍速语义（与任务书约定一致）─────────────────────────────
//   每帧墙钟自然推进 rawDelta = newAbsoluteProgress - absoluteProgress
//   offset 步长（本帧额外进度）= computeOffsetStep(rawDelta, speedFactor)
//                            = rawDelta * (speedFactor - 1)
//   累计偏移 _speedOffset += offset 步长
//   实际进度推进 effectiveDelta = applySpeedFactor(offset, rawDelta, speedFactor)
//                              = rawDelta + offset = rawDelta * speedFactor
//   虚拟绝对进度 virtualAbsolute = absoluteProgress + _speedOffset
//   progress = safeMod(virtualAbsolute, 1)
//   speedFactor = 1 时 offset 步长恒为 0、effectiveDelta === rawDelta，
//   因此语义上与原实现等价（Cycles.update 对 factor===1 走原路径保证逐像素不变）。
//   speedFactor = 0 时 effectiveDelta === 0，时间冻结。

/**
 * 把数值限制到 [0, 1]。非有限值（NaN/Infinity）按 NaN 处理返回 NaN，
 * 调用方需自行兜底（sanitizePreset / resolveTarget 已做 finite 检查）。
 */
export function clamp01(value)
{
    return Math.min(1, Math.max(0, value))
}

/** 本帧的额外进度步长：rawDelta * (speedFactor - 1)。 */
export function computeOffsetStep(rawDelta, speedFactor)
{
    const raw = Number.isFinite(rawDelta) ? rawDelta : 0
    const factor = Number.isFinite(speedFactor) ? speedFactor : 1
    return raw * (factor - 1)
}

/**
 * 应用倍速得到本帧有效推进量：rawDelta + offset（offset 为本帧 offset 步长）。
 * offset 缺省/非有限时按 computeOffsetStep 现算，保证传参错误不会静默丢速。
 */
export function applySpeedFactor(offset, rawDelta, speedFactor)
{
    const raw = Number.isFinite(rawDelta) ? rawDelta : 0
    const factor = Number.isFinite(speedFactor) ? speedFactor : 1
    const step = Number.isFinite(offset) ? offset : computeOffsetStep(raw, factor)
    return raw + step
}

/**
 * 回绕感知的整点事件穿越判定。
 * 正常前进：prev <= next，命中区间 [prev, next)。
 * 发生回绕（next < prev）：命中区间为 [prev, 1) ∪ [0, next)。
 */
export function crossedPunctualProgress(previousProgress, nextProgress, eventProgress)
{
    if(previousProgress <= nextProgress)
        return eventProgress >= previousProgress && eventProgress < nextProgress

    return eventProgress >= previousProgress || eventProgress < nextProgress
}

function safeMod(n, m)
{
    return ((n % m) + m) % m
}

/**
 * 单帧推进模拟（供 Cycles.update 与单测共用同一套回绕语义）。
 *
 * @param {{absoluteProgress:number, offset:number}} state 当前状态
 * @param {number} rawDelta 本帧墙钟自然推进量
 * @param {number} speedFactor 倍速（0=冻结，1=原速）
 * @returns {{progress:number, offset:number, effectiveDelta:number, wrapped:boolean}}
 */
export function advanceCycleProgress(state, rawDelta, speedFactor)
{
    const raw = Number.isFinite(rawDelta) ? rawDelta : 0
    const factor = Number.isFinite(speedFactor) ? speedFactor : 1
    const previousOffset = Number.isFinite(state.offset) ? state.offset : 0

    // 上一帧虚拟进度（用于回绕检测）
    const previousProgress = safeMod((state.absoluteProgress ?? 0) + previousOffset, 1)

    const step = computeOffsetStep(raw, factor)
    const offset = previousOffset + step
    const effectiveDelta = applySpeedFactor(step, raw, factor)

    const wallAbsolute = (state.absoluteProgress ?? 0) + raw
    const progress = safeMod(wallAbsolute + offset, 1)

    const wrapped = effectiveDelta > 0 ? progress < previousProgress
        : effectiveDelta < 0 ? progress > previousProgress
        : false

    return { progress, offset, effectiveDelta, wrapped }
}

// ── 预设表 ────────────────────────────────────────────────────
// 时间预设目标 progress 对应 DayCycles 关键帧（duration = 240s）：
//   0.0 白天 → 0.25 黄昏 → 0.35~0.6 夜晚 → 0.8 清晨 → 0.9 白天
export const TIME_PRESETS = [
    { id: 'dawn',     name: '清晨', target: 0.8,   duration: 6 },
    { id: 'noon',     name: '正午', target: 0.05,  duration: 6 },
    { id: 'dusk',     name: '黄昏', target: 0.25,  duration: 6 },
    { id: 'midnight', name: '午夜', target: 0.475, duration: 6 },
]

// 天气属性取值范围（与 Weather.js addProperty 声明一致）
export const WEATHER_RANGES = {
    temperature:   [ -15, 40 ],
    humidity:      [ 0, 1 ],
    electricField: [ -1, 1 ],
    clouds:        [ -1, 1 ],
    wind:          [ 0, 1 ],
    rain:          [ 0, 1 ],
    snow:          [ -1, 1 ],
}

export const WEATHER_PRESETS = [
    { id: 'clear',  name: '晴朗', duration: 8, values: { temperature: 25,  humidity: 0.35, electricField: 0,  clouds: 0,   wind: 0.15, rain: 0,   snow: 0   } },
    { id: 'cloudy', name: '多云', duration: 8, values: { temperature: 20,  humidity: 0.6,  electricField: 0,  clouds: 0.7, wind: 0.4,  rain: 0,   snow: 0   } },
    { id: 'rain',   name: '降雨', duration: 10, values: { temperature: 15, humidity: 0.9,  electricField: 0,  clouds: 0.9, wind: 0.6,  rain: 0.8, snow: 0   } },
    { id: 'snow',   name: '降雪', duration: 10, values: { temperature: -8, humidity: 0.8,  electricField: 0,  clouds: 0.8, wind: 0.5,  rain: 0,   snow: 0.9 } },
    // 雷暴 = 强电场 + 强降雨 + 满云层（Weather.js: electricField/rain/clouds 三属性协同）
    { id: 'storm',  name: '雷暴', duration: 6, values: { temperature: 22,  humidity: 0.95, electricField: 1,  clouds: 1,   wind: 1,    rain: 1,   snow: 0   } },
]

export const PRESETS = {
    time: TIME_PRESETS,
    weather: WEATHER_PRESETS,
}

const DEFAULT_DURATIONS = { time: 6, weather: 8 }

function clampDuration(value, fallback)
{
    const duration = Number(value)
    if(!Number.isFinite(duration) || duration < 0)
        return fallback
    return Math.min(duration, 3600)
}

/**
 * 校验并规范化预设请求。
 * @param {{kind?:string, id?:string, name?:string, duration?:number}} raw
 * @returns {object|null} 规范化预设；未知 kind/id 返回 null。
 *
 * 输出形态：
 *   时间 { kind:'time', id, name, target, duration }
 *   天气 { kind:'weather', id, name, duration, values:{...各属性 clamping 到 WEATHER_RANGES} }
 */
export function sanitizePreset(raw)
{
    if(!raw || typeof raw !== 'object')
        return null

    const kind = raw.kind
    if(kind !== 'time' && kind !== 'weather')
        return null

    const table = PRESETS[kind]
    const key = raw.id ?? raw.name
    const preset = table.find(entry => entry.id === key || entry.name === key)
    if(!preset)
        return null

    if(kind === 'time')
    {
        return {
            kind,
            id: preset.id,
            name: preset.name,
            target: clamp01(Number(preset.target)),
            duration: clampDuration(raw.duration ?? preset.duration, DEFAULT_DURATIONS.time),
        }
    }

    const values = {}
    const rawValues = raw.values && typeof raw.values === 'object' ? raw.values : {}
    for(const property in WEATHER_RANGES)
    {
        const [ min, max ] = WEATHER_RANGES[property]
        // raw.values 可逐项覆盖预设目标；缺省项回落到预设表
        const hasRaw = Number.isFinite(Number(rawValues[property]))
        const input = hasRaw ? Number(rawValues[property]) : preset.values[property]
        const value = Number.isFinite(input) ? input : 0
        values[property] = Math.min(max, Math.max(min, value))
    }

    return {
        kind,
        id: preset.id,
        name: preset.name,
        duration: clampDuration(raw.duration ?? preset.duration, DEFAULT_DURATIONS.weather),
        values,
    }
}

/**
 * 缓动插值：把 current 以 smoothstep(t) 的缓和度推向 preset 目标。
 * - 标量 preset（时间，含 target）与标量 current：返回插值后的数字。
 * - 对象 preset（天气，含 values）与对象 current：仅插值 preset 定义的键，其余保留。
 * t 会被 clamp01；t=0 返回 current，t=1 返回目标值。
 */
export function resolveTarget(current, preset, t)
{
    if(!preset)
        return current

    const x = clamp01(Number.isFinite(t) ? t : 0)
    const eased = x * x * (3 - 2 * x) // smoothstep

    if(typeof preset.target === 'number')
    {
        const from = Number.isFinite(current) ? current : preset.target
        return from + (clamp01(preset.target) - from) * eased
    }

    if(preset.values && typeof preset.values === 'object')
    {
        const result = { ...current }
        for(const key in preset.values)
        {
            const to = preset.values[key]
            const from = Number(current?.[key])
            result[key] = (Number.isFinite(from) ? from : to) + (to - (Number.isFinite(from) ? from : to)) * eased
        }
        return result
    }

    return current
}
