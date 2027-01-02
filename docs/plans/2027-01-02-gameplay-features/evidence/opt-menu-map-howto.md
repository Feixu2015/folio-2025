# 优化证据：菜单遮挡修复 + 钓点地图标记 + 垂钓说明

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 前置核查：`evidence/q-menu-map-check.md`（遮挡与坐标基线）
- 约束遵守：未改 `Fishing.js`；未改其他功能模块与 tests；无新增依赖；未 git commit/push。

## 1. 改动文件 : 行口

| 文件 | 位置 | 改动 |
|---|---|---|
| `sources/style/menu.styl` | `.navigation` 241-267 | `left` 由 `calc(50% + 10px)` 改为 `calc(100% - 540px)`（右缘固定在关闭按钮左侧 ~6px）；新增 `min-width: 0`；≤700px / 竖屏加 `max-width: calc(100% - 70px)`；≤360px 恢复 `max-width: 100%`（此时关闭按钮旋转移至顶边） |
| `sources/style/menu.styl` | `.item` 271-275 | 新增 `min-width: 0`，允许 flex 收缩，保证窄屏 9 项全部可达 |
| `sources/style/menu.styl` | `.close` 341-345 | 新增 `z-index: 3`（兜底：任何残余重叠时关闭按钮仍在最上层可点） |
| `sources/Game/Map.js` | 3 | `import { FISHING_SPOTS } from './Fishing.js'`（复用钓点常量，避免第二份真值） |
| `sources/Game/Map.js` | 56-68 | `locations.items` 追加两条静态点位（Northwood Lake / Southbay Shore），带 `position` 与 `fishing: true` |
| `sources/Game/Map.js` | 64-73, 85-87, 94-105 | 渲染循环支持 `item.position ?? respawn.position`；静态项加 `is-fishing` class；仅非 static 项绑定点击传送 |
| `sources/index.html` | 607-619 | controls 内容页追加「🎣 Fishing」小节（6 步 + 三档稀有度/成就提示），未新增导航 Tab |
| `sources/style/features.styl` | 16-45 | `.controls-content` 内：把 `.tabs-content-item` 改为静态流（原来绝对定位会压住下方说明）；`.fishing-guide` 排版 |
| `sources/style/features.styl` | 189-197 | `.map .location.is-fishing`：静态钓点 pin/名称绿色、`cursor: default` |

未改动：`sources/Game/Fishing.js`、其他功能模块、tests、导航 9 项图标与顺序。

## 2. 遮挡修复：前后测量对比

测量方式：Playwright Chromium（SwiftShader）headless，`VITE_GAME_PUBLIC=1 npm run dev -- --port 5212`，DOM bounding box 相交面积 + `elementFromPoint` 命中 + 页面级横向滚动检查。修复前数据引自 `q-menu-map-check.md`。

| 视口 | 修复前重叠宽度 / 关闭裸露 | 修复后相交面积 | 关闭按钮中心命中 | 9 项各自中心命中 | 页面横向滚动 |
|---|---|---|---|---|---|
| 1920×1080 | 44px / 6px | **0** | 关闭按钮内 | 9/9 | 无 |
| 1600×900 | 44px / 6px | **0** | 关闭按钮内 | 9/9 | 无 |
| 1366×768 | 44px / 6px | **0** | 关闭按钮内 | 9/9 | 无 |
| 1280×720 | 44px / 6px | **0** | 关闭按钮内 | 9/9 | 无 |
| 1100×700 | 46px / 4px | **0** | 关闭按钮内 | 9/9 | 无 |
| 1024×600 | 8px / 42px | **0** | 关闭按钮内 | 9/9 | 无 |
| 900×500 | 关闭被整排覆盖 | **0**（导航右 774 < 关闭左 780） | 关闭按钮内 | 9/9 | 无 |
| 800×400 | 关闭被整排覆盖 | **0**（674 < 680） | 关闭按钮内 | 9/9 | 无 |
| 700×500 | 关闭被整排覆盖 | **0**（544 < 580） | 关闭按钮内 | 9/9 | 无 |
| 竖屏 800×1200 | 正常 | **0**（584 < 640） | 关闭按钮内 | 9/9 | 无 |
| 竖屏 430×900 | 末项出血 | **0**（355 < 382，导航自适应收缩） | 关闭按钮内 | 9/9 | 无 |
| 竖屏 390×844 | 末项溢出 ~10px | **0**（315 < 342） | 关闭按钮内 | 9/9 | 无 |

