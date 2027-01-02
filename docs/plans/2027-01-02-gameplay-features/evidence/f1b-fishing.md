# F1b 车边定点垂钓系统 — 交付证据

- 日期：2027-01-02
- 子任务：F1b（垂钓管理器 + 相机 + 浮漂/钓线 + 鱼群渲染 + 交互 + 成就 + 持久化）
- 前置：F1a `sources/Game/utilities/fishingMath.js`（接口约定见 `evidence/f1a-fishing-math.md`）
- 落点（全部在白名单内，未改其他现有文件）：
  - `sources/Game/Fishing.js`（新增）
  - `sources/data/achievements.js`（仅追加 6 条垂钓条目）
  - `tests/fishing-system.test.mjs`（新增）
  - `docs/plans/2027-01-02-gameplay-features/evidence/f1b-fishing.md`（本文件）
- 约束遵守：无 git 提交/推送；无新增第三方依赖（只用已有 three / seedrandom）；未修改 Player / View / Inputs / InteractivePoints / Game.js / WaterSurface / index.html 等既有文件。

## 1. 钓点坐标与依据

### 1.1 推导方法

游戏地形数据来自 `static/terrain/terrain.png`（运行时即 `resources.terrainTexture`，由 `Game.js:147` 加载，`flipY=false`）。贴图坐标与世界的换算取自 `Terrain.js` 的 `worldPositionToUvNode`：

```
u = x / 192 + 0.5
v = z / 192 + 0.5      // Terrain.js:88-91，position.xz → texture(u,v)
```

因此可用 `x=(u-0.5)*192`、`z=(v-0.5)*192` 反解像素到世界坐标。贴通道含义经代码核对：`r` 为硬化地面/路面（`Floor.js:55` 用作 slabs），`g` 为草，`b` 为水深/水掩码（`Terrain.js:111` 用 `1-b` 取海陆渐变、`WaterSurface.js:228-231` 用 `b>shoreEdge` 画岸线）。所以 **b 高 = 水**。

方向符号经过交叉验证：把 `static/areas/areas.glb` 的 `refZoneBounding` 节点世界坐标解算出来（自写 GLB JSON chunk 解析 + TRS 复合），得到 landing(45.6,36.4,r17.2)、social(30.3,-25.8,r15.8)、circuit(-17.7,7.1,r19.5)、achievements(70.8,9.6,r10.1) 等；这些位置在贴图上都落在“公路/广场”纹理上，且 `SocialArea.js:241` 硬编码的镜头焦点 (25,-19.2) 落在 social 包围半径内（≈8 < 15.8）。据此确认 `x→u、z→v` 同向、无镜像。

### 1.2 两个钓点（均为「陆地站位 + 邻近水面 + 临近公路」）

| id | 名称 | 站位 (x,z) | 站位纹理值 (r,g,b) | 抛竿目标 (x,z) | 目标 b | 最近公路 | 站位→目标 |
|---|---|---|---|---|---|---|---|
| north-lake | 北林湖畔 | (45, 8) | (4,247,11) 草地 | (50.5, 8) | 200（水） | ≈2.8 m | 5.5 m |
| south-lake | 南湾湖岸 | (59, 49.5) | (0,120,17) 土路 | (65, 49.5) | 195（水） | ≈2.2 m | 6.0 m |

选点判据（脚本对全图做了打分：离水 ≤5m、离路 ≤5m、近岸水域面积尽量大、排除与外海相连的岸边）：

- north-lake 位于一座内陆湖的西岸，湖体在 `z≈-7…51、x≈7…58` 范围内连通（约 450 m²），西侧 3–5 m 内有公路；站位是草地块（g=247），不是水面也不是路面。
- south-lake 位于另一处内陆水体北岸，东侧 2–3 m 即为水面；站位南侧 2 m 内有公路，湖边为土路/草地，可停车。

两点的 `castTarget` 都经像素级核对为水（b≈195–200），避免“抛到岸上”。

> 说明：`resources/textures/terrainWater.exr` 是 Blender 源资产；运行时实际读取的是 `static/terrain/terrain.png`（见 `Game.js:147`），故本次以运行资产为准。

## 2. 状态机

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> CASTING: 按 E（站位半径 7m 内、车速<0.5、玩家 DEFAULT 态）
    CASTING --> WAITING: 松开 E（蓄力时长→落点距离，纯逻辑）
    WAITING --> BITE: elapsed ≥ plan.waitMs
    WAITING --> RESULT: 按 E 收杆（早于 waitMs → fail；假咬钩期同样 fail）
    BITE --> REEL: 按 E（evaluateReel：perfect/success/fail）
    BITE --> RESULT: 超过 windowMs + 900ms 未收杆 → 鱼跑了
    REEL --> RESULT: 结算（写入 catalog / 成就）
    RESULT --> IDLE: 3.2s 超时或按 E
    CASTING --> IDLE: ESC / 车速>1.5 / 离开 14m
    WAITING --> IDLE: ESC / 车速>1.5 / 离开 14m
    BITE --> IDLE: ESC / 车速>1.5 / 离开 14m
