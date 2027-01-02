# V2a BVC 验收证据：第一次使用视角走查（独立检查者）

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md`（V2 节点）
- 前置：V1 整体验收通过（`evidence/v1-integration.md` §13，62/62 PASS）
- 角色：独立检查者，**未修改任何业务代码**；只新增本文件与 `/tmp/gameplay-bvc/` 临时产物
- 玩家视角：第一次打开游戏的普通玩家，按「发现 → 完成一次完整目标 → 看反馈」三轮走查
- 环境：dev server `VITE_GAME_PUBLIC=1 npm run dev -- --port 5211 --strictPort`；页面 `http://127.0.0.1:5211/#debug`（传送等耗时环节）；另用 `#skip`（无调试面板）复核正常玩家路径；Playwright Chromium headless；解释器 `/Users/feixu/.meituan-catpaw/runtimes/python/versions/3.12.13/bin/python3`

## 0. 总体结论

**BVC：PASS WITH ISSUES（无 P0/P1 阻塞项）。**

> 修复后复验结论见 §9：首轮 P2/P3 已全部闭环，最终仅剩 4 条 P3 非阻塞观察。

六个功能都能被普通玩家从正常菜单发现并使用，核心任务全部可完成并获得反馈，既有玩法无回归。问题集中在**入口可发现性、文案语言一致性、以及若干反馈细节**，均为 P2/P3，不影响「能不能玩通」，但影响「第一次玩是否顺手」。

| 轮次 | 覆盖 | 结论 |
|---|---|---|
| ① 发现性与入口 | 菜单/导航/设置页/剩余时间可见性 | PASS，2 个 P2（装饰入口撞图标、文案语言混用） |
| ② 核心任务 | 垂钓全路径、天气昼夜、装饰、风线、儿童模式、歌单 | PASS，含 3 个 P2（钓点无提示、假咬钩视觉、无「恢复自然」入口） |
| ③ 结果与回归 | 结算反馈、死路/误导、六功能同开、既有功能 | PASS，4 个 P3 |

## 1. 走查条件（先说明，避免误读观测值）

- 本机 headless Chromium **没有可用 WebGPU**，运行时自动回落到 **WebGL2（swiftshader 软件渲染）**，因此帧率低、偶发数秒级着色器编译卡顿。V1 记录的既存 WGSL 告警在本机依旧存在（每次加载约 5 条 `smoothstep(1.0, 0.3, …)`，来自 three.js Sprite 材质，与本功能无关），全程 `pageerror = 0`。
- 游戏时钟为墙钟 **2 倍速**（`Ticker.scale = 2`，实测）。因此所有「毫秒级」展示时长都要除以 2 才是玩家真实感受，本文已换算。
- 音频以 `--mute-audio` 运行，「可播」以 Howler 的 `playing()` 判定，未做可听验证。
- 装饰「刷新后是否保持」按任务要求不重复深测：V1 已用真 `page.reload()` 做过 16/16 定向复验（`v1-integration.md` §13.2），本轮只从玩家角度确认「改完立刻可见 + 存储已正确写入」。

## 2. 第一轮：发现性与入口

操作路径：正常进入 → 点击右上角菜单（44×44 汉堡按钮）→ 逐项查看导航与设置页。

| 检查项 | 观察 | 结论 |
|---|---|---|
| 主菜单能找到音乐 | 左侧导航有「音符」图标入口；Options → Personalize 也有「Music playlist」按钮，两条路都通 | PASS |
| 主菜单能找到装饰 | 左侧导航有入口（图标见问题 D1）；Options → Personalize 有「Car decoration」按钮 | PASS（发现性打折） |
| 主菜单能找到天气/时间 | Options → 「Weather & time」分组：时间倍率下拉 + Dawn/Noon/Dusk/Midnight + Clear/Cloudy/Rain/Snow/Storm | PASS |
| 主菜单能找到儿童模式 | Options → 「Kids mode」分组：开关 + 剩余时间 + 说明段落 | PASS |
| 文案是否为普通玩家可懂 | 大部分为简单英文（Time speed / Weather / Kids mode / Import local audio），无「storage/objectURL/override」这类术语；但有两处问题：① 图标无文字且装饰与赛事撞图标（D1）；② 新功能内部语言混用（D2） | **ISSUE D1/D2** |
| 儿童模式剩余时间是否可见 | 设置页常驻 `Remaining this session: 9:57`；锁定后遮罩与设置页都变 `Cooling down: m:ss` | PASS |

