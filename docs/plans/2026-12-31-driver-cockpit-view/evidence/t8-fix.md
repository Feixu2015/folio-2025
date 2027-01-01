# T8 BVC 问题根因修复：驾驶员座舱 / 第三人称追尾双视角

- 日期：2026-12-31
- 仓库：`/mnt/data/catpaw/home/workspace/brunosimon--folio-2025`
- 范围：按 `evidence/t7-bvc.md`（PASS WITH ISSUES，6 项）逐条修根本问题
- 红线：未改任何 gameplay 数值；未新增第三方依赖；未执行 git commit/push；仅改动 `sources/` 下 4 个文件
- 结论：**6 项全部修复**；`npm test` 30/30 通过；`npm run build` 通过（✓ built in 2.05s）；无头自检 0 console error / pageerror

---

## 1. 根因链路图

### 1.1 BVC-01 座舱视野未生效（P1）

```mermaid
flowchart TD
    A["玩家按 V / 触屏 Camera"] --> B["View.setMode(MODE_DRIVER)"]
    B --> C["updateDriverCamera()<br/>driverCamera: fov=75 near=0.05"]
    C --> D["只复制 position / quaternion<br/>投影参数从未应用"]
    D --> E["view.camera 始终 fov=25 near=0.1"]
    E --> F["Rendering: pass(scene, view.camera)<br/>Rendering.js:78"]
    F --> G["玩家实际看到 25° 窄视野"]

    B --> H["applyCameraProjection()（本次新增）"]
    H --> I{"过渡中?"}
    I -- 是 --> J["fromFov/fromNear 向目标值插值"]
    I -- 否 --> K["写入精确目标值<br/>updateProjectionMatrix()"]
    J --> L["view.camera.fov / near 每帧生效"]
    K --> L
    L --> M["座舱 75° / 0.05；追尾 25° / 0.1"]

    classDef problem fill:#ffd6d6,stroke:#c00;
    class D,E,F,G problem;
```

### 1.2 BVC-02 手柄组合键导致重生 / 互动（P1）

```mermaid
flowchart TD
    A["手柄同按 Select + Cross ≥0.2s"] --> B["Player.respawn ← Gamepad.select<br/>Player.js:227"]
    A --> C["Player.interact ← Gamepad.cross<br/>Player.js:237"]
    A --> D["View.updateGamepadCombo → toggleMode"]
    B --> E["按键瞬间 respawn()<br/>车辆被传送回出生点"]
    C --> F["按键瞬间 interact()<br/>互动动作误触发"]
    D --> G["视角切换（唯一期望结果）"]

    H["新方案：长按 L3 ≥0.4s"] --> I["L3 全仓唯一绑定 = honk<br/>副作用仅鸣笛一次"]
    I --> J["累计满 0.4s → toggleMode() 一次"]
    J --> K["select / cross 不再参与切视角<br/>重生与互动不再被误触"]

    classDef problem fill:#ffd6d6,stroke:#c00;
    class B,C,E,F problem;
```

`Gamepad.l3` 全仓绑定核实（实施前）：

```bash
grep -rn "Gamepad\.l3" sources --include=*.js
# sources/Game/Player.js:238  { name: 'honk', ... keys: [ 'Keyboard.KeyH', 'Gamepad.l3' ] }
# （其余命中均在 sources/Game/Inputs/Gamepad.js 的按键映射表内，非动作绑定）
```

结论：L3 仅有“鸣笛”一个副作用绑定，满足更换条件；未发现其他严重副作用，故按任务指定方案实施。

---

## 2. BVC-02 时序图（修复前 / 修复后）

```mermaid
sequenceDiagram
    participant P as 玩家（手柄）
    participant GP as Gamepad / Inputs
    participant PL as Player
    participant V as View

    rect rgb(255, 214, 214)
        note over P,V: 修复前：Select + Cross 同按 ≥0.2s
        P->>GP: 按下 Select
        GP->>PL: actionStart(respawn)
        PL->>PL: respawn() 车辆回到出生点
        P->>GP: 按下 Cross
        GP->>PL: actionStart(interact)
        PL->>PL: interact() 互动误触发
        P->>GP: 双键持续 ≥0.2s
        GP->>V: buttons.select && buttons.cross
        V->>V: updateGamepadCombo → toggleMode()
        note right of V: 每次切视角都丢一次位置
    end

    rect rgb(214, 255, 214)
        note over P,V: 修复后：长按 L3 ≥0.4s
        P->>GP: 按下 L3
        GP->>PL: actionStart(honk)
        PL->>PL: honk()（唯一副作用，短按仍鸣笛）
        P->>GP: 持续按住（不松手）
        GP->>V: buttons.l3.pressed = true
        V->>V: updateGamepadL3 累计 delta
        V->>V: 满 0.4s 且未触发过 → toggleMode() 一次
        P->>GP: 松开 L3
        GP->>V: buttons.l3.pressed = false
        V->>V: 计时器 / 触发标记复位
        note right of V: select / cross 不再参与，重生 / 互动不受影响
    end
```

---

## 3. 逐项修复对照表

