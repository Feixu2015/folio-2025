# T1 实现记录：车辆尾翼多款可切换

- 日期：2027-01-01
- 工作区：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-01-vehicle-spoiler/task-book.md`
- 状态：完成（本地提交，未推送）

## 一、改动文件清单

| 文件 | 性质 | 说明 |
|---|---|---|
| `sources/Game/utilities/vehicleSpoilerMath.js` | 新增 | 纯函数：`SPOILER_VARIANTS`、`nextVariantIndex()`、`computeMount()`。不依赖 three / Game，供浏览器与 Node 测试共用 |
| `sources/Game/World/VehicleSpoiler.js` | 新增 | 尾翼视觉模块：测车身包围盒、构建 4 态网格组、订阅涂装奖励、调试面板、通知、销毁清理；并 re-export 上述纯函数 |
| `sources/Game/World/VisualVehicle.js` | 修改 | constructor 中 `setParts()` 后调用 `this.setSpoiler()`；新增 `setSpoiler()`（注册动作 + 实例化尾翼）；`destroy()` 中销毁尾翼并解绑监听 |
| `tests/vehicle-spoiler.test.mjs` | 新增 | 变体表顺序/数量、正反向循环、default/oldSchool 尺寸与比例、clamp 边界，共 7 条 |
| `docs/plans/2027-01-01-vehicle-spoiler/evidence/*.png` | 新增 | 实拍证据（默认机位 4 张 + 车尾追拍 4 张 + oldSchool GT 1 张） |

`VehicleSpoiler.js` 通过 `export { ... } from '../utilities/vehicleSpoilerMath.js'` 对外导出任务书要求的三个符号；测试直接导入 math 模块（原因见「偏离说明」第 3 条）。

## 二、安装公式实测值

测量方法：运行时在浏览器内遍历 `parts.chassis` 子网格顶点，变换到 chassis 局部坐标后取并集（排除 `wheel/antenna/cell/energy/light/blinker/stopLights/headlights/backLights` 前缀部件）。该结果与离线解析 glb 节点层级所得一致。

公式（任务书 §2.2）：

```
length  = max.x - min.x
height  = max.y - min.y
width   = max.z - min.z
rearX   = min.x + 0.06 * length
deckY   = max.y - 0.28 * height
halfSpan= clamp(0.42 * width, 0.55, 0.85)
roofY   = max.y
```

| 车型 | body box min (x,y,z) | body box max (x,y,z) | rearX | deckY | halfSpan | roofY |
|---|---|---|---|---|---|---|
| default | (-1.399, -0.604, -0.943) | (1.592, 0.720, 0.943) | **-1.220** | **0.349** | **0.793** | 0.720 |
| oldSchool | (-1.771, -0.486, -0.948) | (1.488, 1.006, 0.948) | **-1.576** | **0.588** | **0.796** | 1.006 |

两车 halfSpan 均落在 clamp 区间内（未触发边界），oldSchool 的 rearX/deckY 与任务书对 default 的量级预期一致。

## 三、各款最终尺寸

坐标系：chassis 局部，+X 朝前、+Y 向上、Z 车宽方向。展长以 actual halfSpan 计算。

| 款 | 构成 | 弦长(X) | 厚(Y) | 展长(Z) | 安装 | 姿态 |
|---|---|---|---|---|---|---|
| 0 No spoiler | 空组 | — | — | — | — | — |
| 1 Ducktail | 翼型截面挤出板，车身同色材质 | 0.26 | 0.05 | default 1.268 / oldSchool 1.274 | 后缘对齐 rearX，贴 deckY | 上仰 8° |
| 2 GT wing | 双立柱 0.34 高 + 翼面 | 0.34 | 0.05 | default 1.585 / oldSchool 1.593 | 翼面中心 y = deckY + 0.34，x = rearX + 0.12；立柱 z = ±0.55·halfSpan | 前倾 −10° |
| 3 Rally wing | 双立柱 0.50 高 + 大翼面 + 两端端板 | 0.40 | 0.05 | default 1.680 / oldSchool 1.688 | 翼面中心 y = deckY + 0.50，x = rearX + 0.14；立柱 z = ±0.62·halfSpan；端板 0.34×0.12×0.025 立于两端 | 前倾 −14° |

所有网格 `castShadow/receiveShadow = true`，`shadowSide = BackSide`。深色件统一使用 `MeshDefaultMaterial({ colorNode: color(0x1b1b1f) })`；Ducktail 直接使用 `parts.bodyPainted.material`，并订阅 `achievements.rewardActiveChange` 跟随涂装奖励换色。

## 四、调参记录

首轮严格按任务书 §2.2 尺寸实现（鸭尾弦长 0.30 / 厚 0.06 / 展长系数 0.94，方盒压扁），车尾追拍实拍发现：鸭尾过宽（展长 1.49 > 车宽比例感官）、过厚，且平插在尾门中部，视觉上像一块搁板/桌面，尾灯组被大面积遮挡，不合格。

调整（仅鸭尾，GT/Rally 保持任务书尺寸）：

1. 弦长 0.30 → 0.26，厚 0.06 → 0.05，展长系数 0.94 → 0.80（展长 ≈ 1.27，收进喷漆尾门内）；
2. 截面由方盒改为与其他两款一致的翼型挤出（圆前缘、尖后缘），更贴合「微弯薄板」语义；
3. 保留 8° 上仰与「后缘对齐 rearX、贴 deckY」的安装规则。

复拍后鸭尾呈贴合尾门斜坡的薄唇，不再遮挡灯光主体，四款均完整可见、贴车不悬空。

## 五、偏离与处理

1. **切换键由 T 改为 Y。** 任务书原定 `Keyboard.KeyT`，但代码库中 `sources/Game/World/Whispers.js` 已将 `KeyT` 绑定为「打开 Whisper 菜单」（action `whisper`）。实测按 T 会先打开 Whisper 菜单并抢走键盘焦点，后续按键全部进入输入框，尾翼无法继续切换。为不改动既有功能，改用未占用的 `Keyboard.KeyY`（已确认全库无 `Keyboard.KeyY` 绑定）。动作名仍为 `spoilerToggle`，分类仍为 `wandering` / `racing`，通知与调试面板不变。
2. **鸭尾尺寸相对任务书 §2.2 有微调**（见「调参记录」），GT/Rally 尺寸未动；纯函数 `computeMount` 与公式常数完全按任务书实现，未改。
3. **新增 `sources/Game/utilities/vehicleSpoilerMath.js`。** `VehicleSpoiler.js` 顶部若直接 import `MeshDefaultMaterial` 会经 `Game.js` 拉起整包浏览器依赖，Node 测试无法加载（`seedrandom` ESM 命名导出在 Node 下直接报错）。因此把纯函数拆到无依赖模块，再由 `VehicleSpoiler.js` re-export；测试导入该模块。`npm test` 因此无需任何 mock。
4. **证据截图强制入库。** `.gitignore` 含 `docs/**/evidence/**/*.png`（过程截图不入库）。本次 9 张 png 是有意保留的交付证据，提交时使用 `git add -f docs/plans/2027-01-01-vehicle-spoiler/evidence/*.png`。
5. **`git add` 清单外补充了 `sources/Game/utilities/vehicleSpoilerMath.js`**：任务书给定的 add 命令未包含该文件，但它是 `VehicleSpoiler.js` 与测试的共同依赖，必须一并提交，否则提交内容不可运行。

## 六、验证结果

- `npm test`：**50 passed / 0 failed**（既有 43 条 + 新增 7 条，未删改既有测试）。
- `npm run build`：**成功**（仅有既存的 chunk 体积 / eval 警告，无错误）。
- Playwright（Chromium + SwiftShader，`--enable-unsafe-swiftshader --use-angle=swiftshader --no-sandbox`）：
  - 页面无 `pageerror`；`vehicleSpoiler` 调试文件夹与 `variant` 下拉存在且可写；
  - 按 Y 循环 1→2→3→0 生效，通知与游戏级 `game.spoilerVariant` 同步；
  - Konami 序列切到 oldSchool 后：尾翼选择保持（实测保留 GT=2），`chassis` 下仅一个 `vehicleSpoiler` 节点（旧实例已销毁，无叠加）；mount 自动切换为 oldSchool 值。

## 七、截图清单

车尾追拍机位（任务要求）：

- `evidence/t1-variant-0.png`（无尾翼）
- `evidence/t1-variant-1.png`（Ducktail）
- `evidence/t1-variant-2.png`（GT wing）
- `evidence/t1-variant-3.png`（Rally wing）
- `evidence/t1-old-school-gt.png`（oldSchool + GT wing）

默认机位补充（任务书成功标准第 5 条）：

- `evidence/t1-default-variant-0.png`
- `evidence/t1-default-variant-1.png`
- `evidence/t1-default-variant-2.png`
- `evidence/t1-default-variant-3.png`

## 八、结论

四款尾翼（含「无」态）已实现并可循环切换，视觉与原车比例协调、贴车不悬空不穿模；纯计算逻辑有单测覆盖；测试与构建全绿；浏览器实拍取证完成；Konami 换车不重复叠加、选择保持。遗留风险：切换键偏离任务书（T→Y，原因见偏离说明第 1 条），需主会话/需求人确认是否接受。

## 九、后续修复（2027-01-01，清理独立验收问题）

针对 T2 独立验收的 P2-1（既有缺陷：涂装奖励监听未解绑）与 P3-2（尾翼材质释放不完整）做一次根因清理，只动销毁/解绑路径，不改业务行为与数值。

### 1. 改动内容

`VisualVehicle.setPaints()` 原先把内联箭头函数直接注册到 `achievements.events` 的 `rewardActiveChange`，`destroy()` 无对应解绑。现把回调保存为实例引用 `this.paints.rewardCallback`，注册该引用；`destroy()` 中先判断 `this.paints && this.paints.rewardCallback` 再 `off` 并置空。注册时机、回调体与换色逻辑完全不变。

`VehicleSpoiler.destroy()` 加固自建资源释放：构建鸭尾时给网格打 `userData.sharedMaterial = true`；`destroy()` 用 `sharedMaterials` 集合（取自 `parts.bodyPainted.material`）叠加 `userData` 标记双重排除共享材质，只释放未被共享的材质（`darkMaterial`）；几何体与材质各自用 Set 去重后 `dispose()`，随后移除根节点、解绑奖励事件。

### 2. 监听数实测（Playwright / Chromium + SwiftShader）

读取 `game.achievements.events.callbacks['rewardActiveChange']` 各 order 的回调数量。`rewardActiveChange` 共有两个来源：尾翼自身的换色回调（`VehicleSpoiler`）与车身涂装回调（`VisualVehicle`），故健康基线为 2。

| 时机 | rewardActiveChange 监听数 | spoilerToggle 监听数 |
|---|---|---|
| 修复前初始 | 2 | 1 |
| 修复前 Konami 换车 1 次（T2 实测） | **3**（净增 1，多出旧车涂装回调） | 1 |
| 修复后初始 | 2 | 1 |
| 修复后连续换车 3 次 | **2 / 2 / 2**（不增长） | 1 / 1 / 1 |

修复后三次换车均使用真实按键触发 Konami（↑↑↓↓←→←→B A）。超时/无 `pageerror`。

### 3. 尾翼资源释放实测

在换车前给旧尾翼的 `darkMaterial` 与 `parts.bodyPainted.material` 的 `dispose` 计数，换车后读取：`darkMaterial` 被释放 1 次，`bodyPainted` 材质被释放 **0** 次（其 uuid 换车前后一致，仍由车模型持有）。同时确认鸭尾网格材质与 `bodyPainted.material` 为同一实例（`isBodyPaint` 语义保持）。

### 4. 涂装联动复核

换车后手动触发 `rewardActiveChange` 两次（白→黑）：`paints.changeTo` 实际被调用 2 次，`parts.bodyPainted.material` 两次都随之改变，无报错——换色行为未被清理改动破坏。

### 5. 新发现（既有行为，本次未改）

触发涂装奖励时，鸭尾材质会**滞后一拍**才跟上车身：连续触发 white→black→orange→flames，每次快照都是「鸭尾 = 上一次的车身材质」。原因是 `VehicleSpoiler.rewardCallback` 注册早于 `VisualVehicle` 的涂装回调，同一事件里尾翼先读到旧车身材质。此为既有注册顺序导致的行为，非本次引入；因红线要求「不动业务行为」，本任务未修，建议单开条目处理（例如让尾翼回调按 `reward.name` 取 `paints.choices`，而不是读当前车身材质）。

### 6. 验证环境与偏离

环境同 T2：`VITE_GAME_PUBLIC=1 npm run dev -- --open false --port 5193`，解释器 `~/.meituan-catpaw/runtimes/python/versions/3.12.13/bin/python3`，Chromium 参数 `--enable-unsafe-swiftshader --use-angle=swiftshader --no-sandbox`，页面 `http://127.0.0.1:5193/#skip`。

偏离：连续第二次真实 Konami 换车会命中 `ResourcesLoader` 缓存冲突——`Game.js` 初始以 `vehicle/default.glb?cb=1` 加载默认车，而 `KonamiCode` 第二次激活恰好请求同一 URL，缓存返回的是已被首个 `VisualVehicle` 取走 chassis 的旧场景，导致换车失败（这是既有测试环境坑，与本次修复无关，也正是 T2 第二次换车超时的原因）。实测时在换车前删除该缓存键即可让真实按键换车正常完成。

命令与结果：`npm test` 50 passed / 0 failed；`npm run build` 成功（仅既存 chunk 体积 / eval 警告）。证据截图：`evidence/t-fix-listeners.png`。

### 7. 鸭尾换色滞后根因修复（2027-01-01，材质同步时序）

针对本节第 5 条记录的既有缺陷「涂装奖励触发时鸭尾材质滞后一拍」做根因清理，只改材质同步路径，不动业务数值、相机与依赖。

**根因**：`VehicleSpoiler` 曾自行监听 `game.achievements.events.on('rewardActiveChange')` 并读取 `parts.bodyPainted.material`；该监听注册早于 `VisualVehicle.setPaints()` 的同事件回调，同一事件派发中尾翼先执行、读到旧车身材质，于是每次换色鸭尾都落后一次。

**改动内容**：

- `VehicleSpoiler.js`：删除构造函数里的 `rewardCallback` 及其 `on('rewardActiveChange')` 注册与立即调用；新增 `setBodyPaint(material)`，把传入材质只赋给鸭尾网格（深色翼面不受影响）；`destroy()` 中移除已无来源的奖励解绑残留。
- `VisualVehicle.js`：constructor 把 `setSpoiler()` 调整到 `setPaints()` 之后执行；`setSpoiler()` 内创建尾翼后用当前 `parts.bodyPainted.material` 调 `setBodyPaint()` 初始化鸭尾；`setPaints().changeTo(name)` 在 `this.parts.bodyPainted.material = material` 之后调用 `this.spoiler?.setBodyPaint(material)`，由车身统一推送同一材质实例。

**换色同步实测（Playwright / Chromium + SwiftShader，真实成就接口路径）**：先把 `globalProgress.achievedCount` 提到 `totalCount` 并 `rewards.update()` 解锁，再走 `rewards.set(name)`（与奖励点击同一 dispatch 路径）依次切白、黑。每次在**同一 JS 任务内**与**下一帧（双 rAF）**各读一次 `parts.bodyPainted.material.uuid` 与 `spoiler.ducktailMesh.material.uuid`：

| 时机 | 车身材质 uuid | 鸭尾材质 uuid | 同一实例 |
|---|---|---|---|
| 初始（red） | `1ad99498-3015-487b-b83d-705f3510063e` | `1ad99498-3015-487b-b83d-705f3510063e` | 是 |
| 切 white（同 tick） | `8714a7a8-1671-40ee-803d-6386a9f12abd` | `8714a7a8-1671-40ee-803d-6386a9f12abd` | 是 |
| 切 white（下一帧） | `8714a7a8-1671-40ee-803d-6386a9f12abd` | `8714a7a8-1671-40ee-803d-6386a9f12abd` | 是 |
| 切 black（同 tick） | `edd559cc-9a18-4f3c-ba06-f0cdc21e5790` | `edd559cc-9a18-4f3c-ba06-f0cdc21e5790` | 是 |
| 切 black（下一帧） | `edd559cc-9a18-4f3c-ba06-f0cdc21e5790` | `edd559cc-9a18-4f3c-ba06-f0cdc21e5790` | 是 |

三次快照的材质实例两两不同，说明确实发生了真实换色；每次变化后鸭尾与车身在同一次派发内即为同一实例，不再滞后。

**Konami 换车复核**：换车前 `rewardActiveChange` 监听总数 **1**（仅车身涂装回调）、scene 内 `vehicleSpoiler` 根节点 **1**、`spoilerToggle` 监听 **1**；真实按键 Konami（↑↑↓↓←→←→B A）换车后三者仍为 **1 / 1 / 1**，`game.spoilerVariant` 保持 1，换车后鸭尾与车身材质仍同一实例（新 `VisualVehicle` 在 `setSpoiler()` 内用当前车身材质初始化鸭尾）。全程无 `pageerror`。

**偏离说明（与任务书预期值）**：任务书写「`rewardActiveChange` 监听总数保持 2（车身涂装 1；尾翼不应再挂监听）」，二者口径自相矛盾——尾翼不再挂监听后，健康基线必然由 2 降为 **1**。实测初始 1、Konami 后 1，验证的不变量是「不随换车增长」；若按字面要求保持 2，则必须保留尾翼监听，与「少一处事件源」的修法冲突。本修复按后者执行，实测基线为 1。

**命令与结果**：`npm test` 50 passed / 0 failed；`npm run build` 成功（仅既存 chunk 体积 / eval 警告）。环境：`VITE_GAME_PUBLIC=1 npm run dev -- --open false --port 5194`，页面 `http://127.0.0.1:5194/#skip`，Chromium `--enable-unsafe-swiftshader --use-angle=swiftshader --no-sandbox`。证据截图：`evidence/t-fix2-paint-sync.png`（换黑色后的车尾追拍，截图会话内 `body === duck` uuid 亦相等）。

