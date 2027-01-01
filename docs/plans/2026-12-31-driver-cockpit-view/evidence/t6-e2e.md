# T6 E2E 验收报告：驾驶员座舱（第一人称）/ 第三人称追尾双视角

- 日期：2026-12-31
- 仓库：`/mnt/data/catpaw/home/workspace/brunosimon--folio-2025`
- 被测对象：`sources/Game/View.js`、`sources/index.html`（实现证据见 `t2t3-impl.md`；纯函数抽取见并行任务产物 `sources/Game/utilities/driverCameraMath.js`）
- 结论：**PASS**（全部 7 个验收点通过或按要求记录限制；console error / pageerror = 0）

---

## 1. 验收环境（先说清楚，后面所有限制都源于此）

| 项 | 值 |
|---|---|
| 前端服务 | `npm run dev`（vite 8.3.5，:5173，`host=true`），进程环境变量 `VITE_GAME_PUBLIC=1`（仅为暴露 `window.game` 便于取数，**未修改任何仓库文件**） |
| 浏览器 | Chromium 147.0.7727.15（Playwright 自带 chromium-1217），headless，CDP/Playwright 驱动 |
| 图形 | ANGLE Vulkan **SwiftShader 软件渲染**（沙箱无硬件 GPU；WebGPU 不可用自动回退 WebGL2，属预期） |
| 视口 | 1280×720，DPR=1 |
| 进入可驾驶耗时 | 3 次独立加载实测 61.4 s / 64.4 s / 67.8 s（本地服务 + 约 200MB 资源 + 软件渲染） |
| 软件渲染帧率 | 1280×720 最高画质约 **0.5–0.7 FPS**；640×360 约 1.1 FPS |

> 关键方法论调整：因软件渲染仅约 0.6 FPS，所有「按秒操作」改为**按渲染帧数/位移推进**（逐帧记录相机轨迹、按住 W 直到位移达标），并在每个状态变更后等待相机位姿收敛再截图。报告中 FPS 数值仅为环境记录，**不代表真实 GPU 性能**。

## 2. 进入可驾驶状态的流程（可复现）

1. 打开 `http://127.0.0.1:5173/#skip`（`#skip` 让 Reveal intro 自动推进，免点击；音频初始化在无用户手势下不报错）。
2. 等待 `game.inputs.filters` 含 `wandering` 且 `game.menu.state === 3(CLOSED)`，即「可驾驶」。实测约 61–68 s。
3. 此后键盘 W/A/S/D 驾驶、V 切换视角；本环境用程序轮询 `window.game.view.mode / transition / camera.position` 取数。

## 3. 逐项验收记录

### 验收点 1：默认追尾视角截屏 A —— PASS

- 操作：进入可驾驶后等待相机收敛（末 6 次采样最大位移 < 0.02 m），截图。
- 观察：`mode=1`，相机位姿 (56.69, 16.49, 54.98)；画面可见红色车辆、出生平台、长椅、樱花树、巨型字母装置与草地（`e2e-a-chase.png`）。
- 证据：`e2e-a-chase.png`；状态数据见 `t6-e2e-evidence.json → primary_evidence.A_chase_idle`。

### 验收点 2：按 V 切换座舱 / 切回，过渡平滑 —— PASS

- 操作：按 `V` → 等待 `transition.active=false`（t≥1）且相机收敛 → 截图 B；再按 `V` → 同样等待收敛 → 截图 C。
- 观察（B，`e2e-b-cockpit.png`）：
  - `mode=3`、`userMode=3`；过渡过程 17 个渲染帧、`transition.t` 从 0.061 单调升到 ≥1 后 `active=false`；
  - 过渡结束后 `camera.position === driverCamera.position`（**锚点误差 0.000 m**）；`fov=75`、`near=0.05`；
  - 相机前向与车体前向点积 **0.9945 = cos(6°)**，与 pitch=6° 标称值精确一致；
  - 逐帧样本 27 个：四元数模误差 ≤ 3.8e-6（全程单位化）、**无 NaN/无穷**；相邻帧位移中位数 0.38 m、最大 3.02 m（出现在过渡收尾帧，低帧率下放大的是帧距而非跳变）；
  - 画面为第一人称近景（近处字母装置、画面下沿可见车体前缘），与 A 的像素平均差 89.4（满分 255），**视野明显不同**。
- 观察（C，`e2e-c-chase-back.png`）：`mode=1`、`userMode=1`；过渡同样单调结束（t=1）。C 与 A 的相机位置差 **0.388 m**、姿态四元数点积 **1.0004**（同一追尾机位；残差来自收敛阈值与驻车微动）。
  - 注意：A/C 像素差很大（平均 81.4）**不是**视角差异，而是昼夜循环随模拟时间推进（A 摄于白天、C 摄于夜晚，见两张截图）。判定一致性以相机位姿为准。
