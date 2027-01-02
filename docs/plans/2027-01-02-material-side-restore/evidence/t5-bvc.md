# T5 BVC 走查 + T1b 叶簇修复复核证据

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 角色：独立验收者（与 T1/T1b 实现者分离）；只做运行期观测与截图，未改任何 `sources/`、`tests/` 文件
- 上游输入：`evidence/t1b-impl.md`（叶簇补 `side: BUILTIN_MATERIAL_SIDE`）、`evidence/t4-e2e.md`（T4 结论与唯一 ISSUE=树叶仍 FrontSide）
- 结论：**PASS**。清单内物品类与三类树叶簇/灌木丛运行期均为 `DoubleSide(2)`；近景无空洞、无穿帮、无异常暗斑与透明排序问题；叶簇 A/B 证明 `side` 真正参与渲染。另有 1 条既有的 WebGPU 着色器报错（超范围，见 §6）。

## 1. 验证环境与基线

| 项 | 值 |
|---|---|
| dev server | 复用 T4 遗留实例：`127.0.0.1:5199`（PID 1094，`VITE_GAME_PUBLIC=1`，vite 按需供模块，页面重载即取到 T1b 后的 `Foliage.js`） |
| 浏览器 | Playwright 1.49.1 自带 Chromium，headless，解释器 `/Users/feixu/.meituan-catpaw/runtimes/python/versions/3.12.13/bin/python3` |
| 渲染后端 | **WebGPU**（`renderer.backend.constructor.name === 'WebGPUBackend'`，`isWebGPUBackend=true`） |
| 页面 | `http://127.0.0.1:5199/#debug`；按 `Enter` 过开场门（filters `intro → wandering`）后开始采样 |
| 视口 | 1600×900（另有 900×500 侦察图，仅用于选机位） |
| 光照 | 运行期把 `dayCycles.newAbsoluteProgressBinding` 置 `manual=true, manualValue=0.06` 固定白天；**内存态，退出即失效，未改源码** |
| debug 面板 | 截图前按 `H` 隐藏，画面为「不依赖 debug 面板也能看到」的玩家视角 |

> 与 T4 的环境差异（重要）：T4 记录的是 three 探测不到 WebGPU、回退 **WebGL2/SwiftShader** 的运行（0.8 fps、0 console error）；本次同一 dev server 在本机 headless Chromium 上命中了 **WebGPU 后端**（≈60 fps）。两者数据不可直接互比，本报告所有结论在「WebGPU 后端」下成立。

## 2. 运行期 `material.side` 断言表

遍历 `game.scene`：网格总数 **519**，`FrontSide(0)=201`、`DoubleSide(2)=318`。逐项采样如下（`count` 为实例数；`—` 表示非网格/无材质）：

| 对象（挂载点） | 网格名 | 材质类型 | side | shadowSide | count | 断言 |
|---|---|---|---|---|---|---|
| world.benches | bench | MeshLambertNodeMaterial | **2** | 0 | 7 | PASS |
| world.bricks | Cube042 | MeshLambertNodeMaterial | **2** | 0 | 30 | PASS |
| world.fences | fence001 | MeshLambertNodeMaterial | **2** | 0 | 16 | PASS |
| world.lanterns | base | MeshLambertNodeMaterial | **2** | 0 | 17 | PASS |
| world.lanterns | light | MeshBasicNodeMaterial（transparent） | **2** | null | 17 | PASS |
| world.poleLights | body | MeshLambertNodeMaterial | **2** | 0 | 13 | PASS |
| world.poleLights | glass | MeshBasicNodeMaterial（transparent） | **2** | null | 13 | PASS |
| world.birchTrees | bodies | MeshLambertNodeMaterial | **2** | 0 | 26 | PASS |
| world.birchTrees | **leaves.mesh（叶簇）** | MeshLambertNodeMaterial | **2** | 0 | 156 | **PASS（T1b 修复点）** |
| world.oakTrees | bodies | MeshLambertNodeMaterial | **2** | 0 | 24 | PASS |
| world.oakTrees | **leaves.mesh（叶簇）** | MeshLambertNodeMaterial | **2** | 0 | 144 | **PASS（T1b 修复点）** |
| world.cherryTrees | bodies | MeshLambertNodeMaterial | **2** | 0 | 20 | PASS |
| world.cherryTrees | **leaves.mesh（叶簇）** | MeshLambertNodeMaterial | **2** | 0 | 120 | **PASS（T1b 修复点）** |
| world.bushes | **foliage.mesh（灌木叶簇）** | MeshLambertNodeMaterial | **2** | 0 | 130 | **PASS（同一 Foliage 类，一并生效）** |
| world.visualVehicle | bodyPainted001 / backLights / blinkerLeft001 / blinkerRight001 / stopLights001 | Lambert/Basic（透明灯件） | **2** | 1/null | 各 1 | PASS |
| world.visualVehicle.wheels[0..3] | wheel006 / wheelPainted / wheelGuard001 / wheelSuspension002 | MeshLambertNodeMaterial | **2** | 0/1 | 各 4 | PASS |
| world.visualVehicle | energy001（能量核心） | MeshLambertNodeMaterial | 0 | null | 1 | 观察项（非外壳，超范围，见 §6） |

