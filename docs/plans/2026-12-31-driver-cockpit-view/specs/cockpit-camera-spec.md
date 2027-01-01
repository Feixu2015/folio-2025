# 座舱（驾驶员第一人称）相机实现规格

> 项目：brunosimon--folio-2025 改造 · T1 只读调研
> 日期：2026-12-31　状态：规格（未改任何代码）
> 证据口径：全部论断附 `文件:行号`；静态模型资源尚未下载，凡涉及模型内部结构的判断均显式标注 **【假设】**。

---

## 0. 结论摘要（先看这里）

1. **现有代码没有任何座舱/第一人称相机**：唯一实现在 `sources/Game/View.js`，只有 `MODE_DEFAULT`（第三人称追尾）与 `MODE_FREE`（CameraControls 自由相机）两态（View.js:19-20、100-114）。新增第三态建议命名 **`MODE_DRIVER = 3`**。
2. **不要挂节点、不要复用 focusPoint**：座舱锚点推荐做成**纯计算函数**（车辆位置 + 车辆姿态四元数 × 局部偏移），运行时不需要新增不可见空节点；可选的调试 helper 才挂在 `VisualVehicle.parts.chassis` 上（先例：加速尾迹参考体 VisualVehicle.js:378-390）。
3. **可以直接刚性跟随**：物理车体的 `position/quaternion/upward/forward` 每帧已更新（PhysicsVehicle.js:515-535），相机在 tick 优先级 7 读取（View.js:66-69），无滞后；因此座舱相机**默认不做位置平滑**（防晕动），俯仰/侧倾天然来自车身姿态。
4. **必须改造的兼容点**：滚轮/手柄 zoom（View.js:301-318）、人工 roll 弹簧（View.js:721-725）、cinematic 混合层（View.js:727-741）、触屏按钮（index.html:67-75）；`optimalArea` 与 `focusPoint.isTracking` **保持原样**即可。
5. **键位**：键盘沿用 `Keyboard.KeyV` 但移出 debug 分支并加分类；手柄**没有空闲单键**（start=暂停、select=重生、r3=变焦、l3=鸣笛），推荐「组合键/长按」方案；触屏需新增一个 `js-button` 并接入 `interactiveButtons.addItems`。

---

## 1. 座舱锚点定义

### 1.1 依据的全部代码事实

| 事实 | 证据 |
|---|---|
| 车辆局部轴：forward 初始 `+X`、upward `+Y`、sideward `+Z` | PhysicsVehicle.js:23-27 |
| 每帧由物理体同步 position / quaternion / forward / upward / speed / xzSpeed | PhysicsVehicle.js:515-535 |
| 主碰撞体 half-extents `[1.3, 0.4, 0.85]`，中心 y `-0.1` → 顶面 **+0.3**、车头方向 x 跨度 ±1.3 | PhysicsVehicle.js:96 |
| 「Top」碰撞体 `[0.5, 0.15, 0.65]` @ y `+0.4` → 顶面 **+0.55**（顶棚/座舱盖量级） | PhysicsVehicle.js:97 |
| 前保险杠碰撞体 `[1.5, 0.5, 0.9]` @ x `+0.1` → 车头前缘 **x≈+1.6** | PhysicsVehicle.js:98 |
| 四轮基准位 x `±0.90`、z `±0.75`、半径 `0.4` | PhysicsVehicle.js:141、158-163 |
| 视觉车体 `parts.chassis` 每帧复制物理 position/quaternion | VisualVehicle.js:423-424 |
| 玩家每帧把车辆位置写入 `view.focusPoint.trackedPosition` | Player.js:601-608 |

> 注：任务背景中「chassis 顶部碰撞体 y+0.4」指的是 Top 碰撞体**中心**在 +0.4；其半高 0.15，故顶面在 **+0.55**（PhysicsVehicle.js:97）。视线高度的推导以顶面 +0.55 为上界，而不是 +0.4。

### 1.2 是否需要新增空节点：不需要（运行路径）

推荐方案 A（纯计算，首选）：

```
eyeWorld   = physicalVehicle.position + eyeOffset.applyQuaternion(physicalVehicle.quaternion)
lookTarget = eyeWorld + lookDir(physicalVehicle)          // 见 1.4
camera.position.copy(eyeWorld)
camera.quaternion.setFromRotationMatrix(lookAt(eyeWorld, lookTarget))
```

