# V0 玩家界面集成证据：六功能装配 + 玩家可见 UI + 跨功能编排

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md`（V0 节点）
- 范围：只做「装配 + 玩家可见 UI + 跨功能编排」。未提交 git，未新增依赖，未改 Player / Inputs / View / Areas / Audio 业务逻辑。
- 验证基线：`npm test` **220 pass / 0 fail**；`npm run build` **成功**；Playwright 冒烟 **29/29 PASS**。

## 1. 交付文件

| 文件 | 动作 |
|---|---|
| `sources/Game/Game.js` | 装配六个 install + Menu/Options 延迟接线 + `reset()` 垂钓退出钩子 |
| `sources/index.html` | 新增导航/预览/内容页（音乐、装饰）、Options 三个新分组 |
| `sources/Game/Menu.js` | 音乐页、装饰页、儿童模式遮罩、锁定活动终止编排 |
| `sources/Game/Options.js` | 天气与时间、儿童模式开关/剩余时间、音乐/装饰入口 |
| `sources/style/features.styl`（新） | 上述 UI 样式；`sources/style/index.styl:10` 注册 |
| `sources/Game/utilities/vehicleDecorationMath.js` | 最小修正 ×3（见 §7） |
| `sources/Game/VehicleDecoration.js` | 最小修正 ×2（见 §7） |
| 本文件 | 证据 |

两个模块级修正均为「实车集成才暴露」的缺陷（F3 单测用的是桩环境），不改 API、不改数据结构。

## 2. Game.init 装配清单（文件:行号）

装配点统一放在 `world.step(1)`（创建 `visualVehicle.chassis`）与 `new Overlay()` 之后，`sources/Game/Game.js:207-226`：

| 顺序 | 代码 | 位置 | 前置依赖与原因 |
|---|---|---|---|
| 0 | `this.overlay = new Overlay()` | `Game.js:208` | 既有 |
| 1 | `WeatherControl.install(this)` | `Game.js:216` | `dayCycles`（`Game.js:87`）、`weather`（`:119`）、`storage`（`:82`）、`debug`（`:80`）均已就绪 |
| 2 | `new KidMode({ pauseOnPageHidden: false })` + `kidMode.install(this)` | `Game.js:217-218` | `ticker`（`:85`）、`inputs`（`:89`）、`player`（`:192`）已就绪；ticker 优先级 5，先于 Fishing 注册 |
| 3 | `installVehicleDecoration(this)` | `Game.js:219` | 需要 `world.visualVehicle.parts.chassis`，只在 `world.step(1)`（`:207`）后存在 |
| 4 | `installSpeedWindLines(this)` | `Game.js:220` | 需要 `visualVehicle.spoiler`；管理器逐帧动态解析，换车自动恢复 |
| 5 | `installFishing(this)` | `Game.js:221` | 需要 `world`/`zones`（`:191`）/`achievements`（`:196`）/`interactivePoints`（`:194`） |
| 6 | `this.menu.setFeaturePages()` | `Game.js:225` | Menu 构造早于功能安装（`Game.js:95`），在此绑定页面 |
| 7 | `this.options.setGameplayFeatures()` | `Game.js:226` | Options 构造早于功能安装（`Game.js:112`），在此读取实时状态并绑定 |

import 位置：`Game.js:51-55`。各模块自身的 debug 面板在装配时各创建一次，无重复。

### Audio.js 自定义歌单时序核查（结论：无需改动）

- `storage` 创建于 `Game.js:82`，`audio = new Audio()` 于 `:90`，但 `Audio` 构造只注册 ticker，不读歌单。
- 歌单在 `Audio.init()` → `setPlaylist()`（`Audio.js:153-169`）里构建，`readCustomEntries()` 通过 `this.game.storage.get(...)`（`Audio.js:278`）**懒读取**，并有裸 localStorage 兜底（`:286-305`）。
- `Audio.init()` 唯一调用点是 `Reveal.js:152`（reveal step 1），晚于所有装配。
- 因此不存在「audio 早于 storage」问题；V0 未改 `Audio.js`。唯一副作用：reveal 完成前打开音乐页列表为空——由 Menu 的 500ms 签名轮询自动补齐（见 §4.2）。

### reset() 挂钩

`Game.js:248-250`：`reset()` 开头调用 `this.fishing.exit('reset')`（幂等，IDLE 直接返回），还原 filters/相机/玩家状态。装饰按设计保留（持久化在 `decoration:parts`）；儿童模式不动（自有锁生命周期）。

## 3. 新增 DOM id/class 表（供 V1 E2E 定位）

### 3.1 导航 / 预览 / 内容页

| 用途 | 选择器 | 位置 |
|---|---|---|
| 音乐导航 | `.js-navigation-item[data-name="music"]` | `index.html:173` |
| 装饰导航 | `.js-navigation-item[data-name="decoration"]` | `index.html:182` |
| 音乐预览 | `.music-preview`（内含 `.preview-label`） | `index.html:236` |
| 装饰预览 | `.decoration-preview` | `index.html:241` |
| 音乐内容页 | `.music-content` | `index.html:770` 起 |
| 装饰内容页 | `.decoration-content` | `index.html:795` 起 |

### 3.2 Options 分组

| 用途 | 选择器 | 说明 |
|---|---|---|
| 分组容器 | `.options-group` | 三个分组共用 |
| 分组标题 | `.options-group-title` | 文本 Weather & time / Kids mode / Personalize |
| 时间倍率 | `.js-time-speed`（select） | option value = `0/0.5/1/2/4/8` |
| 时间预设 | `.js-time-preset[data-preset=dawn\|noon\|dusk\|midnight]` | 按钮组 |
| 天气预设 | `.js-weather-preset[data-preset=clear\|cloudy\|rain\|snow\|storm]` | 按钮组 |
| 恢复自然 | `.js-restore-natural` | 点击 `clearOverrides(3)` + `setSpeed(1)`，倍率下拉复位 `1 ×`；有 override 时可用并加 `.is-active`，恢复后禁用去高亮（BVC D6 修订） |
| 儿童模式开关 | `.js-kidmode-toggle`（checkbox） | 默认 checked，状态取自 `kidMode.getStatus().enabled` |
| 儿童模式剩余 | `.js-kidmode-remaining` | 文本 `Remaining this session: m:ss` / `Cooling down: m:ss` |
| 音乐入口 | `.js-open-music` | 点击 `menu.open('music')` |
| 装饰入口 | `.js-open-decoration` | 点击 `menu.open('decoration')` |

### 3.3 音乐页

| 用途 | 选择器 | 说明 |
|---|---|---|
| 列表容器 | `.js-music-list` | JS 渲染 |
| 条目 | `.js-music-entry`（`data-id`） | 内含 `.title` `.artist` `.status` |
| 可播/不可播 | `.js-music-entry.is-disabled` | 不可播加了该类且无 click |
| 当前播放 | `.js-music-entry.is-current` | 与 `audio.playlist.current.id` 同步 |
| 导入按钮 | `.js-music-import` | 触发隐藏 file input |
| 文件输入 | `.js-music-file-input` | `accept="audio/*"` `multiple` |

### 3.4 装饰页

| 用途 | 选择器 | 说明 |
|---|---|---|
| 颜色输入 | `.js-decoration-color[data-part=hood\|roof\|rims\|trim]` | color input，`input` 事件即时改色 |
| 重置 | `.js-decoration-reset` | 依次 `resetPartColor` 四部件并回填 |
| 配件开关 | `.js-decoration-accessory[data-id=frontLip\|roofBox\|diffuser]` | checkbox，`change` 即 `toggleAccessory` |

### 3.5 儿童模式遮罩

| 用途 | 选择器 / 属性 | 说明 |
|---|---|---|
| 遮罩根 | `.kidmode-mask` | `createMaskElement` 产物，追加到 `.game` |
| 显示状态 | 内联 `style.display`（`none`/`flex`）+ `.is-visible` | 由 KidMode `onLock/onUnlock` 驱动 |
| 倒计时文本 | `.kidmode-mask-remaining` | `updateMaskElement` 写入（锁定态英文 `Cooling down: m:ss`，与设置页口径一致；BVC 修订） |
| 家长说明 | `.kidmode-mask-hint` | V0 追加的英文说明 |
| 观测属性 | `data-kidmode-state` / `data-kidmode-remaining` | 每 500ms 刷新 |
| 指针拦截 | `pointer-events:auto`（内联，`position:fixed; inset:0`） | 锁定期间拦截所有 DOM 点击 |

## 4. 玩家路径（BVC，从正常菜单到使用）

### 4.1 天气与时间
驾驶中点右上角菜单按钮 → 左侧「Options（齿轮）」→ 下方 **Weather & time** → 下拉选时间倍率（0/0.5/1/2/4/8），或点 **Dawn / Noon / Dusk / Midnight** 与 **Clear / Cloudy / Rain / Snow / Storm** → 关闭菜单，天空、光照、雨/雪粒子即时按预设过渡（8~10s）。选择会持久化（`weather:preset`），下次进入恢复。

### 4.2 音乐
菜单 → **Personalize → Music playlist**（或左侧音乐图标）→ 列表显示 4 条：Sudo / Boy / Baguira（CC0，Ready to play）与 We Will Rock You（版权占位，显示导入引导、不可点）→ 点任意可播曲目即切歌（切碟音 + Now playing 通知）→ 「Import local audio」可多选本地音频，导入后立即出现在列表并可播；刷新页面后自定义条目显示「Refresh page — re-import needed」，需重新导入。打开页面时若 reveal 未完成（歌单未构建），列表会在 500ms 内自动补齐。

### 4.3 装饰
菜单 → **Personalize → Car decoration**（或左侧装饰图标）→ 四个色块（Hood / Roof / Rims / Trim）拖色即时生效，「Reset colours」还原；三个配件（Front lip / Roof box / Diffuser）勾选即时挂载/卸载并发通知。配置持久化（`decoration:parts`），换车漆不会覆盖部件色（模块监听涂装变化自动重压）。

### 4.4 儿童模式
默认开启。Options → **Kids mode** 可见剩余时间；满 10 分钟后全屏遮罩出现，显示冷却倒计时与家长说明，所有键盘/手柄/触屏驾驶输入及 DOM 点击被屏蔽；冷却 5 分钟结束自动解锁并开启新会话。家长在 Options 关闭开关立即解除锁定。可 `#debug` 面板「lock now / reset session」演示。