### D1（P2）装饰入口与赛事入口共用同一图标，且导航无文字

- 现象：`Circuit` 与 `Decoration` 两个导航项都使用 `ui/wheel.svg`（`index.html:155-188`），所有导航项都没有 `aria-label`/`title`（实测 `aria=null, title=null`）；装饰页的预览区只有一行文字「Decoration」，而其它页都有预览图。
- 玩家后果：第一次打开菜单时，两个一模一样的车轮图标分别指向「赛道」和「车辆装饰」，无法区分；装饰入口还缺少预览图，进一步降低可发现性。
- 证据：`/tmp/gameplay-bvc/r1_menu_open.png`（顶部第 5、8 个图标相同）、`/tmp/gameplay-bvc/r1_menu_decoration.png`、DOM 转储 `r1_log.txt`。
- 最小修复建议：给装饰换一个独立图标（如喷漆/车顶箱图形）；给导航项补 `aria-label`/`title`；装饰预览区放一张预览图，或在预览标题旁加简短说明。

### D2（P2）文案语言口径不统一（英文界面里夹中文）

- 现象：游戏主体是英文（菜单、选项、成就、通知），但新功能的玩家可见文案分成两拨：垂钓提示与结果（`蓄力中… 松开 E 抛竿`、`等待咬钩…`、`咬钩了！按 E 收杆`、`完美收杆！ / 鲤鱼 · 常见`）与儿童遮罩倒计时（`休息一下，0:06 后再玩`）是中文；其余（含儿童模式说明、音乐占位）是英文。
- 玩家后果：对非中文玩家，中文提示读不懂（核心操作提示恰好在中文里）；对中文玩家，英文界面又成了障碍。两种口径都没有覆盖全部玩家。
- 证据：`/tmp/gameplay-bvc/r2_bite.png`、`r2_result.png`、`r6_mask.png`。
- 最小修复建议：定一种口径并统一（要么全英文，与游戏本体一致；要么全中文）。至少保证「操作提示（抛竿/咬钩/收杆）」与「设置页说明」同语言。

## 3. 第二轮：核心任务（每个功能完成一次完整目标）

### 3.1 垂钓：PASS（含 P2 钓点无提示/假咬钩视觉、P3 结算时长）

玩家路径全部用真实按键/鼠标完成（E 进入、按住蓄力松开、等待、E 收杆）。车辆用调试接口传送到北林湖畔 `(45,8)` 并停稳，属于任务允许的省时手段。

| 步骤 | 观察 | 结论 |
|---|---|---|
| 到湖边看到提示 | 靠近水边停车后**没有任何场景内提示或交互按钮**（实测 prompt 为空、`Interact` 按钮隐藏），只有按 E 才进入；进入后提示「蓄力中… 松开 E 抛竿」 | **ISSUE D13**（发现性） |
| 抛竿 | 按住 E 蓄力条出现，松开进入「等待咬钩… 出现咬钩立刻按 E」，相机切越肩 | PASS（`r2_casting.png` / `r2_waiting.png`） |
| 咬钩 | 浮漂下沉 + 提示变为「咬钩了！按 E 收杆」 | PASS（`r2_bite.png`） |
| 收杆与渔获 | 按 E 判定 perfect，结算卡「完美收杆！ / 鲤鱼 · 常见 / 41.7 cm」+ 彩带庆祝；渔获写入档案、成就事件触发 | PASS（`r2_result.png`，catalog `{counts:{common-carp:1},perfects:1}`） |
| 假咬钩反馈 | 假咬钩窗口实测 109–189 缩放 ms（约 **55–95 真实 ms**），玩家几乎看不见；在窗口内按 E 得到 `脱钩 / 假咬钩`，不会误判为成功 | PASS（文字），**视觉 ISSUE D3**（`probe_fake2_result.png`） |
| 退出继续开 | 结算卡约 **1.66 秒真实时长**后自动退出并恢复驾驶；此时再按 E 会开始新一竿 | PASS，但时长偏短（D4） |
| 死路/误导 | 未发现死路；无「关闭」按钮，退出方式为按 E 或等待自动退出，符合状态机 | PASS |

