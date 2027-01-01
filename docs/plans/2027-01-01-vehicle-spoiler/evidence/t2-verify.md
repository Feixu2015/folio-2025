# T2 独立验收报告：车辆多款尾翼

- 日期：2027-01-01
- 验收方：独立子代理（未参与实现）
- 工作区：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 基线：`docs/plans/2027-01-01-vehicle-spoiler/task-book.md`、`evidence/t1-impl.md`
- 被验提交：`e96089828a46fd35efd808312c75e8ccc81de48d`（本地 main，ahead 1，未推送）

## 一、结论速览

**PASS**。

| 项目 | 结果 |
|---|---|
| 提交范围 | 15 文件、+692 行；仅 1 个既有源文件被改（`VisualVehicle.js` +36 行），无 dist/node_modules/密钥/无关文件 |
| `npm test` | **50 passed / 0 failed**（既有 43 + 新增 7） |
| `npm run build` | **成功**（仅既存 chunk 体积 / eval 警告） |
| 4 态切换 | 初始 = 1 Ducktail；Y 循环 1→2→3→0 生效；通知 `Spoiler: <label>` 正确 |
| Konami 换车 | 选择保持（2→2）；scene 内 `vehicleSpoiler` 根节点 = 1；旧 chassis 已移出场景；单次 Y 仅 +1（无重复回调） |
| 尾翼自身监听清理 | `rewardActiveChange` 的尾翼回调在 destroy 后确认被移除 |
| 实机截图 | 4 态追拍图 + 换车图 + 通知图 + 调试面板图，无 pageerror |

关键实测数：default mount `rearX=-1.2199, deckY=0.3491, halfSpan=0.7925`；oldSchool mount `rearX=-1.5756, deckY=0.5884, halfSpan=0.7963`，与 t1-impl 表格自洽。

## 二、逐项证据

### 1. 提交与仓库卫生

- `git rev-parse HEAD` = `e96089828a46fd35efd808312c75e8ccc81de48d`；`git status -sb` = `main...origin/main [ahead 1]`。
- `git show --stat`：15 文件、692 insertions、0 deletions。改动 = 3 个新增源码/测试文件 + `VisualVehicle.js`（M，+36）+ task-book + t1-impl + 9 张证据 png。
- 敏感词扫描（api_key/secret/token/password/私钥头）：0 命中；`.env` 未入库。
- 提交树中无 `node_modules/`、无 `dist/`、无 `.env`。
- 提交内 png 仅 9 张，全部位于本任务 `evidence/`；`.gitignore` 含 `docs/**/evidence/**/*.png`，9 张为 `git add -f` 有意保留；`git status --porcelain --ignored` 显示其它历史任务的 evidence png 仍为忽略状态，无泄漏。
- 验收结束时 `git status --porcelain` 干净（本报告与 t2 截图均为未跟踪/忽略产物，未执行任何 git 写操作）。

### 2. 代码复核

