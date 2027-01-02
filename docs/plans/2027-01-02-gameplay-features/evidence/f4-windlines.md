# F4 尾翼风线粒子 证据

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md` §F4
- 范围：加速（boost 或高速）时尾翼出现「细微」风线；只新增文件，不改既有渲染链路。

## 1. 交付文件

| 文件 | 作用 |
|---|---|
| `sources/Game/utilities/windLinesMath.js` | 纯函数 + 调参表（无 three / Game 依赖，node 可直接 import） |
| `sources/Game/SpeedWindLines.js` | `install(game)` 管理器：池化 8 条细带、每帧锚点变换、门控、debug 面板 |
| `tests/wind-lines-math.test.mjs` | 18 条 node --test 用例 |
| `docs/plans/2027-01-02-gameplay-features/evidence/f4-windlines.md` | 本文件 |

未修改 `View.js` / `WindLines.js` / `VisualVehicle.js` / `VehicleSpoiler.js` / `Player.js` / `Game.js` / `index.html`（V0 接线时只在 `Game.init()` 调 `install(this)`）。无新增第三方依赖，无 git 提交。

## 2. 数值表（可调参都在 windLinesMath.js 顶部常量）

### 强度曲线

| 参数 | 值 | 说明 |
|---|---|---|
| 普通起步门槛 | 16 m/s | `xzSpeed <= 16` 时强度为 0 |
| boost 门槛 | 8 m/s | `player.boosting` 为真时生效 |
| 满强度速度 | 40 m/s | 与 `PhysicsVehicle.topSpeedBoost` 对齐；此后钳制为 1 |
| 曲线 | smoothstep | 门槛处切线为 0，无突现；中点强度恰为 0.5 |
| 输入 | `physicalVehicle.xzSpeed`（m/s）、`player.boosting`（0/1） | 每帧读取 |

### 细微感（透明度 / 颜色 / 生命周期）

| 参数 | 值 | 说明 |
|---|---|---|
| 透明度上限 | 0.35 | `opacityForIntensity(1) = 0.35`；bloom 阈值是 1（`Rendering.js:83`），恒低于它，不做发光 |
| 颜色 | `color(0xffffff) × uniform(0.45)` | 近白乘低系数；配合透明叠加保持「细微」 |
| 每条透明度 | 上限 × (0.55~1 随机) × 淡入淡出包络 | 淡入 20%，60% 后淡出 |
| 生成间隔 | 900ms → 120ms（随强度线性），再 ±25% 抖动 | 下限保护 60ms |
| 单条生命 | 1200ms → 600ms（随强度线性） | 速度快时间隔短、寿命短，密度稳定 |
| 可见条数 | `round(强度 × 8)`，池上限 8 | 强度 0 或关闭时全部隐藏 |

### 几何与门控

| 参数 | 值 |
|---|---|
| 每条几何 | 共享 `PlaneGeometry(1,1)`，缩放为长 `L` × 厚 `t` |
| 长度 L | 0.25m → 2.4m，随有效强度拉伸 |
| 厚度 t | 0.015m ~ 0.045m（随机） |
| 方向 | 尾翼锚点起，沿车头反方向（chassis 局部 -X 经 matrixWorld 变换）拉伸 |
| 朝向 | 带状平面包含拉伸方向，法线尽量面向相机（相机朝向 billboard roll） |
| 材质 | `MeshDefaultMaterial`：DoubleSide、transparent、depthWrite false、alphaTest 0、关闭阴影/反弹/雾/水/reveal |
| 性能门控 | 相机到车体距离 > 60m、强度 0、总开关关闭、无尾翼 → 整体隐藏并清空池 |
| tick 优先级 | 12（`Events.trigger` 按优先级升序执行，实际在 View=7 / VisualVehicle=8 之后、render=998 之前；速度取自 PhysicsVehicle 优先级 5，读数是新的） |

## 3. 锚点策略

尾翼锚点完全由既有的 `computeMount()` 结果推导，不新增挂点、不改 `VehicleSpoiler.js`：

1. `spoilerTips(mount, variantIndex)` 按变体给出两翼尖的 chassis 局部坐标，镜像 `VehicleSpoiler` 的建模参数（鸭尾弦 0.26/半展 0.80、GT 弦 0.34/立柱高 0.34/半展 1.00、拉力弦 0.40/立柱高 0.50/半展 1.06）：
   - ducktail：`x = rearX + 0.13, y = deckY + 0.025, z = ±halfSpan × 0.80`
   - gt：`x = rearX + 0.12, y = deckY + 0.34, z = ±halfSpan`
   - rally：`x = rearX + 0.14, y = deckY + 0.50, z = ±halfSpan × 1.06`
2. `anchorOffsets(variantIndex)` 返回相对翼尖的左右偏移表（推到后缘并略向外侧）：
   - ducktail：`dx=-0.13, dy=-0.005, dz=∓0.01`（后缘正好落在 `rearX`）
   - gt：`dx=-0.17, dy=0, dz=∓0.02`
   - rally：`dx=-0.20, dy=+0.02, dz=∓0.02`
   - none（索引 0）：`[]`，管理器随即隐藏所有线条。
3. 每帧用当前变体解析锚点，`Vector3.applyMatrix4(chassis.matrixWorld)` 变到世界；`matrixWorld` 随尾翼变体切换、车辆运动、换车自动更新。

**镜像风险（已知）**：`spoilerTips` 的弦/立柱/展长常量与 `VehicleSpoiler.build*` 手工对齐；若将来改尾翼建模尺寸，需要同步这两个文件。证据：`tests/wind-lines-math.test.mjs` 用固定 mount 断言了三个变体的对称性与鸭尾后缘位置。

## 4. 与现有 WindLines 的区别

| 维度 | `World/WindLines.js`（既有） | `SpeedWindLines.js`（本次新增） |
|---|---|---|
| 驱动 | 天气风速（`game.weather.wind`）、定时递归生成 | 车速/boost 强度（16/8 m/s 门槛） |
| 位置 | 焦点区域周围随机漂浮 | 尾翼两翼尖锚点，随车移动 |
| 形态 | 顶点着色器锥形细带（`WindLineGeometry`），gsap 平移 | 面向相机的细长三角形带，长度随速度拉伸 |
| 材质 | MeshDefaultMaterial transparent，动画 progress uniform | MeshDefaultMaterial DoubleSide/transparent/depthWrite false，alpha uniform + 近白低系数 |
| 池 | 4 条 + setTimeout 节奏 | 8 条 + 强度决定数量/节奏/生命，距离/开关门控 |
| 用途 | 环境氛围 | 加速反馈（尾翼气流） |

两者独立共存，互不修改。

## 5. install API（供 V0 接线）

```js
// Game.init() 中，建议在世界与玩家都就绪之后调用一次
import { install } from './SpeedWindLines.js'
this.speedWindLines = install(this)   // 幂等；重复调用返回同一实例
```

实例字段（E2E/调试可观测）：`enabled`、`intensityMultiplier`、`intensity`（当前原始强度）、`visibleCount`（当前可见条数）。

debug 文件夹：`🪁 Spoiler Wind Lines`（仅 `#debug` 激活时创建），含总开关 `enabled` 与强度倍率 `intensityMultiplier`（0~3，默认 1）。

