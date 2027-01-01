# 车尾追拍相机实现规格（替代「座舱第一人称」切换目标）

> 项目：brunosimon--folio-2025 改造 · T0 只读规格
> 日期：2027-01-01　状态：规格（未改任何代码）
> 口径来源：`docs/plans/2027-01-01-behind-car-chase/task-book.md` §一（不得漂移）
> 证据口径：论断附 `文件:行号` 或实测数据；**事实**与**建议**分别标注；未下载的模型内部结构不在此列（包围盒已由上一轮 glTF 实测，见 §1.1）。

---

## 0. 结论摘要（先看这里）

1. **改的是同一个槽位**：现 `MODE_DRIVER = 3`（View.js:43-45）就是「按 V 切换后的那个机位」。本轮把它从「驾驶员第一人称」改成「车尾追拍」，默认机位 `MODE_DEFAULT`（高位远景）不动，`MODE_FREE` 仍仅 debug。
2. **推荐一组初值**（局部偏移，相对 `physicalVehicle.position`，轴向 = GLB 实测：+X 车头 / +Y 上 / +Z 右）：`offset = (-4.5, +2.2, +0.8)` m，注视点局部 `(1.0, 0.2, 0)` m，垂直 FOV **55**，near **0.1（沿用默认）**。依据：整车长 2.99 m、车顶 +0.72 m；该组在 16:9 下整车约占画面 36% 宽 × 58% 高，全部边角都在视场内（最大垂直半幅占用 92%），既完整又不贴脸（§1）。
3. **跟随只做 yaw、不做 pitch/roll**：相机方位角以一阶指数阻尼跟上「车头方位角」（`alpha = 1 - exp(-k·delta)`，k 默认 6 s⁻¹），`up` 恒为世界 +Y。转弯自然留在车尾；倒扣时相机不会翻转（§2）。
4. **进入新机位时初始方位取当前车头方位**，配合现有过渡插值（lerp+slerp+弧线）消除跳变（§2.2、§3 transition 行）。
5. **zoom 在新机位映射为「追尾距离缩放」**（0.6–1.4×，滚轮/r3/双指同一入口），不再禁用；roll 弹簧、cinematic 提升层、optimalArea、focusPoint.isTracking 等沿用既有机制，仅改名与少量门禁调整（§3）。
6. **文案三条 × 三平台**重写为短句、动词优先、不含 chase/cockpit/mode 等内部词；控制表 `Change camera` 评估结论为**保持不变**（§5）。
7. **风险集中在遮挡与地形**：本期不做相机碰撞收缩（列为后续增强），真机需复验触屏点击、手柄长按与 intro 区字母装置遮挡（§6）。

---

## 1. 参数推导

### 1.1 事实基线（代码 + 实测）

| 事实 | 证据 |
|---|---|
| 车辆局部轴：forward 初始 `+X`、upward `+Y`、sideward `+Z` | PhysicsVehicle.js:24-25 |
| 每帧同步 `position / quaternion / forward / upward / speed / xzSpeed` | PhysicsVehicle.js:519-528 |
| 视觉车体 `parts.chassis` 每帧复制物理 position/quaternion（坐标基准与物理一致） | VisualVehicle.js:423-424 |
| GLB 整车包围盒（相对车辆原点）：x∈[-1.399, 1.592]、y∈[-0.85, 0.72]、z∈[-0.943, 1.014] | 上一轮 glTF 实测，t2t3-impl.md §1.3 |
| 由此：车长 **2.99 m**、车宽 1.96 m、车顶 **+0.72 m**、车尾缘 **-1.399 m**、车头缘 +1.592 m | 同上 |
| 默认机位半径 15–30 m、phi 0.27π/0.31π、theta 0.25π、FOV 25、near 0.1 | View.js:507-513、566 |
| 默认机位实测：相机距车约 29 m、俯角约 34°、`dot(车头, 相机→车) = -0.72` | recon-metrics.json A_chase + recon_geometry.py 输出 |
| 候选方向（车尾、更低更近）已实拍可行 | recon-C-candidate-behind.png |

> 注：本机代码已是「基线 + 本地改动」（现含 MODE_DRIVER 第一人称）。上游原始 `setSpherical` 固定 phi/theta/半径的口径与需求无关，仅作对照，本轮不涉及回退。

### 1.2 推荐初值（建议，供 T1 落地、实机可校）

