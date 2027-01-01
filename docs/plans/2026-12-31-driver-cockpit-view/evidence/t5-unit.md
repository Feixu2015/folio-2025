# T5 单元测试证据：座舱相机纯计算与集成点

- 日期：2026-12-31
- 仓库：`/mnt/data/catpaw/home/workspace/brunosimon--folio-2025`（基线 `70764a9`）
- 范围：按 `specs/cockpit-camera-spec.md §8` 对座舱相机纯函数建立可复跑自动化测试；构建产物未改动行为
- 结论：**30 条用例全部通过；`npm run build` 通过；未发现实现缺陷**

---

## 1. 命令与结果

```bash
# 单元测试（Node 24 原生 runner，零新增依赖）
$ npm test                     # = node --test tests/*.test.mjs
ℹ tests 30
ℹ pass 30
ℹ fail 0

# 重构后生产构建
$ npm run build
✓ built in 3.14s
```

测试文件：`tests/driver-camera-math.test.mjs`
被测模块：`sources/Game/utilities/driverCameraMath.js`

---

## 2. 测试性最小重构（已做）

**原因**：直接 `import '../sources/Game/View.js'` 在 Node 下失败——该模块顶层 `import { alea } from 'seedrandom'`（CommonJS 包的命名导出）在 Node ESM 解析阶段即报错；此外还依赖 `camera-controls` install、DOM/WebGL。纯函数无法脱离这些浏览器依赖。

**做法**：

1. 新建 `sources/Game/utilities/driverCameraMath.js`，把 View.js 中 8 个纯函数 **逐行原样迁移**（仅去掉 `export` 关键字差异与 `View.MODE_*` → 模块常量），并导出 `MODE_DEFAULT/MODE_FREE/MODE_DRIVER` 三个常量。
2. `sources/Game/View.js` 改为 `import` 其中 5 个内部使用到的函数与 3 个常量，并 `export { ... }` 重新导出全部 8 个函数，保持对外 API 不变。
3. 类静态字段改为引用同一常量源：`static MODE_DEFAULT = DRIVER_MODE_DEFAULT`（数值仍 1/2/3）。
4. `package.json` 增加脚本 `"test": "node --test tests/*.test.mjs"`。

**等价性核验**：抽取前后函数体逐字符 diff 为 **0 行**（`difflib` 对忽略空白/`export`/`View.`前缀后的比较），公式、常量值、参数默认值完全一致。**未改任何 gameplay 数值或相机行为**（eyeOffset/pitch/arcHeight/smoothing 等仍在 `setDriver()`，原值未动）。构建通过。

---

## 3. 断言覆盖映射（spec §8 → 用例）

| spec §8 断言 | 测试用例 |
|---|---|
| eye：单位四元数返回 offset 本身 | `computeDriverEye: identity quaternion returns the offset itself` |
| eye：位置叠加（隐含于签名语义） | `computeDriverEye: adds the vehicle position` |
| eye：绕 Y 90° = 旋转后 offset，容差 1e-6 | `computeDriverEye: +90 deg yaw rotates offset to analytic value (tol 1e-6)`（手算 (0,0.4,0.25)） |
| eye：非共线姿态手算对照 | `computeDriverEye: non-collinear attitude matches hand Rodrigues rotation`（Rodrigues 独立实现 + 归一化轴角） |
| target：pitch=0 同高、水平距离=设定长度 | `computeDriverLookTarget: pitch=0 keeps eye height and horizontal distance`（+ 自定义距离用例） |
| target：pitch=5° ⇒ target.y < eye.y | `computeDriverLookTarget: pitch=5deg aims below the eye`（并核对落差 = d·sin5°） |
| target：车体 yaw 后朝向随动 | `computeDriverLookTarget: follows vehicle yaw`（+X 前向转 -Z）；`... uses rotated up vector` |
| dampAlpha：delta→0 → 0 | `dampAlpha: delta=0 gives exactly 0`；`dampAlpha: tends to 0 as delta -> 0`（含一阶极限 α/(kδ)→1） |
| dampAlpha：k=30,δ=1/60 ∈ (0,1) | `dampAlpha: k=30, delta=1/60 is in (0,1)`（核对 1-e^-0.5） |
| dampAlpha：恒 ≤1 且单调 | `dampAlpha: always within [0,1] for k>0, delta>=0`（5×8 网格）；`dampAlpha: strictly increasing in delta for fixed k` |
| nextMode：1→3、3→2、2→1 闭合 | `nextMode: full three-state cycle per spec`；`... cycle closes after three applications` |
| evaluateTransition：t=0 等于起点 / t=1 等于终点 | `evaluateTransition: t=0 equals the start pose`；`... t=1 equals the end pose` |
| evaluateTransition：中点不凹陷 | `evaluateTransition: midpoint does not dip below both endpoints`（弧高 1.8 时 = 线性中点+1.8） |
| evaluateTransition：quaternion 单位化 | `evaluateTransition: quaternion stays unit length over the whole sweep`（21 采样） |
| clampAboveGround：低于地面+margin 抬升，否则原样 | `clampAboveGround: lifts ...`；`... leaves at/above untouched`；`... honours non-zero ground` |
| resolveHiddenParts（实现附带） | `resolveHiddenParts: empty outside DRIVER, copy inside DRIVER`（含防御性拷贝） |
| auditKeyConflicts（spec §8 离线项） | `auditKeyConflicts: reports shared keys and ignores unique ones` |

