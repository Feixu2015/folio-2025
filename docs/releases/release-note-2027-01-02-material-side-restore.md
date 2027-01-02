# Release Note：修复「物品模型换材质后丢失双面设置」

- 日期：2027-01-02　仓库：`brunosimon--folio-2025`（本地工作区 `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`，未提交改动）
- 一句话摘要：游戏在运行时给物品换材质时，把模型自带的「双面渲染」标记弄丢了，导致贴近或绕到物品背面时表面像被挖空、可以直接看穿。本轮让转换链路恢复原设置，并给内置通用材质和树叶补齐双面。单测 58/58、构建通过、独立实测与玩家视角走查全部 PASS。

## 名词解释（给非图形背景的读者）

- **双面渲染（doubleSided）**：模型的一张表面，正面和背面都画出来。关掉双面（即「单面」）时，从背面看会直接透过去，像一张没有厚度的纸。
- **剔除（culling）**：绘制画面时故意跳过背对相机的那些面，用来省性能。单面材质就是靠这一步实现「背面看不见」——物体被看穿就是这一步把背面的面扔掉了。
- **内置材质**：游戏代码里预先写死的一批通用材质（调色板、车漆渐变、发光渐变等），它们和模型文件里的材质同名。
- **重名缓存**：换材质时按名字复用现成材质。名字撞上时，模型自带的设置会被整个忽略——所以内置材质不能指望「透传」，必须自己声明双面。

## 问题现象

玩家走近长椅、砖堆、栅栏、路灯、树、车这些用通用材质的物品时，只要绕到背面、或者贴得足够近，物品会出现「看穿 / 空洞」——像是只有一层正面皮，背面整面消失，也不受光。所有走「运行时换材质」这条链路的物品都受影响。

## 根因

完整链路（自上而下）：

1. 模型源文件（GLB）里的材质 **100% 声明了双面**：32 个未压缩 GLB、42 个不同材质名，全部 `doubleSided=true`。
2. 模型加载器正确读到了这个设置。
3. 但游戏在运行时统一把材质换成自己的 `MeshDefaultMaterial`（`sources/Game/Materials.js:360` 的 `updateObject`，经 `:367` 的 `getFromName` 按名字复用）。
4. 换的时候**没有把「双面」这个设置带上**（原 `:337` 构造参数里没有 `side`）。
5. `MeshDefaultMaterial` 在没收到 `side` 时默认按单面处理（`sources/Game/Materials/MeshDefaultMaterial.js:29`）。
6. 于是背面被光栅化剔除，原本用于修正背面的法线翻转分支也失效（`MeshDefaultMaterial.js:76-79` 附近），最终表现就是贴近 / 绕背时「看穿」。

两个放大点：一是游戏自带的内置材质工厂同样没传 `side`，本身也是单面；二是源 GLB 材质名与内置材质重名时会命中缓存，连「透传」的机会都没有，所以内置材质必须自己补上双面。

已核对数据：构造期内置材质共 7 个，全部与源 GLB 重名且源为双面——`palette`（13 个文件）、`redGradient`（3）、`emissiveOrangeRadialGradient`（5）、`emissivePurpleRadialGradient`（2）、`emissiveBlue/Green/WhiteRadialGradient`（各 1）。另有 `projectsLabels`、`blackboardLabels` 两个名字走转换链的例外分支，首次创建时同样由本次修复透传双面。除这 9 个名字外，源码中再无其他与 GLB 重名的内置材质（已全量 grep 复核）。

## 改动清单（文件:行号，均为改动后当前行号）

| # | 位置 | 改动 | 意图 |
|---|---|---|---|
| 1 | `sources/Game/Materials.js:5` | 新增 `import { BUILTIN_MATERIAL_SIDE, resolveMaterialSide } from './utilities/materialSideMath.js'` | 引入共享常量与解析函数 |
| 2 | `sources/Game/Materials.js:41`（createPalette） | 构造参数加 `side: BUILTIN_MATERIAL_SIDE` | 内置 `palette` 与源 GLB 重名，必须自身双面 |
| 3 | `sources/Game/Materials.js:120`（createEmissive） | 内联参数加 `side: BUILTIN_MATERIAL_SIDE` | 工厂统一双面（当前仅注释代码调用，预防性处理） |
| 4 | `sources/Game/Materials.js:140`（createEmissiveGradient） | 同上 | 5 个 `emissive*RadialGradient` 与源 GLB 重名，需自身双面 |
| 5 | `sources/Game/Materials.js:190`（createGradient） | 构造参数加 `side: BUILTIN_MATERIAL_SIDE` | `redGradient` 与源重名；运行时车漆渐变同源受益 |
| 6 | `sources/Game/Materials.js:337`（createFromMaterial） | 构造参数加 `side: resolveMaterialSide(baseMaterial.side)` | 恢复源材质双面意图；源缺省时兜底双面，显式单面（0）原样保留 |
| 7 | `sources/Game/World/Foliage.js:7` | 新增 `import { BUILTIN_MATERIAL_SIDE } from '../utilities/materialSideMath.js'` | 复用共享常量 |
| 8 | `sources/Game/World/Foliage.js:150` | 叶簇材质构造参数加 `side: BUILTIN_MATERIAL_SIDE` | 叶簇不走转换链，单独补双面（T1b 补漏，源自实测发现的唯一超范围问题） |

