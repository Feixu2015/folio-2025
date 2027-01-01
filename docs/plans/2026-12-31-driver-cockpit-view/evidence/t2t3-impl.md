# T2+T3 实现证据：驾驶员座舱视角 + 第三人称追尾双视角

- 日期：2026-12-31
- 仓库：`/mnt/data/catpaw/home/workspace/brunosimon--folio-2025`（基线 `70764a9`）
- 范围：按 `specs/cockpit-camera-spec.md` 落地 MODE_DRIVER、纯函数锚点、过渡、兼容矩阵、输入与界面、SocialArea 保护
- 结论：**已实现并自测通过；生产构建 `npm run build` 通过；无 console error / pageerror**

---

## 0. 结论摘要

1. 新增第三视角 **MODE_DRIVER = 3（座舱第一人称）**，与原有 MODE_DEFAULT（追尾）/ MODE_FREE（调试自由相机）并存。
2. 生产按键在 **DEFAULT ↔ DRIVER** 间循环；FREE 仅保留在 debug 面板，既有调试能力未删。
3. GLB 实测后 **eyeOffset 终值 = (-0.45, 0.90, 0)**、**pitch = 6°**（规格推荐的 0.40 会被前舱盖挡住视线，见 §1）。
4. 车型为开放式座舱，模型内**没有**司机/座椅/顶棚/内饰部件，故 **hiddenParts = []**（无需默认隐藏任何部件）。
5. 切换过渡：以“当前实际相机”为起点、“每帧实时计算的目标模式相机”为终点，lerp + slerp + 弧线防穿模，过渡期间冻结新请求与过场混合。
6. SocialArea 的强制 `setMode(MODE_FREE)` 由 View 内的“玩家显式模式保护”拦截，未改动 SocialArea 文件。

---

## 1. GLB 实测标定（static/vehicle/default.glb）

### 1.1 方法

用仓库已装 `@gltf-transform/core@4.2.1` 写临时脚本解析 `static/vehicle/default.glb`：遍历场景节点树，手工合成 TRS 世界矩阵，逐个顶点求包围盒；再对关键部件做顶面高度剖面采样。脚本用完已删除。共 **24 个节点 / 18 个网格**。

### 1.2 节点清单（名称摘要）

| 节点 | 说明 |
|---|---|
| `chassis.001` | 场景根容器（自带 +0.907 的 Y 平移），VisualVehicle 每帧把物理车体位姿拷给它 |
| `bodyPainted.001` / `common` / `energy.001` | 车身主壳体 / 通用壳板 / 发光地板 |
| `headlights.001` / `backLights` / `stopLights.001` / `blinkerLeft.001` / `blinkerRight.001` | 灯光组 |
| `cell1.001` / `cell2.001` / `cell3.001`（含 `cellsCage.*` / `cellsEnergy.*`） | 能量单元 |
| `wheelContainer.001`（含 `wheelCylinder.001` → `wheel.006` / `wheelPainted` / `wheelGuard.001` / `wheelSuspension.002`） | 车轮组 |

**关键事实：模型中没有 driver / seat / interior / roof / windshield / antenna 节点**，与 `VisualVehicle.setParts()` 的检索清单一致（VisualVehicle.js:65-78）。因此第一人称不需要“隐藏司机”，也没有可默认隐藏的内饰部件。

### 1.3 包围盒关键数据（车辆局部坐标系 = chassis 原点，+X 车头）

| 部件 | x 范围 | 局部 y 范围 | z 范围 |
|---|---|---|---|
| 整车（相对 chassis） | [-1.399, 1.592]（长 2.99 m） | [-0.85, 0.72] | [-0.943, 1.014]（宽 1.96 m） |
| `bodyPainted.001` | [-1.260, 1.447] | [-0.377, 0.627] | [-0.662, 0.662] |
| `common` | [-1.399, 1.592] | [-0.604, 0.720] | [-0.943, 0.943] |
| `headlights.001` | [0.275, 1.499] | — | — |
| `backLights` | -1.298（平面） | [0.084, 0.178] | [-0.604, 0.604] |
| `stopLights.001` | -0.616（平面） | [0.576, 0.627] | [-0.281, 0.281] |

方向判定：**车头 = +X**（headlights 在 +X，backLights/stopLights 在 -X），与 PhysicsVehicle 的 `forward = +X`（PhysicsVehicle.js:23-27）一致，模型未镜像，+Z 为右侧。

### 1.4 座舱开口与顶面高度剖面（决定 eyeOffset 的关键）

按 0.25 m(x) × 0.3 m(z) 网格统计“最大局部 y”：