补充观测（客观数据）：
- 一次完整等待约 1.7–9.3 缩放秒（≈0.9–4.7 真实秒）+ 收杆窗口 850/420/… 缩放 ms，节奏对新手友好。
- 假咬钩结束后浮漂不下沉复位（见 D3）。
- 结算卡消失后，底部仍残留「咬钩了！按 E 收杆」提示（见 D5）。

### 3.2 天气/时间：PASS（正常路径），含 P2「恢复自然」缺失与 P3 调试态预设失效

为排除调试面板自身干扰，正常玩家路径用无调试面板的 `#skip` 复核。

| 检查项 | 观察（正常模式） | 结论 |
|---|---|---|
| 调到午夜 | 点 Midnight → 8 秒后昼夜进度 `0.475`，画面亮度 109 → **59.7**（明显变暗） | PASS（`r3b_midnight.png`） |
| 调到雷暴 | 点 Storm → 9 秒后雨/云/电场/风全部拉满（1/1/1/1），画面出现明显雨线 | PASS（`r3b_storm.png`） |
| 过渡观感 | 预设带 6–8 秒平滑过渡，不是生硬跳变 | PASS |
| 设置持久化 | 写入 `folio:weather:preset`；刷新后自动恢复预设 | PASS |
| 恢复自然是否好理解 | **设置页没有任何「恢复自然/自动」按钮**；选 Midnight 后override 强度恒为 1，时间被永久钉在午夜，只能改选其它预设（天气可切 Clear，时间没有「自然」态） | **ISSUE D6**（P2） |
| 调试态预设 | `#debug` 下点 Midnight 不生效（进度停在当前值） | **ISSUE D14**（P3，仅调试面板） |

### 3.3 装饰：PASS

| 检查项 | 观察 | 结论 |
|---|---|---|
| 改引擎盖颜色 | 色块拖色即时生效，实车引擎盖变红，弹通知「Decoration: Hood colour…」 | PASS |
| 开顶箱/前铲 | 勾选即时挂载，实车车顶出现黑箱，弹通知「Decoration: Roof box on」 | PASS（`d1_car_after.png`） |
| 玩家角度确认刷新保持 | 本轮不做深测（V1 已 16/16）；改完即写入 `folio:decoration:parts`，刷新后输入框/实车按存储恢复 | PASS（依 V1 + 存储实证） |
| 文案易懂度 | Hood/Roof/Rims/Trim 属汽车部件词，普通玩家未必分清 Rims 与 Trim | P3（D8 附带） |
| 色板真实性 | 未自定义的部件也显示灰色 `#888888`，与车漆实际颜色无关，易被误读为「当前颜色」 | **ISSUE D8**（P3） |

### 3.4 尾翼风线：PASS（主观可见性偏低，记录）

| 检查项 | 观察 | 结论 |
|---|---|---|
| 出线阈值 | 默认尾翼 variant=1；加速到 **17.67 m/s** 时 `intensity=0.219`、可见 2 条（boost 门槛 8 m/s 的观测受撞墙干扰，见 V1：boost 13.18 m/s 时 intensity 0.07） | PASS（机制生效） |
| 松油消失 | 释放后强度回落到 0、条数清零 | PASS |
| 主观可见性 | 线条非常细淡，正常行驶中基本注意不到；截图里尾迹主要来自场景风线，难以区分 | P3（D11，非缺陷，属「细微」设计取向，供决策是否加强） |

### 3.5 儿童模式：PASS（含 P3 禁用后文案）

以「家长」身份用设置页开关；用调试接口把会话缩到 5 分钟级别（任务允许的演示手段，实际配置 10 分钟）。

