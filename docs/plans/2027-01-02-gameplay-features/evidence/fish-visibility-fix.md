# 钓不到鱼视图修复 — 证据

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 修改文件：`sources/Game/Fishing.js`（唯一改动文件；未改其他既有文件、未加依赖、未 git 提交）
- 验证环境：dev server `VITE_GAME_PUBLIC=1 npx vite --port 5213 --strictPort --mode development`，Playwright 1.49 + Chromium headless（SwiftShader），1280×720，URL `#debug-skip`

## 1. 根因（一句话）

鱼群本来就在渲染，但**个体太小（体长约 0.25–0.5 m）、潜得太深（贴近 −1.3 m 湖底）、配色偏灰暗**，再被水面折射模糊一压，在岸边的常规视角里几乎不可见；旧「结算图」全黑则是**截图时 Reveal 片头未走完**（画面只剩紫色网格与黑底，见 `fish-visibility-before.png` 的复现），并非游戏中的真实视角。

## 2. 诊断数据（修复前实测）

在 Northwood Lake 站位 (45, 8) 用 debug 自由相机俯视水面（`fish-visibility-before.png`）：

| 观测项 | 修复前值 |
|---|---|
| InstancedMesh 实例数 | 40 |
| 单条鱼体长（几何 × scale） | 约 0.22 – 0.56 m |
| 游动深度 y | −1.30 … −0.42（多数贴近湖底） |
| 材质 | MeshLambertMaterial，纯色 diffuse，无自发光 |
| 颜色 | 0x9fb8c8 / 0xc9a06a / 0xf28bb1 / 0x6d7378 / 0xffcf5c / 0x4b6bd6（灰蓝为主，与蓝水低对比） |
| frustumCulled | false（不是被视锥剔掉） |
| 门控 | 玩家距任一钓点 < 25 m 才显示（逻辑正确，实测可见=true） |

对照实验：把 `scale` 提到 2.2、`depth` 提到 0.9（更浅）后，鱼立刻在画面里显形——确认主因是尺寸/深度/对比，而非实例、材质或剔除问题。

## 3. 改动明细（`sources/Game/Fishing.js`）

| 位置 | 改动 |
|---|---|
| L48 | `fishCount` 40 → 64（两个钓点各 32 条，水面不再空荡） |
| L287 | 6 个物种配色整体提亮、拉开色相（银白/橙/品红/棕/明黄/亮蓝） |
| L947–1011 | 鱼体几何重做：`SphereGeometry(0.16)` 三轴缩放成纺锤体 + 竖直尾鳍（`ConeGeometry` 压扁）+ 背鳍；旧版只有一个圆锥，远处像三角箭头 |
| L947–1011 | 材质加 `emissive: 0x1c1c1c`；单条 scale 改为 `0.9 + (tier-1)*0.3 + rand*0.6`（约 0.9–2.1，大小分层）；游动中心收拢到抛竿点 ±3 m、半径 1.5–4 m；深度改为 0.55–1.0（偏浅层） |
| L1286 | 摆尾近似：航向叠加 `sin(t·(0.004+speed·0.006)+phase)·0.24` 偏航 + 0.14 侧滚，游动感在截图里可读 |
| L1017–1051 | 新增结算展示鱼 `_buildCatchFish()`：与鱼群同几何、独立材质，平时隐藏 |
| L1032–1051 | `_showCatchFish(result)`：成功后按物种配色（自发光取同色 45%），尺寸 `clamp(sizeCm/45, 0.6, 1.7)` |
| L1053–1083 | `_updateCatchFish()`：仅 RESULT 状态显示；置于镜头前 2.8 m、视线中心略上方，缓慢旋转并保持侧面展示角；y 限制在水面以上 0.5–2.8 m 之间 |
| L613 / L1250 / L1370 | 分别在 `_finish` / `_updateVisuals` / `_hideResult` 挂载显示、每帧更新、结算结束回收 |

## 4. 验证数据（修复后实测）

E2E 断言原始输出：`evidence/fish-visibility-e2e.json`（14 项全过）。

| 断言 | 结果 |
|---|---|
| 鱼群实例数 > 0 | 64 |
| 钓点附近鱼群 visible | true |
| 材质 / instanceColor / frustumCulled | MeshLambertMaterial / true / false |
| 自发光非零 | `1c1c1c` |
| 尺寸分层 | minScale 0.903 / maxScale 2.079 |
| 最近鱼与玩家距离 | 0.48 – 3.84 m（门控 25 m 内） |
| 画面内可见鱼数（自由相机俯视湖面） | 15 – 26 |
| 结算期展示鱼存在且可见 | true / true |
| 展示鱼尺寸 | 0.76 – 1.36（随 species/sizeCm） |
| 展示鱼在水面上方 | ≤ 2.8 m 且 > 0.5 m |

其他回归：`npm test` **224 passed / 0 failed**（与基线一致）；`npm run build` 通过。

## 5. 补拍截图（绝对路径）

| 文件 | 内容 |
|---|---|
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/fish-school-lake.png` | 北林湖畔岸边视角：红色车停在岸边，水中可见十余条粉/黄/白多色鱼群 |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/fish-closeup.png` | 近距离特写：可辨认背鳍、尾鳍形态与物种配色、大小分层 |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/fishing-result-fish.png` | 结算画面：Golden Koi 侧面展示在镜头前（浮漂/涟漪上方），下方为结算卡片 |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/game-overview.png` | 游戏全景：低多边形开放世界 + 车 + 湖 + 树 + 广场，用来说明「这是什么游戏」 |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/fish-visibility-before.png` | 修复前同机位对照（鱼几乎不可见） |

说明：`shots/fishing-result.png` 原为全黑坏图，已用新截图覆盖（内容与 `fishing-result-fish.png` 一致），旧文件不再保留。

## 6. 复现步骤

1. `VITE_GAME_PUBLIC=1 npx vite --port 5213 --strictPort --mode development`
2. 浏览器打开 `http://127.0.0.1:5213/#debug-skip`，等 `inputs.filters` 含 `wandering` 且菜单关闭。
3. 传送到 (45, 8) 后把 view 切到 free（`game.view.setMode(2, true)`），`freeMode.setPosition(55, 9, 16)` + `setTarget(49, -0.3, 7)` 即得鱼群镜头。
4. `game.fishing.forceStart('north-lake')` → `forceSpecies('golden-koi')` → 蓄力释放 → BITE 时收杆，RESULT 期间即出现展示鱼。

## 7. 已知限制

鱼群仍为程序化低多边形 + InstancedMesh，未做骨骼/水面半透排序调优；摆尾用整体偏航近似；鱼群只分布在两个钓点周围，远离钓点（>25 m）不显示；展示鱼在相机过渡帧会被钳制到水面上方 2.8 m 以内（避免飘到半空）。