新增文件：

| 文件 | 内容 |
|---|---|
| `sources/Game/utilities/materialSideMath.js`（33 行） | 无 DOM / Game 依赖的纯工具：`BUILTIN_MATERIAL_SIDE`（= DoubleSide）、`BUILTIN_DOUBLE_SIDED`、`resolveMaterialSide()`（只做 `?? null/undefined` 兜底，不把显式 0 误改成双面） |
| `tests/material-side.test.mjs`（101 行） | 新增 8 个用例：side 数值锁定、空值兜底、显式单面透传、内置常量双面、`Materials.js` 与 `Foliage.js` 接线守卫 |

明确未动：unlit 材质分支（走加载器原生路径，本就保持双面）、`shadowSide`（保持原有阴影投射语义）、玩法 / 操控 / 相机 / 物理 / 第三方依赖、任何 git 提交。

## 验证（单测 / 构建 / 实测 / BVC）

### 单元测试：`npm test` 58/58 PASS

基线 50/50，新增 8 条用例后 **58 pass / 0 fail**（T2 的 7 条 + T1b 的 1 条），无回归。用例覆盖任务书成功标准：「转换透传 side」（空值兜底、显式单面不被误改）、「内置材质双面」、side 数值语义锁定，以及两处源码接线守卫。如实说明：接线守卫是源码文本断言——受 `seedrandom` 的 CJS/ESM 互操作限制，node 里无法整体导入 `Materials` 类做实例断言，因此真实渲染效果由下面的实测与走查负责。

### 构建：`npm run build` SUCCESS

退出码 0；vite 报告 `✓ built in 2.59s`，669 个模块完成转换；主 bundle 由 `index-ObzknM6g.js` 变为 `index-v0cVaPMg.js`（3,833,136 → 3,833,179 B，+43 B）。日志中的字体解析、chunk 体积、`vm-browserify` eval 三条告警均为存量，与本次无关。构建只证明打包链路未被破坏；运行期是否生效由实测覆盖。

### 运行期实测（独立代理执行，与实现者分离）

**T4（WebGL2 回退环境）**：场景共 518 个网格，双面 315 个。清单内物品逐项断言全部为双面：长椅 7、砖 30、栅栏 16、灯笼基座 17 + 灯罩 17、路灯光源杆 13 + 玻璃罩 13、三种树的树干、车壳与车轮。A/B 实测（固定机位与光照，运行期临时切换 `side` 再恢复，不改源码）：长椅 DoubleSide vs FrontSide 像素差 **1.41%**，大于同状态重复帧漂移 **0.76%**（中心裁剪区 2.08%），恢复后回到基线量级——证明 `side` 在运行期确实参与渲染，不只是改了个字段。页面 **0 条 console error**。本轮发现唯一超范围问题：树叶仍是单面，随后由 T1b 补齐。

**T5 / T1b 复核（WebGPU 后端）**：场景共 519 个网格，双面 318 个（较 T4 的 315 恰好多出 3 个叶簇网格，与 T1b 改动吻合）。桦 / 橡 / 樱三棵树的叶簇（156 / 144 / 120 片实例）与灌木叶簇（130）全部为双面，并且确认实例网格引用的正是被修改的那个材质对象（排除「改了字段但网格没用」的假阳性）。叶簇 A/B：双面 vs 单面的像素差高达 **meanAbsDiff 94.02 / 变化像素占比 77.32%**，而风场造成的同状态漂移仅 **7.70 / 19.52%**，恢复后回落到 9.11 / 22.43%——效应远超漂移，叶簇双面真实生效。

### BVC 第一次使用视角走查：8 项全 PASS

