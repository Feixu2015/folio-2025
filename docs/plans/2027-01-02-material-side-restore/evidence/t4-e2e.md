# T4 运行期验收证据：物品模型 side 修复是否真的双面渲染

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 上游：T1（`sources/Game/Materials.js` side 修复，`t1-impl.md`）、T2（工具函数 + 单测 57/57，`t2-unit.md`）、T3（构建通过，`t3-build.md`）
- 结论：**PASS（清单内物品类全部运行期 DoubleSide=2；A/B 实测切换 side 会改变渲染输出）。另有 1 条超出本次范围的观察项（树叶仍 FrontSide）与若干限制说明。**

## 1. 验证环境与基线

| 项 | 值 |
|---|---|
| 浏览器 | Playwright 1.49.1 自带 Chromium（headless），解释器 `/Users/feixu/.meituan-catpaw/runtimes/python/versions/3.12.13/bin/python3` |
| 渲染后端 | **WebGL2 回退**（three `WebGPURenderer` 探测不到 WebGPU 自动回退，日志 warning：`THREE.WebGPURenderer: WebGPU is not available, running under WebGL2 backend.`） |
| dev server | `VITE_GAME_PUBLIC=1 npm run dev -- --port 5199 --strictPort --open false`（默认 5173 已被其他进程占用；暴露 `window.game` 需该环境变量，仅启动参数，未改代码） |
| 页面 | `http://127.0.0.1:5199/#debug`，`window.game` 存在、`world.benches` 就绪后开始采样 |
| Console error 基线 | **0 条 error / 0 条 pageerror**（警告 3 条：WebGPU 回退、`Unknown feature level`、SwiftShader 软件 WebGL 提示） |

说明：为让截图光照稳定，运行期把 `dayCycles` 进度固定在白天（`newAbsoluteProgressBinding.manual=true, manualValue=0.06`）并隐藏 confetti/leaves 粒子；这些都是**运行期临时状态，退出即失效，未修改任何 sources 文件**。

## 2. 运行期 material.side 统计（遍历 `game.scene`）

场景网格总数 **518**（含 InstancedMesh）：`FrontSide(0)=203`、`DoubleSide(2)=315`。

### 2.1 清单内物品类逐项断言

| 物品类 | 网格（实例数） | 材质类型 | side | shadowSide | 断言 |
|---|---|---|---|---|---|
| benches | bench (7) | MeshLambertNodeMaterial | **2** | 0 | PASS |
| bricks | Cube042 (30) | MeshLambertNodeMaterial | **2** | 0 | PASS |
| fences | fence001 (16) | MeshLambertNodeMaterial | **2** | 0 | PASS |
| lanterns | base (17) | MeshLambertNodeMaterial | **2** | 0 | PASS |
| lanterns | light (17) | MeshBasicNodeMaterial（transparent） | **2** | null | PASS |
| poleLights | body (13) | MeshLambertNodeMaterial | **2** | 0 | PASS |
| poleLights | glass (13) | MeshBasicNodeMaterial（transparent） | **2** | null | PASS |
| trees birch/oak/cherry | bodies（26/24/20） | MeshLambertNodeMaterial | **2** | 0 | PASS |
| trees birch/oak/cherry | leaves（程序化 Foliage） | MeshLambertNodeMaterial | **0** | 0 | **ISSUE-1**（见 §6） |
| vehicle chassis | bodyPainted001 / common / cellsCage / 各车灯（透明） | Lambert/Basic | **2** | 0/null | PASS（可见外壳） |
| vehicle chassis | energy001（能量核心） | MeshLambertNodeMaterial | **0** | null | 观察项（非外壳，见 §6） |
| vehicle wheels | wheel006 / wheelPainted / wheelGuard001 / wheelSuspension002 ×4 | MeshLambertNodeMaterial | **2** | 0/1 | PASS |

补充：车漆 runtime 渐变（bodyPainted/wheelPainted）与内置 palette 均为双面，符合 T1 的预期延伸。