无需 V0 额外接线即可工作：只要 `game.world.visualVehicle.spoiler` 存在，管理器每帧自行读取变体、mount 与车速。换车（Konami）后旧 spoiler 被销毁时自动隐藏，新 spoiler 出现后自动恢复。

## 6. 测试结果

- `node --test tests/wind-lines-math.test.mjs`：**18 pass / 0 fail**，覆盖门槛与边界、smoothstep 中点/单调/端点、boost 降门槛（12 m/s 普通为 0、boost 为正）、interval 单调与边界、opacity 上限与低于 bloom 阈值、lifetime 单调、`anchorOffsets(none)=[]`、非法索引回退、锚点左右对称与鸭尾后缘落点。
- `npm test`：**全绿**（本次运行时 158 pass / 0 fail；基线 67，增量来自并行子任务的存储/垂钓/歌单/时间控制用例，本任务贡献 18 条）。

## 7. 剩余限制

1. 视觉参数（0.45 颜色系数、0.35 不透明度上限、长度/厚度区间）按「细微」标定，未经浏览器人眼复核；V1 E2E/BVC 阶段可按观感微调常量，不需要改结构。
2. 未做真实 WebGPU 渲染截图验证（本子任务只做单测与静态接入）；`npm run build` 与 Playwright E2E 属 V1。
3. 换车瞬间若新 `VisualVehicle` 尚未建好，线条会隐藏一帧量级的时间，属预期降级。