理由：
- 数据已就绪且无滞后：物理更新在 tick 优先级 5（PhysicsVehicle.js:81-84），View 在 7（View.js:66-69），同帧可读。
- 不依赖模型加载时序（`visualVehicle` 在 World step 1 才创建，World.js:56），首帧也不会取到空引用。
- 纯函数形态可被单元测试直接断言（见 §8）。

方案 B（仅调试/helper）：仿照加速尾迹参考体，在 `VisualVehicle` 里 `new THREE.Object3D()` 挂在 `this.parts.chassis` 下并用 `getWorldPosition` 读取（先例 VisualVehicle.js:378-390）。**注意**：`VisualVehicle.update` 注册在优先级 8（VisualVehicle.js:34），晚于 View 的 7，若用它做运行时主路径会有 **1 帧滞后**；且 `parts.chassis.rotation.reorder('YXZ')`（VisualVehicle.js:105）对子节点本身无影响，但说明该节点是 Euler 语义被改动过的对象，挂子节点安全、读 Euler 需谨慎。

结论：运行时用方案 A；如要做 Debug 面板可视锥/落点球，再按方案 B 加一个 `visible=false` 的 helper（参照 `focusPoint.helper` 的做法 View.js:157-160）。

### 1.3 推荐局部坐标与可调范围

| 参数 | 推荐初值 | 可调范围 | 推导 |
|---|---|---|---|
| `eyeOffset.x`（前后，+X 为车头） | **-0.25** | [-0.5, +0.1] | 驾驶室通常在中线之后；车头前缘 +1.6，太靠前会贴引擎盖 |
| `eyeOffset.y`（视线高） | **+0.40** | [+0.30, +0.50] | 主碰撞体顶面 +0.3 是上界约束（再低会埋进车体），Top 顶面 +0.55 是顶棚约束 |
| `eyeOffset.z`（横向） | **0** | [-0.4, +0.4] | 居中可规避左右驾差异；需要偏座时按模型实测微调。轴向手性由 three.js 约定推得（+X 前、+Y 上 ⇒ 右侧为 +Z），**【假设】** 模型未做镜像 |
| 俯仰下倾角 `pitch` | **5°** | [3°, 8°] | 让机盖/路面在画面下 1/4 处 |

参数化落地建议：在 `View` 上开一个 `this.driver.offset`（Vector3）与 `this.driver.pitch`，Debug 面板加 4 个 slider + 1 个显示落点的 helper 球，实机 5 分钟可标定；这也顺带解决模型比例未知的问题（不依赖任何硬编码模型尺寸）。

### 1.4 注视方向

- 基础方向：`forward`（PhysicsVehicle.js:525 提供）。
- 建议目标点：`eyeWorld + (forward·cos(pitch) + up·(-sin(pitch))) × 10`，即略带下俯；比纯 `lookAt(position)` 更少“贴地感”。
- 若后续做「看弯道」效果，可叠加微小 yaw 前馈（与 steering 成正比），属可选增强，默认关闭。

### 1.5 是否隐藏司机/车身部件

- 模型**没有**名为 driver 的部件：`VisualVehicle` 的检索清单只有 bodyPainted / chassis / blinkerLeft / blinkerRight / stopLights / backLights / wheelContainer / antenna / cell1-3 / energy（VisualVehicle.js:65-78），因此**不需要隐藏司机**。
- **【假设】** 模型内部（顶棚、A 柱、内饰、方向盘、仪表）结构与命名未知。处理策略：默认全显，靠近裁剪面（§2）裁掉眼前的盖板；另提供 `driver.hiddenParts: []` 名单参数，实测有遮挡时按名称加入即可（修改点集中在 `VisualVehicle.setParts` 的可见性逻辑附近，VisualVehicle.js:109-126 已有同类 `visible=false` 先例）。
- **不建议**在座舱模式隐藏 `bodyPainted`：需求明确要求「可见前盖」。

---

## 2. 相机参数建议

