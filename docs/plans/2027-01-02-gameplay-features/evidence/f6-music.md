# F6 自选歌单 — 实现证据

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 落点：`sources/data/playlist.js`（新）、`sources/Game/utilities/playlistMath.js`（新）、`sources/Game/Audio.js`（改）、`tests/playlist-math.test.mjs`（新）
- 约束遵守：未 git commit/push；未新增依赖；未下载任何外部音频；未引入播放器 UI（UI 归 V0）；未改 Game.js / index.html / Options.js / Menu.js / Notifications.js / style。

## 1. 默认歌单

| # | id | 标题 | 作者 | 音频路径 | 授权 | 可播 |
|---|---|---|---|---|---|---|
| 1 | `sudo` | Sudo | Kounine | `sounds/musics/Sudo.mp3` | CC0 | ✅ |
| 2 | `boy` | Boy | Kounine | `sounds/musics/Boy.mp3` | CC0 | ✅ |
| 3 | `baguira` | Baguira | Kounine | `sounds/musics/Baguira.mp3` | CC0 | ✅ |
| 4 | `we-will-rock-you` | We Will Rock You | Queen | `null` | 版权（无授权） | ❌ 占位 |

前三首即原 `Audio.js:150-163` 硬编码条目，路径逐字保留；wav 未新增、未使用。

## 2. 版权处理说明（We Will Rock You）

决策 D2：**默认条目占位 + 本地导入入口**，仓库不携带任何版权音频。

- 占位条目 `{ id:'we-will-rock-you', title:'We Will Rock You', artist:'Queen', path:null, available:false, reason:'copyright: 需本地导入授权音频' }` 永远保留在列表里，`isPlayable()` 恒为 false，播放链路自动跳过。
- 玩家自备授权音频时，由 V0 的文件选择器读成 `objectUrl`（会话级），调用 `audio.addLocalEntry({ title, artist, objectUrl, sourceKey?, format? })` 追加一条自定义条目；该条目即可播。占位条目不会被替换或删除，二者独立。
- 不拼接、不猜测任何外部 URL；Audio.js 内无 fetch / XHR / 远程音频引用。

## 3. 持久化与重导入策略

- 存储键：`game.storage`（G1 封装，带版本信封）的 `playlist:custom`，落地 key 为 `folio:playlist:custom`。
- 仅保存元数据：`{ id, title, artist, sourceKey }`。`objectUrl`（含可选 `format`）是会话级资源，`persistCustomEntries()` 显式剔除；`playlistMath.CUSTOM_ENTRY_NON_PERSISTED = ['objectUrl']` 作为唯一事实来源。
- 刷新后：存储中的自定义条目以 `{ custom:true, needsReimport:true }` 重建，`isPlayable()` 因 `needsReimport === true` 返回 false，`getEntries()` 暴露 `needsReimport:true` 供 UI 提示「重新导入」。内置条目与本次会话内已导入条目不受影响。
- 重导入路径：V0 可 `removeEntry(id)` 后重新 `addLocalEntry(...)`；当前 API 不提供把新 objectUrl 绑回旧 id 的方法（避免隐式覆盖）。
- 坏数据：读取时经 `sanitizeCustomEntries()` 清洗（缺 title / 缺 sourceKey / 非对象行直接丢弃，顺序保留）。
- 移除：`removeEntry(id)` 仅允许删自定义条目（内置受保护），同步更新存储；若删的是正在播放条目则停止并自动切到下一可播，避免静音死等。

## 4. 向后兼容清单

