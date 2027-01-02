# Q 核查：菜单 Tab 数量/位置遮挡 + 钓鱼点地图对应

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 环境：`VITE_GAME_PUBLIC=1 npm run dev -- --port 5212 --strictPort`，Playwright Chromium（SwiftShader）headless
- 产物：`/tmp/ui-check/`（截图、measure.json / hit.json / map.json、脚本 probe.py measure.py hit.py extra.py map.py）
- 性质：只读核查，未改业务代码

---

## 一、菜单导航：9 项（原设计 7 项 + 新增 2 项）

### 1.1 清单（sources/index.html:116-198）

| # | data-name | title / aria-label | 图标 | 内容页 | 预览 |
|---|---|---|---|---|---|
| 1 | home | Home | ui/home.svg | `.home-content` | home.webp |
| 2 | options | Options | ui/gear.svg | `.options-content` | options.webp |
| 3 | controls | Controls | ui/controls/gamepad.svg | `.controls-content` | controls.webp |
| 4 | achievements | Achievements | ui/medal.svg | `.achievements-content` | achievements.webp |
| 5 | circuit | Circuit | ui/wheel.svg | `.circuit-content` | circuit.webp |
| 6 | whispers | Whispers | ui/whispers/whisper-fill.svg | `.whispers-content` | whispers.webp |
| 7 | **music**（新增） | Music | ui/music-note.svg | `.music-content` | 纯文字 preview-label |
| 8 | **decoration**（新增） | Car decoration | ui/car.svg | `.decoration-content` | 纯文字 preview-label |
| 9 | behindTheScene | Behind the scene | ui/question.svg | `.behindTheScene-content` | behindTheScene.webp |

- 总数 **9**。原设计 7 项顺序不变；新增两项插在 **whispers 之后、behindTheScene 之前**（git diff `sources/index.html` 确认为未提交改动）。
- 导航项均为**纯图标**，无文字标签，因此不存在「图标与文字互相遮挡」；相邻项 bounding box 重叠面积全部为 0（gap 3px）。

### 1.2 布局机制（sources/style/menu.styl）

- `.navigation`：`position:absolute; left:calc(50% + 10px); bottom:100%; display:flex; gap:3px`，宽 = 9×50 + 8×3 = **474px**，高 44px。
- `.close`：`position:absolute; right:10px; bottom:100%; width:50px; height:44px`，与导航同一行。
- `.inner`：`width:min(1000px, 100%-120px)`、`height:min(600px, 100%-120px)`。
- 无 z-index（两者均 `auto`），DOM 中 `.close` 在 `.navigation` **之前** → 同层绘制时**导航后画、压在关闭按钮上**。

### 1.3 运行期测量（DOM bounding box）

| 视口 | inner 宽 | 导航左→右 | 关闭按钮左→右 | 重叠宽度 | 关闭裸露 |
|---|---|---|---|---|---|
| 1920×1080 | 1000 | 970→1444 | 1400→1450 | **44px** | 6px |
| 1600×900 | 1000 | 810→1284 | 1240→1290 | **44px** | 6px |
| 1366×768 | 1000 | 693→1167 | 1123→1173 | **44px** | 6px |
| 1280×720 | 1000 | 650→1124 | 1080→1130 | **44px** | 6px |
| 1100×700 | 980 | 560→1034 | 980→1030 | **46px** | 4px |
| 1024×600 | 904 | 522→996 | 904→954 | 8px | 42px（导航溢出面板 32px，反而错开） |

- 命中测试（`document.elementFromPoint`）：≥1280 视口下，关闭按钮**中心与左侧**命中的都是 `button.item[data-name="behindTheScene"] .button-inner`；只有最右侧 ~6px 命中关闭按钮。关闭图标（close.svg 18×18，居中于 50px 按钮，约 x 1416–1434 @1920）**完全被最后一个 Tab 覆盖**。
- 关闭按钮是菜单唯一关闭入口（另一路径为点击遮罩空白），遮挡后仅靠 6px 红色条可点，X 不可见。
- 相邻项两两重叠：0（全部视口）；预览区 vs 导航重叠：0；图标均在各自 50×44 项内。
- 内容区：`.content { overflow-y:auto }` 内部滚动。options（scrollH 1880）、achievements（5591）、behindTheScene（1661）在多数视口需内部滚动；**滚动可达即视为可达**，1024×600 下 options/decoration/controls 也出现内部滚动。无 body 横向滚动。

### 1.4 窄屏 / 竖屏媒体查询

- `@media (orientation: portrait)`：容器转纵向（previews 30% / contents 70%），导航 `left:10px`；**没有汉堡退化、没有横向滚动条**（html/body `overflow:hidden`）。
- `@media (max-width:520px)`：导航 `left:0; gap:1px`；`max-width:440px`：项宽 43px、高 40px。
- 实测窄横屏（导航右端超出视口，且关闭按钮被整排导航盖住）：

| 视口 | 导航范围 | 视口宽 | 超出 | 关闭按钮 |
|---|---|---|---|---|
| 800×400 | 410→884 | 800 | +84px | 680→730，**完全被导航覆盖** |
| 900×500 | 460→934 | 900 | +34px | 780→830，**完全被导航覆盖** |
| 700×500 | 360→834 | 700 | +134px | 580→630，**完全被导航覆盖** |