- **开放式座舱通道**：x ∈ [-0.75, -0.25]、|z| ≲ 0.3 区间**无任何几何体**（司机座位空间）；
- **侧舱/侧箱顶面**：|x| 两侧约 0.57 ~ 0.65；
- **前舱盖（front deck）**：x ∈ [0, 0.25] 全宽顶面 **0.67 ~ 0.72**；
- **车头锥**：x > 0.5 顶面降到 0.2 ~ 0.32。

### 1.5 eyeOffset / pitch 终值与理由

| 参数 | 规格 §1.3 推荐 | **实测终值** | 理由 |
|---|---|---|---|
| eyeOffset.x | -0.25 | **-0.45** | 开放座舱通道在 x ∈ [-0.75, -0.25]，取中部居中坐姿 |
| eyeOffset.y | +0.40 | **+0.90** | 规格 0.40 由碰撞体顶面（+0.3）推导，但**可视前舱盖顶面为 0.72**；y=0.40 时视线被前舱盖整体挡住（首张实机截图验证为“一堵墙”）。抬到 0.90 后前方道路清晰、前盖边缘留在画面下沿 |
| eyeOffset.z | 0 | **0** | 中线，规避左右驾差异 |
| pitch | 5° | **6°** | 让前盖/路面落在画面下 1/4，落在规格 3°–8° 区间内 |

实机标定过程（无头 WebGL 逐候选截图，截图见本目录 `calib-*.png`）：

- `y=0.70, pitch=6`（首版）：前舱盖横贯画面中部，遮挡严重 → 弃用；
- `(-0.45, 0.90, 6)`：前盖只占画面下沿，道路视野完整 → **采用**（`calib-0-x-0.45-y0.9-p6.png`）；
- `(-0.45, 1.00, 6)`：更“高瞻”，前盖存在感弱 → 备选；
- `(-0.35, 0.95, 8)`：与采用值接近；
- `(-0.55, 1.00, 6)`：坐位偏后，仍可用。

运行时复核：`driverCamera.position == physicalVehicle.position + 旋转后的 offset`（单位姿态下完全相等），证明锚点接线正确。

### 1.6 hiddenParts 结论

**默认为空，无需隐藏任何部件。** 模型本身无司机/内饰/顶棚；blinker/stop/back lights 已由 `VisualVehicle.setParts()` 默认隐藏。`resolveHiddenParts()` 已作为纯函数导出，后续如实测发现遮挡，只需在 `driver.hiddenParts` 填入部件名（修改点集中在 VisualVehicle.setParts 的可见性逻辑附近）。

---

## 2. 方案决策记录

### 2.1 三态 toggle 策略

- 生产输入（键盘 V / 手柄组合键 / 触屏 Camera）：**DEFAULT ↔ DRIVER** 两态循环；
- MODE_FREE 仅通过 debug 面板进入（保留既有调试能力，且自由相机语义与“双视角”需求无关）；
- 纯函数 `nextMode()` 按规格 §8 保留完整三态循环（1→3→2→1）供单测断言；`toggleMode()` 采用上述生产策略（从 FREE 按 V 会切到 DRIVER）。

### 2.2 手柄组合键（二选一）

**采用「select + cross 同按 ≥ 200 ms」。**
理由：另一种“长按 triangle 0.5 s”与现有动作冲突更严重——triangle 是跳跃/悬挂（Player.js:228），赛道中经常长时间按住，容易误触发视角切换；而 select+cross 需要双手同按，是刻意动作，200 ms 门槛也避免单点抖动误触。
副作用说明：select/cross 本身已分别绑定重生/互动，同时按下时这两个动作仍会触发（这是既有输入映射行为，未改变）；镜头切换只在双键持续 200 ms 后发生一次。

### 2.3 SocialArea 强制模式覆盖的处理

SocialArea 在彩蛋流程里执行 `game.view.setMode(View.MODE_FREE)`（SocialArea.js:245，且延迟 1s）。处理方式：

- 在 View 引入 `userMode`（玩家显式选择的模式）与 `setMode(mode, user=false)` 的第二参数；
- **系统/区域调用（不带 user）在“玩家已显式选择座舱”时一律被忽略**（View.js:207）；
- 玩家切换（键盘/手柄/触屏/debug 面板）以 `user=true` 写入并清除保护。

效果：座舱玩家进入 SocialArea 彩蛋不再被静默切走；同时该保护对**未来任何区域级 setMode** 生效，比逐个改调用点更稳。SocialArea.js 无需改动（最小改动）。

### 2.4 过渡与防穿模

