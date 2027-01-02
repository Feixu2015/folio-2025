# F5 儿童模式（防沉迷）证据

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md`（D3 口径：会话满 10 分钟锁定并终止活动 → 冷却 5 分钟可再玩；总开关在设置页，默认开启）
- 范围：计时状态机 + 游戏编排器 + 单测 + 本文件。**不含任何玩家可见 UI**（遮罩、设置页行由 V0 单点集成）。

## 1. 交付文件

| 文件 | 动作 |
|---|---|
| `sources/Game/utilities/playtimeLimit.js` | 新增：纯函数计时状态机 + 持久化（无 DOM/WebGL 依赖，可在 node 直接 import） |
| `sources/Game/KidMode.js` | 新增：`install(game)` 编排器（ticker 计时、输入门禁、载具锁、存储读写、debug 面板、可选 DOM 遮罩构建器） |
| `tests/playtime-limit.test.mjs` | 新增：26 条用例 |
| `docs/plans/2027-01-02-gameplay-features/evidence/f5-kidmode.md` | 本文件 |

未改动 `Game.js / index.html / Inputs/* / Player.js / Overlay.js / Notifications.js`（V0 接线留给集成方）。未新增第三方依赖，未执行 git 提交。

## 2. 状态机

配置：`{ limitMs: 600000, coolMs: 300000, enabled: true }`；核心 API 为 `createSessionClock(nowMs)`、`advance(clock, dtMs, nowMs)`（返回 `'none' | 'locked' | 'cooldownDone'`）、`remainingMs(clock, nowMs)`、`cooldownRemainingMs(clock, nowMs)`、`pause/resume`、`reset()`、`serialize/parse`。

```mermaid
stateDiagram-v2
    [*] --> IDLE: createSessionClock(now)
    IDLE --> RUNNING: advance() 首帧即开始累计
    RUNNING --> RUNNING: accumulatedMs < limitMs
    RUNNING --> LOCKED: accumulatedMs >= limitMs<br/>事件 locked（lockUntil = now + coolMs）
    LOCKED --> LOCKED: now < lockUntil（冷却中，输入仍被禁）
    LOCKED --> COOLDOWN: now >= lockUntil<br/>事件 cooldownDone
    COOLDOWN --> RUNNING: 下一帧开启新会话<br/>（accumulated 归零重新累计）
    RUNNING --> IDLE: reset() / KidMode.resetSession()
    LOCKED --> RUNNING: setEnabled(false) 立即解锁
```

计时口径：只用 `game.ticker.delta`（未缩放真实帧时长，秒）×1000。**不用 `deltaScaled`**——它乘了 `Time.scale`（子弹时间最低 0.5），会把孩子的预算“变长”，与防沉迷意图相反。墙钟字段（`sessionStartMs` / `lockUntilMs`）一律用 `Date.now()`（epoch ms），刷新页面后可继续，不依赖每次启动归零的 `ticker.elapsed`。

暂停策略：默认只有 LOCKED/COOLDOWN 期间不计回合时长（此时本就不在玩）；页面隐藏时 rAF 停摆，计时天然不走。`pause()/resume()` 与 `pauseOnPageHidden` 选项保留给更严的策略（菜单打开时也暂停），默认关闭。

## 3. 锁定时的行为清单

锁定动作只做两件事，均利用既有引擎语义，不改引擎文件：

1. **输入门禁**：进入前快照 `inputs.filters` → `clear()` → `add('locked')`。`Inputs.checkCategory()`（`sources/Game/Inputs/Inputs.js:183-202`）在 filters 非空时只放行 categories 命中过滤集的动作。当前所有驾驶/交互动作的 categories（`Player.js:221-238`：forward/backward/left/right/boost/brake/suspensions*/respawn/interact/honk 等）都不含 `'locked'`，全部被屏蔽；菜单类（close/pause/map/mute/next/prev，categories 为 menu/modal/racing/cinematic/wandering）同样被屏蔽。单测用生产 categories 固定数组 + 逐字复制的判定表验证（见第 6 节）。
2. **载具移动锁**：`player.state = STATE_LOCKED`（=2）。`Player.updatePrePhysics()`（`Player.js:529-530`）在非 DEFAULT 状态直接归零加速/转向/增压/制动并 return——**只锁移动**，渲染、相机、音频不受影响，车辆自然减速停下。

被禁的操作：车辆移动与全部键盘/手柄/触屏驾驶输入、悬挂/重生/互动/鸣笛/视角切换/缩放、菜单与弹窗的快捷键（Esc/Start/M/L 等）。

