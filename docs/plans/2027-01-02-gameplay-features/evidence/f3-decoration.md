# F3 车辆装饰证据：部件配色 + 配件安装

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md` F3（玩家决策 D4＝标准包）
- 范围：只做装饰模块本身（数学纯函数 + 管理器 + 单测 + 本证据），不碰 `VisualVehicle.js / VehicleSpoiler.js / Materials.js / Game.js / index.html`；玩家可见 UI 由 V0 单点接线。

## 1. 交付文件

| 文件 | 动作 | 说明 |
|---|---|---|
| `sources/Game/utilities/vehicleDecorationMath.js` | 新增 | 纯函数与数据表，无 three / Game 依赖，node 可直接 import |
| `sources/Game/VehicleDecoration.js` | 新增 | 管理器 + `install(game)` 入口 + debug 面板 |
| `tests/vehicle-decoration-math.test.mjs` | 新增 | 16 条 `node --test` 用例 |
| `docs/plans/2027-01-02-gameplay-features/evidence/f3-decoration.md` | 本文件 | 证据 |

无新增第三方依赖，未执行任何 git 提交/推送。

## 2. 现状核查：实车到底有哪些网格（决定部件映射）

方法：直接解析 `static/vehicle/*.glb` 的 glTF JSON chunk，导出节点名 / 网格名 / 材质名，并逐个读取 POSITION accessor 的 min/max。三个车型全部核对：

| 车型（运行时来源） | 节点名（含网格节点） |
|---|---|
| `static/vehicle/default.glb`（默认车，`Game.js:138` 加载） | `backLights` `blinkerLeft.001` `blinkerRight.001` `bodyPainted.001`(Cube.216) `cellsCage.003/.004/.005` `cellsEnergy.003/.004/.005` `cell1.001` `cell2.001` `cell3.001` `common`(Plane.146) `energy.001` `headlights.001` `stopLights.001` `chassis.001` `wheel.006` `wheelPainted`(Plane.150) `wheelCylinder.001` `wheelGuard.001` `wheelSuspension.002` `wheelContainer.001` |
| `static/vehicle/oldSchool.glb`（Konami 切换，`KonamiCode.js:55`） | `backLights.002` `bodyBlack.002` `bodyPainted`(Cube.240) `headlights.002` `chassis` `wheel`(Cylinder.081) `wheelCylinder` `wheelContainer` |
| `static/vehicle/defaultAntenna.glb`（天线模型，未被 `resources.vehicle` 引用） | `bodyBlack` `bodyMetal` `bodyRed` `glass` `boxes` `antenna` 等 |

关键结论（本次最重要的现状事实）：**三个车型都没有名为 hood / roof / trim 的独立网格**。车身外壳在 default.glb 里是单一 `bodyPainted.001`（局部范围约 x∈[-1.713, 1.968]、y∈[-0.512, 0.852]，再乘 0.735 的节点缩放），引擎盖、车顶、饰条与车门全部合并在这一个网格上；轮毂则是独立的 `wheelPainted`（default）/ `wheel`（oldSchool）。因此「按名字给部件换色」在现行模型上只有轮毂能直接命中，其余三个部件必须走**区域覆盖**兜底，否则功能在实车上不可见。

### 部件-网格映射表（PART_DEFS）

匹配规则：`keywords` 大小写不敏感子串 + `patterns` 正则（允许锚定）。命中对象为 `chassis` 的全部后代 Mesh（含四只克隆轮毂）。

| 部件 id | 中文名 | 命中规则 | default.glb 实命中 | oldSchool.glb 实命中 | 缺失时兜底 |
|---|---|---|---|---|---|
| `hood` | 引擎盖 | `hood` / `bonnet` / `enginecover` / `engine cover` | 无 | 无 | 从 `bodyPainted*` 截取「前上」区域覆盖件 |
| `roof` | 车顶 | `roof` / `toppanel` / `top panel` | 无 | 无 | 从 `bodyPainted*` 截取「中部车顶」区域覆盖件 |
| `rims` | 轮毂 | `rim` / `hubcap` / `wheelpainted`，正则 `^wheel(\.\d+)?$` | `wheelPainted` ×4 | `wheel` ×4 | 无（该部件必须有独立网格，不兜底） |
| `trim` | 饰条 | `trim` / `molding` / `moulding` / `apron` | 无 | 无 | 从 `bodyPainted*` 截取左右「侧裙条带」区域覆盖件 |

防误伤已专门验证：`rims` 的规则**不会**命中 `wheelGuard.001` / `wheelSuspension.002` / `wheelCylinder.001` / `wheelContainer.001`；hood/roof/trim 的规则对两个车型的全部节点名零命中（见单测「no part pattern produces false positives on the shipped node names」）。

区域覆盖件不是新建模，而是把 `bodyPainted` 几何中「三角面质心落在该部件包围盒内」的三角形原样拷出，用同一位置/旋转/缩放挂在原网格旁边，所以贴合车身、不会悬空；材质开 `polygonOffset(-1,-1)` 避免与原厂漆面 z-fighting。区域阈值集中在 `computePartRegions(bodyBox)`（bodyBox 算法与 `VehicleSpoiler.computeBodyBox` 完全一致、同一套排除规则），以车长/车高比例表达，default 与 oldSchool 都适用。

default.glb 实测区域（chassis 本地坐标，bodyBox = `min(-1.399,-0.604,-0.943) / max(1.592,0.720,0.943)`）：

| 部件 | min (x,y,z) | max (x,y,z) |
|---|---|---|
| hood | (0.575, 0.164, -0.943) | (1.592, 0.720, 0.943) |
| roof | (-0.861, 0.455, -0.943) | (0.695, 0.720, 0.943) |
| trim（右侧条带） | (-1.399, -0.604, 0.736) | (1.592, 0.720, 0.943) |
| trimMirror（左侧条带） | (-1.399, -0.604, -0.943) | (1.592, 0.720, -0.736) |

## 3. 配件锚点公式（ACCESSORY_DEFS + computeAccessoryTransforms）

坐标系沿用尾翼约定：**+X 车头 / +Y 向上 / Z 车宽，车尾为 -X**。三件程序化配件的挂载基准即任务要求：前铲→前保险杠下沿、顶箱→车顶、扩散器→后保险杠下沿。

设 `L=max.x-min.x`、`H=max.y-min.y`、`W=max.z-min.z`，`halfSpan=clamp(0.42*W, 0.55, 0.85)`（与 `vehicleSpoilerMath.computeMount` 同一预算）：

| 配件 id | 中文名 | 尺寸 (x,y,z) | 位置 (x,y,z) | 姿态 |
|---|---|---|---|---|
| `frontLip` | 前铲 | `(0.16L, 0.07H, 1.88·halfSpan)` | `(max.x − 0.45·size.x, min.y + 0.5·size.y, 0)` | 绕 Z −6°（前缘下压） |
| `roofBox` | 顶箱 | `(0.26L, 0.16H, 1.44·halfSpan)` | `(midX − 0.03L, max.y + 0.5·size.y, 0)` | 无旋转 |
| `diffuser` | 扩散器 | `(0.22L, 0.05H, 1.76·halfSpan)` | `(min.x + 0.45·size.x, min.y + 0.5·size.y, 0)` | 绕 Z −8°（尾缘上扬） |

default.glb 代入数值：

| 配件 | position (x,y,z) | size (x,y,z) | rotZ |
|---|---|---|---|
| frontLip | (1.3766, -0.5577, 0) | (0.4786, 0.0927, 1.4892) | −6° |
| roofBox | (0.0068, 0.8259, 0) | (0.7777, 0.2118, 1.1407) | 0° |
| diffuser | (-1.1029, -0.5709, 0) | (0.6580, 0.0662, 1.3941) | −8° |

造型沿用 `VehicleSpoiler.js:19-40` 的「翼型截面 + ExtrudeGeometry 沿 Z 拉伸」手法：前铲是弧形 blade；顶箱是圆角矩形截面拉伸 + 两个安装脚；扩散器是底板 + 三条竖直导流片。全部挂在 `chassis` 下的 `vehicleDecoration` 组里，默认隐藏。

## 4. 持久化结构

key：`decoration:parts`（G1 预留，写入 `folio:` 前缀，由 `game.storage` 托管版本信封）。业务负载再包一层本模块自己的 `{ v:1 }`：

```json
{
  "v": 1,
  "parts": { "hood": "#aabbcc", "roof": "#ff0000", "rims": "#112233", "trim": "#ffff00" },
  "accessories": { "frontLip": true, "roofBox": false, "diffuser": true }
}
```

容错语义（`serializeState` / `parseState`）：非法颜色（非 `#rgb`/`#rrggbb`）丢弃；未知部件/配件 id 丢弃；非布尔配件态一律按 `false`；JSON 损坏、数组、数字、`null` 全部回退到「全空」状态，绝不抛错；同时兼容裸 `{parts, accessories}` 与 `{v, data:{...}}` 信封。

## 5. install API（供 V0 接线）

```js
import { install } from './VehicleDecoration.js'   // 或命名导入 VehicleDecoration

const decoration = install(game)                    // game.decoration 也同步挂上；重复调用返回既有实例
```

调用时机：必须在 `game.world.visualVehicle` 已存在之后（即 `World` 构造完成）调用；过早调用只会 `console.warn` 并置 `enabled=false`，此时需重新 `install(game)`。若缺底盘，返回的实例方法一律安全返回 `false`，不会抛错。

| 成员 | 签名 | 行为 |
|---|---|---|
| 部件换色 | `setPartColor(partId, hex) -> boolean` | 有专属网格→直接换该网格材质；无→区域覆盖件。返回是否生效 |
| 部件还原 | `resetPartColor(partId) -> boolean` | 直接模式恢复安装时记录的原始材质；覆盖模式移除覆盖件；顺带释放不再使用的自建材质 |
| 配件开关 | `toggleAccessory(id, visible = true) -> boolean` | 几何按需惰性构建，默认隐藏；发通知 |
| 读状态 | `getState() -> {v, parts, accessories}` | 已归一化，可安全落盘 |
| 恢复状态 | `restoreState(raw) -> state` | 接受 JSON 字符串或对象，边恢复边应用 |
| 销毁 | `destroy()` | 卸载事件、debug 绑定、覆盖件与自建材质、配件几何 |

材质策略：优先复用 `game.materials.list` 中同名材质；需要新建时用 `deco:<part>:<hex>`（如 `deco:rims:#ff8800`）注册进 `materials.list`，登记在 `ownedMaterials` 并在 `destroy()` / 不再被引用时 `dispose()`；新建材质一律 `side = DoubleSide`（复用 `BUILTIN_MATERIAL_SIDE`，与 2027-01-02 双面修复口径一致），不触碰 `palette` 等共享材质。缺 `chassis` / 缺 `game.storage` / 缺目标网格时只 `console.warn` 并降级，不抛错。

debug 面板：`#debug` 下 `🎀 Decoration` 文件夹（仅 `game.debug.active` 时创建），含 4 个部件颜色输入（`view:'color'`）、1 个「reset part colours」按钮、3 个配件开关。

与涂装的关系：`VisualVehicle.paints.changeTo` 仍会改写 `bodyPainted` / `wheelPainted` 材质。装饰模块监听 `achievements.events` 的 `rewardActiveChange`，在换涂装后自动重新压一遍部件颜色，避免被静默覆盖；区域覆盖件使用独立材质，天然不受影响。

## 6. 测试与自检

- `npm test`：本模块贡献 16 条，全部通过（hex 边界 2 条、序列化往返/坏数据 4 条、PART_DEFS 与实车网格名匹配 4 条、配件锚点 4 条、区域框 2 条）。
- 基线说明：任务书写的基线 67 与当前仓库不符——开工实测全量已是 **91 条**（F1~F6 并行推进后目前全量 199 条）；与本模块无关的 5 条失败全部来自 F5 `playtime-limit` 测试，本模块未改动任何 F5 文件。
- -manager 逻辑另用一次性 node 桩环境验证过：四只轮毂命中同一材质、hood/roof/trim 各生成覆盖件、坏颜色/未知 id 返回 false、状态读写往返一致、三配件可开关、改色不叠加旧覆盖件、`resetPartColor('rims')` 后四只轮毂各自恢复原始材质、`destroy()` 后无残留。该桩脚本为临时文件，已删除。
- `npm run build` 通过（2.61s，仅有既存的 direct-eval 提示）。

## 7. 已知风险

1. **车身网格命名变更敏感（最高风险）**：部件命中依赖 GLB 节点名。若后续模型把 `bodyPainted` 改名/拆分，区域覆盖会失效（`console.warn` 提示），但专属网格命中会受益于拆分。建议模型侧固定命名约定，或在 V0/BVC 加一次「四个部件都命中」的检查。
2. **现行模型无 hood/roof/trim 独立网格**：这三个部件靠区域覆盖实现，区域阈值是按当前 bodyBox 比例拍的，换车型（oldSchool）时需要目视复核一遍阈值；覆盖件与原壳面共面，靠 polygonOffset 避免 z-fighting，极端视角可能出现轻微描边。
3. **Konami 换车不自动重挂装饰**：`KonamiCode` 会 destroy 并重建 `VisualVehicle`，`VehicleDecoration` 未监听该事件，换车后需要 V0 重新 `install(game)`（或后续补一个模型切换事件）。
4. **区域覆盖件不参与涂装换色**：这是设计意图（部件独立于车漆），但玩家可能预期「换车漆时引擎盖也一起变」，需要在 V0 UI 文案上说清。
5. **配件锚点为程序化近似**：公式按 bodyBox 比例推导，未按保险杠真实曲面拟合；实车目视如有穿模，调 §3 的系数即可，不必改结构。