```

进入时：`inputs.filters` 快照 → `clear()` → `add('fishing')`；`player.state = STATE_LOCKED`；`view.cinematic.start(eye, target)`。退出时全部还原（含 filters 快照、玩家原状态、`cinematic.end()`）。

相机眼位：`player.position - forward*3.2`、高度 `max(player.y+2.1, 水面+1.8)`，目标为浮漂落点（越肩视角）。`forward = (cos(rotationY), 0, sin(rotationY))`（与 `Player.js:622` 的 `rotationY=atan2(forward.z, forward.x)` 口径一致）。

输入复用：注册动作 `fishingInteract`（keys 与既有 `interact` 相同：E / Enter / 手柄 cross），类别 `['wandering','racing','cinematic','fishing']`。这样 IDLE（filters 空）与垂钓中（filters={fishing}）都能收到按键；`interact` 本身类别不含 fishing，若直接清空 filters 会收不到 E，故用同键新动作而不是新按键。ESC 直接监听 `inputs.keyboard` 的 down。

## 3. F1a 接口调用点（数值全部来自 F1a，无第二套难度曲线）

| 调用点 | 位置 | 用途 |
|---|---|---|
| `createFisherRng(seed)` | 构造器 | 生成确定性随机源（seed = `fishing:${Date.now()}`） |
| `pickSpecies(rng, { depthBias })` | `_releaseCast()` | 抽鱼种；`depthBias = depthBiasForDistance(抛竿距离)`，投远偏 deep |
| `planBite(species, rng)` | `_releaseCast()` | 得 `waitMs/windowMs/perfectMs/fakeBites`，驱动 WAITING→BITE 时序 |
| `isInFakeBite(fakeBites, elapsed)` | `update()` | 假咬钩期间浮漂轻点 + 事件；假咬钩期收杆必 fail |
| `judgeReel → evaluateReel(...)` | `_reel()` | `timingMs = elapsed-(waitMs+windowMs/2)`，判定 perfect/success/fail |
| `sizeForCatch(species, rng)` | `_reel()` | 渔获尺寸（仅成功时调用） |
| `rarityLabel(tier)` | `_showResult()` | 结算文案 |

`depthBiasForDistance` 为线性映射 `(distance-4)/10` 夹到 [-1,1]，唯一参数来源是抛竿距离，未引入额外权重表。

## 4. 成就条目（`sources/data/achievements.js` 追加 6 条）

| group(id) | 标题 | 说明 | total | unique |
|---|---|---|---|---|
| fishingFirst | 初试竿 | 在车边钓起第一条鱼。 | 1 | - |
| fishingPerfect | 精致垂钓者 | 完成 5 次完美收杆。 | 5 | - |
| fishingRainbowTrout | 虹鳟渔夫 | 钓起一条虹鳟。 | 1 | - |
| fishingCatfish | 鲶鱼猎手 | 钓起一条鲶鱼。 | 1 | - |
| fishingGoldenKoi | 金鳞鲤传说 | 钓起一条金鳞鲤。 | 1 | - |
| fishingCollector | 全鱼种收集 | 收集全部 6 种鱼。 | 6 | true（Set，进度存鱼种 id） |

调用方式：普通条目 `achievements.addProgress(name)`；收集条目 `achievements.setProgress('fishingCollector', species.id)`（沿用 `Achievements.js` 的 unique Set 机制）。成就系统缺失或抛错时被 try/catch 吞掉，不影响垂钓。

## 5. 持久化结构

逻辑键 `fishing:catalog`，实际 localStorage 键为 `folio:fishing:catalog`（G1 `Storage` 统一前缀 + 信封 `{ v, data }`）：

```jsonc
// storage.get('fishing:catalog') 返回的 data 部分
{
  "v": 1,
  "counts": { "crucian": 3, "rainbow-trout": 1 },  // 成功渔获按鱼种计数（fail 不计）
  "perfects": 2                                      // perfect 收杆次数
}
```

写入时机：每次成功渔获后（`_persist()`）。读取在构造器 `_restore()`，`normalizeCatalog()` 对缺失/脏数据（负数、非数字、未知字段）做清洗并回退默认，单测覆盖。

## 6. install 后 API / 事件清单（供 V0 接线）

```js
import { install } from './Game/Fishing.js'
game.fishing = install(game)          // 幂等；重复调用返回同一实例
```

| 成员 | 类型 | 说明 |
|---|---|---|
| `game.fishing.state` / `currentState` | string | `IDLE/CASTING/WAITING/BITE/REEL/RESULT` |
| `game.fishing.currentSpot` | object\|null | 当前钓点 |
| `game.fishing.lastResult` | object\|null | 最近一次结算 `{ verdict, reason?, species, sizeCm?, timingMs? }` |
| `game.fishing.catalog` | object | 内存中的渔获档案 |
| `forceStart(spotId?)` | method | debug：强制进入（含 1.5s 中止宽限，避免异地强制立刻被半径判定踢出） |
| `skipWait()` | method | debug：把咬钩时刻提前到当前 +60ms |
| `forceSpecies(id)` | method | debug：指定下一竿鱼种（非法 id 返回 null） |
| `toggleFish()` | method | debug：开关鱼群显示 |
| `exit(reason)` | method | 主动退出到 IDLE |
| `events.on('enter'|'exit'|'stateChange'|'cast'|'fakeBite'|'bite'|'catch')` | Events | `catch` 载荷为结算对象；`fakeBite`/`bite` 无载荷 |

debug 面板 `#debug` → 文件夹 `🎣 Fishing`：按钮「强制进入 / 跳过等待 / 强制当前物种 / 开关鱼群」，只读绑定 `state`、`perfects`。

