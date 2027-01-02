# F3 装饰状态刷新不恢复 —— 修复证据

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 缺陷来源：V1 独立验收唯一 FAIL（`evidence/v1-integration.md` §4/§9，S3「装饰刷新后未从 storage 恢复」）
- 范围：仅修 `sources/Game/VehicleDecoration.js`；新增回归单测与测试脚手架；未提交、未推送、未新增依赖。

## 1. 结论

采用**方案二（拆出不受 `enabled` 守卫的内部应用函数供恢复路径使用）**，未采用推荐方案一。原因见 §3：方案一虽能恢复状态，但会让每次页面加载额外弹出 3 条装饰通知，属可避免的行为回退。

修复后：真 reload 等价路径（新实例 + 同一 storage 原始数据）下，部件颜色、覆盖件、配件可见性全部恢复；`npm test` 224/224 通过（基线 220 + 新增 4）；`npm run build` 通过。除 `VehicleDecoration.js` 与新增测试文件/本文档外零改动。

## 2. 根因（缺陷版本行号）

文件 `sources/Game/VehicleDecoration.js`：

1. `:73` 构造时 `this.enabled = false`；
2. `:121` `setup()` 内 `buildAccessories()`；
3. `:124` `setup()` 在置 `enabled=true` **之前**调用 `restoreState(storage.get(DECORATION_STORAGE_KEY))`；
4. `:136` 直到恢复之后才 `this.enabled = true`；
5. `restoreState()` 走 `setPartColor()`（`:379` `if(!this.enabled) return false`）与 `toggleAccessory()`（`:586` 同样守卫），恢复被静默丢弃且无日志。

即：初始化顺序把「恢复」放在了「启用」之前，而恢复复用了带启用守卫的公开方法。

## 3. 方案选择（含对照实验）

两个候选都做了实现级验证（同一套单测脚手架，仅改 `VehicleDecoration.js`）：

| 方案 | 恢复结果 | 副作用 | 结论 |
|---|---|---|---|
| 一：`enabled=true` 上移到 `restoreState` 之前 | 成功 | **每次加载弹 3 条通知**：`Front lip on` / `Roof box on` / `Diffuser off` | 弃用 |
| 二：拆内部应用函数 `applyPartColor` / `applyAccessory` 供恢复用 | 成功 | 无通知；公开方法守卫不变 | 采用 |

对照实验输出（方案一下，新实例构造即触发）：

```
AssertionError: Expected values to be strictly deep-equal
+ actual
+ [ [ 'Decoration: Front lip on', '', 3, null, 'decoration-frontLip' ],
+   [ 'Decoration: Roof box on', '', 3, null, 'decoration-roofBox' ],
+   [ 'Decoration: Diffuser off', '', 3, null, 'decoration-diffuser' ] ]
- expected: []
```

方案二与既有约定一致：`World/VehicleSpoiler.js` 从存储恢复变体时同样静默（`setVariant(initial)`，无通知）。

## 4. 修复 diff 摘要

仅 `sources/Game/VehicleDecoration.js`，共 3 处：

```diff
@@ setPartColor @@
     setPartColor(partId, hex)
     {
         if(!this.enabled)
             return false
+
+        return this.applyPartColor(partId, hex)
+    }
+
+    // Guard-free application used by restoreState(), which runs inside setup()
+    // before `enabled` flips to true. User-facing callers keep the enabled guard
+    // above; the two paths must stay behaviourally identical.
+    applyPartColor(partId, hex)
+    {
         const normalized = normalizeHex(hex)
         ...            // 原 setPartColor 其余逻辑逐字保留

@@ toggleAccessory @@
+        const next = this.applyAccessory(id, visible === true)
+
+        this.game.notifications?.show(`Decoration: ${def.label} ${next ? 'on' : 'off'}`, '', 3, null, `decoration-${id}`)
+
+        return next
+    }
+
+    // Guard-free visibility flip used by restoreState(); deliberately silent so
+    // a page reload does not queue one toast per accessory.
+    applyAccessory(id, visible)
+    {
         const group = this.accessoryGroups.get(id)
         ...
         this.state.accessories[id] = next
         this.save()
-        this.game.notifications?.show(...)   // 通知改由公开方法负责
         return next
     }

@@ restoreState @@
-            this.setPartColor(partId, restored.parts[partId])
+            this.applyPartColor(partId, restored.parts[partId])
-            this.toggleAccessory(accessory.id, restored.accessories[accessory.id] === true)
+            this.applyAccessory(accessory.id, restored.accessories[accessory.id] === true)
```

要点：`enabled` 赋值位置不动（`:136`），公开 `setPartColor` / `toggleAccessory` 的守卫与通知语义完全不变；只有恢复路径改走无守卫、无通知的内部函数。

## 5. 恢复路径时序（修复后）