不被输入门禁保护、需要 V0 遮罩拦截的操作：**DOM 点击**（如 `.js-menu-trigger` 打开菜单、菜单项点击）不走 filters，必须由全屏遮罩拦截指针事件（遮罩需 `position:fixed; inset:0; pointer-events:auto`）。这是“无统一暂停 API”下唯一可靠的兜底，已列入 V0 接线要求。

每帧强制重申（`enforceLock()`）：区域/菜单结束时恢复自己的 filters（`CircuitArea.js:1372-1373,1552-1553`、`LabArea.js:1294-1295,1353-1354`、`ProjectsArea.js:1314-1315,1378-1379`、`Menu.js:233-234`、`ClosingManager.js:92-105`）或解锁 player 时，KidMode 会在同一帧把 filters 改回 `{ 'locked' }`、把 player 改回 LOCKED，直到冷却结束才真正放行。单测覆盖“冷却中途被外部还原”的场景。

赛事/小游戏处置的选择（记录在案）：**不自动调用 `game.reset()` 或各 Area 的内部方法**。理由：① `game.reset()` 内部走 `player.respawn()`，其回调会把 `state` 设回 DEFAULT（`Player.js:485`），与锁定态打架，还附带 2s/4s 遮罩动画；② F1~F4 子任务并行开发 World/Areas，跨模块调用会耦合尚未定稿的代码。当前效果：输入被断 + 车辆锁死，活动自身状态机继续运行直至自然结束（如赛道计时结束自行收尾），孩子无法继续操作。需要“立即终止”的强效果时，由 V0 在 `onLock` 中调用既有公共方法（见第 5 节建议代码）。

解锁（`cooldownDone` 或 `setEnabled(false)`）：filters 恢复为进入前快照（例如原样恢复 `['racing']`/`['menu']`），`player.state` 恢复为 DEFAULT。若锁定期间有菜单/弹窗开着，保持原状（遮罩撤掉后玩家可自行关闭），属于自洽恢复。

## 4. 持久化结构

存储走 G1 地基：`game.storage`（`folio:` 前缀、信封 `{ v, data }`）。键位：

| key | 类型 | 说明 |
|---|---|---|
| `kidmode:enabled` | boolean | 总开关，默认开（未写过时按默认，不主动落盘） |
| `kidmode:limitMs` | number | 会话限额毫秒，默认 600000，校验 > 0 |
| `kidmode:coolMs` | number | 冷却毫秒，默认 300000，校验 ≥ 0 |
| `kidmode:session` | object | 会话时钟（下方形状） |

会话形状（任务书约定，固定 5 个字段）：

```json
{ "v": 1, "sessionStartMs": 1767305600000, "accumulatedMs": 523400, "lockUntilMs": null, "lockedFlag": false }
```

- `sessionStartMs`：本会话墙钟起点（epoch ms），用于展示与续期；
- `accumulatedMs`：已进行（未暂停、未锁定）时长，跨过 limitMs 即锁；
- `lockUntilMs`：冷却结束的墙钟时刻（LOCKED 期间非空）；
- `lockedFlag`：是否已触发过锁定（跨刷新保持，过期冷却据此还原）。

`state` 不落盘，解析时推导：`lockedFlag && lockUntil > now` → LOCKED；`lockedFlag` 且已过期 → COOLDOWN；否则 `accumulatedMs > 0` → RUNNING；否则 IDLE。`paused` 为纯运行时字段，不持久化。

容错：`parse()` 接受对象/JSON 字符串/Storage 信封；字段缺失或类型错误逐字段降级（负数累计归零、非法时间戳归空、字符串 JSON 返回 null）；整包不可识别时返回 null，由 KidMode 视为全新会话。损坏数据不会让游戏崩，最坏结果是计时从零开始。

写入时机：状态迁移（locked/cooldownDone/unlock/reset）、配置变更、每秒一次心跳（防止刷新页面“退回”已玩时长）、`beforeunload`。**反作弊局限（如实声明）**：以上全部是本地 localStorage，可被开发者工具清空/改写（清 `folio:kidmode:*` 即可重置会话与开关），模块未做签名或服务端校验；本功能定位为**家长引导**，不是安全边界。已做的缓解：会话跨刷新续算（不是每次刷新清零）、锁定态跨刷新保持（锁定后立刻关页面也要吃完冷却）、每秒落盘。

## 5. install API（供 V0 做遮罩 UI 与设置开关）

```js
import { KidMode } from './KidMode.js'

// Game.init：默认就用 game.storage；install 幂等
this.kidMode = new KidMode({ pauseOnPageHidden: false })   // 可选：页面隐藏时暂停计时
this.kidMode.install(this)
```