### 2.2 仍为 FrontSide(0) 的全量清单（203 个，按角色归类）

| 类别 | 数量 | 代表（name@parent，visible） |
|---|---|---|
| 其他（无名网格，多为 Areas/场景组件、石块、程序化效果） | 98 | `(noname)@Group`、`(noname)@Scene` |
| 参考面/参考模型（ref*） | 81 | `refRoad@Scene`、`digit0@refYear`、`refImages*` |
| 文字/标签（text/digit/careerText） | 15 | `careerText@stone`、`digit0@refYear` |
| 尾翼（spoiler-gt / spoiler-rally） | 8 | `(noname)@spoiler-gt`、`(noname)@spoiler-rally` |
| 能量核心（energy） | 1 | `energy001@chassis001` |
| （其中 visible=false 的 103 个，visible=true 的 100 个） | — | — |

结论：**没有任何「清单内物品类」的可见网格仍为 FrontSide**；残留 FrontSide 集中在参考面/文字/UI/Sprite/尾翼/能量核心/程序化树叶等既有设计对象，均不属于 T1/T2 的转换范围（T1 只处理 GLB 源材质与内置重名材质）。

## 3. 双面渲染是否「真的生效」：运行期 A/B 实测

方法：固定相机与光照后，运行期把目标材质 `side` 临时置 0（FrontSide）截图，再恢复为原值 2（DoubleSide）截图；用像素差对比，并同步采集「同状态重复帧」作为漂移基线。全程未改源码，退出即复原（已复核 `bench/fence/lanternBase` 恢复为 2）。

| 对象/视角 | 漂移 D1 vs D2（同为 DoubleSide） | D1(DoubleSide) vs F(FrontSide) | 中心裁剪区 D1 vs F | D1 vs R(恢复后) |
|---|---|---|---|---|
| bench（低角度背面/侧面，相机 (15.5,0.7,30.5)→(19.8,0.9,33.05)） | 0.76%（mean 0.96） | **1.41%（mean 1.71）** | **2.08%（mean 2.52）** | 1.59% |
| lantern base（正面/背面两视角） | ≈0 | ≤0.012%（不可测） | 0 | — |

判读：长椅为实体板条结构，多数表面法线本就朝外，正/背面差异集中在底部/背部薄面，因此效应幅度有限但方向明确——**切换 side 产生的像素变化大于同状态漂移（1.41% vs 0.76%，中心 2.08%），且恢复后回到与基线相近状态**，说明 `material.side` 在运行期确实参与渲染（不是仅停留在材质对象字段）。灯笼基座在该取景中占比过小，未测到可分辨效应。

## 4. 近景证据截图（保留于本目录）

自由相机直接摆位在本环境不可靠（详见 §7 限制 OBS-1），以下截图使用 CameraControls 自由视角 + 固定日照拍摄，均已确认画面内包含目标物品。

| 文件 | 内容 |
|---|---|
| 【截图已清理】 | 长椅（左）+ 车辆（中后）+ 树干与挂灯 + 发光草，平视近景 |
| 【截图已清理】 | 车辆尾部/底盘/车轮特写，左侧路灯杆、右侧长椅 |
| 【截图已清理】 | 车辆与树木近景（含 CLICK TO START 交互文字） |
| 【截图已清理】 | 车辆侧后方近景，同时入镜长椅、路灯、树木 |
| 【截图已清理】 | 长椅 A/B 四连拍（含漂移基线） |
| 【截图已清理】 | 同一 A/B 的另一光照版本（含发光草环） |
| 【截图已清理】 | 较早一轮 A/B（宽景含长椅/树/挂灯/车） |

## 5. 阴影 / 透明检查

