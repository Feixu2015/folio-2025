# 任务书：folio-2025 改造「驾驶员座舱视角 + 第三人称追尾视角」双视角

- 日期：2026-12-31
- 仓库：`/mnt/data/catpaw/home/workspace/brunosimon--folio-2025`（brunosimon/folio-2025 @ 70764a9）
- 目标（已与需求人确认）：**两种视角并存、可随时切换**；第一人称采用**座舱视角**（可见方向盘/仪表/前盖，随车身俯仰侧倾）；**全程可用**（自由探索 + 赛道比赛）。

## 一、术语纠正（本轮结论）

| 需求人原话 | 规范表述 |
| --- | --- |
| Driver 视角 | 驾驶员第一人称视角（cockpit / onboard）；本项目取「座舱视角」 |
| 3D 赛车游戏视角 | 第三人称追尾视角（chase camera），即现有默认镜头 |

## 二、现状事实（代码证据）

- 相机唯一实现：`sources/Game/View.js`，仅 `MODE_DEFAULT`（追尾）与 `MODE_FREE`（调试自由相机）；无任何座舱/第一人称代码（全仓 grep 无 cockpit / first-person / seat）。
- 追尾相机机制：焦点 `focusPoint.smoothedPosition` 追踪车辆（`Player.updatePostPhysics` 每帧写入 `trackedPosition`），相机位置 = 焦点 + 球坐标偏移（`spherical.phi/theta/radius`），`lookAt(焦点)`；带 roll 弹簧、zoom（滚轮）、cinematic 过渡、speedLines。
- 车辆姿态：`sources/Game/Physics/PhysicsVehicle.js` 暴露 `position / quaternion / forward(初始 +X) / upward / speed / xzSpeed`；底盘碰撞体 half-extents `[1.3, 0.4, 0.85]`（X 长、Z 宽）。
- 可视模型：`static/vehicle/default.glb` → `World.js:56 new VisualVehicle(resources.vehicle.scene)`；`VisualVehicle.setParts()` 使用命名部件（bodyPainted/chassis/wheelContainer/antenna…）。
- 视角切换键 `viewToggle`（Keyboard.KeyV）**仅在 debug 模式注册**（View.js:84-97），普通玩家不可用。
- 世界系统依赖 `view.optimalArea.radius/position`（Grass/Snow/Floor/WaterSurface）与 `view.focusPoint`，新视角不得破坏这些依赖。
- 已有赛车玩法：`CircuitArea`（STATE_PENDING/STARTING/RUNNING/ENDING、计时、检查点、终点音效），无需新建玩法。

## 三、MECE 拆解与 DAG

```mermaid
graph TD
    A[T0 环境与资源<br/>npm install + jsdelivr 拉 static + build 基线] --> C[T2 座舱锚点接线<br/>VisualVehicle/World 挂载驾驶位锚点]
    B[T1 座舱相机规格<br/>只读调研输出实现规格] --> C
    C --> D[T3 View 新增 MODE_DRIVER<br/>位置/朝向/FOV/平滑/切换/兼容]
    D --> E[T4 输入与界面<br/>非 debug 可用的切换键 + 触屏按钮 + 提示]
    E --> F[T5 单元测试<br/>相机数学与模式切换逻辑]
    D --> F
    F --> G[T6 E2E 验收<br/>Playwright 双视角截图/控制台/帧率]
    G --> H{T7 Business View Check}
    H -->|不通过| I[T8 修复回环<br/>按根因修实现]
    I --> F
    H -->|通过| J[T9 release-note + 钉钉通知]
```

## 四、子代理任务卡

### T0 环境与资源（执行）
- 工作区：仓库根。交付物：`docs/plans/2026-12-31-driver-cockpit-view/evidence/t0-env.md`
- 内容：
  1. `npm install --force`（readme 指定 --force），记录 Node 版本、耗时、失败项；`sharp` 若需编译需可用。
  2. 用 jsdelivr CDN 拉取 `static/**` 全量到 `static/`（下载脚本作为临时文件，用完删除；清单来自 `.tree.json` 或 GitHub tree API）。校验文件数与总体积（预期 ~250MB，允许 jsdelivr 对 >20MB 文件 404，记录缺失清单，用 ghproxy raw 兜底）。
  3. 基线 `npm run build` 必须通过（未改代码时的基线证据）。
- 验收：build 成功；`static/` 关键目录（vehicle/terrain/areas/fonts）存在；t0-env.md 含命令与结果。

### T1 座舱相机规格（只读调研）
- 交付物：`docs/plans/2026-12-31-driver-cockpit-view/specs/cockpit-camera-spec.md`
- 内容：座舱锚点的候选定义（相对车辆 root 的局部坐标 + 朝向），给出推导依据（底盘尺寸、模型比例、`forward=+X` 约定）；FOV/近裁剪面建议；平滑策略（复用 focusPoint.smoothedPosition 还是新增锚点平滑，论证）；与 zoom/roll/cinematic/speedLines/optimalArea 的兼容矩阵；切换过渡方案（避免跳变）；潜在风险（遮挡、翻转、地面穿透、触屏）。
- 约束：只读，不改代码。允许读 three/webgpu 源码与车辆 GLB（若已下载）。

### T2+T3 实现（执行，一人闭环）
- 交付物：代码改动 + `docs/plans/2026-12-31-driver-cockpit-view/evidence/t2t3-impl.md`（改动清单：文件/行号/意图）
- 内容：按 T1 规格落地：View 新增 `MODE_DRIVER`（或在既有 mode 体系内等价实现）、座舱锚点、模式切换（键盘 + 手柄 + 触屏交互按钮）、HUD 提示文案、保留追尾默认行为不回退、世界依赖不受损。
- 红线：最小改动（外科手术式）；不动 gameplay 数值（速度/悬挂等）；不加第三方依赖；不删既有功能。

### T5 单元测试（执行）
- 交付物：测试文件（放 `tests/` 或项目约定位置）+ 运行记录
- 内容：相机位置/朝向计算、模式切换状态机、平滑不发散、极端情况（静止/倒车/空中/翻转）数学断言。若项目无测试框架，用 node 原生测试或 vitest（优先不新增依赖，选 node:test）。

### T6 E2E 验收（独立代理，与实现者分离）
- 交付物：`docs/plans/2026-12-31-driver-cockpit-view/evidence/t6-e2e.md` + 截图
- 内容：起 dev server，用无头浏览器（Playwright 优先；沙箱内 Chrome 调试端口 9222 可选用 mcc-agent-browser）打开页面，等待进入可驾驶状态；分别截取追尾/座舱两视角图；验证切换键往返、无 console error、帧率采样；赛道区（CircuitArea）内同样验证一次。

### T7/T8/T9 收尾
- T7 Business View Check：以"第一次使用的玩家"视角走查（说人话描述看到什么），输出 PASS/ISSUE 清单。
- T8 修复回环：每个 ISSUE 出根因链路图（mermaid），修根因而非表象，回到 T5/T6 复验。
- T9 收尾：`docs/releases/release-note-2026-12-31-driver-cockpit-view.md` + 钉钉通知。

## 五、全局约束

- 网络：直连 GitHub 不稳，npm registry 可用；静态资源走 cdn.jsdelivr.net（实测 ~1.4MB/s），镜像兜底 ghproxy.net。
- 交付文档用业务语言（技术标识只作落点/证据）；本任务书为工程内部文档，可含代码坐标。
- 未经明确指示不做 git commit/push。
- 执行与审核分离：实现者不自我验收，T6 由独立代理执行。