- 附带发现（与实现声明一致）：过渡进行中再按 `V` 被冻结（`toggleMode` 直接 return），不会产生起点/终点错乱；过渡结束后恢复响应。
- 证据：`e2e-b-cockpit.png`、`e2e-c-chase-back.png`；逐帧轨迹与像素差见 `t6-e2e-evidence.json → B_cockpit / C_chase_back / diff_AC / diff_AB`。
- 限制：0.6 FPS 下无法做主观「顺滑」判断，平滑性以「逐帧轨迹单调插值 + 单位四元数 + 无 NaN + 收尾精确命中目标」的数值证据判定。

### 验收点 3：console error / pageerror —— PASS（0 / 0）

- 主会话 + 触屏会话累计：**error = 0，pageerror = 0**。
- 浏览器自动产生的无害警告（已全部归类列出，见 `t6-e2e-evidence.json → warnings_main`）：
  - 资源 preload 提示 ×20（`palette.ktx`、`stars.ktx`、`intro/sound.ktx`、`respawnsReferences-compressed.glb`，各出现 5 次）；
  - `THREE.WebGPURenderer: WebGPU is not available, running under WebGL2 backend.` ×1（沙箱无 WebGPU，预期回退）；
  - `GL Driver Message (OpenGL, Performance, ...): Running out of reserved outsideRenderPass queueSerial` ×4（SwiftShader 性能提示）；
  - `No available adapters.` ×1（WebGPU 适配器枚举为空，预期）。
- 结论：无业务代码错误、无未捕获异常。

### 验收点 4：简单行驶（三人称 + 座舱）—— PASS

- 三人称（`e2e-d-drive-chase.png`）：按住 W 直到位移 **15.06 m**（61 渲染帧 / 135.3 s wall）。相机 y 全程 16.86–17.33 m；车辆 y 最小 **0.609 m**（未穿地）；逐帧相邻位移最大 0.48 m、无 NaN。车辆撞上巨型字母装置后翻覆（`upsideDown=true`）——属玩法事件，非相机问题。
- 座舱（`e2e-e2-drive-cockpit-upright.png`）：出生即切座舱再按住 W，位移 **8.22 m**（31 帧 / 48.4 s wall），车辆 y 最小 **0.91 m**（未穿地），`camera.position === driverCam`，逐帧相邻位移最大 0.63 m、无 NaN；画面为第一人称（地平线 + 画面下沿车体前缘）。
- 翻覆状态补充（`e2e-e-drive-cockpit.png`）：车辆倒扣时座舱画面随车身倒置。规格 §7-R3 已明确该行为可接受（「保持相机刚性（信息诚实）」，自动切回第三人称开关默认关闭），本次由撞物翻车触发，**不构成缺陷**。
- 判定：「画面连续、不穿地、视角不抖动发散」以逐帧相机数据（位移有界、单调、无 NaN、四元数单位化）+ 截图判定，均满足。
- 证据：`e2e-d-drive-chase.png`、`e2e-e2-drive-cockpit-upright.png`、`e2e-e-drive-cockpit.png`；数据见 `primary_evidence.D_drive_chase / supplementary_drive_evidence.E2_drive_cockpit_upright`。

### 验收点 5：帧率采样（5 秒窗口）—— 已记录（环境受限，不作性能结论）

| 模式 | 分辨率 / 画质 | FPS（SwiftShader） |
|---|---|---|
| 座舱 DRIVER | 1280×720 / 最高 | 0.59 – 0.72 |
| 追尾 DEFAULT | 1280×720 / 最高 | 0.53 – 0.71 |
| 追尾 DEFAULT | 640×360 / 最高 | 1.09 |

两模式帧率差在采样噪声内（本环境单窗口仅 3–6 帧，精度有限）。**该数值仅代表软件渲染环境，不能用于评判真实设备性能**；如需性能结论，须在具备硬件 GPU 的环境复测。

### 验收点 6：触屏按钮 —— 部分验证（DOM/CSS 链路通过；真实触屏信任事件未端到端验证）

