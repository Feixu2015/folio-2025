# V2a BVC 垂钓问题修复记录（D2 / D3 / D13 + 结算时长）

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 上游证据：`docs/plans/2027-01-02-gameplay-features/evidence/v2a-bvc.md`（D2/D3/D13、D4）
- 修改范围：仅 `sources/Game/Fishing.js`、`sources/data/achievements.js`、本文件。未改 F1a（`utilities/fishingMath.js`）数值与字段，未新增依赖，未 git commit/push。

## 1. 修复内容

### D13（P2）钓点发现性：新增场景内「按 E 垂钓」提示

- 现象复核：旧版只有进入垂钓后的 `fishing-prompt`（且初始为空、opacity 0）；IDLE 状态下无任何提示，BVC 实测「prompt 文本为空、Interact 按钮隐藏」。
- 方案选择：**未复用 `InteractivePoints`**。原因：其 `create()` 依赖 `rayCursor` 射线命中球（半径 0.75m）、`audio.register` 音效与 `gsap`，键图标固定为 Enter 贴图（非 E），玩家接近半径 2.5m 即自动 reveal（不判车速/停车），且 3D 标签会随距离/遮挡移出画面——正是 BVC 担心的「位置在水面下/被遮挡」类型问题。改为自建 DOM 提示，稳定处于屏幕空间。
- 实现：`_buildVisuals()` 新增 `#fishing-spot-hint`（class `fishing-prompt fishing-spot-hint`，与既有提示同款样式），`_updateSpotHint()` 每帧判定 `state===IDLE && canStartFishing(...)`（钓点半径 7m + 车速 < 0.5 m/s + 默认玩家状态）。
- 显示文案：`Press E to fish · Northwood Lake` / `Press E to fish · Southbay Shore`。
- 断言锚点：`document.getElementById('fishing-spot-hint')`；`data-state="ready"|"hidden"`；`element.style.opacity` 1/0；文本含 `Press E to fish`。

### D3（P2）假咬钩视觉诱饵

1. **复位（根因修复）**：旧代码在假咬钩结束时只把 `session.fakeDipped=false`，从未调用 `_resetBobberDip()`，浮漂停在水面下（BVC 采样 y≈-0.28→-0.32 保持）。现补上归零逻辑；`_finish()`（收杆/失败/超时）也立即 `_resetBobberDip()` + `_hidePrompt()`（顺带消除 D5 残留提示）；退出时 `_teardownSession()` 隐藏浮漂/钓线/光环。
2. **等待期随波**：浮漂波浪幅度由 ±0.03 提升到双频叠加 ±0.09（`sin(0.004t)*0.07 + sin(0.0095t+1.7)*0.02`）。
3. **假咬钩反馈**：下沉目标 0.55 + 小涟漪（growth 3.2、opacity 0.65、life 1.15，寿命长于 55–95ms 真实窗口，避免一闪而过）；真咬钩下沉 1.0 + 大涟漪（growth 5.5、opacity 0.85、life 1.25），并在咬钩窗口内每 420 缩放 ms 追加水花。新增贴水面**浮漂光环**（`RingGeometry`，`depthTest:false`，随咬钩态增强：常态 opacity 0.32 / 假咬钩 0.52 / 真咬钩 0.72 脉冲），任何机位都可见。
4. **越肩机位**：抛竿后 `_focusCinematicOnBobber()` 每帧把 `view.cinematic.position/target` 对准**实际落点浮漂**（旧版固定看向 `spot.castTarget`，16m 远投时浮漂出画）。相机距离 = `clamp(span*0.55, 3.0, 6.5)`，高度 = `clamp(distance*0.5, 1.6, 2.6)`，浮漂直径由 0.09 放大到 0.14 并加白色顶部高光。实测 cinematic.target 与浮漂落点误差 < 0.05m，截图中浮漂居中且清晰。
5. 未改动 F1a 的时序数值（waitMs/windowMs/perfectMs/fakeBites 生成逻辑）。

### D2（P2）文案英文化

玩家可见文案统一英文（与游戏本体一致），F1a 中文数据不改，展示层映射：