- 竖屏 800×1200：导航 110→584，正常；430×900：导航 5→400，正常；390×844：导航 5→400 > 390，最后一项溢出视口 ~10px。
- 结论：**未做窄屏自适应**（不换行、不滚动、无汉堡），靠 `overflow:hidden` 兜底，导致超宽部分直接不可达。

### 1.5 结论

- **P1**：≥1100px 视口下最后一项 `behindTheScene` 压住关闭按钮 44–46px（按钮 50px 中的 88%–92%），X 不可见、按钮中心点击落到 Tab 上；≥1100px（尤其 1000px 面板档）必然复现。属新增两个 Tab 引入的回归。
- **P1/P2**：窄横屏（≤1024，实测 700–1024）导航右端越出视口/面板且关闭按钮被整排覆盖，Tab 与关闭都不可用；无横向滚动补救。
- **P3**：竖屏 ≤440px 时导航比面板宽约 10–15px，末项轻微出血。
- PASS 项：无换行、无相邻项重叠、无预览/导航重叠、无图标-文字互斥、无页面级横向滚动；内容超长页靠内滚可达。

修复方向（不在本次实施）：给 `.navigation` 设定自适应（如 `flex-wrap:wrap` + 限高、或 `overflow-x:auto`、或改为居中于 `inner` 并给 `.close` 提 z-index/移到面板内侧），窄屏加 breakpoints。

---

## 二、钓鱼地点在地图上的对应：**没有**

### 2.1 数据来源与投影公式（sources/Game/Map.js）

- pin 来源：`Respawns`（解析 `static/respawns/respawnsReferences.glb` 节点名 `respawn*`），`Map.setLocations()` 取 12 个白名单 respawnName → `respawn.position` → `worldToMap()`。
- `worldToMap`（Map.js:154）：`x' = clamp(x/terrain.size + 0.5)`、`y' = clamp(z/terrain.size + 0.5)`，`terrain.size = 192`（Terrain.js:13）。DOM：`left = (x' + offset.x)*100%`、`top = (y' + offset.y)*100%`，`zIndex = round(y'*1000)`。
- 交叉验证：用 GLB 节点 translation 计算的 12 个 pin left/top 与运行期 DOM `style.left/top` **逐位一致**（含各自 offset），公式确认无误。

### 2.2 运行期枚举

- 打开地图模态后 `.location` 共 **12** 个：Achievements, Altar, Behind the scene, Bowling, Career, Circuit, Cookie, Lab, Landing, Projects, Social, Time Machine。
- 对 `.modals` 全部文本检索：`Northwood` / `Southbay` / `Lake` / `Shore` **均 false**。
- 地图贴图 `ui/map/map-day.webp`、`map-night.webp` 为纯插画，**无任何文字标注**（含区域名）。
- 全仓检索：两钓点名仅出现在 `sources/Game/Fishing.js`（FISHING_SPOTS）与文档中，**未进入 Map.js 数据源，也未出现在地图贴图**。

**结论：地图上没有 Northwood Lake / Southbay Shore 的任何形式标记。**

### 2.3 应处坐标（按现有公式）

| 钓点 | 世界坐标 (x,z) | 应处 left | 应处 top |
|---|---|---|---|
| Northwood Lake | (45, 8) | **73.4375%** | **54.1667%** |
| Southbay Shore | (59, 49.5) | **80.7292%** | **75.7813%** |

（若用 castTarget：Northwood (50.5,8)→76.30%；Southbay (65,49.5)→83.85%。落地前建议按实际岸线微调 offset。）

### 2.4 最小修复建议（不实施）

- 数据源：`Map.setLocations()` 目前只吃 respawn。最小改法是给 item 增加可选 `position` 字段，循环里 `const pos = item.position ?? respawn.position`，并追加两条：
  - `{ name:'Northwood Lake', position:{x:45,z:8}, offset:{x:0,y:0} }`
  - `{ name:'Southbay Shore', position:{x:59,z:49.5}, offset:{x:0,y:0} }`
  坐标可直接 `import { FISHING_SPOTS } from './Fishing.js'` 复用，避免双份真值。
- 交互：现有 pin 点击走 `player.respawn(item.respawnName)`，钓点无 respawn。两种最小选择：(a) 渲染为**静态标记**（不给 click handler，光标 default）；(b) 点击只做提示/不做传送。若要做「点地图直达钓点」，需在 `respawnsReferences.glb` 增加 respawn 节点（回到 `resources/folio-2025.blend` 重新导出 GLB，属美术资产链路，非最小）。
- 美术资源：**不需要新资源**——现有 `.pin`（白色菱形）+ `.name` 样式即可承载；如需区分可加一个颜色 class。

---

## 附：证据文件索引

- 菜单整屏：`/tmp/ui-check/menu-<viewport>.png`（1920×1080 / 1600×900 / 1366×768 / 1280×720 / 1100×700 / 1024×600，另含 800×400、900×500、700×500、portrait-*）
- 导航放大：`/tmp/ui-check/nav-zoom-1920x1080.png` 等（可见关闭按钮仅露红边）
- 页面内滚：`/tmp/ui-check/page-<viewport>-<name>.png`（1366×768 / 1024×600 各 9 页）
- 地图：`/tmp/ui-check/map-1920x1080.png` 等（pin 名已强制显示）
- 原始数据：`/tmp/ui-check/{menu-measure,hit,extra,map}.json`