| 检查项 | 观察 | 结论 |
|---|---|---|
| 开启/关闭 | Options 开关默认开；关闭后立即解锁、遮罩消失、输入恢复 | PASS |
| 到点锁定 | 会话耗尽 → 全屏遮罩 + `休息一下，0:06 后再玩`，背景压暗 | PASS（`r6_mask.png`） |
| 孩子能看到什么 | 只有遮罩文字与家长说明，游戏画面变暗但可见 | PASS |
| 能否绕过（键盘） | 锁定期间 `inputs.filters=['locked']`、`player.state=LOCKED`，按 W 1.2 秒位移 0，车速 0 | PASS |
| 能否绕过（点遮罩外） | 在右上菜单按钮、屏幕底部、左侧分别真实点击，菜单均未打开（遮罩 `position:fixed; inset:0; pointer-events:auto` 拦截） | PASS |
| 冷却结束恢复 | 6 秒冷却结束自动解锁、进入新会话，遮罩隐藏 | PASS |
| 禁用后文案 | 禁用后 `locked=false`，但会话时钟的 `lockUntil` 未清，设置页剩余时间一度仍显示 `Cooling down` | **ISSUE D7**（P3） |

### 3.6 歌单：PASS

| 检查项 | 观察 | 结论 |
|---|---|---|
| 占位展示是否妥当 | We Will Rock You 一行置灰不可点，状态写明「Copyright placeholder — import your own audio」；页面顶部有版权说明与导入引导；不显示为可播 | PASS（措辞偏术语，见 D9） |
| 导入流程 | 「Import local audio」支持多选本地音频，导入后立即出现在列表并可播（自测 1 秒 WAV：`playing=true`，放完自动切下一首） | PASS（`r7_music_list.png`） |
| 播放流程 | 点条目即切歌（3 秒切碟音），有「Now playing」通知；占位条目不会被误播 | PASS |
| 刷新后 | 自定义条目需重新导入并有明确提示（浏览器安全模型，V1 已核实） | PASS |

## 4. 第三轮：结果反馈与全局回归

| 检查项 | 观察 | 结论 |
|---|---|---|
| 反馈是否清晰 | 垂钓结算卡+彩带、天气即时天空/雨线、装饰即时实车+通知、儿童模式明确倒计时、音乐有 Now playing | PASS |
| 有无死路 | 各功能都能主动退出或自动收尾；未发现卡死 | PASS |
| 误导文案/发现缺口 | 发现 4 处：装饰入口撞图标（D1）、中英文混排（D2）、假咬钩浮漂不复位（D3）、钓点无提示（D13） | ISSUE |
| 六功能同开 | 连续切换全部 9 个页面无 pageerror；驾驶/加速正常；成就页数据完整（1/44 等） | PASS（`r8_achievements.png`） |
| 既有功能回归 | 相机 V 键 1→3→1 切换正常；菜单开合正常；成就页正常；区域/通知无异常 | PASS |
| 控制台 | 六功能同开与逐页切换期间，除既存 WGSL 告警外无新增 error/pageerror | PASS |

## 5. 问题分级清单

> 分级口径：P0 阻塞核心任务 / P1 严重降体验 / P2 影响效率或造成困惑 / P3 视觉与细节。

### D1｜P2｜装饰入口与赛事入口共用同一图标，导航无文字标签

- 复现：打开菜单，看顶部第 5 个（Circuit）与第 8 个（Decoration）图标；悬停无提示。
- 证据：`r1_menu_open.png`、`r1_menu_decoration.png`；`sources/index.html:155-188`。
- 最小修复：换独立图标 + 加 `aria-label`/`title`；装饰预览区补图或文字说明。

### D2｜P2｜文案语言混用（英文界面夹中文提示）

- 复现：垂钓按 E 看提示、看结算卡；对照设置页英文。
- 证据：`r2_bite.png`、`r2_result.png`、`r6_mask.png`。
- 最小修复：统一语言口径（建议跟随本体英文或整体中文化），至少统一操作提示与设置说明。