| 项 | 现状（DEFAULT/FREE） | 座舱建议 | 说明 / 证据 |
|---|---|---|---|
| FOV | `PerspectiveCamera(25, ratio, 0.1, 200)`（View.js:394） | **垂直 FOV 75**（范围 65–90），可配置 | 25° 是为第三人称构图；座舱需要宽视野。切换时必须 `updateProjectionMatrix()` |
| near | 0.1 | **0.05**（可小至 0.02） | 座舱内仪表/方向盘距眼睛 < 0.5 m，0.1 会裁掉近物 |
| far | 200 | **维持 200** | 与 fog 的 near/far 无关（fog 走 `optimalArea.nearDistance/farDistance`，Fog.js:20-21、44-48）；**【假设】** 渲染后处理（DOF 等）对超近景物无副作用 |
| 视线高度 | — | 见 §1.3 `eyeOffset.y` | |
| 非理想比例 | 第三人称用球面半径补偿（View.js:341、706-708） | **不做半径补偿**，竖直 FOV 固定即可（宽屏自然获得更宽水平视野）；若想严格一致可按 `idealRatio / viewport.ratio` 收窄 FOV，作为可选开关 | |
| 相机对象 | `defaultCamera` / `freeCamera` 双机位（View.js:397-398） | 新增 `driverCamera = camera.clone()`（同 setCameras 内），或直接把结果写到 `this.camera` | 新增第三个 clone 的好处：FOV/near 独立，切回 DEFAULT 时无需恢复参数；resize 需同步 aspect（现 resize 只处理三机位 View.js:565-577，新增后要补 driverCamera） |

---

## 3. 平滑策略

### 3.1 复用 `focusPoint.smoothedPosition` 的利与弊

利：零改动。世界系统全部读它，座舱下也自动跟随车辆：`optimalArea.position`（View.js:758-760）、Grass.js:209、Snow.js:448-449、Floor.js:178-179、WaterSurface.js:426-427、RainLines.js:237、Leaves.js:297、WindLines.js:159-160、Lightnings.js:421-423、Fog.js:20-21、Lighting.js:50-51、Objects.js:356、RayCursor.js:85。

弊（决定性，不可直接复用）：
1. **它的 y 恒为 ≈0**。追踪时只写 x/z：View.js:638-639；magnet 也只写 x/z：View.js:644-648。Player.js:608 拷贝的是含 y 的向量，但 `focusPoint.position.y` 从初始化后再没被写过（初始 trackedPosition 构造时 y=0，View.js:121），因此 `smoothedPosition.y ≈ 0`。直接拿来当座舱相机会贴地。旁证：Audio.js:263 直接用 `focusPoint.position.y` 定位鸣笛声，是既有的小怪癖。
2. **它的 easing 会瞬移**：`remap(easing, 0, 1, 1, delta*10)`（View.js:658），`easing=1` 时步长 = `delta*10`，而 `remap` 的下限是 1 —— 首帧最小步长就是 1（全量吸附）。对第三人称无害，对第一人称就是跳变。
3. 平滑速率基于 XZ 速度 `focusPointSpeed`（View.js:679-680），语义是“跟拍迟滞”，不是座舱需要的刚性。

**结论：不复用。** 新增独立的 `this.driver.smoothedAnchor`（Vector3）与可选的 `smoothedQuaternion`；世界系统继续读原有 focusPoint（保持 true 追踪，见 §4）。

### 3.2 具体做法（含 delta 时间处理）

- **位置**：默认**不平滑**，逐帧刚性等于锚点。若实测需要“悬挂浮动感”，用帧率无关的指数阻尼：
  `alpha = 1 - Math.exp(-k * delta)`，`smoothed.lerp(target, alpha)`，建议 `k ∈ [12, 30]`（越大越刚）。
  不要用 `lerp(a, b, k*delta)` 的裸写法：delta 越大步长越大，高帧率下又几乎不动。
- **delta 兜底**：Ticker 已把单帧 delta 截断到 `maxDelta = 1/30`（Ticker.js:14、32），所以最坏一帧的位移有上界；阻尼公式自带 `alpha ≤ 1`，不会过冲。
- **姿态**：直接取 `physicalVehicle.quaternion`（含俯仰/侧倾），不做阻尼；若加阻尼必须用 `slerp` 并保证不会与人工 roll 叠加（§4 roll 项）。
- **防抖**：悬挂高频抖动会 1:1 传到相机。若实机觉得颠，优先降低视觉悬挂行程（`suspensionsHeights` PhysicsVehicle.js:31-35 是物理参数，**不建议**为此改物理），或给相机加极小幅度低通（`k≈8`）+ 温度化（速度越快越刚）。
- **防过冲/防跳变**：`alpha` 上限 1；过渡动画期间冻结模式输入（§5）；`setMode` 现有的 `smoothedPosition.copy(position)`（View.js:109）对 DRIVER 分支跳过（该 snap 的本意是离开自由相机时立刻回到车辆，对座舱无意义且会跳）。