| 参数（局部量，绕车辆 yaw 旋转） | 推荐初值 | 可调范围 | 依据 |
|---|---|---|---|
| `offset.x`（后向，+X 为车头） | **-4.5 m** | [-7.0, -3.0] | 车尾 -1.399，尾后净空 3.1 m；<3.0 贴住车尾，>7.0 车过小 |
| `offset.y`（高度） | **+2.2 m** | [+1.6, +3.2] | 车顶 0.72 之上 1.48 m；俯角 atan((2.2-0.2)/(4.5+1.0)) ≈ 20°，前方路面可见 |
| `offset.z`（横向） | **+0.8 m** | [-1.2, +1.2] | 正后方只能看到车尾平面；+0.8 m 右侧偏移成 3/4 视角，完整看到车侧与车尾（recon-C 已验证方向） |
| 注视点局部 x（前方距离） | **+1.0 m** | [0, +3.0] | 落在车身中部略前，车居画面中下部、上方留路面 |
| 注视点局部 y | **+0.2 m** | [-0.2, +0.8] | 与视线俯角配合，避免只看车头 |
| 垂直 FOV | **55** | [45, 65] | 25° 在 5 m 距离下整车占比过低；55° 时整车约 36%×58%，主体清晰且保留环境 |
| near | **0.1（沿用默认）** | [0.1, 0.5] | 相机始终在车体开放空间，最近遮挡（车尾 ≈3.1 m）远大于 0.1 |
| far | 200（不改） | — | 与 fog/后处理无耦合问题（既有事实，cockpit 规格 §2 已核） |
| 距车辆原点 | ≈ **5.07 m** | — | 由上述偏移计算（√(4.5²+2.2²+0.8²)） |

构图复算（8 个包围盒角点投影，16:9）：推荐组的水平角跨度占 hFOV 36%、垂直跨度占 vFOV 58%，最大垂直半幅占用 92%、最大水平半幅占用 45%——即整车完整入画且四周有余量。对照更近的候选（如 offset 4.0/FOV 50）最大垂直占用达 112%，车轮会被裁出画面，违背「看到整车」，故不取。

### 1.3 zoom 的距离映射（建议）

新机位下 zoom 不再禁用，统一映射为**等比缩放偏移向量**（保持构图角度不变）：

```
scale = chaseDistanceScale(baseRatio) = clamp(1 + (0.5 - baseRatio) * 0.8, 0.6, 1.4)
eyeOffset' = offset * scale
```

- `baseRatio` 默认 0.5 → scale ≈ 1.0（名义值）；沿用现有「baseRatio 越大越近」的手感（View.js:472-473 的符号约定）。
- 作用范围 0.6–1.4×：最近 ≈3.0 m（仍完整入画），最远 ≈7.1 m（不至于缩成默认机位）。
- 该缩放与 `spherical.radius`（默认机位专用）完全分离，避免两套距离状态互相泄漏（§3 zoom 行）。

---

## 2. 跟随算法

### 2.1 yaw 阻尼跟随（核心公式）

**只做偏航，不做俯仰/侧倾**：相机 `up` 恒为世界 +Y，车身姿态的 pitch/roll 不进相机，从机制上避免晕动与倒扣翻转。

```
targetYaw = atan2(forward.z, forward.x)          // 车头方位角（世界系）
delta     = wrapAngle(targetYaw - yaw)           // 最短弧，输出 (-π, π]
alpha     = dampAlpha(kYaw, deltaTime)           // = 1 - exp(-kYaw * deltaTime)
yaw      += delta * alpha
```

- `kYaw` 默认 **6 s⁻¹**（时间常数 ≈0.17 s），范围 [3, 12]。低于 3 转弯时镜头甩到车侧；高于 12 悬挂/转向高频抖动直接进画面。
- `alpha ≤ 1` 恒成立（`dampAlpha` 已有纯函数，driverCameraMath.js:31-34），不会过冲；`wrapAngle` 保证 180° 掉头走最短弧而非绕远路。
- 位置锚点：`anchor = damped(physicalVehicle.position, kPos)`，`kPos` 默认 20、范围 [0, 40]（0 = 刚性）。 damping 目的仅是滤悬挂高频抖动；yaw 主导「跟上车头」的观感。
- 相机四元数：`Matrix4.lookAt(eye, target, up=(0,1,0))`（与现 `updateDriverCamera` 的构造方式一致，View.js:646-649），因此无滚转。

### 2.2 进入新机位时的初始方位（防跳变）

