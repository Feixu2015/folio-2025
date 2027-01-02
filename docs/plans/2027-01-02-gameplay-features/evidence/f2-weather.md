# F2 证据：时间与天气控制（昼夜 + 天气）

- 日期：2027-01-02
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md`
- 改动范围：仅新增 `sources/Game/utilities/timeControlMath.js`、`sources/Game/WeatherControl.js`、`tests/time-control-math.test.mjs` 与本文档；最小扩展 `sources/Game/Cycles/Cycles.js`。
- 路径说明：任务书写 `sources/Game/Cycles.js`，仓库实际文件为 `sources/Game/Cycles/Cycles.js`，已改实际文件。未触碰 Game.js / index.html / Options.js / Ligthing.js / Weather.js / DayCycles.js。

## 1. 交付物

| 文件 | 说明 |
|---|---|
| `sources/Game/utilities/timeControlMath.js`（新，纯 JS 无依赖） | `clamp01` / `computeOffsetStep` / `applySpeedFactor` / `crossedPunctualProgress` / `advanceCycleProgress` + 预设表 `TIME_PRESETS`、`WEATHER_PRESETS`、`PRESETS`、`WEATHER_RANGES` + `sanitizePreset` / `resolveTarget` |
| `sources/Game/Cycles/Cycles.js`（扩展） | 新增 `speedFactor`（默认 1）、`_speedOffset`、`setSpeedFactor()`；`update()` 增加倍速分支与回绕感知事件判定 |
| `sources/Game/WeatherControl.js`（新） | `install(game)` 幂等装配；`setSpeed/jumpToProgress/applyPreset/clearOverrides/getTimeState`；`game.storage` 持久化；`#debug` 自建「🕹️ Weather Control」面板 |
| `tests/time-control-math.test.mjs`（新） | 纯函数 + 循环回绕模拟 + WeatherControl 桩测试 |

验证结果：`npm test` 158/158 通过（基线 67 + 本任务 91）；`npm run build` 成功。

## 2. 预设表（业务语言）

时间预设（目标 progress 对应 DayCycles 关键帧：0.0 白天 / 0.25 黄昏 / 0.35~0.6 夜晚 / 0.8 清晨 / 0.9 白天）：

| id | 名称 | 目标 progress | 过渡秒数 |
|---|---|---|---|
| dawn | 清晨 | 0.8 | 6 |
| noon | 正午 | 0.05 | 6 |
| dusk | 黄昏 | 0.25 | 6 |
| midnight | 午夜 | 0.475 | 6 |

天气预设（属性范围与 `Weather.js` 声明一致：温度 -15~40、湿度 0~1、电场 -1~1、云量 -1~1、风 0~1、雨 0~1、雪 -1~1）：

| id | 名称 | 温度 | 湿度 | 电场 | 云量 | 风 | 雨 | 雪 | 过渡秒数 |
|---|---|---|---|---|---|---|---|---|---|
| clear | 晴朗 | 25 | 0.35 | 0 | 0 | 0.15 | 0 | 0 | 8 |
| cloudy | 多云 | 20 | 0.6 | 0 | 0.7 | 0.4 | 0 | 0 | 8 |
| rain | 降雨 | 15 | 0.9 | 0 | 0.9 | 0.6 | 0.8 | 0 | 10 |
| snow | 降雪 | -8 | 0.8 | 0 | 0.8 | 0.5 | 0 | 0.9 | 10 |
| storm | 雷暴 | 22 | 0.95 | 1 | 1 | 1 | 1 | 0 | 6 |

雷暴 = 强电场 + 强降雨 + 满云量三属性协同（对应 Weather.js 的 electricField / rain / clouds）。`sanitizePreset` 支持 id 或中文名查找，逐项 clamp 到范围内，缺省回落预设表。

## 3. 公式（与任务书约定）

每帧墙钟自然推进 `rawDelta = newAbsoluteProgress - absoluteProgress`：

```
offsetStep（本帧额外进度） = computeOffsetStep(rawDelta, speedFactor) = rawDelta * (speedFactor - 1)
_speedOffset              += offsetStep
effectiveDelta（本帧有效推进）= applySpeedFactor(offsetStep, rawDelta, speedFactor) = rawDelta + offsetStep = rawDelta * speedFactor
virtualAbsolute = absoluteProgress + _speedOffset
progress        = safeMod(virtualAbsolute, 1)        // 回绕安全
```

语义边界：`speedFactor=1` 时 offsetStep 恒为 0、effectiveDelta === rawDelta；`speedFactor=0` 时 effectiveDelta === 0（冻结）；回退（rawDelta<0）同比例放大。切换倍速只改变后续帧累积速率，不产生跳变。

回绕事件：`crossedPunctualProgress(prev, next, p)`——正常命中 `[prev, next)`；回绕（next < prev）命中 `[prev,1)∪[0,next)`。intervalEvents 保持原判定式（`newProgress > start && < end`），大跨度跳转在一帧内穿越整个区间时可能漏触发一次进入事件，属可接受边界（现有事件均不跨 1→0 边界）。

## 4. Cycles.js 改动位置（实际文件 sources/Game/Cycles/Cycles.js）