---

## 4. 兼容矩阵（DEFAULT / FREE / DRIVER）

| 子系统 | 证据 | 座舱模式处理 | 原因 |
|---|---|---|---|
| `zoom`（滚轮） | View.js:296-305 | **禁用**：在事件处理器加 `if(this.mode !== View.MODE_DRIVER)`；同时避免改写 `baseRatio` 导致切回 DEFAULT 时半径突跳 | 第三人称距离参数，座舱无意义 |
| `zoomToggle`（手柄 r3） | View.js:307-318、690-694 | **禁用**（同上）；半径计算 687-708 本就只在 DEFAULT 生效 | |
| `roll` 弹簧 | View.js:721-725 | **禁用**：跳过积分并把 `roll.value/velocity/speed` 归零 | 真实侧倾来自车体姿态，人工滚转会出现双重滚转/漂移 |
| `cinematic` | View.js:727-741；触发点 ProjectsArea.js:1318、LabArea.js:1298、结束 1382/1357 | **改写**：把混合提升到「最终相机」层（先算 mode 相机，再 `camera.position.lerp(cinematic...)`）；否则座舱下 cinematic 静默无效、结束后镜头跳变。另需在 cinematic 激活期间挂起视角切换输入 | CircuitArea 不使用 view.cinematic，但 SocialArea 会强制 `setMode(MODE_FREE)`（SocialArea.js:245）→ 见 §7 |
| `speedLines` | View.js:462-563、强度来源 Player.js:611-616 | **保留但降权**（建议 strength×0.5，可配）；投影基准是车辆世界坐标（Player.js:616）**【假设】** 座舱下BIAS汇聚点在画面中心下方会显得乱，需实测决定是否关闭 | 加速反馈在座舱里也有价值 |
| `optimalArea` | 生成 View.js:213-281；消费方 Grass/Snow/Floor/Water/Fog/Lighting/Rain/Leaves/Wind/Lightnings/Objects/RayCursor（行号见 §3.1） | **不改**：仍由球面半径推导（View.js:706-708），与模式无关 | 保证植被/雪/水面/阴影细节范围与 DEFAULT 一致；注意 quality=0 时 `radiusMax *= 1 - speedAmplitude`（View.js:222-223）与模式无关，保持现状 |
| `focusPoint.isTracking` | Player.js:601-608；门禁 View.js:636-640 | **保持 true，不动** | 世界系统中心与地图拖拽恢复逻辑依赖它 |
| `viewMapPointer`（拖动地图/双指） | View.js:584-618 | 已被 `mode === MODE_DEFAULT` 门禁（View.js:592）→ **自动失效，无需改** | |
| 右摇杆平移地图 | View.js:623-633 | 已被 `MODE_DEFAULT` 门禁 → **自动失效** | |
| `freeMode`（CameraControls） | View.js:413-420、111、742-747 | `enabled=false`；注意 CameraControls 仍持有 `freeCamera`，切回 FREE 前需重新 `setTarget/setPosition`（现有 setMode 已做，View.js:111-113） | |
| `magnet` / helper / tracks | View.js:642-656、157-160；Tracks 在 VisualVehicle.js:249-291 | 与相机无关，**保留** | |
| `resize` / `throttleResize` | View.js:565-582 | 需把新增的 `driverCamera.aspect` 一并更新 | |
| `Quality` 等级 | Quality 影响 spherical/光照 | 无需改；`quality.level===0` 的速度缩圈行为保持 | |

---

## 5. 模式切换过渡与状态机

### 5.1 状态机

```
static MODE_DEFAULT = 1   // 现有
static MODE_FREE    = 2   // 现有
static MODE_DRIVER  = 3   // 新增（命名与需求一致）

enum Transition { NONE, TO_DRIVER, TO_DEFAULT, TO_FREE }
```

- `toggleMode()` 由二态改为三态循环：`DEFAULT → DRIVER → FREE → DEFAULT`（View.js:100-103 现状是二态互切）。若希望「自由相机」与座舱解耦，可拆成两个 action，但默认单键循环实现最简单、键位冲突最少。
- 过渡期间（`Transition !== NONE`）忽略新的切换请求（或记录一次「待执行」），防止连按造成的起点/终点错乱。

