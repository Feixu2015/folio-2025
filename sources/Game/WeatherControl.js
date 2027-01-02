// F2 时间与天气控制管理器
// 任务书：docs/plans/2027-01-02-gameplay-features/task-book.md
//
// 职责边界（V0 约定）：本模块只交付「管理器 + install(game) API」，
// 不直接修改 Game.js / index.html / Options.js / Weather.js / DayCycles.js。
// 玩家可见 UI（设置页行）由 V0 单点集成；#debug 面板在本模块被装配时自建。
//
// 子系统协作：
//   时间 → dayCycles.override.start({ progress }, durationSec)（Cycles.override.progress）
//   天气 → weather.override.start(values, durationSec)          （Weather.override，按属性名覆盖）
//   两者各自持有独立 override 状态，互不调用对方的 start/end，因此不会互相打架；
//   天气基础值（温度/电场等）随时间关键帧变化，但 override 期间会被目标值覆盖（Weather.js 的 property.binding getter）。
//
// 持久化：game.storage，逻辑键 `weather:preset`（Storage 前缀 folio: → localStorage 实际键 folio:weather:preset）
//   结构（ Storage 信封 { v, data } 之内的 data 部分 ）：
//   {
//     "speedFactor": 2,              // 最近一次倍速，默认 1
//     "time":     { "id": "noon" },  // 最近一次时间预设；未设置过为 null
//     "weather":  { "id": "rain" }   // 最近一次天气预设；未设置过为 null
//   }

import {
    TIME_PRESETS,
    WEATHER_PRESETS,
    sanitizePreset,
} from './utilities/timeControlMath.js'

const STORAGE_KEY = 'weather:preset'
const SPEED_MIN = 0
const SPEED_MAX = 8

function safeMod(n, m)
{
    return ((n % m) + m) % m
}

export class WeatherControl
{
    /**
     * @param {Game} game 已初始化的 Game 实例（dayCycles / weather / storage / debug 可能缺失，需优雅降级）
     */
    constructor(game)
    {
        this.game = game

        // storage / debug 允许缺失（构造期缓存）
        this.storage = game.storage ?? null
        this.debug = game.debug ?? null

        // 程序化回写调试滑杆期间忽略 tweakpane change（见 _syncDebug）
        this._suppressDebugChange = false

        // 子系统动态读取：运行期被移除时优雅降级为「不可用」
        // （不在构造期缓存，保证 install 后 game.dayCycles 变化也能感知）

        // 本地镜像（子系统缺失时仍能记录意图）
        this.speedFactor = 1
        this.timePreset = null   // { id, name }
        this.weatherPreset = null

        // 恢复上次持久化状态（失败静默降级为默认）
        this._restore()

        // #debug 面板
        this._createDebugPanel()
    }

    // ── 子系统动态访问（缺失时返回 null，方法内各自降级）──────
    get dayCycles()
    {
        return this.game?.dayCycles ?? null
    }

    get weather()
    {
        return this.game?.weather ?? null
    }

    // ── 幂等装配入口（V0 接线用）─────────────────────────────────
    static install(game)
    {
        if(game.weatherControl)
            return game.weatherControl

        const control = new WeatherControl(game)
        game.weatherControl = control
        return control
    }

    // ── 时间倍速 ────────────────────────────────────────────────
    /**
     * 设置全局时间倍速（仅作用于 DayCycles 展示层进度，不改 Time.scale）。
     * @param {number} factor 0~8；0=冻结，1=原速，>1 加速。越界裁剪到范围内，非有限值回落 1。
     * @returns {number} 实际生效的倍速
     */
    setSpeed(factor)
    {
        const value = Number(factor)
        let resolved = Number.isFinite(value) ? value : 1
        resolved = Math.min(SPEED_MAX, Math.max(SPEED_MIN, resolved))

        this.speedFactor = resolved
        if(this.dayCycles && typeof this.dayCycles.setSpeedFactor === 'function')
            this.dayCycles.setSpeedFactor(resolved)

        this._save()
        this._syncDebug()
        return resolved
    }