- 起点 = 切换瞬间的**当前实际相机** `this.camera.position/quaternion`（快照）；
- 终点 = **每帧实时计算**的目标模式相机（过渡期间 mode 已是目标态，模式分支持续写入实时端点）；
- 插值 = `easeInOutCubic` 的 `lerp` + `slerpQuaternions`，叠加 `sin(π t) × arcHeight(=1.8 m)` 弧线抬升，避免从远处扎穿车顶；
- 过渡期间：`toggleMode()` 直接 return（冻结新请求）、roll 归零、zoom 事件忽略、cinematic 混合挂起；结束后恢复目标模式逻辑。

### 2.5 兼容矩阵落实对照

| 子系统 | 处理 | 落点 |
|---|---|---|
| zoom（滚轮） | DRIVER 或过渡中直接 return，不改写 baseRatio | View.js:450 |
| zoomToggle（r3） | 同上 | View.js:460 |
| roll 弹簧 | 非 DEFAULT/过渡中：value/velocity/speed 归零，不做积分 | View.js:1024-1033 |
| cinematic | 提升到**最终相机层**（先算模式相机，再向 cinematic dummy 混合）；过渡中不混合 | View.js:1034-1040、1067-1071 |
| speedLines | 保留，强度 × `driver.speedLinesFactor`（默认 0.5，debug 可调） | View.js:1113 |
| optimalArea / focusPoint.isTracking | **原样不动**（仍由球面半径推导、保持 true 追踪） | 未改 |
| viewMapPointer / 右摇杆地图 | 原本就门禁 `MODE_DEFAULT`，DRIVER 自动失效 | 未改 |
| freeMode | `enabled = (mode===FREE)`；进 FREE 时沿用 setTarget/setPosition | View.js:219-222 |
| resize | 补 `driverCamera.aspect` | View.js:865 |
| FOV / near | driverCamera 独立：FOV 75、near 0.05 | View.js:556-559 |

---

## 3. 逐文件逐行改动清单

### 3.1 `sources/Game/View.js`（+356 / -29）

| 行号 | 意图 |
|---|---|
| 17-97 | 新增 8 个模块级纯函数：`computeDriverEye` / `computeDriverLookTarget` / `dampAlpha` / `nextMode` / `evaluateTransition` / `clampAboveGround` / `resolveHiddenParts` / `auditKeyConflicts`（命名与签名照规格 §8，供单测 import） |
| 103 | 新增 `static MODE_DRIVER = 3` |
| 110-113 | 新增状态字段：`userMode`（显式模式保护）、`viewToggleVisible`、`comboTime/comboFired` |
| 134 | debug 面板 mode 选项增加 `driver` |
| 148 | 构造函数调用 `setDriver()` |
| 174-189 | `viewToggle` 动作移出 debug 分支，分类 `['wandering','racing']`；监听键盘事件与触屏按钮事件 |
| 200-202 | `toggleMode()`：DEFAULT↔DRIVER；过渡/过场期间冻结 |
| 205-237 | `setMode(mode, user=false)`：系统调用保护、跳过 DRIVER 的 focusPoint snap、进入 DRIVER 时清零 zoom 状态并弹一次性提示、启动过渡 |
| 239-245 | `startTransition()`：以当前实际相机为起点 |
| 247-266 | `showDriverHint()`：一次性 Notifications（id=`cockpitView` 去重） |
| 450 / 460 | zoom / zoomToggle 处理器加 DRIVER+过渡门禁 |
| 556-561 | 新增 `driverCamera`（clone，FOV 75 / near 0.05）并加入场景 |
| 574-614 | `setDriver()`：锚点/俯仰/距离/弧高/平滑/速度线系数/hiddenParts 初值 + debug 面板滑杆 |
| 616-634 | `updateDriverCamera()`：`computeDriverEye` → `clampAboveGround` → （可选阻尼）→ `computeDriverLookTarget` + 车体系 up 的 `Matrix4.lookAt` |
| 636-653 | `updateTransition(delta)`：调用 `evaluateTransition` 写最终相机，结束置位 |
| 655-681 | `updateGamepadCombo(delta)`：select+cross ≥200ms 触发切换 |
| 683-698 | `updateTouchButton()`：按 wandering/racing filters 显隐 Camera 按钮（带缓存，避免每帧 DOM 操作） |
| 865-866 | `resize()` 补 driverCamera aspect |
| 912-914 | `update()` 开头调用游戏手柄组合键与触屏按钮更新 |
| 1024-1033 | roll 弹簧仅在 DEFAULT 且非过渡时积分，否则归零 |
| 1034-1040 | cinematic dummy 计算提升为“权重”变量 |
| 1042-1062 | 模式相机分支新增 DRIVER（调 `updateDriverCamera`） |
| 1064-1071 | 过渡覆盖 + cinematic 在最终相机层混合（过渡中不混合） |
| 1077 | 相机矩阵更新补 `driverCamera` |
| 1113-1114 | speedLines 目标强度按模式降权 |