### 5.2 避免镜头跳变的具体方案

现状 `setMode` 只做一次状态赋值 + `smoothedPosition` snap（View.js:105-114），DEFAULT↔FREE 就会硬切。座舱加入后落差更大（相机可能远在 15–30 m 外，View.js:339-340）。

推荐实现（改写 `setMode`）：
1. 记录过渡起点：`fromPosition = this.camera.position.clone()`、`fromQuaternion = this.camera.quaternion.clone()`（用**当前实际相机**，而不是某个 mode 相机，保证连按/中断也不跳）。
2. 终点**每帧实时计算**：`toPosition/toQuaternion = evalDriverAnchor()`（座舱）或 default/free 的当帧值。这样过渡期间车辆继续开，终点始终跟踪，不会“插值到一个已经过时的点”。
3. 插值：`position.lerpVectors(from, to, ease(t))` + `quaternion.slerpQuaternions(fromQ, toQ, ease(t))`；`t` 用 `gsap.to(proxy, {t:1, duration:0.45, ease:'power2.inOut'})`（gsap 已是依赖，View.js:6、450、457）或手写 ticker 累加。
4. 防穿模：直线 lerp 会从远处扎穿车顶/车身。加一条弧线项：`pos.y += sin(pi * t) * arcHeight`（`arcHeight ≈ 1.5–2.5 m`），使镜头先抬升再落入座位；反向（DRIVER→其他）同样适用。**【假设】** 具体弧高需实测（取决于车身尺寸）。
5. 过渡期间：跳过 mode 专属逻辑（zoom/roll/freeMode.update），只做过渡写入；过渡结束后再启用目标模式逻辑，避免两套写入打架。
6. 若在过渡中收到新请求：用当前 `camera.position/quaternion` 重置 `from`，重新计时（overwrite 语义，与 gsap 的 `overwrite:true` 风格一致）。

### 5.3 与区域逻辑的交互

- SocialArea 进入时会强制 `setMode(View.MODE_FREE)`（SocialArea.js:245）——座舱用户的模式会被区域覆盖。建议引入「用户显式模式」标记：区域级 `setMode` 记为 `forcedMode`，玩家按 V 后清掉 forced；或在这些调用点加「非 DRIVER 才切」的判断。此项属改造范围，需 T2/T3 落地时决策。
- 菜单/模态期间 filters 不含 wandering/racing（Menu.js:233-234、Modals.js:164-165），切换 action 加分类后自然被抑制。

---

## 6. 输入与界面方案

### 6.1 冲突检查方法（可复用）

本仓库**没有键位冲突检测**：`Inputs.start` 会把同一个 key 映射到所有声明了该 key 的 action（Inputs.js:204-236），因此「检查冲突」= 静态审计全仓 `addActions({keys:[...]})`。命令：

```bash
grep -rho "Keyboard\.[A-Za-z0-9]*" sources --include=*.js | sort -u
grep -rho "Gamepad\.[A-Za-z0-9]*"  sources --include=*.js | sort -u
```

本次审计结果（已占用）：
- 键盘：Arrows、KeyA/B/D/E/F/H/M/R/S/T/W、ControlLeft、ShiftLeft/Right、Space、Enter、Escape、Numpad1-9、Digit1-4、j/k/l/m（SocialArea.js:230-231 等）。
- 手柄：cross/circle/square/triangle、l1/r1、l2/r2、select、start、l3/r3、up/down/left/right。其中 **start = pause**（ClosingManager.js:17）、**select = respawn / circuitRestart**（Player.js:227、CircuitArea.js:658）、**r3 = zoomToggle**、**l3 = honk**。

### 6.2 键位建议

