# G1 共享地基证据：版本化存储、key/category/debug 约定

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md`
- 范围：只做共享地基（storage 封装 + Game.js 挂载 + 单测 + 约定文档），不实现任何功能 UI。

## 1. 交付文件

| 文件 | 动作 |
|---|---|
| `sources/Game/utilities/storage.js` | 新增：`Storage` 类 + 默认实例 |
| `sources/Game/Game.js` | 最小挂载：1 行 import + 1 行实例化 |
| `tests/storage.test.mjs` | 新增：9 条 node --test 用例 |
| `docs/plans/2027-01-02-gameplay-features/evidence/g1-foundation.md` | 本文件 |

无新增第三方依赖，无 git 提交。

## 2. Storage API 说明

模块为纯逻辑（无 DOM / WebGL import），可直接在 node 中 import。localStorage 后端采用**惰性解析**：每次读写时才读取 `globalThis.localStorage`；也可通过 `options.backend` 注入（单测用）。构造函数本身不触碰 DOM。

### 构造参数

```js
new Storage({
    prefix: 'folio:',     // 命名空间前缀，默认 folio:
    version: 1,           // 当前 schema 版本，写入信封的 v 字段
    backend: null,        // 注入的 { getItem, setItem, removeItem }；null 则惰性用 globalThis.localStorage
    migrate: null,        // 可选钩子：(fromVersion, data) => migratedData
})
```

### 方法

| 方法 | 行为 |
|---|---|
| `set(key, value)` | 写 `folio:<key>`，值为 JSON 字符串 `{"v":<version>,"data":<value>}`；写失败（配额/隐私模式）返回 `false`，不抛错 |
| `get(key, fallback = null)` | 读并解包；键不存在 → `fallback`；JSON 损坏 → `fallback`（不抛错）；版本低于当前且有 `migrate` → 迁移后回写信封 |
| `remove(key)` | 删除 `folio:<key>`；无后端时返回 `false` |
| `fullKey(key)` | 输出实际 key；已带前缀则幂等；空串抛 `TypeError` |
| `getStore()` | 惰性解析后端（注入优先，其次 globalThis.localStorage，都没有返回 `null`） |

### 信封与版本语义

写入结构固定为 `{ v, data }`：

- `v`：写入时的 schema 版本，与构造参数一致；
- `data`：业务值原样 JSON。

读取时按“信封形状”识别（对象且自带 `v` 与 `data` 自有属性）。若读到无信封的旧值（本项目暂无，但为健壮性），视为 `version = 0` 的裸值，交给 `migrate(0, data)` 升级。升级成功后会把新版本信封写回，后续读取不再重复迁移。

### 损坏 JSON 防护（对应 Achievements.js:69-75 隐患）

`Achievements.setStorage().get()` 直接 `JSON.parse(localStorage.getItem('achievements'))`，本地数据一旦损坏就会抛异常。新封装把解析放进 `try/catch`：损坏即返回调用方给的默认值，绝不让玩法代码崩。`get`/`set`/`remove` 的所有后端调用同样包了 try/catch。

### 共享实例

```js
import storage from '../utilities/storage.js'   // 默认前缀 folio:，版本 1
// 或命名导入：import { storage, Storage } from ...
```

`Game.init()` 中挂载：

```js
this.resourcesLoader = new ResourcesLoader()
this.storage = new Storage({ prefix: 'folio:' })
this.quality = new Quality()
```

位置紧跟资源加载器，保持既有 init 顺序风格；`this.storage` 供后续六个功能模块共用。

## 3. 现有裸 localStorage key（本次不迁移）

调研确认现有存储全部是无封装裸 key，新前缀 `folio:` 与它们天然隔离，无需改动旧代码：

| key | 位置 | 说明 |
|---|---|---|
| `uuid` | `Server.js:13,17` | 设备标识 |
| `countryCode` | `InputFlag.js:50,201,209` | 国家码 |
| `soundToggle` | `Audio.js:659,671,677` | 静音开关 |
| `achievements` / `achievementsTimeStart` / `achievementsTimeEnd` / `achievementsReward` | `Achievements.js:64,69,95,104,137,140,160,161,211,242` | 成就进度与时间 |
| `timePlayed` / `distanceDriven` | `Player.js:333,338,457,465,664` | 时长与里程 |

约定：新功能一律走 `storage`，不再新增裸 key；历史 key 保持原样，避免破坏既有成就与时长统计。

## 4. Key 命名规范与预留表

规范：`<feature>:<aspect>`，全小写；`feature` 用单数功能名，`aspect` 用 camelCase；冒号后不带空格。调用方只写 `feature:aspect`，前缀由封装自动加（`folio:fishing:catalog`）。禁止在 key 里手写 `folio:`（`fullKey` 虽幂等，但约定不传）。

为六个功能预留如下（与任务书一致）：

| 功能 | 预留 key | 建议数据类型 | 用途 |
|---|---|---|---|
| 垂钓 F1 | `fishing:catalog` | object | 鱼种目录 / 已解锁与权重覆盖 |
| 天气昼夜 F2 | `weather:preset` | string \| object | 当前预设（昼夜 + 天气组合） |
| 车辆装饰 F3 | `decoration:parts` | object | 部件颜色（引擎盖/车顶/轮毂/饰条）+ 配件安装态 |
| 尾翼风线 F4 | （默认无持久化；如需调参：`windlines:settings`） | object | 强度/阈值等调参，避免占用他人 key |
| 儿童模式 F5 | `kidmode:enabled` | boolean | 总开关（默认开启） |
| 儿童模式 F5 | `kidmode:limitMs` | number | 会话限额毫秒（默认 10min） |
| 儿童模式 F5 | `kidmode:coolMs` | number | 冷却毫秒（默认 5min） |
| 自选歌单 F6 | `playlist:custom` | array | 自定义歌单条目 |

注意：`weather:preset` 是功能数据 key，与既有 `DayCycles`/`Weather` 的运行时内存态无关；不要用 `weather:*` 存临时运行态。

## 5. inputs filters / category 命名约定

### 现状（grep 全量结果）

现有 actions 共 40 个：`startFWA`、`winFWA`、`circuitRestart`、`labScroll`、`whisper`、`spoilerToggle`、`mute`、`forward`、`right`、`backward`、`left`、`boost`、`brake`、`respawn`、`suspensions`、`suspensionsFront/Back/Right/Left/FrontLeft/FrontRight/BackRight/BackLeft`、`interact`、`honk`、`viewToggle`、`zoom`、`zoomToggle`、`viewMapPointer`、`next`、`prev`、`map`、`introStart`、`rayPointer`、`nipplePointer`、`close`、`pause`。

现有 categories 仅 6 个：`intro`、`modal`、`menu`、`racing`、`cinematic`、`wandering`。filters 现行用法是进入某状态时 `clear()` 后 `add(<category>)`（见 `Menu.js:233`、`Modals.js:164`、`Reveal.js:174`、`ClosingManager.js:92`、`CircuitArea.js:1372`）。

### 新类别约定

- category 用**功能名小写单数**，语义独立、不与现有 6 个混用；
- 建议新增（仅在实际需要独立门禁时注册）：`fishing`（垂钓交互期，避免与 `wandering` 的移动/交互冲突）、`music`（歌单/音乐控制）、`kidmode`（儿童模式进行中）、`locked`（到时锁定期间的全局门禁，可叠加在任意状态）；
- 触发方式沿用现有范式：状态入口 `filters.clear()` + `filters.add('fishing')`，出口恢复原类别；
- action name 必须避开上表现有 40 个名字（如垂钓交互不要复用 `interact` 语义命名 `fishInteract` 之类；歌单切歌用 `musicNext`/`musicPrev` 而非 `next`/`prev`，后者已被菜单占用）；
- 由于 inputs actions 注册分散在各模块 `addActions([...])`，G1 只固定命名约定，具体注册留给各功能子任务，避免本任务越界改 UI/交互。

### 预留 category 表

| 功能 | 建议 category | 说明 |
|---|---|---|
| 垂钓 | `fishing` | 水边垂钓状态专用门禁 |
| 天气昼夜 | 复用现有类别（设置面板属 `menu`/`modal`） | 仅为 UI，无新门禁需求 |
| 车辆装饰 | 复用 `menu`/`modal` | 同上 |
| 尾翼风线 | 无 | 纯视觉，随速度驱动 |
| 儿童模式 | `kidmode` + `locked` | 进行中/到时锁定 |
| 自选歌单 | `music` | 歌单页/音乐控制专用门禁 |

## 6. Debug 文件夹命名约定（避免冲突）

现状：各模块在 `#debug` 面板下 `this.game.debug.panel.addFolder({ title: 'emoji 名称', expanded: false })`，且仅在 `game.debug.active` 时创建。已占用的相近标题包括 `🌦️ Weather`（Weather.js）、`💨 Wind`（Wind.js）、`⌇ Wind lines`、`Speed lines`（View.js）、`Vehicle`（PhysicsVehicle.js）、`🎨 Materials`、`Jukebox`（BowlingArea.js）。

为新功能预留互不冲突的标题：

| 功能 | 建议 debug 文件夹 title | 避让对象 |
|---|---|---|
| 垂钓 | `🎣 Fishing` | — |
| 天气昼夜控制 | `🕹️ Weather Control` | 避开已有 `🌦️ Weather` |
| 车辆装饰 | `🎀 Decoration` | 避开 `🎨 Materials` / `Vehicle` |
| 尾翼风线 | `🪁 Spoiler Wind Lines` | 避开 `⌇ Wind lines` / `Speed lines` |
| 儿童模式 | `🧒 Kid Mode` | — |
| 自选歌单 | `🎵 Playlist` | 避开 `Jukebox` |

统一模式：`expanded: false`，创建前判 `this.game.debug.active`，文件夹挂在 `game.debug.panel` 上（与现有模块一致）。

## 7. 测试结果

`npm test`（`node --test tests/*.test.mjs`）：**67 pass / 0 fail**，其中 `tests/storage.test.mjs` 贡献 9 条：写读信封与前缀、缺失回退、损坏 JSON 回退、版本字段、remove、前缀幂等/空 key、migrate 升级并回写、无后端静默回退、默认实例可用。
