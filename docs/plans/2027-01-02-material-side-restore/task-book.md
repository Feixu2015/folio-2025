# 任务书：修复物品模型换材质后丢失双面设置（背面未渲染）

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`（brunosimon folio-2025 @ `70764a9`）
- 前置调研：本轮会话已完成根因分析与独立复核（见对话与本任务书「根因」节）。

## 目标与成功标准

**一句话目标**：让运行时材质转换不再丢弃 glTF 源材质的 `doubleSided`，使物品模型在贴近、进入或绕到背面时仍按美术意图渲染。

**成功标准（全部满足）**：

1. `Materials.createFromMaterial()` 转换后材质的 `side` 与源材质一致（源为 DoubleSide 则结果必须为 DoubleSide）。
2. 与源 GLB 重名的内置材质（palette / redGradient / 各 emissive 渐变 / projectsLabels / blackboardLabels）同样为 DoubleSide——这些名字在源 GLB 中 100% 声明为双面。
3. `npm test` 全绿，且新增单测覆盖「转换透传 side」与「内置材质为双面」。
4. `npm run build` 成功。
5. 实测验收：贴近长椅/砖/栅栏/路灯/树/车身时背面无空洞、无异常阴影；由独立代理执行。

**边界（不做）**：

- 不新增第一人称相机（当前源码只有 DEFAULT/FREE/CHASE，属独立需求）。
- 不改 gameplay 数值、悬挂、速度。
- 不新增第三方依赖。
- 不动 unlit 材质（`KHR_materials_unlit`，走 GLTFLoader 原生分支，本就保持双面）。
- 不做全局「所有材质强制 DoubleSide」的性能取向方案，只恢复源意图。

## 根因（已复核）

链路：源 GLB 材质 100% `doubleSided=true`（32 个非压缩 GLB、67 个材质）→ GLTFLoader 正确设 `side=DoubleSide` → `Materials.updateObject()`（Materials.js:356-363）统一替换为 `MeshDefaultMaterial` → 构造参数未传 `side`（Materials.js:328-334）→ `side` 默认 `FrontSide`（MeshDefaultMaterial.js:29）→ 背面被光栅化剔除、法线翻转分支失效（:76-79）→ 贴近/进入物品时「看穿」。

另有两个放大点：

- 内置材质工厂（createPalette/createGradient/createEmissiveGradient/createEmissive）也没传 side，单面；
- 源 GLB 材质名与内置材质重名时命中缓存（Materials.js:276-277），源材质被完全忽略，透传也拿不到，因此内置材质必须自己补双面。

## 子任务清单

| ID | 子任务 | 输入 | 期望产出 | 依赖 | 执行方式 |
|---|---|---|---|---|---|
| T1 | 修复实现：① `createFromMaterial` 透传 `side`；② 内置材质工厂补 `side: THREE.DoubleSide` | Materials.js:273-347、Materials/MeshDefaultMaterial.js:29、MeshBasicNodeMaterial 创建处（Materials.js:138/205/236/44） | 代码改动 + `docs/plans/2027-01-02-material-side-restore/evidence/t1-impl.md`（文件/行号/意图/自测命令与结果） | 无 | 执行（主改动） |
| T2 | 单元测试：新增 `tests/material-side.test.mjs`，断言转换透传 side、内置材质双面；跑 `npm test` | T1 产出的代码；现有 tests/*.test.mjs 风格（node:test，可导入纯函数/材质类） | 测试文件 + 运行记录写入 `evidence/t2-unit.md` | T1 | 执行 |
| T3 | 构建回归：`npm run build`，确认 WebGPU/TSL 编译通过 | T1 代码 | `evidence/t3-build.md`（命令、结果、产物 hash） | T1（可与 T2 并行） | 执行 |
| T4 | 实测验收（独立代理）：起 dev server，Playwright 贴近/绕背拍摄长椅、砖、栅栏、路灯、树、车；对比修复前后 | T1 代码、E2E 脚本与既有环境 | `evidence/t4-e2e.md` + 截图 | T1、T2 | 执行（独立验收者） |
| T5 | BVC 第一次使用视角走查：以普通玩家视角确认近景物品无空洞、无穿帮、帧率无明显劣化 | T4 结论 | `evidence/t5-bvc.md`（PASS/ISSUE 清单） | T4 | 检查 |
| T1b | 补漏：`World/Foliage.js:145` 新建 `MeshDefaultMaterial` 未传 side，叶簇仍单面（T4 独立验收发现的唯一超范围 ISSUE） | Foliage.js:140-150、materialSideMath.js 常量 | 代码改动 + 测试补断言 + evidence/t1b-impl.md | 无 | 执行 |
| T6 | 收尾：`docs/releases/release-note-2027-01-02-material-side-restore.md` + 钉钉通知 | 全部验收结论 | release-note + 通知回执 | T2-T5 全过 | 执行 |

任务书修订（2027-01-02，T4 后）：新增 T1b。DAG 中 T1b 与 T1 同类、依赖 T2 的工具文件（materialSideMath.js）；T5 的近景清单加入树叶复核。

## DAG 图

```mermaid
graph TD
    T0[T0 任务书<br/>主会话] --> T1[T1 修复实现<br/>Materials.js 两处]
    T1 --> T2[T2 单元测试<br/>npm test]
    T1 --> T3[T3 构建回归<br/>npm run build]
    T2 --> T1b[T1b 补漏 Foliage 叶簇<br/>side: DoubleSide]
    T2 --> T4[T4 实测验收<br/>独立代理]
    T3 --> T4
    T4 --> T5[T5 BVC 走查<br/>第一次使用视角]
    T2 --> T6[T6 release-note<br/>+ 钉钉通知]
    T5 --> T6
    style T1 fill:#2980b9,color:#fff
    style T4 fill:#27ae60,color:#fff
    style T6 fill:#8e44ad,color:#fff
```

依赖说明：T2/T3 均只依赖 T1，可并行；T4 需 T1 代码 + T2 测试背书，独立代理执行（与实现者分离）；T6 在 T2-T5 全过后收尾。

## 风险与待确认项

| # | 风险 | 处理 |
|---|---|---|
| R1 | 双面化后透明/薄板物体出现_self-shadow 暗斑或排序问题 | 验收清单含「薄板/玻璃件检查」；发现即单独记录，不在本任务扩大范围 |
| R2 | 重名缓存覆盖面：仅 palette/redGradient/emissive×6/projectsLabels/blackboardLabels 或还有遗漏 | T1 内先用 grep 复核全部内置 save 名字与源 GLB 材质名交集，写入 t1-impl.md |
| R3 | `MeshBasicNodeMaterial`/`MeshLambertNodeMaterial` 的 side 语义与 built-in 相同（three 统一） | T2 单测同时断言两类材质 |
| R4 | 性能：双面增加少量片元开销 | T5 记录近景帧率，与修复前基线对比（基线取自最近一次验收数据或现场实测） |
| R5 | 本地 static 为 jsdelivr 拉取，若缺失影响 E2E | T4 先核 static 完整性，缺失则记录 BLOCKED 并回退到可用物件 |

## 验收挂钩

- T1 自测：`node --input-type=module -e` 最小复现或语法检查；
- T2：`npm test` 输出全绿截图/日志；
- T3：`npm run build` 成功 + `dist` 时间戳；
- T4：每组对比图（修复前/后）+ 结论 PASS/ISSUE；
- T5：BVC 清单逐项勾选；
- T6：release-note 含改动清单、证据索引、已知遗留。
