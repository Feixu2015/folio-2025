// F2 时间与天气控制 — 纯函数 + WeatherControl 装配行为
// 任务书：docs/plans/2027-01-02-gameplay-features/task-book.md
//
// Run:  npm test
//       node --test tests/time-control-math.test.mjs

import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
    clamp01,
    computeOffsetStep,
    applySpeedFactor,
    crossedPunctualProgress,
    advanceCycleProgress,
    TIME_PRESETS,
    WEATHER_PRESETS,
    PRESETS,
    WEATHER_RANGES,
    sanitizePreset,
    resolveTarget,
} from '../sources/Game/utilities/timeControlMath.js'

import { WeatherControl, install } from '../sources/Game/WeatherControl.js'

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps

// ── clamp01 ────────────────────────────────────────────────────

test('clamp01 bounds values into [0, 1]', () =>
{
    assert.equal(clamp01(-1), 0)
    assert.equal(clamp01(2), 1)
    assert.equal(clamp01(0.5), 0.5)
    assert.equal(clamp01(0), 0)
    assert.equal(clamp01(1), 1)
})

// ── 倍速公式 ───────────────────────────────────────────────────

test('computeOffsetStep returns the per-frame extra progress', () =>
{
    assert.equal(computeOffsetStep(0.01, 1), 0)      // 原速无额外进度
    assert.equal(computeOffsetStep(0.01, 2), 0.01)   // 2 倍速：每帧多走一份
    assert.equal(computeOffsetStep(0.01, 0), -0.01)  // 冻结：抵消墙钟推进
    assert.equal(computeOffsetStep(0.01, 8), 0.07)
    assert.equal(computeOffsetStep(-0.02, 3), -0.04) // 回退同样按比例放大
})

test('applySpeedFactor = wall-clock delta + offset step', () =>
{
    assert.equal(applySpeedFactor(0.01, 0.01, 2), 0.02)
    assert.equal(applySpeedFactor(0, 0.01, 1), 0.01)
    assert.equal(applySpeedFactor(-0.01, 0.01, 0), 0) // 冻结语义
    // offset 缺省时按当前帧重算，避免传参错误静默丢速
    assert.equal(applySpeedFactor(undefined, 0.01, 4), 0.04)
})

test('freezing (speedFactor 0) exactly cancels wall-clock motion over many frames', () =>
{
    let state = { absoluteProgress: 0.25, offset: 0 }
    for(let i = 0; i < 100; i++)
        state = { absoluteProgress: state.absoluteProgress + 0.01, offset: advanceCycleProgress(state, 0.01, 0).offset }

    const result = advanceCycleProgress({ absoluteProgress: 0.25, offset: state.offset }, 0, 0)
    assert.ok(near(result.progress, 0.25, 1e-9))
    assert.equal(result.effectiveDelta, 0)
})

test('speedFactor 2 doubles virtual progress over a frame sequence', () =>
{
    let state = { absoluteProgress: 0, offset: 0 }
    for(let i = 0; i < 10; i++)
    {
        const next = advanceCycleProgress(state, 0.01, 2)
        state = { absoluteProgress: state.absoluteProgress + 0.01, offset: next.offset }
    }
    // 墙钟 0.1 → 虚拟 0.2
    assert.ok(near(state.absoluteProgress + state.offset, 0.2, 1e-9))
    assert.ok(near(advanceCycleProgress({ ...state }, 0, 2).progress, 0.2, 1e-9))
})

test('speedFactor 1 is semantically identical to the original % 1 path', () =>
{
    const cases = [
        [ 0, 0.01, false ],
        [ 0.999, 0.002, true ],   // 跨越 1→0 循环边界，属于回绕
        [ 12.345, 0.01, false ],
        [ 0.5, 0, false ],
    ]

    for(const [ absolute, delta, expectedWrapped ] of cases)
    {
        const result = advanceCycleProgress({ absoluteProgress: absolute, offset: 0 }, delta, 1)
        assert.ok(near(result.progress, (absolute + delta) % 1, 1e-12))
        assert.equal(result.effectiveDelta, delta)
        assert.equal(result.wrapped, expectedWrapped)
    }
})