| 平台 | 建议 | 理由 |
|---|---|---|
| 键盘 | **`Keyboard.KeyV`**（沿用 View.js:87），但①移出 `if(game.debug.active)`（View.js:84-97）②`categories` 改为 `['wandering','racing']` | V 未被任何生产 action 占用；沿用了原 debug 键位，学习成本低；分类保证菜单/ intro（filters=['intro']，Game.js:87）下不触发 |
| 手柄 | **无空闲单键**。推荐组合：`select + cross` 同按 ≥200 ms，或 **长按 triangle 0.5 s**（短按仍是悬挂） | 避免与 pause/select/r3/l3 冲突；实现放在 View 内自监听 `inputs.actions`，不新增 action key。次选（不推荐）：新增 `viewTogglePad` 绑 `Gamepad.start`，与 pause 冲突 |
| 触屏 | 新增常驻按钮 `data-name="viewToggle"`，文案 **"Camera"**（现有按钮为英文 Interact/Unstuck，index.html:70-71）；`interactiveButtons.addItems(['viewToggle'])` / `removeItems` 控制显隐，模式与『unstuck』完全同款（Player.js:395-409、InteractiveButtons.js:75-96） | 触屏无双指以外的高效手势；按钮最直观。显隐时机：wandering/racing filters 激活且无 modal/menu 时 add，其余 remove；HUD 提示文案：`点击右下角「Camera」切换第一/第三人称` |

### 6.3 界面文案落点

- 控制说明表三栏各加一行（index.html:314-420）：键盘 `V — Change camera`；触屏 `Camera button — Change camera`；手柄 `SELECT + CROSS — Change camera`。
- 首次进入座舱可用 `Notifications.show(html, ...)`（Notifications.js:54 起）给一次性的「再按 V 返回」提示，`id` 去重避免刷屏（Notifications.js:58-66）。

---

## 7. 风险清单

| # | 风险 | 证据/机制 | 缓解 |
|---|---|---|---|
| R1 | **遮挡**：顶棚/A 柱/内饰挡视线 | 模型结构未知【假设】；parts 清单无 interior（VisualVehicle.js:65-78） | 近裁剪 0.05 + 可配置 `hiddenParts`；实机 Debug slider 标定 eyeOffset |
| R2 | **地面穿透**：翻车/倒扣时相机可能沉到地面以下 | 相机 y 完全来自车体（PhysicsVehicle.js:521），倒扣后 eyeWorld 可能低于地平面 | 每帧做射线/高度钳制：`eyeWorld.y = max(eyeWorld.y, groundY + 0.3)`（groundY 可由 terrain/floor 高度近似，Floor.js:35 网格分辨率内）；或倒扣时临时切回 DEFAULT |
| R3 | **翻转/倒扣姿态**：视线跟着天花板转，体验差 | upsideDown 检测已有（PhysicsVehicle.js:232-259），玩家 3 秒后自动翻正（Player.js:358-383） | 保持相机刚性（信息诚实）；提供「倒扣 1.5 s 后短暂自动切回第三人称」开关，默认关 |
| R4 | **空中姿态**：跳跃/飞坡时相机剧烈俯仰 | 俯仰直接来自 quaternion（PhysicsVehicle.js:533-535） | 刚性跟随是可接受的；如实测过硬，仅对 pitch 做 `k≈6` 的低通，roll/yaw 不动 |
| R5 | **触屏布局**：新增按钮与 nipple、interact/unstuck 按钮抢位置 | 按钮样式 `.js-touch-buttons`（index.html:67-75）【假设】排布需设计 | 复用 `.unstuck` 的 CSS 类；在真机上验收，必要时只在非 racing 显示 |
| R6 | **性能**：多一个相机 clone / 每帧数学 | 每帧仅一次四元数乘向量 + slerp，代价可忽略；多相机 clone 只是参数副本（View.js:397-398 已有三个） | 无需优化；注意 `optimalArea.update` 每 throttle 才跑（View.js:579-582），不要放进座舱每帧路径 |
| R7 | **与 cinematic 冲突**：区域过场期间切视角 | cinematic 只混 defaultCamera 且只在 DEFAULT 应用（View.js:727-741）；SocialArea 会强制 free（SocialArea.js:245）；ProjectsArea/LabArea 触发 cinematic（ProjectsArea.js:1318、LabArea.js:1298） | cinematic 期间挂起切换输入 + cinematic 提升到最终相机层（§4/§5.3） |
| R8 | **世界系统“跟不上”**：座舱下仍按第三人称半径开植被细节 | optimalArea 与相机解耦（View.js:213-281） | 保持现状（半径不变），实测帧率；若 quality=0 高速缩圈明显（View.js:222-223）再评估 |
| R9 | **卷屏/窗口缩放**：新相机 aspect 未更新 | resize 只处理三机位（View.js:565-577） | 补 driverCamera |
| R10 | **鼠标拖动惯性**：CameraControls 的阻尼在切走时仍在收敛 | freeMode 只在 FREE 更新（View.js:742-747），切到 DRIVER 时 enabled=false（View.js:111） | 切回 FREE 前 setTarget/setPosition 已做（View.js:112-113）；新增 DRIVER↔FREE 直通时沿用同一做法 |

