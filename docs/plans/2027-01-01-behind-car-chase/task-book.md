# 任务书：folio-2025「车尾追拍」视角改造 + 切换提示文案风格化

- 日期：2027-01-01
- 工作区：`/Volumes/Lexar1T/Downloads/folio-2025-driver-view-2026-12-31`（brunosimon/folio-2025 @ 70764a9 + 本地未提交改动；无 git 仓库）
- 需求来源：需求人 2027-01-01 反馈两条（原文）：
  1. 「视角改为能看到车背面（整车）」——补充确认：「是从后往前看，能看到整车」；
  2. 「问题：视角换的提示信息和游戏风格完全不搭」。

## 一、需求口径（已与需求人确认，不得再漂移）

| 项 | 结论 |
|---|---|
| 改哪里 | **按 V 切换后的那个机位**（现为「座舱第一人称」）。默认机位**不动**。 |
| 改成什么 | **车尾追拍**：相机位于车辆后上方，由后往前看；画面能完整看到车身（车尾 + 整车），而不是只看到车顶或车头。 |
| 行驶中 | 镜头**跟随车头方向**（转弯时保持在车尾），而不是现在这种固定世界角度。 |
| 文案 | 切换相关的提示/引导文案全部重写，与游戏现有文案同风格（短句、无内部术语、不堆砌解释）；三个平台分别措辞。 |

术语（本文档统一使用）：**默认机位** = 现有 MODE_DEFAULT（高位远景，保持不变）；**追尾机位** = 本次改造的切换目标（替代原「座舱第一人称」）。

## 二、现状事实（代码 + 实测证据）

### 2.1 上一轮交付（座舱第一人称）

- `sources/Game/View.js`：`MODE_DRIVER = 3`、`driverCamera`、锚点 `eyeOffset=(-0.45, 0.90, 0)`、pitch 6°、FOV 75 / near 0.05；纯函数在 `sources/Game/utilities/driverCameraMath.js`；单测 `tests/driver-camera-math.test.mjs`（30 条）。
- 切换输入：键盘 `V`、触屏 `Camera` 按钮、手柄长按 L3 ≥0.4s。
- 提示：首次可驾驶时一条引导（`viewToggleGuide`），首次切到座舱一条（`cockpitView`），英文两句式。

### 2.2 本轮侦察实测（证据：`evidence/recon/`）

- `recon-A2-chase-clean.png`：默认机位实拍——高、远、俯视，车在画面中心偏小，主要看到车顶。
- `recon-B-cockpit.png`：现「座舱」机位实拍——悬在车前盖上方的第一人称，看不到车身全貌。
- 几何数值（`recon-metrics.json` / `recon_geometry.py` 输出）：车头方位角 13.2°，相机方位角 45°（几乎在车头一侧），`dot(车头朝向, 相机→车) = -0.72`；相机高于车顶约 15 m、距离约 29 m、俯角约 34°。**即：玩家现在主要看到的是车顶/车头，看不到车尾和整车**——这就是需求第 1 条的由来。
- `recon-C-candidate-behind.png`：临时把机位参数改到「车尾方向、更低更近」后的候选效果（非最终参数，仅证明方向可行）。

### 2.3 文案风格样本（需求第 2 条的事实依据）

- 游戏内通知均为一句短标题：`Server connected` / `Server disconnected` / `Now playing` + 歌名（`sources/Game/Server.js:69,92`、`Audio.js:227`）。
- 控制表词条为动词短句：`Move camera` / `Change camera` / `Respawn` / `Honk`（`sources/index.html:386-508`）。
- 现行提示为四行段落（`Camera view / Press V to switch between the chase and cockpit cameras`），含内部术语 chase/cockpit，与上述风格不符——需要重写。

## 三、MECE 拆解与 DAG

```mermaid
graph TD
    A[T0 只读规格<br/>新机位参数/跟随算法/兼容矩阵/文案提案] --> B[T1 实现<br/>View 改造+文案+文档]
    B --> C[T2 单元测试<br/>保留旧纯函数测试+新增追尾纯函数]
    C --> D[T3 E2E 验收<br/>独立代理：截图/往返/转弯跟随/控制台]
    D --> E{T4 Business View Check}
    E -->|有 ISSUE| F[T5 修复回环<br/>根因链图+修根因]
    F --> C
    E -->|PASS| G[T6 release-note + 钉钉通知]
```

## 四、子代理任务卡

### T0 只读规格（只读，不改代码）