test('loop wrap is detected and handled (forward wrap)', () =>
{
    const result = advanceCycleProgress({ absoluteProgress: 0.95, offset: 0 }, 0.08, 1)
    assert.ok(near(result.progress, 0.03, 1e-12))
    assert.equal(result.wrapped, true)
})

test('loop wrap under acceleration wraps later but still lands on the accelerated value', () =>
{
    // 墙钟 0.9 + 0.05 = 0.95；2 倍速 → 虚拟 1.0 → 回绕到 0
    const result = advanceCycleProgress({ absoluteProgress: 0.9, offset: 0 }, 0.05, 2)
    assert.ok(near(result.progress, 0, 1e-12))
    assert.equal(result.wrapped, true)
    assert.equal(result.offset, 0.05)
})

test('rewind (negative delta) reports wrapped when crossing zero backwards', () =>
{
    const result = advanceCycleProgress({ absoluteProgress: 0.02, offset: 0 }, -0.05, 1)
    assert.ok(near(result.progress, 0.97, 1e-12))
    assert.equal(result.wrapped, true)
})

// ── 回绕感知的整点事件 ─────────────────────────────────────────

test('crossedPunctualProgress handles normal and wrapped intervals', () =>
{
    assert.equal(crossedPunctualProgress(0.2, 0.3, 0.25), true)
    assert.equal(crossedPunctualProgress(0.2, 0.3, 0.3), false)
    assert.equal(crossedPunctualProgress(0.2, 0.3, 0.15), false)

    // 回绕：命中 [0.9, 1) ∪ [0, 0.05)
    assert.equal(crossedPunctualProgress(0.9, 0.05, 0.95), true)
    assert.equal(crossedPunctualProgress(0.9, 0.05, 0.01), true)
    assert.equal(crossedPunctualProgress(0.9, 0.05, 0.5), false)
})

// ── 预设表完整性 ──────────────────────────────────────────────

test('preset tables expose the required 4 time and 5 weather presets', () =>
{
    assert.deepEqual(TIME_PRESETS.map(p => p.id), [ 'dawn', 'noon', 'dusk', 'midnight' ])
    assert.deepEqual(WEATHER_PRESETS.map(p => p.id), [ 'clear', 'cloudy', 'rain', 'snow', 'storm' ])
    assert.equal(PRESETS.time, TIME_PRESETS)
    assert.equal(PRESETS.weather, WEATHER_PRESETS)
})

test('time preset targets are distinct and within [0, 1]', () =>
{
    const targets = TIME_PRESETS.map(p => p.target)
    assert.equal(new Set(targets).size, targets.length)
    for(const target of targets)
        assert.ok(target >= 0 && target <= 1)
})

test('every weather preset defines all 7 properties inside their ranges', () =>
{
    for(const preset of WEATHER_PRESETS)
    {
        assert.equal(Object.keys(preset.values).length, Object.keys(WEATHER_RANGES).length)
        for(const key in WEATHER_RANGES)
        {
            const [ min, max ] = WEATHER_RANGES[key]
            assert.ok(preset.values[key] >= min && preset.values[key] <= max, `${preset.id}.${key}`)
        }
        assert.ok(preset.duration > 0)
    }
})

test('storm preset combines electric field, rain and clouds', () =>
{
    const storm = WEATHER_PRESETS.find(p => p.id === 'storm')
    assert.ok(storm.values.electricField > 0)
    assert.ok(storm.values.rain > 0)
    assert.ok(storm.values.clouds > 0)
})

// ── sanitizePreset ────────────────────────────────────────────

test('sanitizePreset canonicalizes time requests and defaults duration', () =>
{
    const preset = sanitizePreset({ kind: 'time', id: 'noon' })
    assert.equal(preset.kind, 'time')
    assert.equal(preset.id, 'noon')
    assert.equal(preset.name, '正午')
    assert.equal(preset.target, 0.05)
    assert.equal(preset.duration, 6)
})

test('sanitizePreset accepts an explicit duration and rejects negative durations', () =>
{
    assert.equal(sanitizePreset({ kind: 'time', id: 'dusk', duration: 0 }).duration, 0)
    assert.equal(sanitizePreset({ kind: 'time', id: 'dusk', duration: -5 }).duration, 6)
    assert.equal(sanitizePreset({ kind: 'time', id: 'dusk', duration: 99999 }).duration, 3600)
})