极端 320×480：导航盒 y 9–49、关闭按钮（≤360px 规则旋转到面板顶边）y 57–101，两矩形不相交；导航靠 flex 收缩到面板宽度，无出血。

窄屏策略是「自适应收缩」而非横向滚动：9 项在 ≤900px 全部完整可见（各项宽度随可用空间等比缩小，图标不受影响）；≤360px 关闭按钮移位后导航可用满宽。导航相邻项两两重叠在所有视口均为 0，导航不溢出 `.inner`。

## 3. 地图钓点标记

坐标公式（沿用 `Map.worldToMap`，terrain.size=192）：`left = (x/192 + 0.5) × 100%`、`top = (z/192 + 0.5) × 100%`。

| 钓点 | 世界坐标 (x,z) | 期望 left | 期望 top | 运行期 style.left/top* | zIndex | cursor |
|---|---|---|---|---|---|---|
| Northwood Lake | (45, 8) | 73.4375% | 54.1667% | 73.4375% / 54.1667% | 542 | default |
| Southbay Shore | (59, 49.5) | 80.7292% | 75.7813% | 80.7292% / 75.7812% | 758 | default |

\* CSSOM 会把百分比序列化到 4 位小数（75.78125 → 75.7812）。

运行期枚举 `.location` 总数 **12 → 14**，其中 `is-fishing` 2 个；二者无 click 传送（无 respawn 数据），悬停仍显示名称；其余 12 个保持原有点击传送行为。全仓 `.modals` 文本检索 `Northwood` / `Southbay` 由 false 转为 true。

## 4. 截图清单（绝对路径）

目录：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/`

| 文件 | 视口/方式 | 内容 |
|---|---|---|
| `.../shots/menu-1366.png` | 1366×768 | 修复后整条导航 9 项 + 关闭按钮，零重叠 |
| `.../shots/menu-900x500.png` | 900×500 | 窄横屏：9 项全可见、关闭按钮完全裸露可点 |
| `.../shots/map-fishing-pins.png` | 1366×768 | 地图 14 个 pin，含 Northwood Lake / Southbay Shore（名称强制显示便于查看） |
| `.../shots/controls-fishing-guide.png` | 1366×768 | controls 页「🎣 Fishing」小节 |
| `.../shots/in-game-hint.png` | 1366×768 | 湖边停车后的 `Press E to fish · Northwood Lake` 提示（debug 传送摆拍） |
| `.../shots/fishing-result.png` | 1366×768 | 结算卡片 `Perfect catch!`（debug 强制进入 + 精准收杆摆拍） |

## 5. 回归与自检

- `npm test`：**224 passed / 0 failed**（与基线一致，无新增测试、无回归）。
- `npm run build`：**✓ built**（仅既有 chunk 体积 / vm-browserify eval 警告）。
- 9 个导航 Tab 逐一点开：全部 `is-visible=true`，无 pageerror；导航项仍为 9，图标顺序未变。
- 所有测量会话 pageerror = 0；地图会话 pageerror = 0。
- 原始测量数据：`/tmp/opt-check/capture.json`、`/tmp/opt-check/recheck.json`（临时目录，可按需复跑 `/tmp/opt-check/capture.py`）。

## 6. 遗留限制

- 窄于 ~360px 的极端视口下导航依靠 flex 收缩，单项宽度会明显变小；如需更大触控目标，可再引入横向滚动方案（当前需求未要求）。
- 钓点 pin 为纯静态标记：点击不传送（respawns GLB 无对应节点，属美术资产链路），只作位置指示。
- controls 页签由「绝对定位叠放」改为「静态流 + display 切换」，页签切换从交叉淡入变为即时切换；仅影响 controls 页（全仓唯一使用 `.js-tabs` 的页面）。
- 提示与结算截图为 debug 摆拍（传送 + 强制物种/强制进入 + 精准收杆），用于验证 UI；真实玩家路径由 BVC 走查另行覆盖。