- 交付物：`docs/plans/2027-01-01-behind-car-chase/specs/chase-behind-camera-spec.md`
- 内容：
  1. 追尾机位参数推导：局部偏移（后/上/横向）、注视点（前方多远处）、FOV/near、与车长的关系；给出候选初值与可调范围（依据：`static/vehicle/default.glb` 包围盒——整车 x∈[-1.399,1.592]、y∈[-0.85,0.72]、z∈[-0.943,1.014]，见 `evidence/../2026-12-31-driver-cockpit-view/evidence/t2t3-impl.md` §1.3）。
  2. 朝向跟随算法： yaw 阻尼跟随的具体公式（帧率无关）、初始方位如何取（出生朝向 vs 当前朝向）、原地转弯/倒车/掉头的行为、与 `spherical`/`focusPoint`/地图拖拽的兼容。
  3. 兼容矩阵：zoom（滚轮/手柄 r3/双指）在新模式下如何映射到「距离」；roll 弹簧；cinematic；speedLines；optimalArea；transition 复用；resize；翻车倒扣时的行为（是否需要保护）；SocialArea 强制 setMode 的用户模式保护如何沿用。
  4. 提示文案提案：给出首次引导、切入追尾、切回默认三条文案（键盘/触屏/手柄三平台），风格对齐 §2.3；同时评估控制表 `Change camera` 是否同步微调。
  5. 风险清单（含真机复验项）。
- 约束：只读；不改任何文件（除交付物本身）；论断附代码坐标或实测。

### T1 实现（执行）

- 交付物：代码改动 + `evidence/t1-impl.md`（逐文件逐行改动清单与意图）
- 内容：
  1. 按 T0 规格把切换目标机位落地为「车尾追拍」（建议 `MODE_CHASE`，名实相符；原 `MODE_DRIVER` 的第一人称运行时路径移除或停用）。
  2. 提示/引导文案三处重写（含平台分支），控制表如需微调一并处理。
  3. 文档：`快速开始.txt` 中关于座舱第一人称的描述改为本方案；`docs/releases/` 不在本任务写。
  4. 红线：不改 gameplay 数值（速度/悬挂/操控）；不加第三方依赖；不动默认机位行为；`npm run build` 必须通过。
- 注意：`tests/driver-camera-math.test.mjs` 若因纯函数模块调整而失败，属预期，交由 T2 处理；不要为了让测试过而保留已废弃的运行时调用。

### T2 单元测试（执行，可与 T1 同人但需明示）

- 交付物：更新后的 `tests/*.test.mjs` + 运行记录 `evidence/t2-unit.md`
- 内容：保留仍被使用的纯函数测试；为追尾机位新增纯函数（角度归一化/最短弧插值、阻尼系数、锚点计算、过渡评估）并断言；`npm test` 全绿。

### T3 E2E 验收（独立代理，与实现者分离）

- 交付物：`evidence/t3-e2e.md` + 截图
- 内容：起 dev server（`--open false`，勿动用户 Chrome）；无头浏览器实测：默认机位不变；按 V 后画面为车尾整车（附截图）；**左/右转向后镜头仍在车尾**（数值：车头方位角变化时相机方位角同步跟随）；V 往返切换无跳变；静止/行驶/翻车无穿地无 NaN；console error/pageerror = 0；`npm run build` 通过。环境要点见 `../../2026-12-31-driver-cockpit-view/evidence/t6-e2e.md` §1（软件渲染 ~0.6 FPS，按帧推进）。

### T4 Business View Check（独立代理）

- 交付物：`evidence/t4-bvc.md`
- 内容：以第一次游玩的普通玩家身份走查（说人话）：打开页面看到什么；按 V 后是不是「从后往前看到整车」；转弯时镜头表现；提示文案是否顺眼、是否还有术语腔；触屏按钮文案是否匹配。输出 PASS / ISSUE 分级清单。

### T5 修复回环（如需要）

- 每个 ISSUE 出根因链路图（mermaid），修根因而非表象，回 T2/T3 复验。

### T6 收尾

- `docs/releases/release-note-2027-01-01-behind-car-chase.md`
- 钉钉通知（skill `dingtalk-notice`）。

## 五、全局约束

- 未经明确指示不做 git commit/push（本工作区亦无 git）。
- 执行与审核分离：实现者不做自我验收；T3/T4 由独立代理执行。
- 交付文档用业务语言（技术标识只作落点/证据）；任务书与证据文档可含代码坐标。
- 最小改动（外科手术式）；不新增第三方依赖。
- 验收环境无硬件 GPU，帧率数值只作环境记录，不作性能结论；真机复验项显式列出。
