# T1 实现证据：车尾追拍视角改造

- 日期：2027-01-01
- 执行：T1+T2 代理（实现与单测同一人，已明示）
- 工作区：`/Volumes/Lexar1T/Downloads/folio-2025-driver-view-2026-12-31`（无 git，未做任何版本操作）
- 口径来源：`task-book.md` §一；实现依据：`specs/chase-behind-camera-spec.md`
- 边界：仅实现与单元测试，不含端到端验收结论

## 0. 结果速览

- 「按 V 切换后的机位」已从座舱第一人称改为**车尾追拍**：相机在车后上方、由后往前看，行驶中跟随车头方向。
- 默认机位（高处远景）与调试自由机位行为未改。
- 三条提示文案 × 三平台已重写为短句，去掉 chase/cockpit/mode 等内部词。
- 纯函数模块更名为 `chaseCameraMath.js`，旧模块删除。
- `npm test` 40/40 通过；`npm run build` 通过。

## 1. 文件改动清单

### 1.1 新增 `sources/Game/utilities/chaseCameraMath.js`

从旧模块平移并扩展的纯函数集合（无副作用、可脱离浏览器断言）：

| 导出 | 说明 |
|---|---|
| `MODE_DEFAULT = 1` / `MODE_FREE = 2` / `MODE_CHASE = 3` | 机位常量，数值 3 保留给追尾槽位 |
| `wrapAngle(a)` | 角度归一化到 (-π, π]，保证走最短弧 |
| `dampAlpha(k, delta)` | 帧率无关一阶阻尼系数，恒 ≤1 |
| `extractYaw(forward, fallback)` | 由车头向量取方位角；XZ 投影过小（接近竖直）时保留旧值 |
| `followYaw(current, target, k, delta)` | 一步阻尼跟随，用于偏航 |
| `computeChaseEye(offset, position, yaw, scale)` | 车体系偏移（可缩放）绕世界 +Y 旋转后加位置 |
| `computeChaseLookTarget(position, yaw, forwardDist, heightOffset)` | 注视点，位于锚点前方并抬高 |
| `chaseDistanceScale(ratio)` | 缩放比例 → 距离系数，钳制 0.6–1.4 |
| `evaluateTransition(...)` | 过渡插值（缓动 + lerp/slerp + 弧线），沿用 |
| `clampAboveGround(eye, groundY, margin)` | 防穿地，沿用 |

已删除的第一人称专属概念：`computeDriverEye`、`computeDriverLookTarget`、`resolveHiddenParts`、`nextMode`、`auditKeyConflicts`。

### 1.2 删除 `sources/Game/utilities/driverCameraMath.js`

被 1.1 完全替代。

### 1.3 `sources/Game/View.js`（逐项）