- 进入 CHASE 时 `yaw` 初始化 = **当前车头方位角**（不是出生朝向、不是默认机位的 theta）。理由：需求要「转弯时保持在车尾」，若用固定世界角会在进入瞬间与车头错位；用当前车头则进入即对齐，再由过渡补间消化与原相机位置的落差。
- 同时把 `smoothedAnchor` 初始化为当前 `physicalVehicle.position`，避免从旧位置把相机「拉」过来。
- 过渡沿用现有 `evaluateTransition`（easeInOutCubic + lerp/slerp + `sin(πt)·arcHeight` 弧线，driverCameraMath.js:43-56）：起点取**切换瞬间的实际相机**（View.js:186-190 快照机制），终点每帧实时计算。`arcHeight` 建议进入 CHASE 1.2 m、离开 CHASE 1.8 m（单一配置值 1.5 m 亦可），因两端都离地，弧线只用于防穿车。
- 投影参数（FOV/near）复用现 `applyCameraProjection()`（View.js:206-226）：过渡期按缓动插值，结束后精确写目标值，无漂移。

### 2.3 行为边界（事实/规则）

| 场景 | 期望行为 | 说明 |
|---|---|---|
| 正常行驶/转弯 | 相机方位跟上车头，保持在车尾 | 需求第 3 条 |
| 原地转向（低速揉轮） | 车头方位基本不变，构图稳定不晃 | yaw 取自车体 `forward`，与轮角无关（PhysicsVehicle.js:525） |
| 倒车 | **继续跟在车尾**（跟随车头方向，而非速度方向） | `forward` 恒为车头方向；需求明确「跟随车头方向」，不做速度翻转 |
| 翻车/倒扣 | 相机不翻转（up=+Y）；方位取 `forward` 的 XZ 投影；`|forward.xz| < eps` 时保持上一次 yaw | 倒扣时 `forward` 可能接近竖直，需退化保护；是否自动切回默认属可选开关，**默认关** |
| 高速急转/掉头 | 最短弧 + 有界 k，镜头滞后可控、无过冲 | alpha≤1 |
| 静止 | 目标 yaw 恒定，无漂移无抖动 | 无噪声输入 |

---

## 3. 兼容矩阵

逐项给出现状落点与 CHASE 下的处理（**改**=需要动，**沿用**=无需动，**删**=第一人称专属可移除）：

| 子系统 | 现状落点 | CHASE 处理 | 理由 |
|---|---|---|---|
| zoom（滚轮） | View.js:466-474，门禁 `MODE_DRIVER`/过渡 | **改**：门禁改为 `MODE_CHASE` 时走 `chase.baseRatio`（§1.3），DEFAULT 逻辑原样 | 新组位距离应可由玩家调；但不能污染默认机位半径 |
| zoomToggle（手柄 r3） | View.js:476-490 | **改**：同上，CHASE 下驱动 chase 距离 | 与上同一物理量 |
| 双指 pinch | View.js:889-916，门禁 `MODE_DEFAULT` | **改**：门禁放开到 `DEFAULT ∥ CHASE`；CHASE 分支只做 pinch 缩放，**不**执行拖动改 `focusPoint`（保持 isTracking） | 触屏「Two fingers — Move camera / zoom」在默认机位仍成立；CHASE 下平移无意义 |
| 人工 roll 弹簧 | View.js:1027-1040（非 DEFAULT 归零） | **沿用**：CHASE 落入归零分支 | 滚转来自车体系 up，人工 roll 会双重滚转 |
| cinematic 混合 | View.js:1044-1050、1077-1081（已提升到最终相机层） | **沿用**：CHASE 下继续有效；过渡中不混合（现状） | 触发点 ProjectsArea/LabArea 不依赖模式 |
| speedLines | View.js:1127（DRIVER ×0.5） | **改**：CHASE 用系数 1.0（取消降权） | 追尾是速度线经典场景；保留 Player.js:611-616 的强度来源不动 |
| optimalArea | View.js:337-447、1093-1105（球面半径推导） | **沿用**：不改 | 与模式解耦；保证植被/雪/水面细节范围与默认一致，避免切换时地景突变 |
| focusPoint.isTracking | Player.js:601-608；门禁 View.js:940-944 | **沿用**：保持 true | 世界系统（Grass/Snow/Floor/…）与地图恢复逻辑依赖 |
| viewMapPointer 拖动 / 右摇杆地图 | View.js:891、927-937 | **沿用**：`MODE_DEFAULT` 门禁自动失效 | 无需改 |
| freeMode（debug） | View.js:709-716、1058-1063 | **沿用**：`enabled = (mode===FREE)`；进 FREE 前 setTarget/setPosition（View.js:162-164） | 现有机制不受影响 |
| transition | View.js:182-191、656-675 | **沿用**：复用插值 + 弧线 + FOV 插值；仅弧高建议微调（§2.2） | 现机制已被座舱方案验证，且起点取实际相机，天然防跳 |
| resize | View.js:861-876（含 driverCamera.aspect） | **改**：字段改名 chaseCamera，行保留 | 必须同步 aspect，否则宽屏构图失真 |
| SocialArea 强制 setMode | SocialArea.js:245（延迟 1s 设 FREE） | **沿用机制、改名**：`userMode === MODE_CHASE` 时忽略系统调用（View.js:150-151） | 保护对任意区域级 setMode 生效，SocialArea 无需改（最小改动） |
| hiddenParts | View.js:604、driverCameraMath.js:67-70 | **删**：模型本就无内饰（实测 hiddenParts 恒空，t2t3-impl.md §1.6） | 第一人称专属概念，追尾无遮挡部件可藏 |
| 第一人称锚点纯函数 | driverCameraMath.js:17-29 | **替换**：`computeChaseEye` / `computeChaseLookTarget`（§7） | 名实相符；旧函数删除或停用（任务书 T1 允许） |
| debug 面板 | View.js:619-633（driver 文件夹） | **改**：改名 chase；滑杆语义换为 offset/target/fov/zoom | 便于实机标定（沿用上一轮做法） |
| Quality 等级 | View.js:387-388、507 | **沿用** | quality=0 的速度缩圈属默认机位球面逻辑，与模式无关 |