## 7. E2E 可观测字段（V1 用）

- `window.game.fishing.state`、`.currentSpot?.id`、`.catalog.counts`、`.catalog.perfects`、`.lastResult`
- `window.game.player.state`（进入应为 2=STATE_LOCKED，退出恢复 1）、`window.game.inputs.filters`（垂钓中应恰为 `{'fishing'}`）
- `window.game.view.cinematic.active`（进入 true / 退出 false）
- `window.game.fishing.session.plan`（WAITING/BITE 期间的 waitMs/windowMs/fakeBites）
- 视觉：自建 DOM `.fishing-prompt`、蓄力条容器、结算卡片；3D 场景中的浮漂球 / `THREE.Line` / 涟漪环 / `InstancedMesh` 鱼群

## 8. 测试

`node --test tests/fishing-system.test.mjs`：**20 passed / 0 failed**。覆盖：

- 蓄力→距离映射（单调、边界、越界夹取）、depthBias 单调与夹取、落点方向一致且受 `maxCast` 收敛
- 假咬钩区间（边界包含）、提前收杆必 fail（含假咬钩时段）、窗口中心 perfect、两条边界包含且左右对称、对 6 种鱼逐一复核 `evaluateReel` 一致
- 渔获档案：计数/perfects/唯一鱼种/总量、不可变更新、fail 不计数、脏数据清洗
- 钓点选择（最近、半径外 null）、`canStartFishing` 三条件
- 状态机集成（伪游戏对象，无 DOM）：完整流程到 perfect 并持久化、假咬钩/提前收杆失败、ESC/超速退出、debug API、install 幂等
- 成就数据：6 条存在且 `fishingCollector` 为 unique:true、total=6
- F1a 契约仍可消费

全量 `npm test`：**220 passed / 0 failed**（基线 200 + 本任务 20，无回归）。`npm run build` 通过。

## 9. 已知限制

- 鱼群为程序化低多边形（圆锥身体 + 盒尾鳍），40 条 `InstancedMesh`，颜色/尺寸按物种轮换；摆尾用逐帧矩阵旋转近似，没有骨骼/compute shader。
- 鱼群与浮漂均为简化几何，未做与 `WaterSurface` 半透排序的精细调优（R2 风险）；渲染顺序未显式设置，极端角度下可能穿插。
- 涟漪为自建环形网格池（4 个），不是 `WaterSurface` 的 ripplesRatio——因为 ripplesRatio 每 tick 会被天气绑定覆写，临时改它再恢复会有并发覆盖问题；故改为本地小范围视觉，零并发风险。
- 浮漂落点不做真实抛物线物理，蓄力只决定水平距离，入水即定格。
- 相机眼位用固定后上方偏移，未做遮挡处理。
- 钓点只有 2 个，且坐标来自贴图反解 + 区域点位交叉验证；如后续地图改动需重新核对。
- 时间口径使用 `ticker.elapsedScaled*1000`，会随全局 `Time.scale` 变速；若要“甩杆不因子弹时间变慢”，需改用真实时长（当前与游戏其他计时一致）。
- 垂钓期间每 tick 会把 filters 强制收敛为 `{'fishing'}`；若与其他同样改写 filters 的功能（如儿童模式）同时激活，以后写入者为准，需在 V0 编排时定序。