    // ── 时间跳转 ────────────────────────────────────────────────
    /**
     * 跳转到指定昼夜进度（0~1，0=循环起点）。
     * 优先走 dayCycles.override.start({ progress }, 0)（瞬时钉住）；
     * dayCycles 缺失时退化为直接调整其内部 _speedOffset（若字段可用）。
     * @returns {boolean} 是否生效
     */
    jumpToProgress(p)
    {
        const target = Number(p)
        if(!Number.isFinite(target))
            return false

        const clamped = Math.min(1, Math.max(0, target))

        if(!this.dayCycles)
            return false

        if(this.dayCycles.override && typeof this.dayCycles.override.start === 'function')
        {
            // duration=0 → Cycles.override.start 内 strength 直接置 1
            this.dayCycles.override.start({ progress: clamped }, 0)
        }
        else if(typeof this.dayCycles._speedOffset === 'number')
        {
            // 退化路径：把累计偏移对齐到目标进度（回绕安全）
            const currentVirtual = safeMod(this.dayCycles.absoluteProgress + this.dayCycles._speedOffset, 1)
            this.dayCycles._speedOffset += clamped - currentVirtual
        }
        else
        {
            return false
        }

        this._syncDebug()
        return true
    }

    // ── 预设应用 ────────────────────────────────────────────────
    /**
     * 应用时间或天气预设。
     * @param {'time'|'weather'} kind
     * @param {string} id 预设 id（dawn/noon/dusk/midnight；clear/cloudy/rain/snow/storm），也接受中文名
     * @param {number} [durationSec] 过渡秒数；缺省用预设表默认值
     * @returns {object|null} 规范化预设；未知 id 或子系统缺失返回 null
     */
    applyPreset(kind, id, durationSec)
    {
        const preset = sanitizePreset({ kind, id, duration: durationSec })
        if(!preset)
            return null

        if(kind === 'time')
        {
            if(!this.dayCycles || typeof this.dayCycles.override?.start !== 'function')
                return null

            // 时间与天气使用各自子系统的 override，互不触发对方的 end/start
            this.dayCycles.override.start({ progress: preset.target }, preset.duration)
            this.timePreset = { id: preset.id, name: preset.name }
        }
        else
        {
            if(!this.weather || typeof this.weather.override?.start !== 'function')
                return null

            this.weather.override.start(preset.values, preset.duration)
            this.weatherPreset = { id: preset.id, name: preset.name }
        }

        this._save()
        this._syncDebug()
        return preset
    }

    /** 解除当前覆盖：时间与天气各自 override.end()，恢复自然演进。 */
    clearOverrides(durationSec = 3)
    {
        if(this.dayCycles?.override?.end)
            this.dayCycles.override.end(durationSec)
        if(this.weather?.override?.end)
            this.weather.override.end(durationSec)

        this.timePreset = null
        this.weatherPreset = null
        this._save()
    }

    // ── 状态读取（供 HUD / V0 使用）──────────────────────────────
    getTimeState()
    {
        const state = {
            available: !!this.dayCycles,
            progress: null,
            absoluteProgress: null,
            duration: this.dayCycles?.duration ?? null,
            secondsOfDay: null,
            speedFactor: this.dayCycles?.speedFactor ?? this.speedFactor,
            overrideActive: false,
            overrideStrength: this.dayCycles?.override?.strength ?? 0,
            overrideProgress: this.dayCycles?.override?.progress ?? null,
            timePreset: this.timePreset,
            weatherPreset: this.weatherPreset,
        }

        if(this.dayCycles)
        {
            state.progress = this.dayCycles.progress
            state.absoluteProgress = this.dayCycles.absoluteProgress
            if(state.duration)
                state.secondsOfDay = safeMod(this.dayCycles.progress, 1) * state.duration
            state.overrideActive = (state.overrideStrength > 0 && state.overrideProgress !== null)
        }

        return state
    }

    // ── 持久化 ──────────────────────────────────────────────────
    _save()
    {
        if(!this.storage || typeof this.storage.set !== 'function')
            return

        this.storage.set(STORAGE_KEY, {
            speedFactor: this.speedFactor,
            time: this.timePreset,
            weather: this.weatherPreset,
        })
    }