---

## 4. 状态与命名

1. **常量更名**：`MODE_DRIVER` → **`MODE_CHASE`**，数值仍为 **3**（View.js:43-45、static 与 driverCameraMath.js:15 同步）。建议保留数值 3，避免任何按数值比较的隐式逻辑失效。
2. **toggle 策略**：生产输入（键盘 V / 触屏 Camera / 手柄长按 L3）在 **DEFAULT ↔ CHASE** 两态循环，`MODE_FREE` 仅 debug 面板可达——现 `toggleMode()`（View.js:135-144）结构可直接沿用，仅替换常量名与注释。
3. **`nextMode()` 纯函数**：保留 1→3→2→1 三态循环供单测断言（driverCameraMath.js:36-41），仅改名注释；生产路径不依赖它。
4. **一次性标记**：`guideShown`（首次驾驶引导，View.js:56、261-279）与 `chase.hintShown`（切入提示，View.js:241-255）均为**会话内一次性**，不持久化，重载页面自然重置。更名后旧通知 id（`cockpitView`）不再产生，老玩家会看到一次新文案——符合预期（文案确实变了）。
5. **运行时对象**：`this.driver` → `this.chase`；字段：`offset`(Vector3)、`targetForward`、`targetHeight`、`fov`、`near`、`arcHeight`、`yawK`、`posSmoothing`、`groundMargin`、`zoomBase`、`hintShown`、`yaw`、`yawInit`、`smoothedAnchor`。
6. **保护语义**：`userMode` 字段名不改（语义已泛化为「玩家显式选择」），仅判断对象改为 `MODE_CHASE`；注释同步更新（View.js:52、148-151）。

---

## 5. 提示文案提案

风格对齐事实：游戏通知为一句短标题（`Server connected` / `Server disconnected` / `Now playing`，Server.js:65,88、Audio.js:222）；控制表为动词短句（`Move camera` / `Change camera` / `Respawn` / `Honk`，index.html:386-508）。现行四行段落含 `chase`/`cockpit` 术语（recon-metrics.json hints 字段实录），必须重写。

**平台短语助手已存在**（`viewTogglePhrase()`，View.js:230-239），直接复用并保持与控制表一致：键盘 `Press V` / 触屏 `Tap Camera` / 手柄 `Hold L3`。

| 时机 | 触屏 | 键盘 | 手柄 |
|---|---|---|---|
| 首次引导（会话一次） | 标题 `Camera`／正文 `Tap Camera to switch views` | `Camera`／`Press V to switch views` | `Camera`／`Hold L3 to switch views` |
| 切入追尾 | `Behind the car`／`Tap Camera to go back` | `Behind the car`／`Press V to go back` | `Behind the car`／`Hold L3 to go back` |
| 切回默认 | `Far view`／`Tap Camera to switch views` | `Far view`／`Press V to switch views` | `Far view`／`Hold L3 to switch views` |

