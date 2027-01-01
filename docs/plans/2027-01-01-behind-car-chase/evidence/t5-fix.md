# T5 修复与自查报告：车尾追拍「转向跟随」

- 日期：2027-01-01
- 执行：T5 修复代理（只做修复与自查，不出验收结论；最终由独立代理复验）
- 被测/修改：`sources/Game/utilities/chaseCameraMath.js`、`sources/Game/View.js`、`tests/chase-camera-math.test.mjs`
- 结论速览：转向跟随意向已修正并自查通过（收敛后相机位于车尾 3/4 斜侧，误差 ≤0.11°；瞬态 ≤13.1°）；`npm test` 43/43、`npm run build` 通过；往返 V 无跳变、console 0 错误。E2E 记录的「四元数模长 0.25–0.58」确认为测量口径问题（漏算 w），非运行时代码缺陷。

---

## 1. 根因（一句话）

偏航角符号约定在链路两侧相反：`extractYaw/followYaw` 产出「方位角」φ=atan2(z, x)，而 `computeChaseEye/computeChaseLookTarget` 把它当成 THREE 绕 Y 的旋转角 R_y(φ) 使用；THREE 的 R_y(φ) 把局部 +X（车头）映射到 (cosφ, 0, −sinφ)，正好差一个镜像（等价于用了 −φ）。于是相机框架相对真实车头多转了 2φ，实测偏差 ≈ 横向偏移角（10.1°）+ 2×车头方位角，与 T3 的三次实测完全吻合。两侧单测各自正确、组合从未断言，所以单测全绿仍漏检。

## 2. 改动清单（外科手术式，只碰本 BUG 相关行）

| 文件 | 位置 | 改动 |
|---|---|---|
| `sources/Game/utilities/chaseCameraMath.js` | 文件头 | 新增「YAW = 方位角约定」说明：φ=atan2(z,x)；局部 +X→(cosφ,0,sinφ)、+Z→(−sinφ,0,cosφ)，即 THREE 的 R_y(−φ)，并写明不要混用 THREE 旋转角符号 |
| 同上 | `computeChaseEye` | 旋转公式改为显式 cos/sin 的方位角约定：`x' = x·cosφ − z·sinφ`，`z' = x·sinφ + z·cosφ`（原式符号相反） |
| 同上 | `computeChaseLookTarget` | 注视点改为沿方位角前进：`z = position.z + forwardDist·sinφ`（原为 −sinφ） |
| 同上 | `extractYaw` 注释 | 标注其输出即模块统一方位角约定 |
| `sources/Game/View.js` | `setChase` / `updateChaseCamera` 注释 | 标注 `chase.yaw` 为方位角、约定由 chaseCameraMath.js 统一持有（无逻辑改动） |
| `tests/chase-camera-math.test.mjs` | computeChaseEye / LookTarget 用例 | 按方位角约定更新手算期望（π/2、scale、THREE 对照改 R_y(−yaw)）；保留其余用例 |
| 同上 | 新增 3 条组合级用例 | 「extractYaw→computeChaseEye/LookTarget」锁死：φ=0、π/2、π、−3π/4 时眼位方位 = 车头方位 + 局部偏移方位角（169.9°），注视点方位 = 车头方位；含四角手算坐标核对 |

参数（offset=(-4.5, 2.2, 0.8)、FOV 55、near 0.1、kYaw=6、posSmoothing=20）、zoom/roll/cinematic 等机制、gameplay 数值均未动；未加依赖；未 commit。

## 3. 单元测试与构建

- `npm test`：**43 通过 / 0 失败**（Node v24.18.0）。新增组合用例直接覆盖此前漏检的两侧约定组合。
- `npm run build`：成功（仅上游既有的 chunk 体积与 vm-browserify eval 提示）。

## 4. 附带核查：T3 的「四元数模长 0.25–0.58」

结论：**测量口径伪象，不是代码缺陷**，无需改动。