### 3.2 `sources/index.html`（+13）

| 行号 | 意图 |
|---|---|
| 71 | 触屏按钮区新增 `<button data-name="viewToggle" class="js-button viewToggle">Camera</button>`（沿用 unstuck/interact 同款 `.js-button` 样式与 `interactiveButtons.addItems` 机制） |
| 392-394 | 鼠标/键盘控制表新增 `V — Change camera` |
| 422-424 | 触屏控制表新增 `Camera button — Change camera` |
| 506-508 | 手柄控制表新增 `Select + Cross — Change camera` |

### 3.3 其他源码

**无。** 未改 Player / World / VisualVehicle / SocialArea / 任何 gameplay 数值文件；未新增第三方依赖。

---

## 4. 验证结果

### 4.1 纯函数单测（机械抽取 View.js 实际导出的函数进行断言，12 项全过）

```
ok eye identity / ok eye rotation preserves offset / ok target pitch0 horizontal dist10 /
ok pitch>0 down / ok dampAlpha bounds+monotonic / ok nextMode cycle /
ok t0==from / ok t1==to / ok arc midpoint / ok quat unit /
ok clampAboveGround / ok resolveHiddenParts gate → ALL PASS
```

（项目无测试框架且不新增依赖；正式 T5 可由独立代理按 §8 直接 `import` 这些导出函数复跑。）

### 4.2 运行期冒烟（无头 Chromium + 临时 `VITE_GAME_PUBLIC=1` 构建，构建产物已清理）

- 页面加载（WebGPU 不可用自动回退 WebGL2）：**0 console error、0 pageerror**；
- 程序化切到座舱：mode=3、userMode=3、过渡结束（active=false）后 `camera.position == driverCamera.position`；roll=0；driverCamera fov=75/near=0.05；
- 行驶 2.5s 后相机四元数模长=1、**无 NaN**；
- 按 `V`：切回 DEFAULT（mode=1）；
- 模拟区域级 `setMode(MODE_FREE)`：mode 仍为 3（保护生效）；
- 触屏列表：filters=wandering 时出现 `viewToggle`， intro/空 filters 时不出现；
- 截图证据：`t2t3-chase.png`（追尾无回归）、`t2t3-cockpit.png`（座舱，含前盖下沿）、`calib-*.png`（标定候选）。

### 4.3 构建

- `npm run build`：**✓ built in 2.06s**（最终一次，代码定稿后）。
- `git diff --stat`：
  ```
   sources/Game/View.js | 385 +++++++++++++++++++++++++++++++++++++++++++++++----
   sources/index.html   |  13 ++
   2 files changed, 369 insertions(+), 29 deletions(-)
  ```
- `git status --short`：
  ```
   M sources/Game/View.js
   M sources/index.html
  ?? .test.mp3  ?? .test2.mp3  ?? .test3.mp3  ?? .tree.json   （T0 遗留，非本次产生）
  ?? docs/                                             （任务文档交付物）
  ```
  **sources/ 之外无本次意外改动**；所有临时脚本/临时构建目录已删除。

---

## 5. 已知遗留与建议

1. **eyeOffset.y=0.90 超出规格 §1.3 推荐区间 [+0.30,+0.50]**：这是实测驱动的有意偏离（可视前舱盖顶面 0.72 > 推荐值 0.40），已用实机截图证明 0.40 不可用。debug 面板暴露 x/y/z/pitch 滑杆，如实测机型不同可即时重标。
2. **地面钳制用固定地面 y=0**（`clampAboveGround(eye, 0, 0.3)`）：世界有地形起伏，极端爬坡/翻车时该近似可能不够精确；因车辆通常远高于 0，触发概率低。后续如需精确可接入地形高度采样。
3. **过渡时长按截断 delta 累加**（Ticker 单帧上限 1/30）：极低帧率下过渡按墙钟时间变长（功能正确，仅慢）；实机 60fps 下约 0.55s。
4. **手柄组合键复用 select/cross**：200 ms 门槛已避免误触，但两键同按瞬间仍会触发既有重生/互动动作（输入系统映射使然，未改）。
5. **`nextMode()` 三态循环当前仅用于单测**，生产路径走 `toggleMode()` 的二态策略；如后续希望单键也能进 FREE，可切换为 `setMode(nextMode(this.mode), true)`。
6. 首次座舱提示文案为英文（与库内 Notifications 惯例一致）；控制说明三平台文案同为英文（与既有Controls 页保持一致）。