设计说明：标题为名词性短词、正文为「动词 + 按键」一句式，无 chase/cockpit/mode/first-person 等内部术语；`Camera` 一词沿用既有按钮名（index.html:71）与控制表词条，玩家已建立认知，保留。切回默认用 `Far view`（描述观感而非「默认」这类配置术语），如需求人更偏好可替换为 `Wide view`。

**控制表评估**：`Change camera` 三行（index.html:394、424、508）**保持不变**——它是泛化动词短语、不含机位名称，与 `Move camera` 风格一致，改了反而制造不一致。触屏 `Two fingers — Move camera / zoom`（index.html:415-416）在默认机位仍准确（CHASE 下仅去掉平移、保留缩放），同样不改。此项结论：**无需同步微调**。

---

## 6. 风险清单

| # | 风险 | 证据/机制 | 缓解（本期） | 真机复验项 |
|---|---|---|---|---|
| R1 | **遮挡**：近处植被、intro 区巨型字母装置、墙体挡住车尾视线 | recon-A2 可见字母装置贴近车道；追尾相机距车仅 5 m，偏移固定无碰撞收缩 | 参数可调 + debug 滑杆标定；相机碰撞收缩列为**后续增强**，本期不做 | 在 intro/字母区、树木旁行车走查，确认车不被整块挡住 |
| R2 | **地面穿透**：坡道/起伏地形使相机入地 | 现 `clampAboveGround` 用固定地面 y=0（上一轮遗留 §5.2 已标近似） | 沿用 margin 0.4 m；锚点高度为车体系相对量 | 陡坡/下场地区复验相机不钻地 |
| R3 | **倒扣**：翻车后画面朝天、方向迷失 | 相机不滚转（up=+Y），但车体倒扣时车头方位仍指向原方向 | yaw 退化保护（\|forward.xz\|<eps 保持旧值）；不自动切回默认（可选开关默认关） | 翻车 3 秒自动回正流程中复验画面稳定、无 NaN |
| R4 | **晕动**：跟随过灵或位置阻尼过强 | yaw 阻尼 k 直接决定摆动速率 | kYaw 默认 6、硬上限 12；posSmoothing 默认 20；无 roll | 主观走查（需求人/家人各一次） |
| R5 | **与 cinematic/区域逻辑冲突** | cinematic 已在最终层（View.js:1077-1081）；SocialArea 强制 setMode（SocialArea.js:245） | 沿用；SocialArea 由 userMode 保护拦截；cinematic 期间切换冻结（View.js:138-139） | 触发 SocialArea 彩蛋与 Lab/Projects 过场各一次 |
| R6 | **zoom 状态泄漏** | 现有 zoom 事件改写 `spherical` 专用字段 | chase 使用独立 `zoomBase`，与默认机位半径隔离；进 CHASE 时重置 toggle 状态 | 往返切换后滚轮手感一致、无突然拉近/拉远 |
| R7 | **过渡弧高不匹配** | 现 arcHeight=1.8 为座舱标定（View.js:601） | 建议 1.2（进入）/1.8（离开）或统一 1.5 | V 往返慢放观察是否穿车/飘 |
| R8 | **性能** | 每帧新增：1 次 yaw 阻尼 + 1 次数乘向量 + lookAt 矩阵 | 可忽略（现方案已含同量级计算） | 无 GPU 环境只记录帧率，不下性能结论 |
| R9 | **输入误触** | 手柄长按 L3 ≥0.4 s（View.js:680-697）与鸣笛共用键 | 沿用 0.4 s 门槛与 fired 锁存 | 手柄长按/短按各复验：短按只鸣笛 |
| R10 | **文案观感** | 现行文案与游戏风格不符（任务书 §2.3） | §5 提案；通知去重 id 沿用 Notifications.show(id)（Notifications.js:59-75） | 三平台各看一眼提示，确认无术语、无错别字 |

---

## 7. 验收挂钩（供 T2 单测断言的纯函数签名与示例断言）

以下均建议落在 `sources/Game/utilities/driverCameraMath.js`（或更名为 `chaseCameraMath.js`，由 T1 定名），无副作用、可脱离浏览器断言。**不给实现全文，仅签名与公式。**