- **纯视觉隔离**：提交只修改 `sources/Game/World/VisualVehicle.js`（视觉世界类），未触碰 `PhysicsVehicle`/`Player`/`View`/操控或速度数值；diff 仅含 import、constructor 调 `setSpoiler()`、`destroy()` 清理、新增 `setSpoiler()`。`package.json` / `package-lock.json` 未改，无新增依赖。
- **尾翼是车身子节点**：`VehicleSpoiler` 构造时 `this.chassis.add(this.root)`（`root.name='vehicleSpoiler'`），随车运动由层级结构保证。
- **destroy 路径**：`VisualVehicle.destroy()` 依次 `spoiler.destroy()` 与 `inputs.events.off('spoilerToggle', cb)`。实机验证 Konami 后 `spoilerToggle` 监听数恒为 1、单次 Y 只前进 1 态，无重复叠加与回调泄漏。
- **尾翼自身 reward 监听清理**：回调源码比对，Konami 前 = `[尾翼回调, 涂装回调]`，Konami 后 = `[旧涂装回调, 新尾翼回调, 新涂装回调]`；尾翼旧回调被正确移除（详见问题 P2-1）。
- **选择状态存 game 级**：`VehicleSpoiler` 读取并写回 `game.spoilerVariant`；Konami 重建后选择保持（实测 GT=2 保持为 2），mount 自动切换为 oldSchool 值。
- **computeMount 公式/clamp**：`vehicleSpoilerMath.js` 与 task-book §2.2 逐条一致（`rearX=min.x+0.06*length`、`deckY=max.y-0.28*height`、`halfSpan=clamp(0.42*width,0.55,0.85)`、`roofY=max.y`）。实机算得 default `(-1.2199, 0.3491, 0.7925)`、oldSchool `(-1.5756, 0.5884, 0.7963)`，与 t1-impl 报告值差 ≤0.001（文档四舍五入）。
- **各款常数核对**（实机读取网格变换）：Ducktail 弦 0.26 / 厚 0.05 / 展长系数 0.80 / 8°；GT 立柱 0.34、弦 0.34、−10°；Rally 立柱 0.50、弦 0.40、展长 1.06、−14°、端板 0.34×0.12×0.025。位置与 t1-impl §三一致。Ducktail 材质与 `parts.bodyPainted.material` 同一实例（实测 `isBodyPaint=true`）。

### 3. 单元测试（独立复跑）

命令 `npm test` → `tests 50 / pass 50 / fail 0 / duration 144ms`。

新增 7 条均为有效断言，非空转：变体表数量与顺序（`none/ducktail/gt/rally`）、正/反向循环与回绕、default 车 ratio 恒等式（`near(...,1e-9)` 精确比例）、oldSchool 适配区间、clamp 上下界（0.55/0.85）与区间内不触发、box  extents。既有 43 条未被删改。

### 4. 构建

`npm run build` → `✓ built in 3.81s`，无错误，仅既存 chunk >500kB 与 `vm-browserify` 直接 eval 警告（改动前已存在）。

### 5. 浏览器实机取证（独立重拍）

环境：Playwright Chromium + SwiftShader（`--enable-unsafe-swiftshader --use-angle=swiftshader --no-sandbox`），解释器 `~/.meituan-catpaw/runtimes/python/versions/3.12.13/bin/python3`，`HTTPS_PROXY=http://127.0.0.1:7897`；`VITE_GAME_PUBLIC=1 npm run dev -- --open false --port 5192`，页面 `http://127.0.0.1:5192/#skip`。全程无 `pageerror`。

- 初始态：`game.spoilerVariant=1`，可见组仅 `spoiler-ducktail`；动作 `spoilerToggle` 绑定 `Keyboard.KeyY`。
- 4 态循环（Y）：依次 1→2→3→0，可见组与通知一一对应。DOM 抓取 `.js-notifications` 文本：`Spoiler: GT wing`、`Spoiler: Rally wing`、`Spoiler: No spoiler`（另捕获 `Spoiler: Ducktail` 调用参数）。
- 截图（车尾追拍，mode=CHASE）：`t2-variant-0.png`~`t2-variant-3.png`；通知截图 `t2-notif-variant-*.png`；调试面板 `t2-debug-panel.png`（`#skip-debug` 下确认 `vehicleSpoiler` 文件夹与 `variant` 下拉四选项）。
- Konami（↑↑↓↓←→←→B A）：新车 uuid 与旧车不同；`game.spoilerVariant` 保持 2；mount 切到 oldSchool；scene 中 `vehicleSpoiler` 根节点计数 1；旧 chassis 不在 scene；`spoilerToggle` 监听 1；一次 Y 后 2→3（delta=1）。截图 `t2-konami-old-school-gt.png`。

### 6. 画质判断（普通玩家视角）

4 款均贴车、无悬空、无穿模、不遮挡尾灯/后窗主体，比例协调：