### D3｜P2｜假咬钩的视觉陷阱：窗口过短 + 浮漂不复位 + 相机里看不见

- 复现：强制/等待一条 tier≥2 的鱼（本测 golden-koi），在假咬钩后观察浮漂；或对照 `r2b_log.txt` 中浮漂高度采样（假咬前 y≈-0.28，假咬结束后 y≈-0.32 并保持）。
- 证据：`r2b_before_fake.png`、`r2b_fake_now.png`、`probe_fake2_result.png`（结算「脱钩 / 假咬钩」）、`r2_log.txt`。
- 影响：文字提示仍然准确（真咬钩有「咬钩了！」），所以不会误判为成功；但视觉上无法分辨真假，且越肩相机里浮漂几乎不可见，属于「无效诱饵」。
- 最小修复：假咬钩结束时 `_resetBobberDip()`；并让咬钩视觉在当前相机中可辨（浮漂高亮/水花/音效）。

### D4｜P3｜垂钓结算卡展示时长偏短（约 1.66 秒真实时长）

- 复现：完成一竿，计时从结算卡出现到自动退出（实测 1.66s）。
- 证据：`r2_log.txt`（`result auto-exited after 1.66s real`）；`resultMs=3200`（缩放毫秒）÷ 2 倍速。
- 最小修复：把 `resultMs` 提到约 5000–6000（≈2.5–3 秒真实），或在卡片上给「按 E 继续」提示。

### D5｜P3｜结算期间旧提示残留

- 复现：收杆出结算卡时，底部仍显示「咬钩了！按 E 收杆」。
- 证据：`r2_result.png`。
- 最小修复：`_finish()` 里隐藏/替换 prompt。

### D6｜P2｜缺「恢复自然」玩家入口（时间被永久钉住）

- 复现：设置页点 Midnight，等待 >1 分钟，进度仍为 0.475；通读 Weather & time 分组无任何「Auto/Natural」按钮（实测控件列表只有 select + 9 个预设按钮）。
- 证据：`r3_log.txt`（`option controls` 列表、8 分钟后 `ovActive:true, ovProg:0.475`）、`r3_after_reload.png`、`r3_restored.png`（调 API 才可恢复）。
- 最小修复：在 Weather & time 增加「Auto / 恢复自然」按钮，调用 `clearOverrides(3)` + `setSpeed(1)`，并把倍率下拉复位到 `1 ×`。

### D7｜P3｜儿童模式禁用后设置页仍显示「Cooling down」

- 复现：锁定后到 Options 关闭开关；遮罩消失、输入恢复，但剩余时间文本仍在倒计时。
- 证据：`r6_log.txt`（`after parent disable: enabled=false, state='LOCKED', coolRemaining≈3.2s`）。
- 最小修复：`setEnabled(false)` 时一并清理 `lockUntilMs/lockedFlag`，或 UI 在 `enabled=false` 时显示「已停用」。

### D8｜P3｜装饰色板初始灰块不代表车身颜色

- 复现：打开装饰页（未改过任何颜色），四个色块都是 `#888888`，而车漆本身不是灰色。
- 证据：`d1_deco_ui.png`、`r1_menu_decoration.png`。
- 最小修复：初始化时读取车身/轮毂实际颜色回填；或用「未自定义」样式与「已自定义颜色」区分。

### D9｜P3｜音乐占位措辞偏术语

- 复现：打开音乐页看第四行状态文案。
- 证据：`r7_music_list.png`（「Copyright placeholder — import your own audio」）。
- 最小修复：改为更口语的表述（与 D2 的语言口径决策一并对齐）。

### D10｜P3｜导航图标无无障碍标签

- 复现：读 DOM，所有 `.js-navigation-item` 的 `aria-label`/`title` 为空（既有问题，新功能同样缺失）。
- 证据：`r1_log.txt` nav 转储。
- 最小修复：给导航项补 `aria-label`（顺带解决 D1 的可发现性）。

### D11｜P3｜尾翼风线主观可见性低