### 4.5 垂钓
驾车到北林湖畔或南湾湖岸钓点（站位半径 7m 内、车速≈0）→ 按 **E** 进入越肩抛竿 → 按住蓄力、松开抛竿 → 等待咬钩（浮漂下沉）→ 再按 **E** 收杆判定 → 结算入渔获档案与成就。ESC / 超速 / 离开会退出；游戏重置或儿童模式锁定时强制退出。

### 4.6 尾翼风线
无 UI。加速超过 16 m/s 或 boost 期间（>8 m/s）尾翼两翼尖出现细微风线，强度随速度平滑上升；松油即消失。

## 5. 跨功能编排决策

1. **filters 定序**：Fishing 每帧把 filters 收敛为 `{fishing}`；KidMode 锁定期间每帧 `enforceLock()` 强制 `{locked}`。KidMode ticker 优先级 5 > Fishing 4，且其 enforceLock 在锁定期内持续生效，所以锁定永远压倒其他状态；解锁时恢复进入前快照（例如 `wandering`）。菜单打开时设 `{menu}`，锁定期内同样被 enforceLock 压回，冷却结束才放行（F5 设计口径）。
2. **锁定时终止活动**：`kidMode.onLock` 先调 `Menu.terminateActivitiesOnLock()`（`Menu.js:504-539`）再显示遮罩：
   - 垂钓：`game.fishing.exit('kidmode-lock')`（非 IDLE 时）；
   - 赛事：`areas.circuit.state === STATE_RUNNING` 时 `circuit.finish(true)`（强制结束、隐藏计时）；
   - 区域类：`areas.lab / areas.projects` 处于 `STATE_OPEN` 时调 `close()`；
   - 全部包 try/catch，API 缺失或状态不符只降级不报错；异常时 `console.warn('[menu] kids-mode lock: … skipped', error)` 记录；随后 KidMode 每帧重申锁定，覆盖这些方法恢复的 filters。