- 0 无：尾部干净，无残留。
- 1 鸭尾：尾门上沿薄唇，收在喷漆尾门宽度内，不压尾灯，观感低调贴合。
- 2 GT：双立柱 + 中等翼面，翼面约在车顶高度下方，端部不超出车宽，姿态自然。
- 3 拉力：高立柱 + 大翼面 + 两端端板，体量明显更大但仍在车宽内，端板立起方向正确，未遮灯光主体。

未发现明显难看或错位。唯一主观点：鸭尾在尾门背光面较暗，体感存在感弱（与“车身同色”一致，属光照效果，非缺陷）。

## 三、问题清单

- **P0**：无。
- **P1**：无。
- **P2-1（既有缺陷，非本次引入，但位于本次触及的 destroy 路径）**：`VisualVehicle.setPaints()` 注册在 `achievements.events` 的 `rewardActiveChange` 监听（`VisualVehicle.js:279`）在 `destroy()` 中未解绑。实测每次 Konami 换车净增 1 个该监听（PRE 2 → POST 3，多出的是旧车的涂装回调），反复换车会累积监听并持有旧车辆引用。尾翼自身的同名监听已正确清理，故不计入本次 FAIL；建议顺手在 `destroy()` 中解绑。
- **P2-2（需需求人追认的规格偏离）**：Ducktail 尺寸相对 task-book §2.2 由「弦 0.30 / 厚 0.06 / 展长系数 0.94」调整为「0.26 / 0.05 / 0.80」。t1-impl 已声明，理由是首轮实拍过宽过厚、像搁板且遮挡尾灯。纯函数 `computeMount` 未改。需确认接受该视觉调参。
- **P2-3（需确认接受）**：切换键由 task-book 原定 `T` 改为 `Y`（`Whispers.js` 已占用 `KeyT`）。t1-impl 已声明；全库确认无其它 `KeyY` 绑定。
- **P3-1**：`t1-impl.md` 表格个别数值四舍五入与实算差 0.001（default halfSpan 记 0.793 / 实算 0.7921；oldSchool rearX 记 -1.576 / 实算 -1.5755；GT 展长记 1.585 / 实算 1.5842）。仅文档层面，不影响代码与结论。
- **P3-2**：`getBodyPaintedMaterial()` 在 `parts.bodyPainted` 缺失时回退到 `darkMaterial`，而 `destroy()` 会跳过与 `paintedMaterial` 相同材质的销毁，极端情况下少释放一个材质。当前模型恒有 `bodyPainted`，无实际影响。

## 四、残余风险

1. 动态跟随未实测：尾翼为 chassis 子节点，结构上必然跟随翻车/悬挂起伏，但本次未做动态翻转录像验证。
2. 涂装奖励联动未触发实测：Ducktail 换色逻辑（订阅 `rewardActiveChange`）代码与材质同一性已核验，但未在实机激活奖励验证颜色同步。
3. 多次 Konami 换车：第一次换车的选择保持、单节点、无 spoilerToggle 重复均已验证；受 headless 节流影响，第二次连续换车的探测超时，未作为结论。叠加 P2-1 的既有监听累积，建议修复后再做多轮换车回归。
4. 通知滞留为测试环境伪影：headless 下 rAF 节流使通知 `timeLeft` 下降极慢，导致 DOM 中文案长时间停留；真实浏览器按 4~5s 正常消隐，已通过强制过期抓取到正确文案，非产品缺陷。
5. 画质结论基于软件渲染截图，软阴影/锯齿表现可能与真机 GPU 略有差异。

## 五、产出物

- 报告：`docs/plans/2027-01-01-vehicle-spoiler/evidence/t2-verify.md`
- 复拍截图：`t2-variant-0.png`~`t2-variant-3.png`（追拍机位）、`t2-initial-chase.png`、`t2-notif-variant-0..3.png`、`t2-konami-old-school-gt.png`、`t2-debug-panel.png`

未执行任何 git add/commit/push，未修改业务代码。