- 复现：加速到 17 m/s 以上观察车尾。
- 证据：`probe_wl.png`、`r5.log`（`17.67 m/s → intensity 0.219, visible 2`）。
- 最小修复（可选）：提高不透明度上限/长度或加轻微音效，让「加速反馈」可被感知。

### D12｜P3｜时间倍率下拉档位有限（V0 已知）

- 复现：下拉只有 0/0.5/1/2/4/8；调试滑杆设任意值不会回填。
- 证据：`r3_log.txt`（timeOptions）。
- 最小修复：下拉增补常用档（如 3/6）或允许输入任意值。

### D13｜P2｜垂钓在钓点没有任何场景内提示，首次玩家难以发现

- 复现：把车开到北林湖畔 `(45,8)` 停稳，观察画面与 DOM——没有「按 E 垂钓」提示、`Interact` 按钮隐藏（`probe_disc.py` 实测 prompt 文本为空、opacity 0），只有按下 E 后垂钓才启动。
- 证据：`probe_lake_noprompt.png`、`/tmp/gameplay-bvc/probe_disc.out`。
- 影响：任务书设想的玩家路径是「开车到湖边 → 看到提示 → 按 E」，实际第一步的「看到提示」缺失；新玩家只能靠误按 E 或查 Controls 页发现该玩法。
- 最小修复建议：在 `InteractivePoints` 注册两个钓点的交互提示（复用既有交互点机制，显示 E 键图标），或在钓鱼点附近给一个轻量气泡提示。

### D14｜P3｜（仅 #debug）时间预设被调试面板反向覆盖

- 复现：`#debug` 下打开 Options 点 Midnight → 进度停在当前值而非 0.475；直接调用 `applyPreset('time','midnight')` 返回 target 0.475，但 `dayCycles.override.progress` 变成「当前进度」（实测 0.348/0.714/0.985 三次）。
- 根因（文件:行）：`WeatherControl._syncDebug()` 用 `this._debugTime.value = 当前进度` + `binding.refresh()` 回写滑杆，tweakpane 因此抛 `change`；而 `_debugTimeBinding.on('change', e => this.jumpToProgress(e.value))` 立刻用「当前进度」再调一次 `override.start({progress: 当前}, 0)`，把刚设置的预设目标冲掉。正常模式（无调试面板）不存在该回路，实测正常。
- 证据：`probe_time5.py` / `probe_wrap.py`（捕获到两次 `override.start`：`{progress:0.475,d:6}` 后被 `{progress:<当前>,d:0}` 覆盖）、`r3_log.txt`。
- 最小修复：`_syncDebug()` 回写时抑制 change（加标志位，或改用不触发事件的赋值/刷新方式）；或让 `jumpToProgress` 忽略来自滑杆同步的回写。
- 影响边界：只在 `#debug` 会话出现；正常玩家路径不受影响（`#skip` 实测 Midnight 精确落到 0.475）。

## 6. 复现方式

```bash
cd /Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31
VITE_GAME_PUBLIC=1 npm run dev -- --port 5211 --strictPort
# 页面 http://127.0.0.1:5211/#debug （正常路径复核用 #skip）
# 走查脚本与原始日志：/tmp/gameplay-bvc/*.py、*.log、*.out、*.png
```

关键脚本：`bvc_r1_discovery.py`（发现性）、`bvc_r2_fishing.py` + `bvc_r2b_fakebite.py` + `probe_fake2.py`（垂钓）、`bvc_r3_weather.py` + `bvc_r3b_weather_normal.py`（天气，后者为正常路径）、`bvc_d1.py` + `bvc_d3/d4/d5.py`（装饰）、`bvc_r5_windlines.py` + `probe_wl.py`（风线）、`bvc_r6_kidmode.py`（儿童模式）、`bvc_r7_music.py` + `probe_music.py`（歌单）、`bvc_r8_global.py`（全局回归）、`probe_time*.py`（调试态预设根因）。

## 7. 产物索引（均在 `/tmp/gameplay-bvc/`）