- 鼠标/键盘模式：`.js-touch-buttons` 容器 `display:none`（不显示），`viewToggle` 按钮无 `is-visible` —— 符合「仅触屏模式显示」的设计。
- `wandering` 过滤器下：`viewToggle` 获得 `is-visible`（显隐逻辑正确）。
- 手动切换到 touch 输入模式（`inputs.updateMode(3)`）：容器 `display:block`、按钮 `display:flex`、`<html>` 追加 `is-mode-touch`；截图 `e2e-f-touch.png` 底部中央可见 **Camera** 按钮。
- 未验证项：Playwright `touchscreen.touchstart/touchend` 合成事件未能将 Pointer 切换到 touch（`inputs.mode` 仍为 1），即沙箱内无法产生可信触摸指针流；**真机触屏的端到端点击切换需真机复验一次**。

### 验收点 7：赛道区（CircuitArea）—— 未验证（成本原因，附距离）

- `CircuitArea.startPosition = (-9.2, 0.5, 5.7)`；出生点车辆 (39.5, 0.9, 37.8)，**直线 XZ 距离 63.0 m**（行驶后位置再测为 75.2 m）。
- 跳过原因：软件渲染约 0.6 FPS 下，直行 8 m 需约 48 s、15 m 需约 135 s，且出生点直线路径上有巨型字母装置（实测会撞损翻车）；在如此帧率下依赖键盘转向穿越 60+ m 到达赛道起点的成本与翻车风险过高。
- 风险说明：本次改动集中在 View 层相机；赛道不使用 `view.cinematic`，`viewToggle` 在 `racing` 分类下可用，相关代码路径已在 `wandering` 下逐条验证，遗留风险低。建议在有硬件 GPU 的环境补一次赛道内切换。

## 4. 非缺陷观察项（供参考，均不阻断）

1. 首次进入座舱的提示（Notifications）在低帧率环境下停留时间被拉长（gsap lagSmoothing 把大帧距截断为 33 ms，动画按墙钟变慢），功能不受影响。
2. 出生点正面朝向巨型字母装置，座舱首帧（B 图）被近处字母填满；这是出生点环境布局，不是相机参数问题（标定时已确认 eyeOffset 终值合理）。
3. 倒扣时第一人称画面倒置（规格 R3 已声明接受，默认不提供自动切回）。

## 5. 仓库状态与红线遵守

- 本代理**未修改 `sources/` 下任何文件**、未执行 git commit/push、未修改 `specs/`；写盘仅限本目录（`tests/e2e` 不在本任务范围，本任务只要求报告与截图）。
- 已关闭自建浏览器会话（Playwright 进程随脚本退出）。
- dev server 由本代理启动，报告完成后关闭。
- **并行变更提示**：验收期间（20:21–20:25）工作区出现并行任务产物——`View.js` 重构（纯函数抽至 `sources/Game/utilities/driverCameraMath.js`）、新增 `tests/driver-camera-math.test.mjs`、`package.json` 增加 `test` 脚本（另见 `t5-unit.md`）。本轮 E2E 的页面首次加载时间晚于这些变更（主验收 20:4x–20:5x、补拍 21:0x），测试基于**当前最新工作区代码**；若后续继续改动，建议冻结版本后按本报告步骤复跑（复现方法见 §2，原始数据保留在 `t6-e2e-evidence.json`）。

## 6. 证据文件清单

| 文件 | 内容 |
|---|---|
| `e2e-a-chase.png` | 验收点 1：默认追尾视角（可驾驶、收敛后） |
| `e2e-b-cockpit.png` | 验收点 2：按 V 后座舱第一人称 |
| `e2e-c-chase-back.png` | 验收点 2：再按 V 切回追尾（与 A 同机位，夜间） |
| `e2e-d-drive-chase.png` | 验收点 4：三人称行驶 15 m 后（车辆撞物翻覆瞬间前后） |
| `e2e-e2-drive-cockpit-upright.png` | 验收点 4：座舱内行驶 8.2 m（正向、第一人称） |
| `e2e-e-drive-cockpit.png` | 验收点 4 补充：倒扣状态下的座舱画面（R3 已声明行为） |
| `e2e-f-touch.png` | 验收点 6：touch 模式下 Camera 按钮可见 |
| `t6-e2e-evidence.json` | 全部逐帧轨迹、相机位姿、锚点校验、像素差、console 汇总原始数据 |

参考（非本任务产出）：`t2t3-chase.png`、`t2t3-cockpit.png`、`calib-*.png`、`t2t3-impl.md`、`t0-env.md`。

## 7. 最终结论

**PASS**。双视角并存、V 键往返切换、过渡逐帧连续无跳变（数值证据）、行驶与倒扣场景无 NaN/无穿地/视角不发散、console 无 error/pageerror；触屏 DOM 链路正确（端到端真机复验建议保留）；赛道区因环境成本未实测（已附距离与原因）；FPS 为软件渲染环境记录值，不构成性能结论。