---

## 8. 验收挂钩（纯计算点，供 T5 单元测试）

以下函数建议实现为**无副作用纯函数**（输入仅物理状态/参数，输出 Vector3/Quaternion/number），可脱离浏览器断言。

| 函数（建议名） | 签名 | 断言示例 |
|---|---|---|
| `computeDriverEye(offset, position, quaternion)` | `(Vector3, Vector3, Quaternion) → Vector3` | offset=( -0.25, 0.4, 0 )、position=原点、quaternion=单位 ⇒ 返回 (-0.25, 0.4, 0)；quaternion 绕 Y 转 90° ⇒ 返回值 = offset 旋转后（数值容差 1e-6） |
| `computeDriverLookTarget(eye, quaternion, pitchDeg)` | `(Vector3, Quaternion, number) → Vector3` | pitch=0 ⇒ target 与 eye 的水平距离 = 设定长度、y 相等；pitch=5° ⇒ target.y < eye.y |
| `dampAlpha(k, delta)` | `(number, number) → number` | delta→0 时→0；k=30,delta=1/60 时 ∈ (0,1)；单调递增且永 ≤1（防过冲） |
| `nextMode(current)` | `(1\|2\|3) → (1\|2\|3)` | 1→3、3→2、2→1（循环闭合，无非法值） |
| `evaluateTransition(t, fromPos, fromQuat, toPos, toQuat, arcHeight)` | `(number,…) → {position, quaternion}` | t=0 ⇒ 等于 from；t=1 ⇒ 等于 to；中点 y ≥ min(from.y,to.y)（弧线不凹陷）；quaternion 全程单位化 |
| `clampAboveGround(eye, groundY, margin)` | `(Vector3, number, number) → Vector3` | eye.y < groundY+margin ⇒ 抬到 groundY+margin；否则原样 |
| `auditKeyConflicts(actions)` （离线） | `(Array<{name,keys}>) → string[]` | 两组都含 `Keyboard.KeyV` ⇒ 报告该键；提前发现未来新增键位冲突 |
| `resolveHiddenParts(mode, hiddenList)` | `(number, string[]) → string[]` | mode≠DRIVER ⇒ 返回 []；mode=DRIVER ⇒ 原样返回名单 |

其它可断言的集成点（非纯函数，作集成测试）：
- `View.setMode(MODE_DRIVER)` 后 `freeMode.enabled === false`；
- 连续两次 `toggleMode()` 在过渡期只产生一条补间；
- DRIVER 模式下 `zoom.baseRatio` 不被滚轮事件改写；
- DRIVER 模式下 `roll.value` 恒为 0。

---

## 9. 明确标注的假设清单（模型资源未下载）

`static/` 目录不存在，仓库内无 `.glb/.gltf`（find 全仓为空），故以下均为 **【假设】**，需在 T2 实机标定：

1. 模型尺度与碰撞体 `[1.3, 0.4, 0.85]` 大致 1:1（若模型偏大/偏小，`eyeOffset` 需按比例缩放——所以参数必须可调）。
2. 驾驶舱内部（座椅/方向盘/仪表）存在且不与 eyeOffset 初值穿模；挡风玻璃/顶棚不会遮死视野。
3. 模型未做左右镜像，+Z 为右侧。
4. 座舱下 `speedLines` 的汇聚视觉效果可接受（若不可接受则关闭）。
5. `bodyPainted`/`chassis` 的近景在 near=0.05 下不闪烁（z-fighting）。
6. 新增按钮的触屏布局不遮挡关键操作（需真机验收）。

## 10. 落地顺序建议（供 T2/T3）

1. `View` 增 `MODE_DRIVER` + 纯函数锚点 + 三态 toggle（先只做 DEFAULT↔DRIVER，FREE 暂不进循环）。
2. 过渡补间（§5.2）与输入门禁（§6）。
3. 兼容矩阵逐项落实（zoom/roll/cinematic）。
4. Debug slider + helper 球实机标 eyeOffset/pitch。
5. 触屏按钮 + 文案 + Notifications 提示。
6. T5 单测覆盖 §8 的纯函数。