以普通玩家视角（隐藏调试面板）逐项确认：默认画面正常；长椅、砖堆、栅栏、树（含叶片背面）、车在各近景角度无空洞、无穿帮；透明 / 薄板件（灯罩、玻璃、车灯）无异常暗斑、无混合排序错乱；帧率无明显劣化（本机 headless WebGPU 下约 60 fps，因缺少同环境修复前基线，此项为定性结论）。

**汇总：单测 58/58、构建成功、实测与 BVC 走查 PASS，本轮修复验收通过。**

## 已知遗留与限制

1. **存量单面对象不属于本故障**：尾翼（spoiler-gt / spoiler-rally，对应 `sources/Game/World/VehicleSpoiler.js:53` 的 darkMaterial，任务约束明示不修）、能量核心 `energy001`，以及参考面 / 文字 / UI 精灵等仍保持单面，均不在本次清单内。全仓机械扫描另有 67 处未传 `side` 的材质构造，属存量状态，其中相当一部分是调试线框、辅助几何等本就单面的用途；若日后要做「全面恢复源意图」，建议单列任务、按薄片 / 公告板优先复核。
2. **`shadowSide` 未改**：阴影投射面保持原语义（Lambert 类为 0、透明 Basic 类为 null），避免扩大改动面与引入新的阴影行为差异。
3. **unlit 材质未动**：走加载器原生分支，本就保持双面，无需处理。
4. **headless 环境差异**：无头浏览器没有稳定 WebGPU。T4 那次 three 探测失败、回退到 WebGL2 / SwiftShader 软件渲染（帧率低、0 报错）；T5 复用同一 dev server 时命中了 WebGPU 后端（约 60 fps）。两次在材质路径、着色器校验上不可直接互比，本报告所有结论均已标注所属环境。
5. **AltarArea 既有 WGSL 报错与本次无关**：T5 的 WebGPU 控制台有 5 条 error，全部来自 `sources/Game/World/Areas/AltarArea.js:228` 一处反序边界写法（`smoothstep(1, 0.3, progress)`），该文件不在本轮改动范围；T4 的 WebGL2 环境不触发此报错，故其基线为 0 error。视觉上未见对应精灵异常。
6. **车漆渐变的附带双面化**：`createGradient` 同时服务运行时生成的车漆渐变（orange / white / blackGradient），这些材质没有源文件对照，双面化语义合理但属计划外延伸；若验收发现车漆背面异常，可单点回退该处。
7. **测试手段限制**：`createEmissive` 当前无活跃调用（仅一处注释代码），改动为一致性预防，不产生运行时效果；接线守卫为文本断言，不能替代渲染行为验证。
8. **性能未做定量对比**：双面会增加少量片元开销，但实测未见帧率明显劣化，也没有「同环境、修复前」的帧率基线可比，故不作定量承诺，仅记为「影响可忽略」。

## 影响面

- **近景物品背面不再被剔除**：贴近或绕到背面时，长椅、砖、栅栏、灯笼、路灯、树干、车壳与车轮、树叶与灌木都按美术原意双面渲染，「看穿 / 空洞」消失。
- **透明 / 薄板件显示正常**：灯罩、玻璃、车灯等未出现自阴影暗斑或混合排序错乱。
- **性能影响可忽略**：主 bundle 仅增 43 B，片元开销少量增加，玩家视角未见帧率劣化。
- **其余不变**：玩法、操控、相机、物理、依赖均未改动；`shadowSide` 与 unlit 分支行为保持原样；本轮无任何 git 提交 / 推送。

## 证据索引

| 证据 | 位置 |
|---|---|
| 任务书 | `docs/plans/2027-01-02-material-side-restore/task-book.md` |
| T1 实现 | `docs/plans/2027-01-02-material-side-restore/evidence/t1-impl.md` |
| T1b 叶簇补漏 | `docs/plans/2027-01-02-material-side-restore/evidence/t1b-impl.md` |
| T2 单测 | `docs/plans/2027-01-02-material-side-restore/evidence/t2-unit.md` |
| T3 构建 | `docs/plans/2027-01-02-material-side-restore/evidence/t3-build.md`、`t3-build.log` |
| T4 实测 | `docs/plans/2027-01-02-material-side-restore/evidence/t4-e2e.md` + A/B 截图 |
| T5 BVC 走查 | `docs/plans/2027-01-02-material-side-restore/evidence/t5-bvc.md` + 12 张走查截图 |

## 备注

本轮改动文件共 4 个（2 个修改 + 2 个新增）+ 1 个测试文件；所有关键数字均来自上表证据，未做的验证一律未写入。未执行 git commit / push，未新增第三方依赖，未读取任何密钥配置。