3. **audio 时序**：不在 V0 修改；Menu 用签名轮询兼容「歌单晚于页面绑定」。
4. **装饰与涂装**：模块自身监听 `achievements.rewardActiveChange` 重压部件色，V0 不介入。

## 6. 自检结果

- `npm test`：**220 pass / 0 fail**（未新增测试，基线保持）。
- `npm run build`：**✓ built in 2.28s**（仅既存 chunk 体积与 direct-eval 提示）。
- Playwright 冒烟（dev server `VITE_GAME_PUBLIC=1`，URL `#debug-skip`，Chromium headless）：**29/29 PASS**，覆盖页面无 pageerror 加载、导航/内容页存在、音乐列表 4 条渲染与占位禁用、点击播放、装饰 4 色即时生效/配件开关/重置、Options 新行与 4+5 预设按钮、儿童模式默认开与剩余时间、天气预设与时间倍率生效、入口跳转、遮罩显示/LOCKED/倒计时/指针拦截/解锁隐藏、`#debug` 启动。
- `#debug` 面板：六个新文件夹各出现一次——`🕹️ Weather Control`、`🧒 Kid Mode`、`🎀 Decoration`、`🪁 Spoiler Wind Lines`、`🎣 Fishing`（F6 无独立 debug 面板，符合其设计）。
- 冒烟脚本按任务要求用完即删（工作区内临时脚本已移除）。
- 备注：headless Chromium 下有既存的 WebGPU/WGSL `smoothstep(1.0, 0.3, …)` 着色器校验告警（three.js sprite 材质路径），与本次装配无关，V1 可用真实浏览器复核。