    _restore()
    {
        if(!this.storage || typeof this.storage.get !== 'function')
            return

        const data = this.storage.get(STORAGE_KEY)
        if(!data || typeof data !== 'object')
            return

        if(Number.isFinite(Number(data.speedFactor)))
            this.setSpeed(Number(data.speedFactor))

        // 恢复最近一次预设（仅在对应子系统存在时）
        if(data.time && typeof data.time.id === 'string')
        {
            const preset = sanitizePreset({ kind: 'time', id: data.time.id })
            if(preset && this.dayCycles?.override?.start)
            {
                this.dayCycles.override.start({ progress: preset.target }, preset.duration)
                this.timePreset = { id: preset.id, name: preset.name }
            }
        }

        if(data.weather && typeof data.weather.id === 'string')
        {
            const preset = sanitizePreset({ kind: 'weather', id: data.weather.id })
            if(preset && this.weather?.override?.start)
            {
                this.weather.override.start(preset.values, preset.duration)
                this.weatherPreset = { id: preset.id, name: preset.name }
            }
        }
    }

    // ── #debug 面板 ─────────────────────────────────────────────
    _createDebugPanel()
    {
        if(!this.debug || !this.debug.active || !this.debug.panel)
            return

        const panel = this.debug.panel.addFolder({
            title: '🕹️ Weather Control',
            expanded: false,
        })

        // 时间滑杆（0~1，拖动即跳转）
        this._debugTime = { value: this.getTimeState().progress ?? 0 }
        this._debugTimeBinding = panel.addBinding(this._debugTime, 'value', {
            label: '时间进度',
            min: 0,
            max: 1,
            step: 0.001,
        })
        this._debugTimeBinding.on('change', event =>
        {
            // _syncDebug() 回写滑杆时 refresh() 会派发 change，需忽略，
            // 否则会用「当前进度」覆盖刚应用的预设目标（BVC D14）
            if(this._suppressDebugChange)
                return

            this.jumpToProgress(event.value)
        })

        // 倍速滑杆（0=冻结，8=8 倍速）
        this._debugSpeed = { value: this.speedFactor }
        this._debugSpeedBinding = panel.addBinding(this._debugSpeed, 'value', {
            label: '时间倍速',
            min: SPEED_MIN,
            max: SPEED_MAX,
            step: 0.1,
        })
        this._debugSpeedBinding.on('change', event => this.setSpeed(event.value))

        // 预设按钮
        const timeButtons = {}
        for(const preset of TIME_PRESETS)
            timeButtons[preset.name] = () => this.applyPreset('time', preset.id)

        const weatherButtons = {}
        for(const preset of WEATHER_PRESETS)
            weatherButtons[preset.name] = () => this.applyPreset('weather', preset.id)

        this.debug.addButtons(panel, timeButtons, '时间预设')
        this.debug.addButtons(panel, weatherButtons, '天气预设')

        // 解除覆盖（恢复自然演进）
        this.debug.addButtons(panel, {
            '恢复自然': () => this.clearOverrides(),
        }, '')

        this._syncDebug()
    }

    /** 程序化调用 API 后同步调试滑杆显示。 */
    _syncDebug()
    {
        // 回写目标对象会经 refresh() 反映进 tweakpane 内部 Value；若旧值不同，
        // tweakpane 会同步派发 change。这里整体抑制，避免预设目标被回写覆盖。
        this._suppressDebugChange = true

        try
        {
            if(this._debugTimeBinding && this._debugTime)
            {
                const state = this.getTimeState()
                if(state.progress !== null)
                    this._debugTime.value = state.progress
                this._debugTimeBinding.refresh?.()
            }

            if(this._debugSpeedBinding && this._debugSpeed)
            {
                this._debugSpeed.value = this.getTimeState().speedFactor
                this._debugSpeedBinding.refresh?.()
            }
        }
        finally
        {
            this._suppressDebugChange = false
        }
    }
}

/**
 * 幂等装配：重复调用返回同一个实例。
 * @param {Game} game
 * @returns {WeatherControl}
 */
export function install(game)
{
    return WeatherControl.install(game)
}

export default WeatherControl
