# 任务书：给小车加尾翼（多款可切换）

- 日期：2027-01-01
- 工作区：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 需求人原话：「为这个吉普车设计并增加尾翼，设计多个。不用问我，完成后通知我」

## 一、目标与成功标准

给车辆（默认 `default.glb`，含 Konami 切换的 `oldSchool.glb`）加装**多款可选尾翼**，玩家可循环切换，视觉风格与原车一致，且不影响操控与性能。

成功标准：

1. 至少 3 款尾翼 + 1 个「无尾翼」状态，共 4 态可循环。
2. 尾翼作为车身子节点随车运动，翻车/悬挂起伏时跟随自然；两款车型上都不错位、不穿模。
3. 切换有明确反馈（按键 + 屏幕提示）；调试面板可下拉选择。
4. 纯计算逻辑有单元测试；`npm test` 全绿、`npm run build` 通过。
5. 每种尾翼都有浏览器实拍截图证据（默认机位与车尾追拍机位）。

## 二、设计定案（主会话拍板，不再询问）

### 2.1 状态与切换

| 序号 | 名称（通知文案） | 形态 |
|---|---|---|
| 0 | `No spoiler` | 不显示 |
| 1 | `Ducktail`（默认） | 与车尾贴合的小鸭尾，车身同色 |
| 2 | `GT wing` | 双立柱 + 中等高度翼面，深色 |
| 3 | `Rally wing` | 高立柱 + 大翼面 + 端板，深色 |

- 默认停在 1（Ducktail），保留原车观感又不空。
- 切换键：`T`（`spoilerToggle`），分类 `wandering` / `racing`；循环方向递增。
- 切换反馈：`game.notifications.show(...)`，短句风格，如 `Spoiler: GT wing`。
- 调试面板：新增 `vehicleSpoiler` 文件夹，内含 `variant` 下拉（0–3），仅 debug 激活时出现。

### 2.2 挂载与尺寸（底盘局部坐标：+X 朝前，+Y 向上，+J/Z 为车宽方向）

实测量（`default.glb` 车身 `common`，底盘局部）：尾部最远 `x≈-1.40`，尾部甲板上沿 `y≈0.58~0.61`，车宽 `z≈±0.94`；车身上沿 `y≈0.96`。

采用**按车身包围盒比例推导**的安装公式（适配 `oldSchool`）， pure 函数 `computeMount(box)`：

- `rearX = box.min.x + 0.06 * length`（尾端略收）
- `deckY = box.max.y - 0.28 * height`（尾部甲板高度）
- `halfSpan = clamp(0.42 * width, 0.55, 0.85)`
- `roofY = box.max.y`

各款相对安装点：

- Ducktail：弦长 0.30、厚 0.06、展长 = `2*halfSpan*0.94`，后缘对齐 `rearX`，上仰 8°，贴 `deckY`。
- GT wing：立柱高 `0.34`（自 deckY 起），翼面弦长 0.34、厚 0.05、展长 `2*halfSpan`，高度 `deckY+0.34`，前倾 −10°。
- Rally wing：立柱高 `0.50`，弦长 0.40、厚 0.05、展长 `2*halfSpan*1.06`，高度 `deckY+0.50`，前倾 −14°，两端加高 0.10 端板。

### 2.3 材质

- 翼面/立柱/端板：深色（近黑）`MeshDefaultMaterial`，`colorNode: color(#1b1b1f)`，与原车深色部件协调。
- Ducktail：直接用 `parts.bodyPainted.material`，并订阅 `achievements.rewardActiveChange` 同步换色。
- 所有网格 `castShadow/receiveShadow = true`。

## 三、子任务清单

| ID | 子任务 | 产出 | 依赖 |
|---|---|---|---|
| T1 | 实现尾翼模块 + 接入 VisualVehicle + 单测 | 代码 + `docs/plans/2027-01-01-vehicle-spoiler/evidence/t1-impl.md` + 各款截图 | — |
| T2 | 独立验收 | `evidence/t2-verify.md` + 复拍截图 | T1 |
| T3 | release-note + 提交推送 | `docs/releases/release-note-2027-01-01-vehicle-spoiler.md` + 远端提交 | T2 |
| T4 | 钉钉通知 | 通知回执 | T3 |

## 四、DAG

```mermaid
graph TD
    A[T1 实现 + 单测 + 截图] --> B[T2 独立验收]
    B --> C[T3 release-note + 推送]
    C --> D[T4 钉钉通知]
```

## 五、约束与红线

- 只加视觉部件：不动 `PhysicsVehicle`、不动操控/速度/悬挂数值，不动默认相机行为。
- 不加第三方依赖。
- `VisualVehicle.destroy()` 必须清理尾翼节点与事件监听，避免 Konami 换模型后重复叠加/泄漏。
- 换模型（Konami）重建 `VisualVehicle` 时尾翼应保持当前选择或重置为默认——取「保持当前选择」，实现上把选择存到 `game` 级（如 `game.session.spoilerVariant`）更稳。
- 不使用用户 Chrome；验证用 Playwright Chromium（SwiftShader 软件渲染）。