| 文件 | 内容 |
|---|---|
| `r1_menu_open.png` / `r1_menu_music.png` / `r1_menu_decoration.png` / `r1_options.png` | 菜单/音乐页/装饰页/设置页（发现性） |
| `r2_casting.png` / `r2_waiting.png` / `r2_bite.png` / `r2_result.png` | 垂钓四阶段（含结算卡与残留提示） |
| `r2b_before_fake.png` / `r2b_fake_now.png` / `r2b_fake_result.png` | 假咬钩现场与判定 |
| `probe_lake_noprompt.png` | 钓点无场景提示（D13） |
| `probe_fake2_result.png` | 假咬钩判定「脱钩/假咬钩」 |
| `r3b_before.png` / `r3b_midnight.png` / `r3b_storm.png` / `r3_restored.png` | 正常路径昼夜/雷暴/恢复 |
| `d1_car_before.png` / `d1_car_after.png` / `d1_deco_ui.png` | 装饰改前/改后/设置页 |
| `probe_wl.png` / `r5_boost.png` | 尾翼风线与加速 |
| `r6_mask.png` / `r6_unlocked.png` | 儿童模式遮罩/解锁 |
| `r7_music_list.png` | 歌单与版权占位 |
| `r8_achievements.png` | 成就页回归 |
| `*_log.txt` / `*.out` | 原始观测数据与控制台 |

## 8. 限制与说明

1. headless 软件渲染下帧率极低，风线、咬钩浮漂等「快速视觉」的观感可能低估真机表现；如需裁定 D3/D11 的最终观感，建议在真实 GPU 浏览器复看。
2. 装饰刷新保持按任务要求未重复深测，引用 V1 §13.2 的 16/16 结论；本轮只验证「即时可见 + 存储写入」。
3. 音频为静音环境，只验证了加载/播放状态，未验证听感与音量平衡。
4. D14 为调试面板自身缺陷，不影响正常玩家；但因为它会让「按任务给的 `#debug` 页面走查时间预设」失败，故单独列出并给出根因。
5. 本轮未改动业务代码；工作区新增文件仅本证据文档。

## 9. 复验与最终结论（修复后，2027-01-02）

- 复验人：仍为独立检查者（未参与修复实现）。**未修改任何业务代码**，只补齐本节与 `/tmp/gameplay-bvc/fix*` 产物。
- 基线：`npm test` **224 pass / 0 fail**（本人亲跑，duration 225ms）；dev server `VITE_GAME_PUBLIC=1 npm run dev -- --port 5211 --strictPort`；页面 `#debug`（D14 需调试面板）与正常路径复核。
- 修复证据：`evidence/fix-fishing-bvc.md`、`evidence/fix-ui-bvc.md`。

### 9.1 逐项复验结果

| 编号 | 复验观察（实测值） | 结论 |
|---|---|---|
| D13（P2）钓点提示 | 北湖停车：`#fishing-spot-hint` `data-state=ready`、opacity 1、文案 `Press E to fish · Northwood Lake`；按 W 行驶中 `hidden`/opacity 0；驶出半径 `hidden`；停回 `ready` | PASS |
| D3（P2）假咬钩视觉 | golden-koi 强制命中：窗口内 `_bobberDipTarget` 峰值 **0.55**、可见涟漪 1 条；窗口结束后不再按压时，咬钩前采样 `dip=0`（**已复位**，旧版停在 0.5）；真咬钩 `dip=1`；越肩机位 `cinematic.target == 浮漂落点`（实测 `[61,8] == [61,8]`，误差 0） | PASS |
| D2（P2）文案英文化 | 提示依次 `Hold E to charge…`/`Waiting for a bite…`/`Bite! Press E to reel in`；结算卡 `Perfect catch! \| Common Carp · Common \| 54.4 cm`；失败卡 `No catch \| Too soon — that was a fake bite`；hint/提示/结算 DOM 无 CJK；成就页无 CJK | PASS |
| D4（P3）结算时长 | 实测真实展示 **2.65s**（旧 1.66s），随后自动退出恢复驾驶 | PASS |
| D5（P3）结算期残留提示 | RESULT 期间 `promptElement.opacity=0`（旧版仍显示「咬钩了！」） | PASS |
| D6（P2）Restore natural | 按钮存在；自然态 `disabled=true` 且无高亮；选 Midnight 后 `disabled=false` + `.is-active`；点击后 `tPreset=null, wPreset=null, speedFactor=1, select='1'`，3.5s 后 `ovActive=false`（时间恢复推进）；Storm 后同样可一键恢复 | PASS |
| D7（P3）禁用后文案 | 锁定后遮罩英文 `Cooling down: 0:05`；设置页关闭开关后 `locked=false`、遮罩隐藏、剩余文本 **`Kids mode off`**，1.5s 后稳定无 Cooling down 残留 | PASS |
| D14（P3，仅 #debug）调试态预设被覆盖 | `#debug` 下点 Midnight：设后 `override.progress=0.475`（旧版变成当前进度），8s 后 `progress=0.4750` | PASS |
| D1/D10（P3/P2）导航可达性 | 9 个导航项均有 `title`/`aria-label`（missing=[]）；装饰图标 `ui/car.svg` ≠ 赛事 `ui/wheel.svg` | PASS |