| 成员 | 说明 |
|---|---|
| `install(game)` | 接线（ticker 监听、读配置、恢复会话、debug 面板）；重复调用无害 |
| `events.on('lock' \| 'unlock' \| 'reset', cb)` | 事件总线；另提供单监听属性 `onLock` / `onUnlock`（赋值即生效） |
| `getStatus()` | `{ enabled, state, locked, limitMs, coolMs, remainingMs, cooldownRemainingMs, paused }`，遮罩倒计时直接取 |
| `setEnabled(bool)` | 总开关，持久化 `kidmode:enabled`；关闭时立即解除锁定 |
| `setLimitMs(ms)` / `setCoolMs(ms)` | 持久化并热更新当前时钟；非法值抛 RangeError 且不生效 |
| `resetSession()` | 立刻清零进入新会话（debug「重置会话」用） |
| `forceLock()` | 立刻到期锁定（debug「立即锁定」用） |
| `setPaused(bool)` | 手动暂停/恢复计时（可选严格策略） |
| `createMaskElement({ title })` | 返回**未挂载**的极简全屏遮罩元素（`.kidmode-mask`，含标题+剩余文本），V0 自行 append 与样式覆写；配 `updateMaskElement(el, status)` 刷文案 |
| debug 面板 | `#debug` 下 `🧒 Kid Mode` 文件夹：enabled 开关、limitMs/coolMs 滑杆、剩余时间、按钮 lock now / reset session / unlock（遵循 G1 命名约定） |

V0 接线要点：

```js
const mask = this.kidMode.createMaskElement({ title: '儿童模式' })
this.domElement.appendChild(mask)

this.kidMode.onLock = (status) =>
{
    mask.classList.add('is-visible')
    this.kidMode.updateMaskElement(mask, status)
}
this.kidMode.onUnlock = () => mask.classList.remove('is-visible')

// 需要每秒刷新遮罩倒计时：在 ticker 里调用 updateMaskElement(mask, this.kidMode.getStatus())

// 可选：立即终止进行中的活动（公共方法，V0 决定是否需要）
// const areas = this.world.areas
// if(areas?.circuit?.state === CircuitArea.STATE_RUNNING) areas.circuit.finish(true)
// if(areas?.lab?.state === LabArea.STATE_OPEN) areas.lab.close()
// if(areas?.projects?.state === ProjectsArea.STATE_OPEN) areas.projects.close()
```

设置页开关直接调 `kidMode.setEnabled(v)`、`kidMode.setLimitMs(v)`、`kidMode.setCoolMs(v)`，不要手写 localStorage。

## 6. 测试与回归

`npm test`（`node --test tests/*.test.mjs`）全量：**200 pass / 0 fail**（含并行子任务的用例，数字随集成进度浮动）；其中 `tests/playtime-limit.test.mjs` 贡献 **26 条**：配置校验（limit>0、cool≥0、非法值抛错）、首帧累计、阈值触发 locked 恰好一次、冷却结束 cooldownDone + 下帧新会话、cooldownRemaining 递减、暂停不计时/恢复续计、reset 保留配置并可再次锁定、负/NaN dt 不回退、serialize 精确 5 字段、往返与 JSON 字符串解析、四种 state 推导、损坏载荷逐级降级不抛异常、formatMs、input 门禁判定表 + 生产 categories 证明 forward/steer 等全被屏蔽、KidMode 装配（幂等、默认值、快照恢复、外部还原被压回、开关持久化、forceLock/resetSession、跨实例会话续算、跨实例锁定恢复、disabled 停表）。

未跑 E2E/构建（属 V1 集成回归范围）；本模块不引入构建期依赖，纯逻辑可在 node 独立运行。

## 7. 已知限制与交接给 V0/V1 的事项

1. 遮罩 DOM 与设置页行未实现（UI 属主约定，V0 单点集成）；遮罩必须覆盖全屏并拦截指针事件，否则 DOM 点击可绕过输入门禁。
2. 活动“立即终止”未内置（见第 3 节决策）；如需强终止，V0 在 `onLock` 调 `circuit.finish(true)` / `lab.close()` / `projects.close()`，KidMode 的每帧强制重申会兜住它们恢复的 filters。
3. 本地存储可篡改为家长引导级防护（见第 4 节）；若后续要做更强约束，需要服务端/系统级方案，超出本任务范围。
4. 菜单/弹窗在锁定期间保持打开（被遮罩覆盖），解锁后按快照类别恢复，属自洽行为；若 V0 希望锁定时强制关闭菜单，可在 `onLock` 调 `game.menu.close()`（效果会被 enforceLock 正确兜住）。
