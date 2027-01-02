# Kid Mode 默认关闭与锁定预警 证据

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 反馈：「Kid Mode 毫无缘故，让玩家咋玩呢？」——原实现默认开启、到点直接锁死。
- 范围：`sources/Game/KidMode.js`、`sources/Game/utilities/playtimeLimit.js`、`sources/index.html`（Kids mode 组）、`tests/playtime-limit.test.mjs`（受默认值影响的断言 + 新增用例）。未改 `Menu.js`（遮罩文案本已英文且含 Cooling down 与关闭说明）与 `Options.js`（其初值逻辑本就取 `getStatus().enabled`，默认值改后自动为 Off）。未新增依赖，未执行 git commit/push。

## 1. 口径落地

1. **默认关闭**：`kidmode:enabled` 缺省 = false；构造与读取两处都走同一判据，undefined/null 不会被误判为 true。以前写入的 true 属本地测试数据，不迁移、不回滚。
2. **开启时讲清楚**：设置页说明改为「Off by default… 10 minutes… 5-minute cooldown… You can turn Kids mode off again at any time」，开关初始 Off，仅家长主动打开生效。
3. **锁定前预警**：剩余 ≤60s、≤10s 各通知一次（普通样式 `Notifications.show(..., '', 4, ...)`），文案 `Kids mode locks in 60s` / `Kids mode locks in 10s`；每会话各一次，解锁/重置/开关切换后重新武装。
4. **遮罩保持**：锁定遮罩仍显示 `Cooling down: m:ss` 与「Parents can disable or adjust Kids mode from the Options page.」；冷却结束自动解锁并恢复锁定前的 `inputs.filters` 快照。

## 2. 改动点（行号）

| 文件 | 行号 | 改动 |
|---|---|---|
| `sources/Game/utilities/playtimeLimit.js` | 38-44 | `DEFAULT_PLAYTIME_CONFIG.enabled: false`（缺省关闭） |
| 同上 | 46-60 | 新增纯函数 `resolveEnabled(value)`：undefined/null → 默认(false)，其余 Boolean |
| 同上 | 71 | `validateConfig` JSDoc 默认值同步为 false |
| `sources/Game/KidMode.js` | 31 | import `resolveEnabled` |
| 同上 | 63-67 | 预警常量 `WARN_60_MS=60_000`、`WARN_10_MS=10_000`、时长 4s |
| 同上 | 84-97 | 构造默认 `enabled=false`，新增 `warned60/warned10` 闩锁 |
| 同上 | 190-193 | `loadConfig()` 用 `resolveEnabled(storedEnabled)`，缺省即 OFF |
| 同上 | 225-236 | `update()` 在 RUNNING 且未锁定时调用 `emitWarnings()` |
| 同上 | 247-279 | `emitWarnings()` / `showWarning()`：60s、10s 各一次，普通样式，缺失 notifications 时静默降级 |
| 同上 | 281-286 | `resetWarnings()` |
| 同上 | 333 / 397 / 436 | `unlock()`、`setEnabled()`、`resetSession()` 复位预警闩锁 |
| `sources/index.html` | 381 | 移除 checkbox 的 `checked`，开关默认 Off |
| 同上 | 385-389 | 说明文案：默认关、10 分钟、5 分钟冷却、可随时关闭 |
| `tests/playtime-limit.test.mjs` | 67-84 | 默认值断言改为 false，新增 `resolveEnabled` 用例 |
| 同上 | 388-398 | `makeKidMode({ enabled })` 显式 opt-in（行为用例保持开启态） |
| 同上 | 430-465 | 默认安装断言 false + 新增「默认关闭时即便配 2s 限额也不锁」用例 |
| 同上 | 645-695 | 新增 60s/10s 预警、快照在通知弹出后仍正确、解锁恢复用例 |

清理的中文残留：`KidMode.js` `createMaskElement` JSDoc 默认标题 `儿童模式` → `Kids mode`；玩家可见 UI 无其他中文。

## 3. 验证数据

### npm test

- 基线（改动前）：`224 pass / 0 fail`。
- 改动后：`227 pass / 0 fail`（新增 3 条：默认配置 false、`resolveEnabled`、默认关闭忽略超短限额；预警与快照恢复合并计入原有 wiring 用例体系）。
- 命令：`npm test`（`node --test tests/*.test.mjs`）。

### build

- `VITE_GAME_PUBLIC=1 npm run build`（暴露 `window.game` 供 Playwright 读取状态）→ `✓ built in 2.38s`，无报错。

### Playwright（生产构建 + `vite preview`，Chromium headless / swiftshader）

脚本：`/tmp/kids-fix/kids_e2e.py`（临时，已清理）；原始结果 `/tmp/kids-fix/kids-e2e.json`，关键数据：

| 步骤 | 结果 |
|---|---|
| 新会话默认 | `enabled=false`、`state=IDLE`、`localStorage folio:kidmode:enabled = null` |
| 设置页 | checkbox `checked=false`，「Kids mode off」+ 说明可见 |
| 默认关闭 + 2s 限额等 5s | `locked=false`、`state=IDLE`（关闭时完全不停表/不锁） |
| 打开开关 | `enabled=true`，存储 `{"v":1,"data":true}` |
| 预警 60s | 出现 `Kids mode locks in 60s`，class=`notification`（无彩色 type） |
| 预警 10s | 出现 `Kids mode locks in 10s`，class=`notification` |
| 锁定 | `state=LOCKED`、filters=`["locked"]`；遮罩 `display:flex`，文案 `Kids mode / Cooling down: 0:05 / Parents can disable or adjust Kids mode from the Options page.` |
| 冷却结束 | 自动解锁：`locked=false`、`state=RUNNING`（5.6s），filters 恢复为锁定前 `["wandering"]` |
| 页面错误 | `errors=[]` |

说明：headless 软渲染下 rAF 累计远慢于墙钟，E2E 通过注入 `clock.accumulatedMs` 跳到 60s/10s/到期阈值触发真实 tick 路径；阈值边界与「通知只发一次」由单测精确覆盖（`WIDE=120s`，依次跨过 60s、10s、锁定点）。

### 截图（绝对路径）

- 设置页 Kids mode 关闭态 + 说明：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/kids-mode-settings.png`
- 锁定前预警通知：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/kids-mode-warning.png`

## 4. 已知限制

- 反作弊局限不变：全部状态在 localStorage，可被 devtools 清空/改写，定位仍是家长引导。
- 预警依赖 rAF tick；标签页隐藏时 rAF 停摆，回到页面后按实际剩余时间补发（闩锁保证同档位只发一次）。
- E2E 使用加速会话时钟；真实 10 分钟计时未做长跑，由纯函数单测与状态机保证。
