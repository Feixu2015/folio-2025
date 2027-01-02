# 驾驶与操控 · 结构化事实清单

> 范围：folio-2025「怎么开、车怎么样、视角怎么切」。本文件只做事实摘录，不做评价。
> 口径：结论后附 `relative/path/file.js:起止行号`；无法从代码确认的写「未验证」。
> 工作目录：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`

---

## 玩法点 1：输入方式总览（键鼠 / 触屏 / 手柄三选一，自动识别）

**说明**
游戏同时接入键盘、鼠标、触屏和手柄，但同一时刻只有一种「模式」生效，由最后使用的设备自动切换（用鼠标/键盘操作会切回键鼠模式，按手柄任意键切到手柄模式，触摸屏幕切到触屏模式）。三种模式的按键说明分别显示在菜单 Controls 的三个标签页里。触屏模式下屏幕下方才会出现虚拟按钮。

**操作/触发方式**
不用手动选择设备。动一下鼠标或按一个键盘键 → 键鼠模式；按手柄键 → 手柄模式；手指触摸 canvas → 触屏模式（同时激活屏幕按钮）。设备图标资源也按平台区分（键鼠图、触屏图、手柄图，含 PlayStation/Xbox 两套图标）。

**证据**
`sources/Game/Inputs/Inputs.js:13-15`（三种模式常量）、`63-113`（键鼠/手柄注册）、`115-135`（指针）、`137-146`（滚轮）、`302-326`（模式切换与触屏按钮联动）；`sources/index.html:319-339`（Controls 三个标签页文案）、`static/ui/controls/mouse-keyboard.svg`、`touch.svg`、`gamepad.svg`、`gamepad-cross/square/circle/triangle.png|webp`。

---

## 玩法点 2：键盘完整按键映射（含 Controls 原文）

**说明**
键盘用 WASD/方向键开车，另有加速、刹车、跳跃（悬挂）、转向灯联动、互动、鸣笛、重生、地图、静音、悄悄话、尾翼切换、切视角等。控制表白纸黑字列出的条目如下（原文摘录，逐条对应代码绑定）：

Mouse Keyboard 标签页（`sources/index.html:344-403`）原文：
- `WASD` or `ARROWS` — `Move around`
- `SHIFT` — `Boost`
- `CTRL LEFT` or `B` — `Brake`
- `SPACE` — `Jump`
- `ENTER` — `Interact`
- `M` — `Map`
- `L` — `Mute`
- `T` — `Post a whisper`
- `R` — `Respawn`
- `NUM KEYS`/`NUM PAD` — `Activate hydraulics`
- `LEFT CLICK (DRAG)` — `Move camera`
- `V` — `Change camera`
- `H` — `Honk`

**操作/触发方式**
代码中实际绑定（`sources/Game/Player.js:220-239`）：前进 = `ArrowUp`/`KeyW`；后退 = `ArrowDown`/`KeyS`；左转 = `ArrowLeft`/`KeyA`；右转 = `ArrowRight`/`KeyD`；增压 = 左/右 `Shift`；刹车 = `KeyB`/左 `Ctrl`；重生 = `KeyR`（仅「漫游」状态生效）；悬挂/弹跳 = `Space` 或小键盘 `5`；四轮悬挂分档 = 小键盘 `1..9` 与数字键 `1/2/3/4` 组合；互动 = `Enter`/`KeyE`/`KeyF`；鸣笛 = `KeyH`。视角：`KeyV` 切换（`sources/Game/View.js:133-135`）；地图 = `KeyM`（`sources/Game/Map.js:140`）；静音 = `KeyL`（`sources/Game/Audio.js:683`）；悄悄话 = `KeyT`（`sources/Game/World/Whispers.js:430`）；尾翼 = `KeyY`（`sources/Game/World/VisualVehicle.js:159-161`，注意不是 Controls 里没写的 T，见玩法点 13）；关闭/暂停 = `Esc` / 手柄 `Start`（`sources/Game/ClosingManager.js:16-17`）。

**证据**
`sources/Game/Player.js:220-239`、`sources/Game/View.js:133-135`、`sources/Game/Map.js:140`、`sources/Game/Audio.js:683`、`sources/Game/World/Whispers.js:430`、`sources/Game/World/VisualVehicle.js:153-177`、`sources/Game/ClosingManager.js:15-18`；UI 原文 `sources/index.html:344-403`。

---

## 玩法点 3：手柄完整按键映射（含 Controls 原文）

**说明**
支持标准映射手柄，并针对 PS5 手柄在 Windows/macOS Firefox 下的非标准映射做了兼容（通过摇杆轴把 L2/R2、十字键识别成按钮）。控制表 Gamepad 标签页（`sources/index.html:432-517`）原文：

- `B`（Xbox）/ `circle`（PlayStation）— `Boost`
- `Y` / `triangle` — `Jump`
- `X` / `square` — `Brake`
- `A` / `cross` — `Interact / Exit`
- `LT` / `L2` — `Accelerate`
- `RT` / `R2` — `Backward accelerate`
- `LB / RB` / `L1 / R1` — `Hydraulics`
- `Joystick Left` — `Turn wheels`
- `Joystick Left (press)` — `Honk`
- `Joystick Right` — `Move camera`
- `Joystick Right (press)` — `Zoom in/out`
- `Select` — `Reset`
- `L3 (hold)` — `Change camera`
- `Start` — `Pause`

**操作/触发方式**
左转/右转/十字键上下 = 方向（`Gamepad.up/down/left/right`），其中 `up`=前进、`down`=倒车（`Player.js:221-224`）；`r2`=前进、`l2`=倒车（同上）；`circle`=增压、`square`=刹车（`225-226`）；`select`=重生（仅漫游，`227`）；悬挂：`triangle`=四轮高压（跳跃），`r1`/`l1`=右/左侧悬挂（`228-232`）；互动 = `cross`（`237`）；鸣笛 = `l3` 短按（`238`）。切视角 = **长按 L3 ≥ 0.4 秒**（短按仍是鸣笛），见 `sources/Game/View.js:764-781`。距离缩放 = 按下右摇杆（`Gamepad.r3`），见 `sources/Game/View.js:507-543`、`1103-1109`。

**证据**
`sources/Game/Inputs/Gamepad.js:28-90`（按键/摇杆映射表）、`92-93`（死区 0.2/0.2）、`95-106`（PS5 手柄识别）、`167-197`（摇杆转圆形坐标+死区）、`300-314`（识别 Xbox/PlayStation 显示对应图标）；`sources/Game/Player.js:221-238`；`sources/Game/View.js:764-781`；UI 原文 `sources/index.html:432-517`。

---

## 玩法点 4：触屏操作方式（含 Controls 原文）

**说明**
触屏没有实体按键，靠「单指虚拟摇杆 + 双指手势 + 屏幕按钮」组合。虚拟摇杆是画在地面上的一个圆环（不是固定在屏幕角落的 UI），随车移动，推得越远车速越快，反方向推即倒车。控制表 Mobile Tablet 标签页（`sources/index.html:406-429`）原文：

- `One finger` — `Move the car`
- `Two fingers` — `Move camera / zoom`
- `Tap (on the car)` — `Jump`
- `Camera button` — `Change camera`

**操作/触发方式**
单指在车体周围按下并拖动 = 开车（进度按距离三段：近端为低、外端为全速；`Nipple.js:176` 的 `progress` 决定油门，`Player.js:583` 用三次方放大），偏离车头方向过多自动变成倒车（`Player.js:593-597`）。轻点（tap，未推出半径）= 悬挂四轮高压 0.2 秒，等同跳跃（`Player.js:309-326`、`Nipple.js:140-148`）。双指 = 默认机位平移/缩放，追尾机位下只缩放（见玩法点 10）。屏幕按钮：`Interact`、`Camera`、`Unstuck`（卡住时才出现），定义在 `sources/index.html:66-76`，显隐由 `InteractiveButtons` 管理（`sources/Game/Inputs/InteractiveButtons.js:16-37`、`98-114`）。

**证据**
`sources/Game/Inputs/Nipple.js:130-198`（单指驾驶/倒车/点击跳跃判定）、`200-229`（跳跃动画）；`sources/Game/Inputs/Pointer.js:62-119`（触摸平均点与捏合）、`136-170`（捏合距离/比例）；`sources/Game/Player.js:572-598`（摇杆驾驶）、`309-326`（点按跳）；`sources/index.html:66-76`、`406-429`；`sources/Game/Inputs/InteractiveButtons.js:16-37`。

---

## 玩法点 5：车辆驱动方式与动力手感

**说明**
车辆是Rapier 物理世界的「轮式车辆控制器」：四个轮子**都带驱动力**（等于四驱），只有前两个轮子（车体系 +X 为车头）负责转向。动力是「踩油门给推力、松油门有轻微拖滞」的街机式模型，极速是软上限——超过目标速度后推力自动衰减，不会瞬间断油。车身为三块碰撞体（主体、顶盖、保险杠），重心压得很低（主体碰撞体质心偏下）。

标称数值（可在调试面板实时调）：转向角幅度 `0.5`（约 28.6°）；基础推力 `300`；增压倍数 `2`（即增压时推力 ×3）；常规极速 `5`；增压极速 `40`；制动力 `35`；松油拖滞 `0.06`；反打制动 `0.4`。速度由车速向量除以帧时长得到，单位是 m/s，所以常速约 18 km/h、增压约 144 km/h（换算值，代码只存 m/s）。

**操作/触发方式**
前进：`W`/↑/手柄 `RT(R2)`/触屏往前推；倒车：`S`/↓/手柄 `LT(L2)`/触屏往后推；增压：`Shift`/`circle`。刹车时会把油门清零并抱死四轮（`Player.js:550-554`）。行驶中直接挂倒挡不会立刻倒车：车速 >0.5 m/s 且油门方向与当前前进方向相反时，先按 `reverseBrake=0.4` 制动、推力归零，等车速掉下来后才反向（`PhysicsVehicle.js:470-480`）。冰面（水面浮冰）会把轮胎摩擦从 0.9 降到最低 0.04，出现打滑（`PhysicsVehicle.js:498-507`）。

**证据**
`sources/Game/Physics/PhysicsVehicle.js:14-21`（全部动力参数）、`87-109`（车身碰撞体）、`140-152`（轮参数：半径 0.4、摩擦 0.9、最大悬挂力 150、最大行程 2、侧向刚度 3）、`457-513`（推力/制动/转向/冰面）、`515-531`（速度口径）；`sources/Game/Player.js:522-599`（输入→油门/刹车/转向）。

---

## 玩法点 6：悬挂 /「液压」与跳跃

**说明**
四个轮子的悬挂高度与硬度分三档，由玩家实时切换：`low` 0.88 / `mid` 1.23 / `high` 1.63（硬度 20/30/40）。默认为四台 low。控制表把 `Space` 叫 `Jump`（四轮同时拉到 high，即原地起跳），把小键盘叫 `Activate hydraulics`（按角落地单独抬升，做「低趴/抬轮」姿态）。鸣笛时会随机把一个轮子短暂压到 mid 再弹回，形成一个小动作。

**操作/触发方式**
跳：`Space` / 手柄 `triangle` / 触屏在车上轻点。抬单边或单角：小键盘 `8/2/6/4`（前后左右两侧）、`7/9/3/1`（四角），或数字键 `2/3/4/1`；手柄 `r1`/`l1` 抬右侧/左侧（`Player.js:228-236`）。触屏点按 = 四轮 high 持续 0.2 秒（`Player.js:309-326`）。视觉上车轮和悬挂弹簧会随真实悬挂长度伸缩、偏转（`VisualVehicle.js:508-520`）。

**证据**
`sources/Game/Physics/PhysicsVehicle.js:31-40`（三档高度/硬度）、`491-496`（每帧写入四轮悬挂）；`sources/Game/Player.js:260-326`（悬挂组合逻辑与触屏点按）；`sources/Game/World/VisualVehicle.js:310-347`、`482-524`（车轮/悬挂视觉）；`sources/index.html:360-362`、`384-386`、`444-449`、`479-484`。

---

## 玩法点 7：翻滚判定、卡住与翻车复位

**说明**
车辆持续监测三件事：是否倒扣、是否被卡住、是否在空中完成了翻转。倒扣判定用车体「上方向」与世界下方向的夹角占比，超过阈值 0.3 即算倒扣。倒扣后不会立刻救援，而是等 3 秒仍倒扣就自动施加一个翻转冲量（向上猛抬 + 绕水平轴扭矩，根据当前姿态选方向）。卡住判定：油门开度 >0.5 的状态下连续 3 秒位移 <0.5 m，就认为被卡住，触屏会弹出 `Unstuck` 按钮。翻车/空翻成就：四轮全部离地期间累计的横滚角超过 5 rad（约 286°）且俯仰角不大，落回地面算一次前/后空翻。

**操作/触发方式**
自动：倒扣 3 秒自动翻回来（`Player.js:358-383`）；卡住 3 秒触屏出现 `Unstuck`，点了直接重生（`Player.js:395-409`）。手动：随时按 `R`/手柄 `Select` 回最近重生点（见玩法点 8）。另外「献祭祭坛」区域会把玩家判定为死亡：锁定操作 2 秒后重生（`AltarArea.js:406` → `Player.js:490-501`）。

**证据**
`sources/Game/Physics/PhysicsVehicle.js:232-260`（倒扣阈值与事件）、`262-314`（卡住判定）、`344-438`（空翻检测与翻转冲量）、`446-455`（moveTo 清速度）；`sources/Game/Player.js:345-410`（救援流程）、`490-501`（die）；`sources/Game/World/Areas/AltarArea.js:406`。

---

## 玩法点 8：重生点机制（Respawns）

**说明**
世界里有 18 个命名重生点（从参考模型读取：cookie、landing、altar、bonfire、projects、lab、career、social、bridge、toilet、controls、bowling、onlyFans、circuit、timeMachine、behindTheScene、achievements、test）。默认出生点是 `landing`。重生时车的 XZ 取重生点，Y 强制设为 4（从 4 米高处落下），朝向取重生点的 Y 旋转。手动重生默认回到「离当前位置直线最近」的重生点（不是固定回 landing）。重生过程带一层全屏遮罩淡入淡出。

**操作/触发方式**
键盘 `R` / 手柄 `Select`（仅漫游状态；赛道状态下 `R` 是「重跑赛道」，见 `CircuitArea.js:657-658`）；地图（`M`）上点地点名；菜单 Options 里的 Respawn 按钮（`Options.js:42-51`）；触屏 `Unstuck` 按钮；死亡后自动重生。赛道内若掉出边界也会自动重生回赛道点（`CircuitArea.js:1663-1668`）。

**证据**
`sources/Game/Respawns.js:14-38`（读取名称与位置，Y=4）、`40-48`（getDefault=landing）、`50-67`（getClosest）；`sources/Game/Player.js:242-251`（R 键）、`469-488`（respawn 流程）；`sources/Game/Map.js:60-87`；`sources/Game/Options.js:42-51`；`sources/Game/World/Areas/CircuitArea.js:657-658`、`1663-1668`；重生点名称实测来自 `dist/respawns/respawnsReferences.glb`（18 个 `respawn*` 节点）。

---

## 玩法点 9：默认远景视角（高度 / 距离 / 跟随逻辑）

**说明**
默认机位是一个固定方位的高处远景：相机始终位于「焦点（车的位置，经平滑）」加上一个固定球坐标偏移，俯视全场景，**只跟着车的位置走，不跟车头方向转**（车掉头时相机会留在原方位，看起来像车在画面里转身）。球坐标参数：俯角 φ = 0.31π（最高画质档；低画质档 0.27π），方位角 θ = 0.25π，半径在 15~30 m 之间，默认缩放档 0.6（半径约 21 m）。FOV 25（窄视野，长焦压缩感）。**最高画质档**下，车开得越快镜头拉得越远（速度 5→40 之间线性增加「拉远」量，幅度 −0.4）；低画质档无此效果。玩家可以拖拽画面平移焦点（松手后有磁吸回车的 weak 拉力），或用滚轮调整半径。

**操作/触发方式**
打开页面即是该视角。左键拖拽（或手柄右摇杆）平移看周围；滚轮缩放（默认机位下半径 15~30 m）；`V`/触屏 Camera/手柄长按 L3 切到追尾机位。上第一课：首次能开车时会弹一次引导提示（见玩法点 11）。

**证据**
`sources/Game/View.js:495-555`（zoom：baseRatio 0.6、灵敏度 0.05、速度拉远 −0.4/5→40）、`557-581`（球坐标：phi = `quality.level === 0 ? 0.31π : 0.27π`，level 0 = 最高画质；theta 0.25π、半径 15–30）、`617-643`（相机 FOV 25/near 0.1）、`1084-1125`（半径插值、位置与 lookAt）、`1111-1117`；`sources/Game/Quality.js:12-13`（移动端 level 1、桌面 level 0）；`sources/Game/utilities/chaseCameraMath.js:34-36`；侦察实测（距离约 29 m、俯角约 34°）见 `docs/plans/2027-01-01-behind-car-chase/specs/chase-behind-camera-spec.md:34`。

---

## 玩法点 10：车尾追拍视角（切换 / 跟随车头 / 距离调整）

**说明**
这是本项目刚改造完的第二个机位：相机落在车的**后上方**，由后往前看，能看到整个车尾和车身侧面。它跟随的是**车头朝向**而不是速度方向——倒车时相机仍然跟在车尾。跟随只算左右偏航（yaw），不算俯仰和侧倾，所以翻车倒扣时画面不会天旋地转。进入机位的一瞬间会把初始方位对齐到当前车头方向，再做 0.55 秒的平滑过渡（缓动 + 弧线），不会跳变。参数：相对车的偏移 `(−4.5, +2.2, +0.8)` m（后 4.5、高 2.2、右偏 0.8），注视点在车前 1.0 m、高 0.2 m，FOV 55、near 0.1。距离可用滚轮/右摇杆按压/双指捏合调整，范围是名义距离的 0.6~1.4 倍（最近约 3 m、最远约 7.1 m）。

**操作/触发方式**
切入：键盘 `V`；触屏点屏幕下方居中的 `Camera` 按钮；手柄长按 `L3` 约 0.4 秒（短按仍是鸣笛）。再按一次切回远景。调距离：滚轮（默认机位是调半径，追尾机位是调车距）；手柄按下右摇杆（r3）持续调整（奇数次按压拉近、偶数次拉远）；触屏双指捏合。调试面板可改 offset/FOV/距离等滑杆（仅 debug）。

**证据**
切换输入与策略：`sources/Game/View.js:132-161`（toggleMode 只在 DEFAULT↔CHASE 间循环，MODE_FREE 仅调试可达）、`764-781`（L3 长按 0.4 s）、`783-791`（触屏按钮显隐）；参数与跟随：`sources/Game/View.js:645-695`（offset/target/FOV/zoom）、`697-734`（锚点阻尼 + yaw 最短弧阻尼 + 眼位/注视点 + 地面钳制）、`736-759`（0.55 s 过渡）、`1103-1109`（r3 调距离）；纯函数与测试：`sources/Game/utilities/chaseCameraMath.js:43-136`、`tests/chase-camera-math.test.mjs:58-63`（模式值 1/2/3）、`365-391`（距离缩放 0.6~1.4）；规格：`docs/plans/2027-01-01-behind-car-chase/specs/chase-behind-camera-spec.md:13-16`、`39-66`；验收实测（转向 45°–53° 稳态误差 <1°、8/8 角点入画）：`docs/releases/release-note-2027-01-01-behind-car-chase.md:18-23`。

---

## 玩法点 11：第一次触发时的操作提示（三条一次性提示）

**说明**
共有三条与驾驶/视角直接相关的提示，全部是**每次会话各弹一次**（刷新页面重新出现），不写存档。措辞按当前设备自动切换说法：

1. 首次能开车时（片头结束、进入可驾驶状态）：标题 `Camera`，正文 `<按当前设备的切视角说法> to switch views`，持续 5 秒。
2. 第一次切到车尾追拍：标题 `Behind the car`，正文 `… to go back`，持续 4 秒。
3. 第一次切回远景：标题 `Far view`，正文 `… to switch views`，持续 4 秒。

设备说法原文：键鼠 `Press V`；触屏 `Tap Camera`；手柄 `Hold L3`。通知采用游戏统一的短句风格，同一个 id 在排队中重复触发会被丢弃（防刷屏）。

**操作/触发方式**
无需操作，满足条件自动弹出。触发条件是「输入过滤器包含 wandering 或 racing」（片头播放或菜单打开时不弹）。

**证据**
`sources/Game/View.js:258-267`（viewTogglePhrase 三平台措辞）、`271-285`（chase 提示，id `chaseView`）、`287-301`（default 提示，id `defaultView`）、`307-325`（首驾引导，id `viewToggleGuide`）；去重机制 `sources/Game/Notifications.js:59-77`；触发条件来源 `sources/Game/Reveal.js:173-175`（片头结束加 wandering 过滤器）；文案风格依据 `快速开始.txt:22`、`docs/plans/2027-01-01-behind-car-chase/task-book.md:35-39`。

---

## 玩法点 12：车辆涂装自定义（颜色怎么换）

**说明**
车漆不是随意调色板，而是**成就奖励**：菜单 → Achievements → Rewards，一共 6 款（红=默认、橙、白、黑、火焰、深渊星空），按成就总进度解锁，点头像即换装，并发音、存档到 `localStorage`（下次进游戏保持）。涂装材质同时应用到车身外壳、四只喷漆轮毂，以及尾翼的鸭尾款（鸭尾与车身严格同色、同步换色）。拉力/GT 尾翼的翼面保持近黑深色，不随涂装。

**操作/触发方式**
菜单里点奖励图标换装（无需按键）。 Konami 秘籍换车型后涂装监听会正确解绑重建，不会越换越卡。

**证据**
`sources/Game/World/VisualVehicle.js:179-303`（6 款涂装材质、changeTo 推到车身/轮毂/鸭尾、奖励回调）、`sources/Game/Achievements.js:169-248`（奖励解锁/点击/存档）、`sources/index.html:533-576`（奖励按钮列表）、`sources/Game/World/VehicleSpoiler.js:121-128`（setBodyPaint 只推鸭尾）；清理逻辑 `sources/Game/World/VisualVehicle.js:41-83`。

---

## 玩法点 13：尾翼系统（4 款、Y 键、通知、调试面板）

**说明**
车尾有 4 种造型循环：`0 No spoiler`（无）、`1 Ducktail`（鸭尾，默认，车身同色）、`2 GT wing`（双立柱中等翼面，深色）、`3 Rally wing`（高位大翼面 + 两端端板，深色）。安装位置不是写死的，而是按各自车身包围盒比例算出（尾部最远处内收 6% 车长、甲板高度在车高 72% 处、半展长 = 车宽 42% 并钳制在 0.55~0.85 m），所以默认车和 Konami 换出的复古车都能贴合。切换状态存在 `game` 上，换车后保留当前选择。

**操作/触发方式**
按 `Y`（键盘）循环切换，方向固定递增、到头回到「无」。每次切换弹一条短提示 `Spoiler: <款式名>`（4 秒）。调试面板有 `vehicleSpoiler` 文件夹，内含 `variant` 下拉（0–3）可直接选。切换时旧款网格隐藏、新款显示，资源随换车销毁（几何体去重释放；鸭尾材质是车身共享材质，绝不重复释放）。

注意一处不一致：任务书最初定 `T` 键，但 `T` 已被「Post a whisper」占用，实际改用 `Y`；而 Controls 控制表里**没有**尾翼这一条（只写了悄悄话 T）。这是文档与实现的已知偏差，不是隐藏彩蛋。

**证据**
`sources/Game/World/VehicleSpoiler.js:17`（默认 ducktail）、`60-72`（建四组）、`139-218`（三款造型尺寸）、`220-245`（调试下拉）、`247-272`（setVariant/next + 通知）、`274-314`（destroy 资源清理）；`sources/Game/utilities/vehicleSpoilerMath.js:9-14`（款式表）、`17-21`（循环）、`27-46`（安装公式）；`sources/Game/World/VisualVehicle.js:153-177`（Y 键绑定）；切换键改动原因见 `docs/releases/release-note-2027-01-01-vehicle-spoiler.md:25-27`；`docs/plans/2027-01-01-vehicle-spoiler/task-book.md:23-33`（原计划 T）；控制表缺条目见 `sources/index.html:376-378`（只有悄悄话 T）。

---

## 玩法点 14：轮胎痕迹与加速尾焰

**说明**
车开过地面会留下两条淡淡的轮胎印（每条轮子一条），只记录「贴地时」的轨迹，离地段的痕迹自然中断；整套痕迹画在一张 512×512 的俯视图上，只覆盖车周围 40 m 范围，超出即被裁掉，因此是「局部贴纸」而非全图记录。增压（Boost）时车尾左右各喷出一条发光尾焰，尾焰会随时间变淡消失，并伴随能量格动画（车身能量件依次亮起）。

**操作/触发方式**
正常行驶自动留痕（无需按键）；按住增压（`Shift`/`circle`/触屏推满）且确实在加速、朝前时出现尾焰与速度线特效；跳跃/腾空时痕迹断开。

**证据**
`sources/Game/Tracks.js:11-13`（512 分辨率、40 m 范围）、`64-74`（增删轨道）、`94-249`（Track：贴地才记录、按距离/时间节流、尾端渐隐）；`sources/Game/Trails.js:38-58`（32 段、距离节流 0.4）、`142-183`（衰减与写入 alpha）；挂载与应用：`sources/Game/World/VisualVehicle.js:305-308`、`343`、`429-447`、`522-527`（四条轮迹 + 车身主痕迹）、`576-593`（尾焰与能量动画）；速度线：`sources/Game/Player.js:610-616`、`sources/Game/View.js:1225-1232`。

---

## 玩法点 15：鸣笛与灯光反馈

**说明**
鸣笛是一个长循环喇叭音，按下时音量起来、松开回落；同时随机把一个悬挂短暂压低再弹回（像点头）。转向有转向灯：打左/右时对应侧转向灯以 0.8 秒间隔闪烁，回正后熄灭。刹车时刹车灯与尾灯亮起；倒车时尾灯以普通亮度常亮。这些反馈都是视觉/听觉层面的，不影响操控。

**操作/触发方式**
鸣笛：`H` / 手柄左摇杆短按（L3）。转向灯：按左/右转即触发。刹车灯/倒车灯：刹车或倒车自动亮。

**证据**
`sources/Game/Player.js:70-81`（horn 注册与开关）、`253-258`（honk 事件）、`503-520`（鸣笛压悬挂 + 成就）；`sources/Game/World/VisualVehicle.js:349-404`（转向灯）、`406-410`（尾灯材质）、`543-574`（刹车/倒车灯）；`H`/`l3` 绑定 `sources/Game/Player.js:238`；控制表 `sources/index.html:396-398`、`490-492`。

---

## 玩法点 16：与驾驶相关的其他提示/通知文案（原文汇总）

**说明**
除玩法点 11 的三条视角提示外，和「开车」直接相关的通知还有：

- 尾翼切换：`Spoiler: No spoiler` / `Spoiler: Ducktail` / `Spoiler: GT wing` / `Spoiler: Rally wing`（`sources/Game/World/VehicleSpoiler.js:269`）。
- 成就达成（例如完成尾翼相关行为会推进成就，达成时弹 `` 标题 + `x / x` 进度条，点击直达成就菜单）：`sources/Game/Achievements.js:454-478`。
- 服务端连接/断开、正在播放的音乐名：`sources/Game/Server.js:69,92`、`sources/Game/Audio.js:227`（风格基线，非驾驶专属）。
- 首次进入落地区若出现「查看操作」交互点，点击会打开 Controls 菜单并**按当前设备自动选中对应标签页**（手柄→Gamepad、键鼠→Mouse Keyboard、触屏→Mobile Tablet）：`sources/Game/World/Areas/LandingArea.js:85-118`。

**证据**
见上；通知统一入口与去重 `sources/Game/Notifications.js:59-77`。

---

## 已读文件清单

实际精读的文件（行数为该文件总行数）：

| 文件 | 行数 |
|---|---|
| `sources/Game/Inputs/Inputs.js` | 333 |
| `sources/Game/Inputs/Keyboard.js` | 48 |
| `sources/Game/Inputs/Pointer.js` | 195 |
| `sources/Game/Inputs/Wheel.js` | 16 |
| `sources/Game/Inputs/Gamepad.js` | 437 |
| `sources/Game/Inputs/Nipple.js` | 278 |
| `sources/Game/Inputs/InteractiveButtons.js` | 114 |
| `sources/Game/InputFlag.js` | 216（与驾驶无关，仅确认） |
| `sources/Game/Player.js` | 676 |
| `sources/Game/Physics/Physics.js` | 314 |
| `sources/Game/Physics/PhysicsVehicle.js` | 590 |
| `sources/Game/Physics/PhysicsWireframe.js` | 58（调试线框，与驾驶无直接关系） |
| `sources/Game/World/VisualVehicle.js` | 602 |
| `sources/Game/World/VehicleSpoiler.js` | 315 |
| `sources/Game/utilities/chaseCameraMath.js` | 136 |
| `sources/Game/utilities/vehicleSpoilerMath.js` | 46 |
| `sources/Game/utilities/maths.js` | 184 |
| `sources/Game/Respawns.js` | 67 |
| `sources/Game/Tracks.js` | 250 |
| `sources/Game/Trails.js` | 183 |
| `sources/Game/Menu.js` | 284 |
| `sources/Game/Title.js` | 104（浏览器标题动画，与驾驶无关） |
| `sources/Game/Notifications.js` | 175 |
| `sources/Game/View.js` | 1233（重点 1-340、495-1011、1013-1233） |
| `sources/Game/Achievements.js` | 精读 169-248、440-499 |
| `sources/Game/ClosingManager.js` | 110 |
| `sources/Game/Options.js` | 精读 30-69 |
| `sources/Game/Map.js` | 精读 60-99 |
| `sources/Game/Game.js` | 精读 200-244 |
| `sources/Game/Reveal.js` | 精读 100-179 |
| `sources/Game/World/Areas/LandingArea.js` | 精读 85-134 |
| `sources/Game/World/Areas/AltarArea.js` | 精读 395-415 |
| `sources/index.html` | 903（重点 66-76、314-521） |
| `快速开始.txt` | 30 |
| `docs/plans/2027-01-01-behind-car-chase/specs/chase-behind-camera-spec.md` | 214 |
| `docs/plans/2027-01-01-behind-car-chase/task-book.md` | 108 |
| `docs/plans/2027-01-01-vehicle-spoiler/task-book.md` | 83 |
| `docs/releases/release-note-2027-01-01-behind-car-chase.md` | 58 |
| `docs/releases/release-note-2027-01-01-vehicle-spoiler.md` | 84 |
| `tests/chase-camera-math.test.mjs` | 495 |
| `tests/vehicle-spoiler.test.mjs` | 122 |

辅助：`dist/respawns/respawnsReferences.glb`（只读字符串提取重生点名称，共 18 个）；`docs/plans/2027-01-01-gameplay-summary/task-plan.md`（未精读，仅确认目录）。

---

## 未验证/存疑清单

1. **最高速度的推算**：`topSpeed=5`、`topSpeedBoost=40` 是代码标称值，速度由「速度向量 ÷ 帧时长」得出（m/s），换算成 km/h 是 18/144。代码里没有写「这就是设计时速」的注释，也没有实车测速数据；且调试面板滑杆 `topSpeedBoost` 上限只有 20，与默认值 40 不一致（`PhysicsVehicle.js:53-54`）。**未验证**实际提速体感。
2. **加速度量级**：只有推力/制动的参数（300/35）与公式，没有 0→极速的实测时间或 G 值；车身质量约 2.5（由碰撞体 `mass: 2.5` 推断），但 `chassis.mass` 由物理体实测，未单独核对。**未验证**。
3. **默认机位的「跟随」细节**：默认机位只跟位置、不跟车头，这一点代码明确；但「速度越快拉越远」的速度区间（speedEdge 5→40）在常规速度（≤5 m/s）下不会生效，只有增压时才可能触发，**未验证**该效果在常规驾驶中是否可见。
4. **手柄右摇杆**：`快速开始.txt:20` 写「手柄右摇杆」可调距离，但代码里调距离的是「按下右摇杆」（r3），右摇杆本身在默认机位是平移地图/焦点；控制表 `Joystick Right (press) — Zoom in/out` 才是准确说法。**文档与实现口径不完全一致**，已在玩法点 10 说明。
5. **`MODE_FREE`（自由相机）**：代码保留但生产不可达（仅调试面板），切换逻辑、过渡对它仍然有效；本次未验证其行为，也未确认普通玩家是否真的完全无法触发。
6. **落水后的行为**：物理层对「低于水面」的物体加大阻尼（`Physics.js:245-260`），底盘碰撞体传了 `waterGravityMultiplier: 0` 但该字段当前未被使用（重力缩放代码被注释），因此车在水里下沉/浮起的手感、以及是否有「落水自动救援」均**未验证**；只确认可按 `R` 手动重生。
7. **触屏点按跳跃的命中区域**：`Nipple` 用射线与车体平面求交，`inRadiusLow` 判定基于按下时进度为 0；「点车上」的实际命中容差未做真机验证（沙箱无触摸流）。
8. **「双指拖动」在追尾机位的行为**：代码明确禁止平移只允许缩放（`View.js:996-1007`），触屏控制表仍写 `Two fingers — Move camera / zoom`，属已知措辞未同步（release note 已列为 P3）。**已确认是差异，不是 bug 结论**。
9. **响应式/其他平台的兼容性**：PS5 手柄在 Chrome/Safari（standard 映射）与 Firefox（特殊映射）都覆盖了，但 macros 未实机验证；触屏与手柄的真机切换、双指捏合手感均未验证（release note 已列为真机复验项）。
10. **`InputFlag.js`**：名字易误解，实为「选择国家/地区旗帜」的控件，与驾驶无关，未纳入任何玩法点。