### 9.2 其余 P3 快速重扫（是否恶化）

| 编号 | 观察 | 结论 |
|---|---|---|
| D8 色板灰块 | 未自定义部件仍为 `#888888`（实现方明确「只记录不修」，涉及 F3 状态，不在本轮范围） | 未恶化，保持 P3 |
| D9 音乐占位措辞 | 仍为 `Copyright placeholder — import your own audio` | 未恶化，保持 P3 |
| D11 尾翼风线可见性 | 修复未触碰该模块，主观可见性维持原结论 | 保持 P3 |
| D12 时间倍率档位 | 下拉仍为 `0/0.5/1/2/4/8` | 未恶化，保持 P3 |
| 全局回归 | 复验全程 `pageerror=0`，除既存 WGSL 告警外无新增 error；设置页/菜单/垂钓切换无异常 | 无回归 |

### 9.3 剩余问题清单（仅 P3）

1. D8 装饰色板初始灰块不代表车身颜色（实现方决定只记录）。
2. D9 音乐版权占位措辞偏术语。
3. D11 尾翼风线非常细微，正常行驶几乎不可察（设计取向，供决策是否加强）。
4. D12 时间倍率下拉档位有限（V0 已知）。

### 9.4 最终结论

**BVC PASS WITH ISSUES —— 剩余问题仅为 4 条 P3 非阻塞观察（D8/D9/D11/D12），无 P0/P1/P2。**

首轮所有 P2（D1、D2、D3、D6、D13）与相关 P3（D4、D5、D7、D10、D14）均已复验通过；六个功能对第一次使用的玩家均可发现、可完成、反馈清晰；既有玩法无回归；`npm test` 224/224。达到可发布标准，P3 可按优先级排期处理，不构成阻塞。

### 9.5 复验产物索引（均在 `/tmp/gameplay-bvc/`）

| 文件 | 内容 |
|---|---|
| `fixA.log` / `fixA.out` / `fixA_*.png` | UI 修复复验（导航标签/图标、Restore natural、D14、儿童模式文案） |
| `fixB.log` / `fixB_*.png` | 钓点提示、文案英文化、结算时长与遮挡 |
| `fixC.log` / `fixC_fake_result.png` / `fixC_achievements.png` | 假咬钩下沉/复位、失败文案、语言扫描 |
| `fixD.log` | 不按压时浮漂跨假咬钩复位、P3 重扫 |
| `fixE.out` | 自然态绝对进度推进（`+0.010479`）采样 |
| `fix_d13_hint_parked.png` / `fix_d3_bite.png` / `fix_d3_after_fake.png` | 实现方同主题截图（可交叉对照） |

### 9.6 复验限制

1. 仍在 headless 软件渲染下进行，快速视觉（涟漪/光环）的观感可能低估真机表现；建议真机 GPU 浏览器最后确认一次 D3 观感。
2. D3 的「假咬钩」用强制鱼种 + 程序化在窗口内按键复现；未做真实手速玩家统计。
3. 音乐、装饰刷新保持等复验沿用既有结论，未重复深测。