| 行号 | 内容 |
|---|---|
| 3-4 | 新增 import：`safeMod`（maths.js）、`computeOffsetStep / applySpeedFactor / crossedPunctualProgress`（timeControlMath.js） |
| 30-31 | 构造器新增 `this.speedFactor = 1`、`this._speedOffset = 0` |
| 148-157 | 新增 `setSpeedFactor(factor)`（非有限值/负值回落 1） |
| 166-188 | `update()` 倍速分支：factor===1 走原 `absoluteProgress % 1`（逐像素不变）；否则按上式累计 `_speedOffset` 并 `safeMod` |
| 190-195 | punctual events 判定：factor===1 用原比较式；否则 `crossedPunctualProgress` |

properties 插值、override（lerp strength）逻辑未改动。

## 5. install 后可用 API（供 V0 接线）

装配：`import { install } from './WeatherControl.js'`；`game.weatherControl = install(game)`（幂等，重复调用返回同一实例；V0 在 Game.init 中 dayCycles/weather/storage/debug 就绪后调用一次即可）。

| API | 签名 | 行为 |
|---|---|---|
| setSpeed | `(factor)` → number | 0~8（0=冻结），越界裁剪，非有限值回落 1；写入 `dayCycles.speedFactor` 并持久化 |
| jumpToProgress | `(p)` → boolean | clamp01 后走 `dayCycles.override.start({ progress }, 0)` 瞬时钉住；dayCycles 缺失时退化调整 `_speedOffset` |
| applyPreset | `(kind, id, durationSec?)` → preset \| null | kind='time' 走 `dayCycles.override.start({ progress }, duration)`；kind='weather' 走 `weather.override.start(values, duration)`；未知 id / 子系统缺失返回 null |
| clearOverrides | `(durationSec = 3)` | 时间与天气各自 `override.end()`，恢复自然演进 |
| getTimeState | `()` → object | `{ available, progress, absoluteProgress, duration, secondsOfDay, speedFactor, overrideActive, overrideStrength, overrideProgress, timePreset, weatherPreset }` |

「两者协调避免互相打架」的实现方式：时间与天气分别使用各自子系统的 override（`dayCycles.override` / `weather.override`），互不调用对方的 start/end；天气基础值虽随时间关键帧派生（Weather.js 的 property.binding getter），override 期间被目标值覆盖，因此预设生效期间不会被派生值改写。

降级：dayCycles / weather / storage / debug 任一缺失时，构造不抛错；对应能力返回 null/false 或在本地镜像记录意图。子系统采用动态 getter 读取（不在构造期缓存），运行期移除立即生效。

## 6. 持久化结构

`game.storage`（G1 封装，localStorage 前缀 `folio:`）逻辑键 `weather:preset`，实际 localStorage 键 `folio:weather:preset`；Storage 信封 `{ v, data }` 内 data 为：

```json
{ "speedFactor": 2, "time": { "id": "noon" }, "weather": { "id": "rain" } }
```

`time` / `weather` 为最近一次应用的时间/天气预设（未设置过为 null）。install 时恢复：先恢复 speedFactor，再按各自预设默认过渡时长重放 time/weather override（仅对应子系统存在时）。手动 jumpToProgress 不写入该键（ transient 操作）。

## 7. #debug 面板

`game.debug.active` 且 `panel` 存在时自建文件夹「🕹️ Weather Control」：时间进度滑杆（0~1，change 即 `jumpToProgress`）、时间倍速滑杆（0~8，change 即 `setSpeed`）、时间预设按钮组（清晨/正午/黄昏/午夜）、天气预设按钮组（晴朗/多云/降雨/降雪/雷暴）、「恢复自然」按钮（clearOverrides）；程序化调用 API 后滑杆显示同步。

## 8. 单测覆盖（91 条新增）

纯函数：clamp01 边界；computeOffsetStep（1/2/0/8 倍、回退）；applySpeedFactor（冻结恰好抵消墙钟、offset 缺省重算）；advanceCycleProgress（100 帧冻结、10 帧 2 倍速累计翻倍、factor=1 与原 `% 1` 语义等价、正向/加速/回退回绕检测）；crossedPunctualProgress 正常与回绕区间；预设表完整性（4+5、目标唯一且在 [0,1]、7 属性全部在范围内、storm 三属性同时非零）；sanitizePreset（默认时长、显式时长、负时长回落、上限 3600、中文名解析、未知条目 null、raw.values 逐项覆盖并 clamp）；resolveTarget（标量 smoothstep 端点与越界 clamp、对象逐键插值并保留未定义键）。

WeatherControl 桩测试：install 幂等、setSpeed 裁剪 [0,8] 并转发、持久化落键、applyPreset 路由到正确 override 且互不干扰、未知 id/缺失子系统返回 null、jumpToProgress 钉住并反映到 getTimeState、clearOverrides 释放双系统并清空持久化、restore 重放 speed 与 weather 预设且不触碰时间子系统。

## 9. 已知限制

1. 全局 `timeScale` 与墙钟两套时间口径并存（任务书 R1）：本模块只调速 DayCycles 展示层进度，不改 `Time.scale` 语义。
2. intervalEvents 在单帧大跨度穿越整个区间时可能漏触发一次进入事件（见 §3）；现有 night/deepNight 区间不跨 1→0 边界。
3. override 期间 progress 被钉住，speedFactor 仍在底层累积 `_speedOffset`；调用 `override.end()` 后会回到「墙钟 + 累计偏移」对应的时间点（可能不是切换前的时间），属预期语义。
4. 本模块不含玩家可见设置页 UI（V0 单点集成），也不含 Menu 注册。
