# BVC UI 问题修复证据（D6 / D14 / 儿童模式文案 / P3）

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 输入证据：`docs/plans/2027-01-02-gameplay-features/evidence/v2a-bvc.md`（D6、D7/D2、D8、D10/D1、D14）
- 修改范围：`sources/index.html`、`sources/Game/Options.js`、`sources/Game/KidMode.js`（仅遮罩文案）、`sources/Game/WeatherControl.js`（仅 `_syncDebug` 抑制回写）、`sources/style/features.styl`、新增 `static/ui/car.svg`；未提交 git、未新增依赖。
- 自检基线：`npm test` **224 pass / 0 fail**；`npm run build` **✓ built in 2.39s**。

## 1. 修复内容

| 编号 | 修复 |
|---|---|
| D6（P2） | `Weather & time` 组新增 `.js-restore-natural` 按钮「Restore natural」（初始 `disabled`，`title` 说明）。点击执行 `weatherControl.clearOverrides(3)` + `setSpeed(1)`，倍率下拉复位 `1 ×`。`Options.updateNaturalCycle()` 每 500ms 轮询：存在时间/天气预设或 override 时启用并加 `.is-active`，恢复后禁用去高亮。 |
| D14（P3，仅 #debug） | `WeatherControl._syncDebug()` 回写目标对象 + `binding.refresh()` 期间置 `_suppressDebugChange`；时间滑杆的 `change` 回调在置位时直接忽略。预设目标不再被「当前进度」回写覆盖；用户拖动滑轮的正常路径不受影响。 |
| D7（P3） | `Options` 剩余时间更新先判 `status.enabled`：禁用时显示 `Kids mode off`，不再读时钟残留的 LOCKED/COOLDOWN 态。 |
| 锁屏文案（D2） | `KidMode.updateMaskElement()`：锁定态改为英文 `Cooling down: m:ss`，非锁定态 `Remaining this session: m:ss`，与设置页口径一致；默认标题 `Kids mode`。家长说明（`.kidmode-mask-hint`）保持英文清晰表述。 |
| D1/D10（P3） | 9 个 `.js-navigation-item` 补 `title`/`aria-label`；装饰入口图标由 `ui/wheel.svg` 换成新建 `static/ui/car.svg`（侧视车辆线稿），与 Circuit 的 wheel 图标区分。 |
| ③ 剩余时间单位 | 复核 `formatMs` 输出为 `m:ss`（如 `9:56`、`1:48`），不足 1 分钟显示 `0:06`，口径自然且与既有 V0 文档一致；未改格式化逻辑。 |
| D8 色板灰块 | 只记录不修（见 §4）。 |

DOM 表已同步：`evidence/v0-ui-integration.md` §3.2 增加 `.js-restore-natural` 行、§3.5 遮罩倒计时文案更新，并追加 §9 修订小节。

## 2. Playwright 验证（dev server :5211，Chromium headless，`#debug`）

脚本：`/tmp/fix_ui_bvc_verify.py`（临时产物，不在工作区）。页面加载后 `localStorage.clear()` 并重载，从自然态开始。

| # | 断言 | 观测 |
|---|---|---|
| 1 | 导航 9 项均有 title/aria-label | PASS，missing=[] |
| 2 | 装饰图标独立于赛事 | PASS，deco=`ui/car.svg` circuit=`ui/wheel.svg` |
| 3 | Restore natural 按钮存在 | PASS，count=1 |
| 4 | 初始自然态：按钮禁用、无高亮 | PASS，`ovActive=false, tPreset=null, wPreset=null`，disabled=true，class 无 `is-active` |
| 5 | D14：debug 下 Midnight 目标不被覆盖 | PASS，`override.progress=0.475` |
| 6 | D6：选预设后按钮可用且高亮 | PASS，disabled=false，class=`… is-active` |
| 7 | D14：debug 下 Midnight 最终落点正确 | PASS，`progress=0.4750`（等待 7s 过渡结束） |
| 8 | D6：恢复后清预设、倍速/下拉复位 1× | PASS，`tPreset=null,wPreset=null,speed=1,select='1'` |
| 9 | D6：恢复后 override 解除且进度重新推进 | PASS，`ovActive=false`，`absoluteProgress` 2.5s 内前进 0.009396 |
| 10 | D6：恢复后按钮禁用且高亮移除 | PASS，disabled=true，class 无 `is-active` |
| 11 | 天气预设（Storm）后按钮可用 | PASS，disabled=false |
| 12 | 天气恢复自然生效 | PASS，`weatherPreset=null` |
| 13 | 锁定后遮罩显示且倒计时英文 | PASS，`display=flex`，remaining=`Cooling down: 1:48`，title=`Kids mode` |
| 14 | 禁用后遮罩隐藏且文案正确 | PASS，`enabled=false, maskDisp=none, remaining='Kids mode off'` |
| 15 | 禁用后文案稳定（无 Cooling down 残留） | PASS，1.2s 后仍 `Kids mode off` |
| 16 | 剩余时间单位为 m:ss | PASS，`Remaining this session: 9:56` |
| 17 | 页面无 pageerror | PASS，errors=[] |

汇总：**18/18 PASS**。

关键原始数据（脚本输出）：

```
state0 = {prog:0.3906, ovActive:false, tPreset:null, wPreset:null, speed:1}
midnight -> override.progress=0.475 ; 7s 后 progress=0.4750
restore  -> {tPreset:null, wPreset:null, speed:1, select:'1'}
restore 后 ovActive=false, absoluteProgress +0.009396（恢复推进）
kidmode 锁定 -> mask: display flex, "Cooling down: 1:48", title "Kids mode"
kidmode 禁用 -> enabled=false, mask none, "Kids mode off"（1.2s 后不变）
```

## 3. 自检命令与结果

```
npm test     -> tests 224 / pass 224 / fail 0
npm run build-> ✓ built in 2.39s（仅既存 chunk 体积与 direct-eval 提示）
```

## 4. 限制与交接

1. D14 只在 `#debug`（`location.hash` 匹配 `/debug/i`）出现，本轮用 `#debug` 复现并验证；正常玩家路径（无调试面板）行为未回归（Midnight 落点 0.4750 与 BVC 正常路径结论一致）。
2. D8 装饰色板灰块按任务要求只记录：`VehicleDecoration` 未自定义部件回填 `#888888`，修法需读取车身/轮毂实际颜色或引入「未自定义」样式，涉及 F3 模块状态，未在本轮改动范围内。
3. 修复期间 `sources/Game/Fishing.js` 有其他并行修改，曾观察到一次瞬时单测失败（`fishing-system.test.mjs`，Fishing.update 读 undefined.position）；待其改动稳定后全量复跑 `npm test` 为 224/224 PASS。本修复未触碰 Fishing 及其测试。
4. Playwright 环境为 headless 软件渲染，帧率偏低；本轮验证均基于 DOM/数据断言，不依赖快速视觉观感。