补充断言：

- 三棵树的 `leaves.mesh.material === leaves.material.instance` 均成立（即运行时实例网格引用的正是 `Foliage.setMaterial()` 里补了 `side: BUILTIN_MATERIAL_SIDE` 的那个材质对象），排除了「字段改了但网格没用它的材质」这种假阳性。
- `shadowSide` 全部保持原值（Lambert 类 0，transparent Basic 类 null），未被本次改动触碰。
- 与 T4 基线对照：T4 为 `{0:203, 2:315}`（总 518，叶簇 3 个网格为 0）；本次为 `{0:201, 2:318}`（总 519）。3 个叶簇网格由 0→2 恰好解释 `+3/-3`；余下 1 个 FrontSide 差额来自采样时刻多出的 1 个场景瞬时网格（如提示/特效精灵），与清单物品无关，见 §6。

## 3. 叶簇双面是否「真的生效」：运行期 A/B

方法（全程内存态、未写盘）：固定相机于 birch 树冠近景，先按现状（DoubleSide=2）截图；再把 `world.birchTrees.leaves.material.instance.side` 临时置 0（FrontSide）截图；随后恢复为 2 再截一张；另在同一状态连拍两张作为漂移基线。像素差用 Pillow 全图统计（meanAbsDiff=平均绝对差/通道；changedPixelRatio=任一通道差>8 的像素占比）。

| 对比 | meanAbsDiff | changedPixelRatio | 判读 |
|---|---|---|---|
| D(DoubleSide) vs F(FrontSide) | **94.02** | **77.32%** | 切到单面后，视野内树叶大面积被光栅化剔除（画面对比见图 07 / 07b） |
| D vs R(恢复后) | 9.11 | 22.43% | 恢复后回到与基线同量级状态 |
| D vs D2(同状态重复帧，漂移基线) | 7.70 | 19.52% | 风场摆动/粒子造成的固有漂移，A/B 效应（94.0/77.3%）远超漂移 |

结论：`side` 在运行期确实驱动叶片的背面剔除行为；T1b 的双面化不是「只改字段不生效」。

## 4. 近景截图清单（均在本目录）

| 文件 | 内容 | 走查结论 |
|---|---|---|
| 【截图已清理】 | 过开场门后的默认玩家视角（debug 面板已隐藏，1600×900） | 白天光照正常；车、长椅、砖房、树、灯笼、发光草全部可见，无空洞/无穿帮 |
| 【截图已清理】 | 长椅背/侧近景 | 板条结构双面实心，背面无「看穿」 |
| 【截图已清理】 | 长椅正/侧另一角度近景 | 坐板、靠背、支架完整，缝隙处无空洞 |
| 【截图已清理】 | 砖块堆叠近景 | 立方砖各面实心，棱边无闪烁/无缺面 |
| 【截图已清理】 | 栅栏段近景（含灯笼） | 栅板实心，背面无剔除 |
| 【截图已清理】 | 另一段栅栏双板近景 | 栅板与立柱完整，草叶遮挡自然 |
| 【截图已清理】 | 栅栏另一侧（部分被草遮挡） | 板面实心，无透明排序错乱 |
| 【截图已清理】 | **桦树树冠极近景（含叶片背面，DoubleSide）** | 正/背面叶片全部渲染；深色为背光面而非黑洞；无自阴影暗斑、无透明排序异常 |
| 【截图已清理】 | 同机位把叶簇临时置 FrontSide | 树冠几乎整片被剔除（直观复现 T4 的 ISSUE-1 现象） |
| 【截图已清理】 | 恢复 DoubleSide 后同机位 | 树冠恢复，与 07 同状态 |
| 【截图已清理】 | 地面仰视树冠 | 叶片从下方（背面）全部可见，树干/分枝正常，无穿帮 |
| 【截图已清理】 | 车辆左侧面近景 | 车壳、车窗、轮罩、悬挂、车灯实心，无空洞 |
| 【截图已清理】 | 车辆前 3/4 近景 | 前脸/引擎盖/车轮/透明灯件正常，背景灌木叶簇茂密 |
| 【截图已清理】 | 灌木叶簇极近景（补充） | 与树叶同类的 Foliage 卡片全部渲染，无空洞/无暗斑 |

## 5. BVC 逐项（普通玩家第一次使用视角）

| # | 检查项 | 结论 | 证据 |
|---|---|---|---|
| BVC-01 | 第一次打开（默认追尾远景）画面是否正常 | PASS | 01：光照、物品、树、车全部正常渲染 |
| BVC-02 | 走近长椅：各角度无空洞/穿帮 | PASS | 02、03 |
| BVC-03 | 走近砖堆：无缺面/闪烁 | PASS | 04 |
| BVC-04 | 走近栅栏：两侧都完整 | PASS | 05、05b、06 |
| BVC-05 | 走近树（含叶片背面视角）：无自阴影暗斑、无透明排序异常、背面不被剔除 | PASS | 07、08、07b/07c、11；§2 运行期断言 |
| BVC-06 | 走近车：外壳/车轮/灯件无空洞 | PASS | 09、10 |
| BVC-07 | 帧率无明显劣化 | PASS（定性，见限制 5） | rAF 计数：默认视角 60.17 fps、近景结束 59.97 fps；5s 内实际渲染调用 301 次 ≈ 60.2 次/秒，无骤降 |
| BVC-08 | 透明/薄板件检查（R1） | PASS | 灯件（lantern light、poleLight glass、blinkers/stopLights）显示正常；叶簇/灌木近景未见异常暗斑或排序错乱；shadowSide 未被改动 |