| 既有行为 | 处理方式 |
|---|---|
| `game.audio.playlist.next()`（保龄球区点唱机调用，BowlingArea.js:490） | 保留同名同义：切碟音 → 停旧 → 3s 后加载/播放下一首；内部改用 `resolveNextIndex(..., { repeat:'all' })`，仍然无限循环、自动跳过不可播 |
| 「Now playing」通知 DOM（`.top/.title/.song-name/.music-note-icon`）与类型 `'song'`、时长 5s | 模板与 classes 逐字保留；歌名来源由 `name`（文件名）改为 `title`，并做 HTML 转义 |
| `playlist.songs` 数组与索引语义 | 数组保留（元素变为运行时对象，含 `sound/name/loaded/broken`）；启动仍按 `Date.now()` 每 3 分钟取模选槽，命中不可播时顺延到下一个可播 |
| `VITE_MUSIC` 总开关 | 原样保留，关闭时不自动播放 |
| `soundToggle` 静音（Howler 全局 mute） | 未改动；窗口 blur/focus 暂停恢复逻辑保留，仅将 `.sound` 访问改为可选链以兼容 `sound:null` 的占位条目 |
| 单条音频载入失败仅 `console.error` | 保留日志；新增守卫——失败条目标记 `broken/available:false`，若处于切换流程或即为当前条目则取消挂起的 3s 回调并自动跳下一可播；全部不可播时停止并释放 `current` |

## 5. V0 使用的 API（均挂在 `game.audio`）

```js
// 只读快照：id/title/artist/path/license/custom/available/playable/needsReimport/broken/reason
const entries = game.audio.getEntries()

// 本地导入（objectUrl 由 V0 用 URL.createObjectURL(file) 生成；sourceKey 建议用 文件名+大小 的指纹，format 可选如 'mp3'）
const created = game.audio.addLocalEntry({ title, artist, objectUrl, sourceKey?, format? })

// 播放指定条目（不可播/不存在返回 false；走切碟音 + 通知的标准切换）
game.audio.playEntry(id)

// 删除自定义条目（内置不可删；返回 boolean）
game.audio.removeEntry(id)

// 旧有交互无需改动
game.audio.playlist.next()
```

安装方式：无需额外 `install()`——`Game` 已构造 `this.audio = new Audio()`，V0 直接在菜单音乐页消费上述方法即可。UI 建议：`playable===false && needsReimport===true` 显示「重新导入」；`reason` 含 `copyright` 的占位条目显示导入引导；`broken` 条目可提示已损坏。

## 6. 纯函数与测试

`sources/Game/utilities/playlistMath.js`（无 DOM/Howler 依赖）：

- `isPlayable(entry)`：对象且非 `available:false`、非 `needsReimport:true`，且有非空 `path` 或 `objectUrl`。
- `normalizeEntries(raw)`：过滤不可播/非法行、保序，返回浅拷贝。
- `resolveNextIndex(entries, current, { shuffle, repeat })`：`off` 到尾返回 -1；`all` 循环（旧行为）；`one` 重复当前；`shuffle` 只在可播集合中随机且避开当前；全不可播/空/非数组返回 -1。
- `sanitizeCustomEntries(raw)`：仅保留 `{id,title,artist,sourceKey,objectUrl?,format?}`，缺失 id 时由 `custom:<sourceKey>` 派生，丢弃未知字段与坏行、保序。

测试结果：`node --test tests/playlist-math.test.mjs` → 21/21 通过（覆盖全不可播、三种 repeat、坏游标、shuffle 边界、坏数据清洗、默认歌单表与占位条目）。

全量 `npm test`：本任务新增外，其他并行分支（F2 time-control 等）文件同时在逃；本人文件零失败。执行记录：`tests 140 / pass 137 / fail 3`，3 个失败均位于 `tests/time-control-math.test.mjs`（F2 范围，与本任务文件无耦合）。基线 67（G1 完成时）→ 本任务完成后在仅有本人文件的情况下为 88。

`npm run build`：成功（`✓ built in 2.21s`），无新增依赖警告级错误。

## 7. 已知限制

- 自定义条目跨刷新必须由玩家重新导入一次（浏览器安全模型决定 objectUrl 不可续期）；已用 `needsReimport` 显式暴露，不静默假装有歌。
- `sourceKey` 去重仅用于生成 id；同一文件二次导入会生成新条目（V0 可用 sourceKey 自行判重）。
- 装载失败守卫覆盖「切换流程中」与「当前条目加载失败」；非当前、非切换的孤立失败仅标记不可用并记日志，不主动打断其它播放。