| # | 根因 | 修法 | 落点（文件:行号） | 验证方式与结果 |
|---|---|---|---|---|
| BVC-01 | 渲染层固定用 `view.camera`，而它始终是 25°/0.1；带 75°/0.05 的 `driverCamera` 只被复制 position/quaternion，投影参数从未应用 | 在最终相机写入处新增 `applyCameraProjection()`：按模式写入 fov/near 并 `updateProjectionMatrix()`；DEFAULT/FREE = 25/0.1，DRIVER = 75/0.05；过渡期间从 `transition.fromFov/fromNear` 插值，结束/空闲时写精确目标值 | `sources/Game/View.js:34-38`（常量）、`:194-200`（`cameraProjection`）、`:206-221`（`applyCameraProjection`）、`:189`（过渡起点快照）、`:1085`（每帧调用）；`setCameras` `:566`、`:575-577` | 无头实测 `view.camera.projectionMatrix.elements[5]`：追尾 `4.510708503662058`（=1/tan12.5°），座舱 `1.3032253728412058`（=1/tan37.5°）；结束帧 fov/near 精确等于 75/0.05 与 25/0.1 |
| BVC-02 | `select`/`cross` 分别绑定 respawn / interact，同按瞬间原动作即触发 | 手柄切视角改为**长按 L3 ≥0.4s**（`updateGamepadL3`），L3 唯一既有副作用为鸣笛；同步更新控制表与提示文案 | `sources/Game/View.js:38`（阈值）、`:680-696`（`updateGamepadL3`）、`:922`（每帧调用）；`sources/index.html:507`（`Select + Cross` → `L3 (hold)`） | 直接调用 + 桩按钮状态：按 0.2s 不切换；累计到 0.4s 切换到 DRIVER；继续按住不重复触发；松开复位；旧 `updateGamepadCombo` 已不存在；`honk` 仍绑 `Gamepad.l3`、respawn 绑 select、interact 绑 cross（`:133-152` metrics）。真实手柄端到端见残留风险 |
| BVC-03 | 首次座舱提示写死 “Press V”，触屏/手柄玩家没有 V 键 | 新增 `viewTogglePhrase()`，按 `inputs.mode` 给文案：触屏 “Tap the Camera button”、手柄 “Hold L3”、其余 “Press V”；`showDriverHint()` 复用该短语 | `sources/Game/View.js:230-239`（短语）、`:241-255`（提示） | 三模式 DOM 实测：`Cockpit view / Tap the Camera button to go back…`、`… Hold L3 to go back…`、`… Press V to go back…`（metrics `hint_touch`/`hint_gamepad`/`hint_keyboard`） |
| BVC-04 | 通知容器 `.notifications` 固定在 `top:20px` 居中，正好压住菜单导航条（y≈16–60）；且菜单淡入期 `opacity<1` 形成层叠上下文，导航 z-index 无法越过通知 | 把通知容器下移到导航条之下（`top:70px`），使其不再覆盖/拦截导航图标；不改层叠顺序、不动其他 UI | `sources/style/notifications.styl:8-13`（原 `top 20px` → `top 70px`） | Playwright **真实鼠标点击**（`page.mouse.click` 于图标中心，非 DOM 点击）：`elementFromPoint` 返回 `DIV.button-inner`（data-name=controls）；点击后 `game.menu.current.name === 'controls'`、`.controls-content.is-visible === true`；截图 `t8-bvc04-hint-over-menu.png`、`t8-bvc04-after-click-controls.png` |
| BVC-05 | 功能无主动引导，只有玩家先按 V 才看得到提示 | 新增 `updateWanderingGuide()`：首次进入可驾驶状态（filters 含 `wandering`/`racing`，与触屏按钮同一门禁）时插入一次性提示（去重 id `viewToggleGuide`），文案同样按平台生成 | `sources/Game/View.js:261-279`（方法）、`:924`（每帧调用）；`guideShown` 状态 `:56` | 无头首入 wandering：`guideShown=true`，DOM 文案 `Camera view / Press V to switch between the chase and cockpit cameras`；intro（filters=intro）与菜单（filters=menu）期间不触发 |
| BVC-06 | 触屏 `.viewToggle` 仅继承细描边白字，与明亮场景对比度低 | 新增 `.list button.viewToggle` 样式：半透明深色底 + 白色 1px 描边 + 8px 圆角 + 40px 字号（沿用 `.button` 设计语言，小屏 30px） | `sources/style/interactiveButtons.styl:69-86` | 计算样式实测：`background radial-gradient(rgba(37,31,43,.94), rgba(29,23,33,.94))`、`border 1px solid rgba(255,255,255,.8)`、`border-radius 8px`、`font-size 40px`、rect 129×80；截图 `t8-bvc06-touch-button.png` 中一眼可见，底部触屏布局未破坏 |

---

## 4. `npm test` 与 `npm run build`

```
$ npm test
ℹ tests 30
ℹ pass 30
ℹ fail 0
ℹ duration_ms 134.385734

$ npm run build
✓ built in 2.05s
（仅有既有的 chunk > 500kB 与 vm-browserify eval 提示，非本次引入，无 error）
```