test('sanitizePreset resolves Chinese names and rejects unknown entries', () =>
{
    assert.equal(sanitizePreset({ kind: 'weather', name: '雷暴' }).id, 'storm')
    assert.equal(sanitizePreset({ kind: 'weather', id: 'nope' }), null)
    assert.equal(sanitizePreset({ kind: 'space', id: 'noon' }), null)
    assert.equal(sanitizePreset(null), null)
})

test('sanitizePreset clamps weather values into declared ranges and keeps all keys', () =>
{
    const preset = sanitizePreset({
        kind: 'weather',
        id: 'rain',
        values: { humidity: 2, temperature: -999, snow: 5 },
    })

    assert.equal(preset.values.humidity, 1)
    assert.equal(preset.values.temperature, -15)
    assert.equal(preset.values.snow, 1)
    // 未提供的属性取预设表目标值
    assert.equal(preset.values.rain, 0.8)
})

// ── resolveTarget ──────────────────────────────────────────────

test('resolveTarget eases scalar time progress toward the preset target', () =>
{
    const preset = { target: 0.8 }
    assert.equal(resolveTarget(0.1, preset, 0), 0.1)
    assert.ok(near(resolveTarget(0.1, preset, 0.5), 0.45)) // smoothstep(0.5) = 0.5
    assert.equal(resolveTarget(0.1, preset, 1), 0.8)
    // t 越界被 clamp
    assert.equal(resolveTarget(0.1, preset, 2), 0.8)
    assert.equal(resolveTarget(0.1, preset, -1), 0.1)
})

test('resolveTarget eases weather objects and preserves untouched keys', () =>
{
    const current = { temperature: 25, humidity: 0.35, wind: 0.15, extra: 42 }
    const preset = { values: { temperature: 15, humidity: 0.9 } }

    const atZero = resolveTarget(current, preset, 0)
    assert.deepEqual(atZero, current)

    const atOne = resolveTarget(current, preset, 1)
    assert.equal(atOne.temperature, 15)
    assert.equal(atOne.humidity, 0.9)
    assert.equal(atOne.wind, 0.15)   // 未被预设定义 → 保留
    assert.equal(atOne.extra, 42)

    const mid = resolveTarget(current, preset, 0.5)
    assert.ok(near(mid.temperature, 20)) // smoothstep(0.5)=0.5
    assert.ok(near(mid.humidity, 0.625))
})

// ── WeatherControl 装配与 API（用最小桩替代浏览器子系统）──────

function makeFakeCycle()
{
    return {
        progress: 0.1,
        absoluteProgress: 0.1,
        duration: 240,
        speedFactor: 1,
        _speedOffset: 0,
        override: {
            strength: 0,
            progress: null,
            start(values = {}, duration = 5)
            {
                if(typeof values.progress !== 'undefined')
                    this.progress = values.progress
                this.strength = duration === 0 ? 1 : this.strength
                this.lastValues = values
                this.lastDuration = duration
            },
            end(duration = 5)
            {
                this.strength = 0
                this.endDuration = duration
            },
        },
        setSpeedFactor(factor)
        {
            this.speedFactor = factor
            return factor
        },
    }
}

function makeFakeWeather()
{
    return {
        overrideCalls: [],
        override: {
            strength: 0,
            start(values = {}, duration = 5)
            {
                this.lastValues = values
                this.lastDuration = duration
                this.strength = duration === 0 ? 1 : this.strength
            },
            end(duration = 5)
            {
                this.strength = 0
                this.endDuration = duration
            },
        },
    }
}

function makeFakeGame()
{
    const backend = new Map()
    const cycle = makeFakeCycle()
    const weather = makeFakeWeather()

    const game = {
        dayCycles: cycle,
        weather,
        debug: { active: false, panel: null },
        storage: {
            get: key => backend.has(key) ? backend.get(key) : null,
            set: (key, value) => backend.set(key, JSON.parse(JSON.stringify(value))),
        },
    }

    return { game, cycle, weather, backend }
}