补充性质：`evaluateTransition: out-of-range t is clamped`、`evaluateTransition: does not mutate its inputs`、`clampAboveGround: does not mutate the input`。

**nextMode 语义说明**：实现是完整三态循环 `1→3→2→1`（与规格一致）；但生产路径 `toggleMode()` 采用 DEFAULT↔DRIVER 两态策略，FREE 仅 debug 面板可达（见 `t2t3-impl.md` §2.1）。测试按真实实现语义断言，不把生产策略误当成 nextMode 语义。

---

## 4. 集成点处置（移交 T6 / E2E）

以下 4 项需要 `View` 实例（`Game.getInstance()` 单例 + WebGL/DOM/事件系统），**无法在 Node 中实例化**，故标注为 E2E 移交 T6，未做模拟伪造。锚点位置（当前 View.js 行号）：

| 集成点 | 实现锚点 | 现状 |
|---|---|---|
| DRIVER 模式下 `freeMode.enabled === false` | `setMode()` L637 | 由代码分支保证；T2/T3 冒烟已间接确认进入 DRIVER 正常 |
| DRIVER / 过渡中滚轮不改写 `zoom.baseRatio` | L383-389（zoom）、L391-395（zoomToggle）早退 | 待 T6 派发 `zoom` 事件后断言 `baseRatio` 不变 |
| DRIVER / 过渡中 `roll.value` 恒 0 | L951-960（仅 DEFAULT 且非过渡积分，else 全清零） | T2/T3 冒烟已实测 `roll=0` |
| 连续两次 `toggleMode()` 在过渡期只产生一条补间 | `toggleMode()` L129 早退 + `startTransition()` L173 | 待 T6：连按 V 两次，断言 `transition.t` 单调不回退、只有一次 0→1 |

T6 建议断言方式（浏览器控制台/Playwright，沿用 T2/T3 的无头 Chromium 路径）：进入 DRIVER 后读取 `game.view.freeMode.enabled === false`、`game.view.roll.value === 0`；派发 `game.view.game.inputs.events.emit('zoom', {value: 1})` 后比较 `zoom.baseRatio`；过渡中连按 V 并记录每帧 `transition.t` 序列验证单调。

> 注：测试过程中曾尝试直接 `import View.js` 做实例级测试，确认被 `seedrandom` 的 CJS 命名导出与 `CameraControls.install` 的浏览器前置阻塞，属环境限制而非实现问题。

---

## 5. 失败用例根因与修复

开发中共出现 3 次用例失败，**全部是测试代码自身的建模错误，不是实现 bug**，均已修正：

1. `node --test tests/` 把目录当入口报 MODULE_NOT_FOUND → 改用显式 glob `tests/*.test.mjs`（已写入 package.json script）。
2. `dampAlpha` 小 delta 用例用 δ=1e-1（kδ=3）近似 α≈kδ，越出线性区 → 改用 δ=1e-5 并核对一阶极限 α/(kδ)=0.99985。
3. Rodrigues 对照用例给 `setFromAxisAngle` 传了未归一化轴 (1,2,3)，而手算用了归一化轴 → 测试内显式 `.normalize()`。

**未发现任何实现缺陷**，无需修改 `sources/` 下相机逻辑。

---

## 6. 遗留问题与风险

1. `clampAboveGround` 使用固定地面 y=0（调用处 `clampAboveGround(eye, 0, this.driver.groundMargin)`，View.js L555）；地形起伏时该近似可能不足（T2/T3 已知遗留 §5.2），单测只验证函数契约，不覆盖地形。
2. 集成点 4 项未自动化，依赖 T6 E2E；本文件给出锚点与断言方法。
3. 构建存在与本次无关的 chunk >500 kB / `vm-browserify` eval 警告，既有现象。
4. `nextMode()` 当前仅单测使用，生产走两态 `toggleMode()`；若将来单键进 FREE 需同步调整。

---

## 7. 交付物清单

- `tests/driver-camera-math.test.mjs`（30 用例）
- `sources/Game/utilities/driverCameraMath.js`（新增，纯函数抽取）
- `sources/Game/View.js`（改为 import/re-export，函数体零改动）
- `package.json`（新增 `test` 脚本）
- 本文档

未 git commit / push；未新增第三方依赖。