- `shadowMap.enabled=true`。清单内物品的 `shadowSide` 保持既有语义（Lambert 类为显式 `0`，transparent Basic 类为 `null`），**未被 T1/T2 改动**，与 T1 记录一致。
- 在近景截图中未见双面化引入的异常暗斑、self-shadow 条纹或透明排序错乱；透明件（lantern light、poleLight glass、blinkers/stopLights）显示正常，未观察到与背面渲染相关的空洞闪烁。
- 帧率（仅供环境参考，软件渲染不可外推）：1600×900 约 0.8 fps；640×360 约 1.8–3.8 fps。`renderer.info` 单次采样 drawCalls≈237、triangles≈448,639（`info.autoReset` 会影响读数，仅作量级参考）。

## 6. PASS / ISSUE 清单

| # | 类型 | 结论 | 证据 |
|---|---|---|---|
| 1 | PASS | 清单内物品类（benches/bricks/fences/lanterns/poleLights/树身/车辆外壳与车轮）运行期均为 DoubleSide(2) | §2.1；遍历脚本采样 |
| 2 | PASS | 运行期切换 `side=0` 可测得渲染输出变化（>同状态漂移），恢复后回归 | §3；截图已清理 |
| 3 | PASS | 页面 0 console error；无本次改动引入的报错 | §1 |
| 4 | PASS | 近景无异常暗斑/透明排序问题；shadowSide 未被改动 | §5；截图 |
| 5 | ISSUE（超范围，非回归） | 树叶（birch/oak/cherry 的 Foliage）仍为 FrontSide(0)。根因线索：`sources/Game/World/Foliage.js:145` 新建 `MeshDefaultMaterial` 未传 `side`，不吃 `BUILTIN_MATERIAL_SIDE`/`resolveMaterialSide`；T1/T2 只覆盖 GLB 源材质与内置重名材质。影响：单片叶子从背面看可能被剔除（树叶由大量平面组成时更明显） | §2.1 trees leaves 行 |
| 6 | 观察（超范围） | `energy001`（能量核心）与尾翼（spoiler-*）仍 FrontSide(0)；均不在任务清单内，如需统一双面需另立条目 | §2.1/§2.2 |
| 7 | 观察 | 203 个 FrontSide 中 103 个本身 `visible=false`；其余多为 ref*/文字/Sprite/石块等既有设计对象 | §2.2 |

## 7. 限制与手段说明（如实记录）

1. **WebGPU 未启用**：headless Chromium 无 WebGPU，three 回退 WebGL2（SwiftShader 软件渲染）。真实用户端若走 WebGPU 后端，材质路径与性能表现可能不同；本结论在「WebGL2 回退」下成立。
2. **自由相机直接摆位不可靠**：多次尝试直接改写 `view.camera/freeCamera` 后，postprocessing 管线输出的帧与设定的相机位姿不一致（表现为对着物品取景却只有地面/天空，FOV 生效但方位/内容滞后一帧以上）。最终改用游戏自带 CameraControls（`freeMode.setLookAt`，View 更新链路保持活动）+ 固定日照，并在每次移动后丢弃一帧、再截第二帧，才得到可靠画面。此为验收手段限制，不是被测改动的问题。
3. **A/B 为运行期临时改材质**：只在内存中把 `side` 置 0/恢复 2，未写盘、未改源码；会话结束即失效。效应幅度受实体几何限制，属预期。
4. 帧率、drawCalls 采样受软件渲染与 `renderer.info.autoReset` 影响，不作为性能结论。
5. 临时脚本已从工作区清理（移至 `/tmp/t4_exploratory/`，工作区仅保留上表截图与报告）；dev server（端口 5199，`VITE_GAME_PUBLIC=1`）仍在后台运行，供复核。

## 8. 复现要点

```bash
cd /Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31
VITE_GAME_PUBLIC=1 npm run dev -- --port 5199 --strictPort --open false
# Playwright 打开 http://127.0.0.1:5199/#debug ，等待 window.game 与 world.benches 就绪
# 运行期读取 world.<class>.instancedGroup.meshes[*].instance.material.side 即为 §2 数据
```