test('install is idempotent and stores the instance on the game', () =>
{
    const { game } = makeFakeGame()
    const first = install(game)
    const second = WeatherControl.install(game)
    assert.equal(first, second)
    assert.equal(game.weatherControl, first)
})

test('setSpeed clamps into [0, 8] and forwards to dayCycles', () =>
{
    const { game, cycle } = makeFakeGame()
    const control = install(game)

    assert.equal(control.setSpeed(3), 3)
    assert.equal(cycle.speedFactor, 3)
    assert.equal(control.setSpeed(-5), 0)
    assert.equal(control.setSpeed(99), 8)
    assert.equal(control.setSpeed(NaN), 1)
})

test('setSpeed persists through game.storage under the weather:preset key', () =>
    {
    const { game, backend } = makeFakeGame()
    const control = install(game)
    control.setSpeed(4)

    const raw = backend.get('weather:preset')
    assert.equal(raw.speedFactor, 4)
})

test('applyPreset routes time presets to dayCycles.override and weather presets to weather.override', () =>
{
    const { game, cycle, weather } = makeFakeGame()
    const control = install(game)

    const timePreset = control.applyPreset('time', 'dusk')
    assert.equal(timePreset.id, 'dusk')
    assert.deepEqual(cycle.override.lastValues, { progress: 0.25 })
    assert.equal(cycle.override.lastDuration, 6)

    const weatherPreset = control.applyPreset('weather', 'storm', 2)
    assert.equal(weatherPreset.id, 'storm')
    assert.equal(weather.override.lastValues.electricField, 1)
    assert.equal(weather.override.lastValues.rain, 1)
    assert.equal(weather.override.lastDuration, 2)

    // 两个子系统各自持有 override，互不触发对方的 start/end
    assert.equal(weather.override.lastDuration, 2)
    assert.equal(cycle.override.lastDuration, 6)
})

test('applyPreset returns null for unknown ids or missing subsystems', () =>
{
    const { game } = makeFakeGame()
    const control = install(game)

    assert.equal(control.applyPreset('time', 'nope'), null)

    delete game.dayCycles
    const orphan = install(game)
    assert.equal(orphan.applyPreset('time', 'noon'), null)
})

test('jumpToProgress pins progress through dayCycles.override and reports state', () =>
{
    const { game, cycle } = makeFakeGame()
    const control = install(game)

    assert.equal(control.jumpToProgress(0.475), true)
    assert.deepEqual(cycle.override.lastValues, { progress: 0.475 })
    assert.equal(cycle.override.strength, 1)

    const state = control.getTimeState()
    assert.equal(state.available, true)
    assert.equal(state.duration, 240)
    assert.equal(state.speedFactor, 1)
    assert.equal(state.overrideActive, true)
    assert.equal(state.overrideProgress, 0.475)
})

test('clearOverrides releases both subsystems and clears stored presets', () =>
{
    const { game, cycle, weather, backend } = makeFakeGame()
    const control = install(game)

    control.applyPreset('time', 'midnight')
    control.applyPreset('weather', 'snow')
    control.clearOverrides(0)

    assert.equal(cycle.override.strength, 0)
    assert.equal(weather.override.strength, 0)
    assert.equal(control.getTimeState().timePreset, null)
    assert.equal(control.getTimeState().weatherPreset, null)
    assert.equal(backend.get('weather:preset').time, null)
})

test('restore re-applies persisted speed and presets on install', () =>
{
    const first = makeFakeGame()
    const control = install(first.game)
    control.setSpeed(5)
    control.applyPreset('weather', 'rain')

    // 模拟下一次会话：相同 storage 后端，全新游戏对象与子系统
    const second = makeFakeGame()
    for(const [ key, value ] of first.backend)
        second.backend.set(key, value)

    const restored = install(second.game)
    assert.equal(restored.getTimeState().speedFactor, 5)
    // 恢复天气预设不应触碰时间子系统
    assert.equal(second.cycle.override.lastValues?.progress ?? null, null)
    assert.equal(second.weather.override.lastValues.rain, 0.8)
    assert.equal(restored.getTimeState().weatherPreset.id, 'rain')
})