| 行号 | 改动 | 意图 |
|---|---|---|
| 13-42 | import/re-export 全部换名为 chase 系列；常量更名 | 名实相符，单一来源 |
| 52-53 | `CHASE_FOV = 55`、`CHASE_NEAR = 0.1` | 规格 §1.2 参数 |
| 61 / 94 | 静态 `MODE_CHASE`；调试面板选项 `chase` | 保留数值 3，面板可达 |
| 160 | 切换策略 DEFAULT ↔ CHASE | 生产输入两态循环，FREE 仍仅面板可达 |
| 167 | `userMode === MODE_CHASE` 保护判断 | SocialArea 等区域级强制 setMode 不覆盖玩家选择 |
| 188-200 | 进入 CHASE：yaw 取当前车头方位、锚点对齐车身、重置 zoom toggle | 防跳变（规格 §2.2） |
| 202-204 | 离开 CHASE 回 DEFAULT 时给出「Far view」提示 | 三条文案的第三条 |
| 224-225 | 投影参数读取 `chase.fov/near` | 调试滑杆可实际标定 FOV |
| 258-267 | `viewTogglePhrase()`：键盘 `Press V` / 触屏 `Tap Camera` / 手柄 `Hold L3` | 规格 §5 统一措辞 |
| 271-298 | `showChaseHint()` / `showDefaultHint()` | 「Behind the car」「Far view」两条新文案 |
| 320 | 首次引导改为 `Camera` + 短语 | 去掉术语段落 |
| 518-522 | 滚轮在 CHASE 下改 `chase.zoomBase`，DEFAULT 逻辑原样 | 两套距离状态隔离（规格 §1.3） |
| 627-632 | `driverCamera` → `chaseCamera`，FOV/near 换 55/0.1 | 字段改名 |
| 645-693 | `setChase()`：offset(-4.5,2.2,0.8)、target(1.0,0.2)、yawK=6、posSmoothing=20、groundMargin=0.4、zoomBase=0.5、弧高进 1.2/出 1.8；调试面板改名 Chase，滑杆语义 offset/target/fov/zoom（另加 yawK/posSmoothing） | 规格 §1.2/§2.1/§2.2 落点 |
| 695-730 | `updateChaseCamera()`：锚点阻尼 → 偏航阻尼 → 车体系偏移旋转 → 地面钳制 → lookAt(+Y) | 只做 yaw、不滚转；位置与朝向分离平滑 |
| 735-740 | 弧高按方向取 enter/exit 配置值 | 规格建议 1.2/1.8 |
| 955-956 | resize 同步 `chaseCamera.aspect` | 宽屏构图不变形 |
| 972-1001 | 地图手势门禁放开到 DEFAULT∥CHASE；CHASE 分支只缩放，不改 focusPoint | 保持 isTracking（规格 §3） |
| 1102-1105 | 手柄 r3 在 CHASE 下驱动 `chase.zoomBase` | 与滚轮同一物理量 |
| 1164-1168 | 渲染相机在 CHASE 分支取 `chaseCamera` | 模式输出 |
| 1228 | speedLines 取消降权（等价系数 1.0） | 追尾是速度线经典场景 |
| 1191 | `chaseCamera.updateMatrixWorld()` | 字段改名 |

未改动（沿用）：roll 弹簧归零分支、cinematic 最终层混合、optimalArea、focusPoint.isTracking、自由机位机制、SocialArea 本体。

### 1.4 `快速开始.txt`

「驾驶员座舱第一人称」描述改为本方案：车尾追拍、跟随车头、V/Camera 按钮/长按 L3 切换、追尾下可调距离；说明文档指向本次计划目录。

### 1.5 删除旧测试、新增 `tests/chase-camera-math.test.mjs`

见 `t2-unit.md`。

## 2. 关键参数落点

| 参数 | 落点 | 值 |
|---|---|---|
| 常量 | `chaseCameraMath.js:18` / `View.js:61` | `MODE_CHASE = 3` |
| 偏移 | `View.js:650` | (-4.5, +2.2, +0.8) m |
| 注视点 | `View.js:651-652` | 前 +1.0 m、高 +0.2 m |
| FOV / near | `View.js:52-53` | 55 / 0.1 |
| 偏航阻尼 | `View.js:657` | k=6 s⁻¹ |
| 位置阻尼 | `View.js:658` | kPos=20 s⁻¹（0=刚性） |
| 地面余量 | `View.js:659` | 0.4 m |
| 距离缩放 | `chaseCameraMath.js:88` + `View.js:713` | 0.6–1.4× |
| 弧高 | `View.js:655-656` | 进 1.2 / 出 1.8 m |

## 3. 构建与测试结果

- `npm test`：40 通过 / 0 失败（Node v24.18.0）。
- `npm run build`：成功（仅上游既有的 chunk 体积与 vm-browserify eval 提示，与本次改动无关）。

## 4. 未做与留给真机复验

- 未实现相机碰撞收缩（规格 R1，后续增强）。
- 遮挡（intro 字母装置/植被）、陡坡地面钳制、倒扣画面、触屏点击与手柄长按的真实手感，均需独立 E2E/BVC 代理复验。
- 参数为几何推导初值，需以第一次游玩视角确认「完整看到整车且不贴脸」。