| 函数（建议名） | 签名 | 公式/要点 | 示例断言 |
|---|---|---|---|
| `wrapAngle(a)` | `(number) → number` | 归一化到 (-π, π] | `wrapAngle(3π/2) == -π/2`；`wrapAngle(-π/2 - 2π) == -π/2` |
| `dampAlpha(k, delta)` | `(number, number) → number` | `1 - exp(-k·delta)` | delta→0 时→0；k=6,delta=1/60 时 ∈(0,1)；单调且 ≤1 |
| `extractYaw(forward, fallback)` | `(Vector3, number) → number` | `atan2(f.z, f.x)`；`\|f.xz\| < 1e-6` 时返回 fallback | forward=(0,-1,0)、fallback=1.2 ⇒ 1.2；forward=(1,0,0) ⇒ 0 |
| `followYaw(current, target, k, delta)` | `(number, number, number, number) → number` | `current + wrapAngle(target-current) * dampAlpha(k,delta)` | current=0,target=π/2,k=6,δ=1/60 ⇒ 结果严格介于 0 与 π/2；反复迭代收敛到 target（±1e-6） |
| `computeChaseEye(offset, position, yaw, scale)` | `(Vector3, Vector3, number, number) → Vector3` | yaw 绕 +Y 旋转 `offset*scale` 后加 position（仅 yaw，不含 pitch/roll） | yaw=0 ⇒ eye = position + offset*scale；offset=(-4.5,2.2,0.8)、yaw=π/2 ⇒ 旋转后 x/z 交换符号可手算核对（容差 1e-6） |
| `computeChaseLookTarget(position, yaw, forwardDist, heightOffset)` | `(Vector3, number, number, number) → Vector3` | 目标点 = position + R_y(yaw)·(forwardDist, heightOffset, 0) | yaw=0 ⇒ 与 position 的水平距离 = forwardDist、y 差 = heightOffset |
| `chaseDistanceScale(ratio)` | `(number) → number` | `clamp(1 + (0.5-ratio)*0.8, 0.6, 1.4)` | 0.5→1.0；0→≥1.4；1→≤0.6；区间外被钳制 |
| `evaluateTransition(...)` | 复用现 driverCameraMath.js:43-56 | 不改 | t=0 等于 from、t=1 等于 to、中点 y ≥ 两端最小值、四元数单位化 |
| `clampAboveGround(eye, groundY, margin)` | 复用现 driverCameraMath.js:58-65 | 不改 | eye.y < groundY+margin ⇒ 抬到该值；否则原样 |

集成点（非纯函数，供 T3/冒烟断言）：

- `setMode(MODE_CHASE, true)` 后：`userMode === 3`、`freeMode.enabled === false`、`chaseCamera.fov === 55`、`chaseCamera.near === 0.1`、`roll.value === 0`。
- 处于 CHASE 时：`update()` 后 `camera.position ≈ physicalVehicle.position + R_y(yaw)·offset`（容差 1e-3，位置平滑为 0 时精确相等）；`camera.up` 行为等价于 up=+Y（无 roll）。
- CHASE 下模拟区域级 `setMode(MODE_FREE)`：`mode` 仍为 3（保护生效）。
- 左/右转向后：`dot(车头朝向, 相机→车) > 0.9`（相机仍在车尾半球），数值随车头同步变化。
- CHASE 下滚动滚轮：`chase.zoomBase` 改变且默认机位 `spherical.radius.current` 不变；反之亦然。
- V 往返：无 NaN、四元数模长 1、截图前后景连续（无跳变）。

---

## 8. 假设与待实机标定（T1/T3 处理）

1. **参数初值为几何推导**（§1.2 用包围盒角点反推），未经真机主观标定；T1 应在 debug 面板暴露 offset/target/FOV/zoom 滑杆，T3/BVC 以第一次游玩视角确认「完整看到整车且不贴脸」。
2. ** lateral +0.8 的左右方向**未做人因测试；如目标用户惯用左侧视野，可镜像（z 取负）。
3. **遮挡收缩未实现**（R1）：若 BVC 判定字母装置/植被频繁挡车，再评估「注视点→相机射线收近」增强，不在本期范围内。
4. **地面钳制仍为 y=0 近似**（R2），与上一轮相同，不在本期收紧。
5. **文案最终措辞**需经 BVC 走查确认顺眼；英文为库内惯例（Notifications/控制表均为英文），中文提示不在本期范围。