## 6. PASS / ISSUE 清单

| # | 类型 | 结论 | 证据 |
|---|---|---|---|
| 1 | PASS | 叶簇材质运行期为 DoubleSide(2)：birch/oak/cherry 的 `leaves.mesh` 与 bushes 的 `foliage.mesh`；且实例网格材质与 `material.instance` 为同一对象 | §2 |
| 2 | PASS | 清单内物品类（长椅/砖/栅栏/灯笼/路灯/树干/车壳/车轮）仍为 DoubleSide(2)，无回归 | §2 |
| 3 | PASS | 叶簇 `side` 运行期 A/B 效应（94.0/77.3%）远大于漂移（7.7/19.5%），恢复后回归 | §3；07/07b/07c |
| 4 | PASS | 近景（含叶片背面）无空洞、无异常暗斑、无透明排序错乱 | §4、§5 BVC-05/08 |
| 5 | PASS | 默认玩家视角画面正常；`npm test` 复核 58/58 全绿 | 01；`npm test` 输出 |
| 6 | OBS（超范围，非本次引入） | WebGPU 后端下出现 1 组既有 WGSL 校验报错（console error ×5，均来自 `renderPipeline_SpriteNodeMaterial_871`）：`sources/Game/World/Areas/AltarArea.js:228` 使用了反序边界 `smoothstep(1, 0.3, progress)`。该文件不在本轮改动范围；T4 的 WebGL2 回退环境不触发此报错，故 T4 基线为 0 error。视觉上未见对应精灵异常 | 控制台日志；§1 环境差异 |
| 7 | OBS（超范围） | `energy001`（能量核心）与尾翼（spoiler-*）等存量 FrontSide 对象未处理，均不在任务清单内 | §2、T4 §6 |
| 8 | OBS | 本次采样 FrontSide 总数 201，较 T4 仅差 1 个瞬时网格；不存在「清单内物品类仍为 FrontSide」的对象 | §2 末尾 |

## 7. 限制与手段说明（如实记录）

1. **后端差异**：本次为 WebGPU 后端；T4 为 WebGL2/SwiftShader 回退。两者在材质路径、性能与着色器校验上不可直接比较；跨后端的外推需谨慎。真实用户若走 WebGL2，结论仍以 T4 的实测为准，本报告不覆盖。
2. **光照为运行期临时状态**：固定白天（`manualValue=0.06`）只发生在内存，用于截图稳定；退出即失效，未写盘、未改源码。
3. **自由相机手段**：直接改写 `view.camera/freeCamera` 位姿在本环境会出现「画面滞后一帧以上」的不可靠现象（沿用 T4 的手段限制）；本次统一用游戏自带 `CameraControls`（`freeMode.setLookAt(..., false)`，保持 View 更新链路活动），并在每次移动后等待 ≥2 帧（实测 2.8–3.5 s）再截图。
4. **A/B 的漂移基线偏高**：场景有风场叶片摆动与粒子，同状态重复帧差异达 mean 7.7 / 19.5%；判定依据是 A/B 效应（94.0 / 77.3%）显著高于漂移，而非要求零漂移。
5. **帧率不外推**：本报告 ≈60 fps 为本机 headless WebGPU 实测；真实用户硬件/后端未知。且没有「同环境、修复前」的帧率基线可对比，故 BVC-07 为定性 PASS（未见明显劣化），不构成定量性能结论。
6. **临时产物**：所有 Python 脚本只写在 `/tmp/t5_bvc/`，工作区仅新增本报告与证据截图（该批截图已于 2027-01-02 清理，见 docs-image-cleanup.md）；脚本目录已在收尾时删除。未执行任何 git commit/push，未改 `sources/`、`tests/`。

## 8. 复现要点

```bash
cd /Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31
# dev server（可复用既有 5199；否则）
VITE_GAME_PUBLIC=1 npm run dev -- --port 5199 --strictPort --open false
# 测试复核
npm test        # 58 pass / 0 fail

# Playwright：打开 http://127.0.0.1:5199/#debug
#   1) 等待 window.game 与 game.world.benches 等就绪
#   2) 键盘 Enter 过开场门（inputs.filters: intro -> wandering）
#   3) 运行期固定日照：game.dayCycles.newAbsoluteProgressBinding.manual=true; .manualValue=0.06
#   4) 隐藏 debug 面板：键盘 H
#   5) 自由相机：game.view.setMode(2, true); game.view.freeMode.setLookAt(px,py,pz,tx,ty,tz,false)
#   6) side 断言：game.world.birchTrees.leaves.mesh.material.side === 2（其余同理）
```