证据：T3 保存的原始四元数数组 (x,y,z,w) 中，xyz 三分量模长与其记录的「quatNorm」逐位相同，补上 w 后全部为 1.00000000：

| 帧 | 记录值 | xyz 模长 | 完整模长（含 w） |
|---|---|---|---|
| 153 | 0.46930224 | 0.46930224 | 1.00000000 |
| 161 | 0.25284353 | 0.25284353 | 1.00000000 |
| 173 | 0.58055903 | 0.58055903 | 1.00000000 |

即采样脚本把四元数当三维向量取模、漏掉 w 分量。代码侧复核：`evaluateTransition` 走 `Quaternion.slerp`（three 0.187），单位输入下两分支均输出单位四元数（小角度分支显式 `normalize()`）；`updateChaseCamera` 的 `smoothedQuaternion.slerp` 同理。本轮自测 399 个渲染相机样本 + 全部 chaseCamera 样本的完整模长最小=最大=1.000000000。故不改代码，仅在此留证。

## 5. 无头浏览器自查（SwiftShader，1280×720）

环境：`VITE_GAME_PUBLIC=1 npm run dev -- --open false --port 5182 --strictPort`（用完已关闭）；Playwright Chromium headless，`--enable-unsafe-swiftshader --use-angle=swiftshader`。判据：期望稳态 wrapAngle(相机方位−车头方位)=169.919°（局部偏移 (−4.5,2.2,+0.8) 的方位角 atan2(0.8,−4.5)）。

| 场景 | 数值 | 判定 |
|---|---|---|
| 出生静止（默认机位基线） | mode=1，fov=25，diff=31.79°（与 T3 同） | 默认机位未受影响 |
| 按 V 进追尾、收敛后 | 车头 13.21°，相机方位 −176.87°，**diff=169.92°（误差 0.0°）**，fov=55 | 通过 |
| 直行（W 40 帧） | 行驶段最大偏差 11.1°（此间车头本身因地形漂移约 15°，属阻尼正常滞后）；收敛后回到 0.1° 量级 | 通过（相机在车尾 3/4 位） |
| 按住 A/D 转向 ≥40°（A 组） | 转角 **43.97°**，瞬态最大偏差 **13.05°**，收敛后 diff=**169.814°**（误差 0.105°） | 通过（<10° / 瞬态 <25°） |
| 按住 W+D 转向 ≥40°（D 组） | 转角 **43.90°**，瞬态最大偏差 **11.93°**，收敛后 diff=**169.911°**（误差 0.008°） | 通过 |
| V 往返 | 切回默认 mode=1/fov=25；再切回追尾 diff=169.92°（误差 0.0°）；过渡 `t` 每帧均匀 +0.0606，最大相邻帧位移 5.32 m 与 easeInOutCubic 峰值速度（≈30 m / 0.55 s × 3 / 30 fps ≈ 5.4 m/帧）吻合，非跳变 | 通过 |
| 完整性 | 399 采样：非有限值 0；渲染相机与 chaseCamera 四元数模长全程 1.000000000；console error=0、pageerror=0 | 通过 |

## 6. 证据清单

| 文件 | 内容 |
|---|---|
| `t5-1-default.png` | 默认机位（未受影响） |
| `t5-2-chase-settle.png` | 进入追尾并收敛：车尾 3/4 视角 |
| `t5-3-straight.png` | 直行中 |
| `t5-4-turn_A.png` / `t5-4-turn_D.png` | 转向 ≥40° 收敛后仍在车尾 |
| `t5-5-back-default.png` / `t5-6-return-chase.png` | V 往返两端 |
| `t5-fix-raw.json` | 本轮全部阶段数值（含 399 采样统计） |
| `t5-fix-roundtrip-probe.json` | 往返逐帧位移/四元数专项 |

## 7. 红线

只改本 BUG 相关代码与测试；未动 gameplay 数值；未加依赖；未 git commit/push；未写验收结论；dev server 已关闭；中间脚本已删除。
