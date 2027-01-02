# T2 交付证据：材质 side 修复单元测试 + npm test

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 上游：T1（`sources/Game/Materials.js` side 修复，见 `t1-impl.md`）
- 结论：**npm test 全绿（57/57），新增 7 条断言全部通过；未回退 T1 修复意图。**

## 1. 新增/修改文件

| 文件 | 状态 | 说明 |
|---|---|---|
| `sources/Game/utilities/materialSideMath.js` | 新增 | 无 Game/DOM 依赖，仅 `import * as THREE from 'three/webgpu'`。导出 `resolveMaterialSide(baseSide)`、`BUILTIN_MATERIAL_SIDE`、`BUILTIN_DOUBLE_SIDED` |
| `sources/Game/Materials.js` | 修改（一行级替换 ×5 + import ×1） | T1 的 5 处内联 side 表达式改为引用工具，行为不变 |
| `tests/material-side.test.mjs` | 新增 | 7 个用例，node:test + assert/strict |

### 1.1 工具 API

```js
export const BUILTIN_MATERIAL_SIDE = THREE.DoubleSide          // 内置材质统一 side
export const BUILTIN_DOUBLE_SIDED = BUILTIN_MATERIAL_SIDE !== THREE.FrontSide
export function resolveMaterialSide(baseSide) { return baseSide ?? THREE.DoubleSide }
```

设计要点：`??` 只兜 `null/undefined`，`FrontSide`(0) 等显式值原样透传，保证「源单面仍单面」不被误改双面。

### 1.2 Materials.js 替换点（改动后行号）

| 行 | 位置 | 改动 |
|---|---|---|
| 5 | import | `+ import { BUILTIN_MATERIAL_SIDE, resolveMaterialSide } from './utilities/materialSideMath.js'` |
| 41 | createPalette | `side: THREE.DoubleSide` → `side: BUILTIN_MATERIAL_SIDE` |
| 120 | createEmissive | 同上（内联参数） |
| 140 | createEmissiveGradient | 同上（内联参数） |
| 190 | createGradient | `side: THREE.DoubleSide` → `side: BUILTIN_MATERIAL_SIDE` |
| 337 | createFromMaterial | `side: baseMaterial.side ?? THREE.DoubleSide` → `side: resolveMaterialSide(baseMaterial.side)` |

`git diff sources/Game/Materials.js` 仅含上述 6 个 hunk（1 import + 5 side），无任何其他逻辑改动；unlit 分支、shadowSide、gameplay/相机均未触碰。

## 2. 断言清单（tests/material-side.test.mjs）

| # | 用例 | 断言 |
|---|---|---|
| 1 | THREE side constants keep their numeric values | `FrontSide===0`、`BackSide===1`、`DoubleSide===2` |
| 2 | resolveMaterialSide: nullish side falls back to DoubleSide | `undefined→DoubleSide(2)`、`null→DoubleSide(2)` |
| 3 | resolveMaterialSide: explicit source sides pass through untouched | `FrontSide→0`、`BackSide→1`、`DoubleSide→2` |
| 4 | resolveMaterialSide: never coerces FrontSide (0) into the fallback | `FrontSide !== DoubleSide`；`resolveMaterialSide(0)===0` |
| 5 | built-in material side is DoubleSide | `BUILTIN_MATERIAL_SIDE===DoubleSide===2`、`!==FrontSide` |
| 6 | BUILTIN_DOUBLE_SIDED matches the built-in side | `===true`、`===(side!==FrontSide)` |
| 7 | Materials.js consumes the shared side helpers（wiring guard） | 源码含 `resolveMaterialSide(baseMaterial.side)` 与 `side: BUILTIN_MATERIAL_SIDE` |

覆盖对应任务书成功标准 3：转换透传 side（#2/#3/#4）、内置材质双面（#5/#6）、语义数值锁定（#1）。

## 3. 运行结果

命令（仓库根目录）：

```
npm test                # = node --test tests/*.test.mjs
```

结果摘要：

```
ℹ tests 57
ℹ suites 0
ℹ pass 57
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 94.425
```

基线（T2 改动前）为 50/50 全绿；新增 7 条后 57/57，无回归。新增用例逐条：

```
✔ THREE side constants keep their numeric values
✔ resolveMaterialSide: nullish side falls back to DoubleSide
✔ resolveMaterialSide: explicit source sides pass through untouched
✔ resolveMaterialSide: never coerces FrontSide (0) into the fallback
✔ built-in material side is DoubleSide
✔ BUILTIN_DOUBLE_SIDED matches the built-in side
✔ Materials.js consumes the shared side helpers
```

另跑过语法检查：`node --check sources/Game/utilities/materialSideMath.js`、`node --check sources/Game/Materials.js` 均通过。

## 4. seedrandom 导入障碍：调查与方案取舍

### 4.1 复现确认

```
node --input-type=module -e "import('seedrandom')" → keys: ['default','module.exports']，alea: undefined
node --input-type=module -e "import('./sources/Game/Materials.js')"
  → SyntaxError: The requested module 'seedrandom' does not provide an export named 'alea'
```

原因：`seedrandom@3.0.5` 为 UMD/CJS，`package.json` 无 `exports` 字段、`main: index.js`；node 的 CJS→ESM 命名导出静态分析（cjs-module-lexer）识别不出 `alea` 等具名导出。vite 会预打包该依赖，故浏览器构建不受影响。属既有问题，与 T1/T2 改动无关。

### 4.2 评估过的替代方案

| 方案 | 结论 |
|---|---|
| 改 `View.js` 用默认导入再解构（`import sr from 'seedrandom'; const { alea } = sr`） | 需改生产源码且非本任务范围；只会让 import 通过，并不能在 node 里真正构造 `Materials` |
| 测试专用 loader/alias（`--experimental-loader` 把 seedrandom 映射到 shim） | 要改 `package.json` test 脚本 + 新增 loader 文件，侵入性大于收益，且 CI/IDE 复跑易碎 |
| `vite-node` / vitest | 未安装；任务禁止新增第三方依赖 |
| **抽取纯函数到 `utilities/`（本方案）** | 最小改动、零新依赖、与既有 `chaseCameraMath.js`/`vehicleSpoilerMath.js` 同风格 |

### 4.3 为什么抽取是必要而非绕路

即使解决 seedrandom，node 下也无法直接实例化 `Materials`：构造函数执行 `setGradient()`，其中 `document.createElement('canvas')` 与 `THREE.Texture(canvas)` 依赖 DOM。因此「在 node 中 import 整个 Materials 类做断言」在本仓库当前形态下不可行；把 side 规则抽成无依赖纯函数，是唯一能锁定转换语义的测法。

残余限制（如实记录）：用例 #7 是源码文本 wiring guard，只能证明 Materials.js 引用了工具符号，不能替代真实渲染行为验证；实际材质效果由 T4/T5 的近景走查负责。

## 5. 约束遵守

- 无 git commit/push；无新增第三方依赖；未改相机/玩法/物理；未动 unlit 分支与 shadowSide。
- T1 侧修复意图完整保留（5 处 side 全部仍在，仅换成等价工具引用）。