```mermaid
sequenceDiagram
    participant G as Game.setup
    participant D as VehicleDecoration
    participant S as Storage
    G->>D: new VehicleDecoration(game)
    D->>D: setup(): 找 chassis
    D->>D: buildAccessories()（三配件组 visible=false）
    D->>S: get('decoration:parts')
    S-->>D: { v, parts, accessories }
    D->>D: restoreState(raw)
    loop 每个已存部件
        D->>D: applyPartColor(id, hex)（无 enabled 守卫）
        D->>D: 重建覆盖件 / 直接换材质
        D->>S: save()（幂等重写）
    end
    loop ACCESSORY_DEFS
        D->>D: applyAccessory(id, visible)（无守卫、无通知）
    end
    D->>D: setupDebugPanel()
    D->>D: enabled = true
    Note over D: 用户操作仍走 setPartColor / toggleAccessory（带守卫 + 通知）
```

旧路径（缺陷版）差异：恢复阶段 `enabled=false` → 两个公开方法直接 `return false` → `state.parts={}`、配件保持 `visible=false`、覆盖件 0。

## 6. 回归测试与验证输出

### 6.1 新增测试

- `tests/vehicle-decoration-restore.test.mjs`（4 例）
- `tests/helpers/decoration-loader.mjs`、`tests/helpers/decoration-game-stub.mjs`（脚手架）

 Manager 直接 import 不可行的原因：`VehicleDecoration.js → Materials/MeshDefaultMaterial.js → Game.js` 会拉入整个浏览器 bundle，plain node 下 `seedrandom` CJS 命名导入报 `Named export 'alea' not found`（实测）。脚手架用 Node `module.register()` 的 resolve hook，仅把这一条 `../Game.js` 指向桩；`three/webgpu`、`three/tsl`、`materialSideMath.js`、`vehicleDecorationMath.js`、`VehicleDecoration.js` 全为真实生产模块。`register()` 写在测试文件内，`npm test` 无需额外参数。

用例覆盖：

1. **reload 往返**：会话一 `install → setPartColor(hood/rims) → toggleAccessory(roofBox/frontLip)`，写库取原始 payload；会话二用同 payload 新建实例，断言 `parts`、覆盖件（`decoration-hood`）、配件可见性、rim 直接换材质全部恢复，且**恢复期间 0 通知**。
2. **幂等与自洽**：重复 `restoreState` 不叠加覆盖件；存储内容与状态一致。
3. **缺失/损坏存储**：`null / 'not json' / 42 / [] / {}` 均安全回落空装饰，不抛错。
4. **守卫语义**：`destroy()` 后 `setPartColor/toggleAccessory` 仍返回 `false`；`install()` 不会复用已销毁实例。

### 6.2 缺陷复现（修复前，同一测试）

```
✖ a fresh instance restores persisted parts, overlays and accessories (reload path)
  AssertionError: + actual {}  - expected { hood:'#ff0000', rims:'#112233' }
```

### 6.3 修复后

```
$ node --test tests/vehicle-decoration-restore.test.mjs
✔ a fresh instance restores persisted parts, overlays and accessories (reload path)
✔ restore leaves storage self-consistent and is idempotent
✔ missing or corrupt storage restores to an empty decoration without throwing
✔ enabled guard still rejects user actions before setup completes / after destroy
ℹ tests 4  pass 4  fail 0

$ npm test
ℹ tests 224  pass 224  fail 0      # 基线 220 + 新增 4

$ npm run build
✓ built in 2.70s                     # 仅既存 chunk>500kB 与 vm-browserify eval 提示
```

## 7. 行为变化排查

- **`enabled` 语义**：赋值点未动。`setup()` 成功路径仍在末尾置 `true`；chassis 缺失仍提前 `return`（保持 `false`，装饰禁用）；`destroy()` 仍置 `false`；`install()` 仍以 `enabled` 判定复用。公开方法守卫不变。
- **reset / reapply**：`resetPartColor()`、`reapplyPartColors()` 未改动，仍受 `enabled` 守卫。
- **通知**：用户主动改色/开关配件仍弹通知（语义不变）；仅「恢复」不再弹通知（修复目标之一）。手动调用 `restoreState()` 也不再弹通知——属有意的语义收敛，与尾翼静默恢复一致。
- **存储**：恢复时 `save()` 会按清洗后的状态幂等重写，不改变结构（仍为 `{v, parts, accessories}`）；无存储时不写、不抛错。
- **残余边界**：若在 `setup()` 未跑完（chassis 缺失）时外部强行调用 `restoreState()`，内部应用函数不再被 `enabled` 拦截，可能因 `this.chassis` 为空报错；该路径在现有代码中不存在（`setup()` 失败即提前返回，不会调恢复；V1 手动恢复针对已加载实例）。未额外加防御，保持最小改动。

## 8. 文件清单

| 文件 | 变更 |
|---|---|
| `sources/Game/VehicleDecoration.js` | 修改（唯一业务改动，3 处） |
| `tests/vehicle-decoration-restore.test.mjs` | 新增（4 例） |
| `tests/helpers/decoration-loader.mjs` | 新增（resolve hook） |
| `tests/helpers/decoration-game-stub.mjs` | 新增（Game 桩） |
| `docs/plans/2027-01-02-gameplay-features/evidence/f3-decoration-fix.md` | 本文件 |

`git status` 中既有的 8 个 tracked 修改与其余 untracked 功能文件均为本功能（F1–F6）既有改动，本轮未触碰。