## 7. 对功能模块的最小修正（逐条列明原因）

| # | 文件:行 | 修改 | 原因（实车集成暴露） |
|---|---|---|---|
| 1 | `sources/Game/utilities/vehicleDecorationMath.js:36,44,62` | `sourcePattern` 由 `'^bodypainted(\.\d+)?$'` 改为 `'^bodypainted\.?\d*$'` | 运行时 GLB 节点名实测为 `bodyPainted001`（无点号），原正则要求 `\.` 前缀导致 hood/roof/trim 找不到兜底源网格，`setPartColor` 恒返回 false、装饰页看不到任何效果。放开可选点号后同时兼容 `bodyPainted` / `bodyPainted.001` / `bodyPainted001`。 |
| 2 | `sources/Game/VehicleDecoration.js:28-43`（辅助函数）与 `:155`（遍历条件） | `computeBodyBox` 遍历时跳过尾翼子树（未命名网格，父节点名以 `spoiler-` 开头） | 装配后 `VisualVehicle` 已建好尾翼，未命名的尾翼网格把 `bodyBox.max.y` 从设计值 0.720 抬到 0.939，导致 hood/roof 区域框整体上移、区域覆盖几何为空（控制台 `part "hood" region is empty`）。排除后 bodyBox 回到 F3 证据口径，改色即时生效。 |

两处均只影响匹配/包围盒计算，不改公开 API、存储结构或单测基线（220 全绿）。

## 8. 已知问题（交接 V1/BVC）

