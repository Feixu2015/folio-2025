# T1 实施证据：恢复材质 doubleSided 意图

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 改动文件：`sources/Game/Materials.js`（唯一）
- 未改动：`MeshDefaultMaterial.js`、tests、gameplay、相机、依赖

## 1. 改动清单（文件:行号 → 意图）

行号为改动后当前文件行号；全部为新增属性，无删除既有逻辑。

| # | 位置 | 改动 | 意图 |
|---|---|---|---|
| 1 | `sources/Game/Materials.js:40`（createPalette） | `new MeshDefaultMaterial({...})` 增加 `side: THREE.DoubleSide` | 内置 `palette` 与源 GLB 的 `palette` 重名，缓存命中时绕过透传，必须自身双面 |
| 2 | `sources/Game/Materials.js:119`（createEmissive） | `new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide })` | 工厂统一双面（当前仅被注释代码调用，仍按任务要求补齐） |
| 3 | `sources/Game/Materials.js:139`（createEmissiveGradient） | 同上，参数内联加 `side: THREE.DoubleSide` | 5 个 `emissive*RadialGradient` 与源 GLB 重名，需自身双面 |
| 4 | `sources/Game/Materials.js:189`（createGradient） | `new MeshDefaultMaterial({...})` 增加 `side: THREE.DoubleSide` | `redGradient` 与源 GLB 重名；同时覆盖运行时车漆渐变（orange/white/blackGradient） |
| 5 | `sources/Game/Materials.js:336`（createFromMaterial） | `new MeshDefaultMaterial({...})` 增加 `side: baseMaterial.side ?? THREE.DoubleSide` | 恢复源材质 doubleSided 意图；仅在 `isMeshLambertNodeMaterial \|\| isMeshStandardMaterial` 分支生效，unlit 分支原样返回 |

约束遵守情况：

- 只对进入标准/朗伯分支的材质透传；unlit（GLTFLoader 原生分支）未触碰。
- `shadowSide` 未改（仍为默认 FrontSide，行为保持现状）。
- 无新增依赖、无 gameplay/相机改动、无测试目录改动、无 git 提交。

## 2. 重名交集核对（构造期 save 名 vs 源 GLB 材质名）

方法：解析全部 32 个非 `-compressed` GLB 的 JSON chunk，取 `materials[].name` 与 `doubleSided`；与 `Materials` 构造期 `save()` 的 7 个名字比对。全量结果：32 个非压缩 GLB、42 个不同材质名，**全部 `doubleSided=true`**。

构造期内置材质 7 个，**全部命中**源 GLB 且源为双面：

| 内置材质名 | 命中 GLB 文件数 | 源 doubleSided |
|---|---|---|
| palette | 13 | 全 True |
| redGradient | 3 | 全 True |
| emissiveOrangeRadialGradient | 5 | 全 True |
| emissivePurpleRadialGradient | 2 | 全 True |
| emissiveBlueRadialGradient | 1 | 全 True |
| emissiveGreenRadialGradient | 1 | 全 True |
| emissiveWhiteRadialGradient | 1 | 全 True |

逐文件明细：

- palette（13）：areas, benches, birchTreesVisual, bricks, cherryTreesVisual, explosiveCrates, fences, lanterns, oakTreesVisual, poleLights, scenery, vehicle/default, vehicle/oldSchool
- redGradient（3）：areas, vehicle/default, vehicle/oldSchool
- emissiveOrangeRadialGradient（5）：areas, lanterns, poleLights, vehicle/default, vehicle/oldSchool
- emissivePurpleRadialGradient（2）：areas, vehicle/default
- emissiveBlueRadialGradient / emissiveGreenRadialGradient / emissiveWhiteRadialGradient（各 1）：areas

补充：`projectsLabels` 与 `blackboardLabels` 不是构造期预建材质，而是走 `createFromMaterial` 的名字例外分支（Materials.js:318-325），首次创建时由改动 #5 透传 side；二者在 `static/areas/areas.glb` 中均为 `doubleSided=true`（blackboardLabels OPAQUE、projectsLabels BLEND）。除上述 7 个构造期名字外，源码中再无其他与 GLB 重名的内置 `save()` 名（已 grep 全部 `.save(` 与 `getFromName` 调用点）。

结论：交集与任务书列出的名单一致，无遗漏的重名双面材质。运行时由 `createGradient` 新建的车漆渐变（orangeGradient/whiteGradient/blackGradient）不与 GLB 名冲突，但同样获得 DoubleSide——属可接受的同源语义延伸，已在风险节记录。

## 3. 自测

### 3.1 语法检查

```
node --check sources/Game/Materials.js          # 通过
node --check sources/Game/Materials/MeshDefaultMaterial.js  # 通过
```

### 3.2 最小运行语义验证（临时脚本，已清理）

在仓库根目录用 `three/webgpu` 实跑：

- `new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide }).side === 2`（DoubleSide）✅
- `new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }).side === 2` ✅
- 透传表达式 `(THREE.DoubleSide ?? THREE.DoubleSide) === 2` ✅
- 反向用例 `(THREE.FrontSide ?? THREE.DoubleSide) === 0`（源单面时保持 FrontSide）✅

输出 `ALL OK`，退出码 0。

### 3.3 未能完成的验证与原因（留给 T2/T3）

直接 `import('./sources/Game/Materials.js')` 在纯 node 下失败：链路经 `Game.js` → `View.js`，在 `import { alea } from 'seedrandom'` 处抛 `SyntaxError: ... does not provide an export named 'alea'`（CJS/ESM 命名导出互操作问题，vite 打包时不触发）。该失败为**改动前就存在**的环境限制，与本次修改无关（本次未改任何 import）。因此 T2 若要在 node 中导入 `Materials` 类做断言，需先解决该互操作问题（例如改用 vite-node / 抽取纯函数 / 测试环境 alias），否则只能测 `MeshDefaultMaterial` 与纯表达式。此为 T2 的已知前置障碍，已在此记录。

`npm test` 与 `npm run build` 分别由 T2/T3 执行，本任务未运行。

## 4. 风险与遗留

1. **透明薄板自阴影/排序**（R1）：双面化后薄板件可能出现 self-shadow 暗斑或混合排序变化。需 T4/T5 近景检查，发现即单独记录，不在本任务修。
2. **车漆渐变的附带双面化**：`createGradient` 同时服务运行时车漆（orange/white/blackGradient），这些材质无源 GLB 对照，双面化语义合理但属计划外延伸，若验收发现车漆背面异常可回退该单点。
3. **`createEmissive` 当前无活跃调用**（仅 `BlackFriday/FragmentObject.js:31` 注释），改动为预防性一致处理，不产生运行时效果。
4. **性能**（R4）：双面增加少量片元开销，待 T5 记录近景帧率基线对比。
5. **测试导入障碍**：见 3.3，可能影响 T2 的执行方式。
6. 本次不修其他放大问题；如需全局强制双面或 unlit 分支调整，属独立需求。