---

## 5. 无头自检数据

环境：Playwright 1.59 + `/usr/bin/chromium-browser`（headless，SwiftShader WebGL2），视口 1280×720，`#skip`，dev server `VITE_GAME_PUBLIC=1`。原始数据：`evidence/t8-metrics.json`。

### 5.1 BVC-01 FOV / 投影矩阵

| 状态 | mode | camera.fov | camera.near | projectionMatrix.elements[5] | 期望 |
|---|---|---|---|---|---|
| 追尾（默认） | 1 | 25 | 0.1 | 4.510708503662058 | 1/tan(12.5°)=4.5107 ✓ |
| 座舱 | 3 | 75 | 0.05 | 1.3032253728412058 | 1/tan(37.5°)=1.3032 ✓ |
| 过渡末帧（t≈0.9698） | 3 | 74.99450122 | 0.0500054988 | 1.3033548659 | 单调逼近 |
| 切回末帧（t≈0.9998） | 1 | 25.0000000012 | 0.0999999999988 | 4.5107085034 | 收敛 |
| 结束态（精确） | 3 / 1 | 75 / 25 | 0.05 / 0.1 | 1.3032253728 / 4.5107085037 | 精确命中 ✓ |

`driverCamera` 自身参数保持不变：fov 75 / near 0.05（未被污染）。

### 5.2 BVC-04 点击穿透（真实鼠标）

| 项 | 值 |
|---|---|
| Controls 图标中心坐标 | (781, 38) |
| `document.elementFromPoint` | `DIV.button-inner`（`data-name=controls`） |
| 真实点击后菜单页 | `game.menu.current.name === 'controls'` |
| `.controls-content.is-visible` | `true` |

### 5.3 BVC-06 触屏按钮可见性

计算样式：`display flex`、`font-size 40px`、`background radial-gradient(at 0% 0%, rgba(37,31,43,0.94), rgba(29,23,33,0.94))`、`border 1px solid rgba(255,255,255,0.8)`、`border-radius 8px`、`color rgb(255,255,255)`、rect `129×80`。

### 5.4 BVC-02 手柄 L3 逻辑（桩状态直调）

| 步骤 | 结果 |
|---|---|
| 按住 0.2s | mode 不变（未切换）✓ |
| 再累计到 ≥0.4s | mode 1 → 3（切换一次）✓ |
| 继续按住 1.0s | mode 仍为 3（不重复触发）✓ |
| 松开后 | `l3Time=0`、`l3Fired=false` ✓ |
| 旧组合键实现 | `typeof view.updateGamepadCombo === 'undefined'` ✓ |
| 绑定核对 | `honk` 含 `Gamepad.l3`；`respawn` 含 `Gamepad.select`；`interact` 含 `Gamepad.cross` ✓ |

### 5.5 截图清单（均在本目录）

| 文件 | 内容 |
|---|---|
| `t8-bvc01-cockpit.png` | 座舱第一人称（75° 视野） |
| `t8-bvc03-hint-touch.png` | 触屏模式提示文案（Tap the Camera button） |
| `t8-bvc03-hint-gamepad.png` | 手柄模式提示文案（Hold L3） |
| `t8-bvc04-hint-over-menu.png` | 提示框下移后与菜单导航条的相对位置 |
| `t8-bvc04-after-click-controls.png` | 真实点击 Controls 图标后进入 Controls 页 |
| `t8-bvc06-touch-button.png` | 触屏 Camera 按钮新样式 |

console error / pageerror：`[]`。

---

## 6. 残留风险与建议

1. **BVC-02 未做真实硬件端到端**：沙箱无物理手柄，L3 逻辑以“桩按钮状态 + 直接调用”验证（0.4s 阈值、单次触发、松开复位均正确），并用全仓 grep 证明 L3 仅有鸣笛副作用。建议在真机手柄上复测一次“长按 L3 切视角、短按仍鸣笛”。副作用仍存在一次鸣笛（任务已确认可接受）。
2. **BVC-04 位置按横屏调校**：`top:70px` 在 1280×720 与竖屏几何推算下均落在导航条（y≈16–60）之下；极端分辨率/全面屏小缺口机型建议真机再看一眼。菜单淡入瞬间（opacity<1）曾有层叠上下文问题，但通知已不与其重叠，点击不受影响。
3. **提示排队**：首次 wandering 引导（5s）与首次座舱提示（4s）若与其它通知（如 Server connected / Now playing）同时出现会按队列依次显示；均为一次性且互不冲突。引导仅按会话内存去重，刷新页面会再出现一次；如需跨会话不再提示，可后续接入持久化（本次未做，避免扩大改动）。
4. **FOV 过渡为可选观感**：过渡期对 fov/near 做了与位置一致的 easeInOut 插值，结束值精确；若实机觉得视野变化突兀，可直接改为仅结束态切换，不影响功能。
5. **未改 gameplay 数值**：`PhysicsVehicle` / `Player` / `World` 等均未触碰；仅 `View.js`、`index.html`、`notifications.styl`、`interactiveButtons.styl` 四处源码改动。