1. **时间倍率 select 只能表达 0/0.5/1/2/4/8**：`#debug` 滑杆可设任意 0~8 值，该值不会回填到 select（显示空选项）。属展示层限制。
2. **装饰区域覆盖件第二次改色走 direct 分支**：第一次改色生成名为 `decoration-hood` 的覆盖件后，`resolvePartTargets` 会把它当作 direct 目标；实测连续改色与 reset 的状态、覆盖件数量均正确（`red→blue→reset`：overlay 1→1→0），故未改 F3 实现。
3. **Konami 换车后装饰不自动重挂**：`KonamiCode.activate()` 会销毁重建 `VisualVehicle`，旧装饰实例仍挂在已删除底盘上。F3 已将此项交接 V0；本次未实现自动重挂，原因是 `VehicleDecoration` 每次构造都会在 `#debug` 新建同名文件夹，自动重挂会引入重复文件夹风险。建议后续给 `KonamiCode` 增加模型切换事件后，再由 V0 监听并重装。
4. **自定义歌单刷新后需重新导入**：objectURL 不可续期，UI 已显式提示（浏览器安全模型，F6 设计）。
5. **本地存储可篡改**：儿童模式与所有偏好都是本地 localStorage，属家长引导级防护（F5 已声明）。
6. **锁定终止赛事的结算界面**：`circuit.finish(true)` 的延迟 overlay 可能在遮罩之下出现结算面板，属 F5「锁定期间菜单/弹窗保持原状」的自洽行为。
7. **区域覆盖件共面描边**：hood/roof/trim 靠 polygonOffset 避免 z-fighting，极端视角可能有轻微描边（F3 风险 2）。
8. **冒烟环境**：headless Chromium 使用 WebGPU 软件路径，有既存 WGSL 告警；V1 应在真实浏览器复核渲染效果（鱼群/风线/遮罩）。

## 9. 修订小节（BVC D6/D14/儿童模式文案，2027-01-02）

针对 `v2a-bvc.md` 发现的问题做最小修复，仅改 V0 集成层与对应文案，不动各功能模块内部逻辑。

| 问题 | 修改 |
|---|---|
| D6（P2）缺「恢复自然」入口 | `index.html` Weather & time 组新增 `.js-restore-natural` 按钮（初始 `disabled`）；`Options.js` 新增 `updateNaturalCycle()`：轮询（500ms）读取 `getTimeState()`，当存在时间/天气预设或 override 时启用并加 `.is-active`，否则禁用去高亮；点击执行 `clearOverrides(3)` + `setSpeed(1)`，倍率下拉复位 `1 ×`。 |
| D14（P3，仅 `#debug`）预设被回写覆盖 | `WeatherControl.js` 新增 `_suppressDebugChange` 标志：`_syncDebug()` 回写目标对象 + `refresh()` 期间置位，时间滑杆的 `change` 回调在置位时直接忽略，避免 `jumpToProgress(当前进度)` 冲掉预设目标。用户拖动滑杆路径不受影响。 |
| D7（P3）禁用后仍显示 Cooling down | `Options.js` 剩余时间更新先判断 `status.enabled`，禁用时显示 `Kids mode off`，不再读时钟的 LOCKED 残留态。 |
| 锁屏倒计时中文（D2 口径） | `KidMode.js` 遮罩文案：锁定态改为英文 `Cooling down: m:ss`，非锁定态 `Remaining this session: m:ss`，与设置页一致；默认标题 `Kids mode`。家长说明保持英文清晰表述。 |
| D1/D10 导航无标签、装饰撞图标 | 9 个 `.js-navigation-item` 补 `title`/`aria-label`；装饰入口由 `ui/wheel.svg` 换成新建的 `static/ui/car.svg`（侧视车辆线稿），与 Circuit 区分。 |

色板灰块（D8）本轮只记录不修：装饰页未自定义部件显示 `#888888` 属展示语义问题，改动涉及 F3 模块状态读取，留待专项处理。