| 位置 | 旧 | 新 |
|---|---|---|
| 蓄力 | 蓄力中… 松开 E 抛竿 | Hold E to charge — release to cast |
| 等待 | 等待咬钩… 出现咬钩立刻按 E | Waiting for a bite… press E as soon as it bites |
| 咬钩 | 咬钩了！按 E 收杆 | Bite! Press E to reel in |
| 失败标题 | 脱钩 | No catch |
| 假咬钩原因 | 假咬钩 | Too soon — that was a fake bite |
| 太早 | 收杆太早 | Reeled in too early |
| 脱钩 | 脱钩 | The hook missed |
| 逃逸 | 鱼跑了 | The fish got away |
| 完美 | 完美收杆！ | Perfect catch! |
| 成功 | 渔获 | Caught! |
| 鱼种名 | 鲫鱼/鲤鱼/虹鳟/鲶鱼/金鳞鲤/湖底之王 | Crucian / Common Carp / Rainbow Trout / Catfish / Golden Koi / Lake King |
| 稀有度 | 常见/少见/稀有 | Common / Uncommon / Rare |
| 钓点名 | 北林湖畔/南湾湖岸 | Northwood Lake / Southbay Shore |

`achievements.js` 6 条垂钓成就同步英文（保持 `[key,title,desc,target,unique?]` 格式）：First Catch、Sharp Angler（5 次完美）、Trout Whisperer、Catfish Hunter、Golden Legend、Full Tackle Box（6 鱼种，unique）。调试面板按钮一并英文化（Force start / Skip wait / Force species / Toggle fish）。

### 结算展示时长与遮挡

- `FISHING_CONFIG.resultMs` 3200 → **5200**（游戏毫秒口径；2× 速下 ≈2.6s 真实，实测 2.45–2.46s）。
- 结算卡从屏幕正中移到下三分之一（`bottom:18%`），给顶部成就通知（top 70px）与画面中心彩带留空间。实测卡矩形 top=606px（>50% 视高 450），与通知矩形零重叠。

## 2. 自检结果

- `npm test`：**224/224 PASS**（基线 224，无回归；新增 `_bobberXZ()` 等纯函数未额外加测试文件，遵守「仅改两文件」约束）。
- Playwright 复验脚本：`/tmp/gameplay-fix/verify_fix.py`（复用 `/tmp/gameplay-bvc/common.py`，dev server `:5211`，Chromium headless + swiftshader）；完整日志 `/tmp/gameplay-fix/verify_fix.log`。
- 断言通过项：
  - D13：北湖/南湖停车 `data-state=ready`、opacity 1；按 W 行驶中 `hidden`、opacity 0；停回后恢复 ready；离开半径 hidden。
  - D3：golden-koi 强制命中的假咬钩窗口内出现下沉（dipTarget>0）与涟漪（≥1 可见）；假咬钩结束后出现 dipTarget=0 回浮；真咬钩 dipTarget=1、持续水花（ripples 最多 3）；cinematic.target == 浮漂落点（x/z 误差 <0.05）。
  - D2：提示/结算/hint/钓点名/6 条成就均无 CJK。
  - 结算：`Perfect catch! | Common Carp · Common | 46.0 cm`，真实展示 2.46s；卡片不压通知。
- 截图：`/tmp/gameplay-bvc/fix_d13_hint_parked.png`（停车提示）、`fix_d3_bite.png`（越肩机位+光环+涟漪）、`fix_d3_after_fake.png`（假咬钩后回浮）。
- 控制台：仅既存 three.js Sprite WGSL `smoothstep(1.0,0.3,…)` 告警（V1/BVC 已记录、与本次无关），无 pageerror、无新增 error。

## 3. 限制

1. headless 软件渲染帧率低，快速视觉（假咬钩涟漪）的观感可能低估真机表现；建议真机 GPU 浏览器复核一次 D3。
2. 光环为忽略深度的辅助视觉，属刻意设计；若验收认为过于「游戏化」，可下调半径/不透明度（单行参数）。
3. 结算时长采用固定 5200 缩放 ms，未做「按 E 提前继续」提示；如需可后续追加。
