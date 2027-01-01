# T8 修复独立复核（闭环验证）：驾驶员座舱 / 第三人称追尾双视角

- 日期：2026-12-31
- 仓库：`/mnt/data/catpaw/home/workspace/brunosimon--folio-2025`（HEAD `70764a9` + 工作区既有未提交改动）
- 复核身份：未参与 T8 实现的独立子代理，黑盒实测为主、代码核对为辅
- 参照：`evidence/t7-bvc.md`（6 项问题）、`evidence/t8-fix.md`（修复声明）
- 结论：**PASS**（BVC-01 ~ BVC-06 全部闭环，回归全绿；无 REJECT 项）

## 复核环境与红线

- 自建 dev server：仓库根 `VITE_GAME_PUBLIC=1 npx vite --port 5199`（进程仅本复核使用，结束已关闭，端口已确认不可达）。
- 浏览器：Playwright + Chrome for Testing 147，headless，SwiftShader WebGL2，1280×720，URL `#skip`。
- 逐帧数据：页面内挂 `game.ticker.events.on('tick')` 记录 `{mode, camera.fov, camera.near, projectionMatrix.elements[5], transition.active/t, l3Time, l3Fired}`；相机读数全部取自运行时真实对象，未 Mock 渲染结果。
- 红线：未修改 `sources/`、`tests/`（复核前后 `git status` 一致）；未 commit/push；临时脚本在 `/tmp/t8v/`，未入库。

## 逐项结果

### BVC-01　座舱视野真正生效　PASS

| 状态 | viewMode | camera.fov | camera.near | projectionMatrix.elements[5] | 期望 |
|---|---|---|---|---|---|
| 默认追尾 | 1 | 25 | 0.1 | 4.510708503662058 | 1/tan(12.5°) ✓ |
| 切进座舱（结束态） | 3 | 75 | 0.05 | 1.3032253728412058 | 1/tan(37.5°) ✓ |
| 过渡末帧 | 3 | 74.9944347 | 0.05000557 | 1.3033564324（t=0.9697） | 单调逼近 ✓ |
| 切回追尾（结束态） | 1 | 25 | 0.1 | 4.510708503662058 | 精确回归 ✓ |

- 过渡采样：一次切换共记录 19 个渲染帧，其中 17 帧 `transition.active=true`，fov/near 从 25/0.1 单调插值到目标值，结束帧精确命中（非近似）。
- 行驶中稳定性：座舱内按住 W 行驶约 14 秒，8 次采样 `pm5` 在 12 位小数下完全一致（唯一值 1.303225372841），同期车辆位移 Δx=+2.111 m、Δz=+0.495 m（确实在动）。
- 渲染链路：`Rendering.js` 的 scene pass 使用 `game.view.camera`；同车位下追尾与座舱截图像素均值绝对差 63.3，画面构图明显不同，证明投影参数作用于真实渲染画面而非仅存在于未引用的 `driverCamera`（后者自身保持 75/0.05 未被污染）。
- 截图：`t8v-default-chase.png`、`t8v-bvc01-cockpit.png`、`t8v-bvc01-cockpit-drive.png`、`t8v-chase-back.png`。

### BVC-02　手柄切视角改为长按 L3，不再误触重生/互动　PASS（桩级；真实硬件不可验）

静态核对：

- `game.inputs.actions` 实测键位：`viewToggle = [Keyboard.KeyV]`；`honk = [Keyboard.KeyH, Gamepad.l3]`；`respawn = [Keyboard.KeyR, Gamepad.select]`；`interact = […, Gamepad.cross]`。
- `typeof view.updateGamepadCombo === 'undefined'`（旧 select+cross 组合键实现已移除）；全仓 grep `Select + Cross` / `updateGamepadCombo` 在 `sources/` 下 0 命中；`sources/index.html` 控制表手柄行已改为 `L3 (hold) — Change camera`。

行为实测（桩按钮状态驱动真实每帧逻辑 + 同步直调阈值）：

- 直调序列：按 0.2s → 不切换（mode 1）；累计到 0.4s → 切换一次（mode 3）；继续按住 → 不重复触发；松开 → `l3Time=0、l3Fired=false` 复位；再次累计 0.4s → 允许第二次切换（模式回 1）。
- 真实循环长按：`l3.pressed=1` 后由游戏主循环驱动，前一帧 `l3Time=0.4000, fired=0`，下一帧 `l3Time=0.4333, fired=1` 且 mode 1→3（wall 30.0s）；继续按住 12s 后仍为 mode 3（单次触发）；松开后计时器/触发标记复位。
- 短按：`l3Time` 达到 0.2333（< 0.4）即松开，mode 不变，复位正常。
- select 注入：`inputs.start('Gamepad.select')` 后视角 mode 不变（select 不再参与切换）。

不可验标注：**真实手柄端到端不可验**——沙箱无物理手柄，Chrome 无法注入 Gamepad API；以上为「桩状态驱动 View 真实每帧逻辑」级别的验证。建议真机手柄复测一次「短按 L3 仍鸣笛、长按 L3≥0.4s 切视角且不触发重生/互动」。副作用仅剩按键瞬间一次鸣笛（任务已确认可接受）。

### BVC-03　三平台提示文案正确　PASS

强制 `inputs.updateMode()` 后进入座舱，读取通知 DOM 实测（每次测试前清空通知队列，排除排队延迟干扰）：

| 输入模式 | 期望短语 | DOM 实测 |
|---|---|---|
| keyboard (1) | Press V | `Cockpit view / Press V to go back to the chase camera` ✓ |
| gamepad (2) | Hold L3 | `Cockpit view / Hold L3 to go back to the chase camera` ✓ |
| touch (3) | Tap the Camera button | `Cockpit view / Tap the Camera button to go back to the chase camera` ✓ |

`view.viewTogglePhrase()` 返回值与 DOM 一致；截图 `t8v-bvc03-hint-keyboard.png`、`t8v-bvc03-hint-gamepad.png`、`t8v-bvc03-hint-touch.png`。

### BVC-04　提示不再遮挡导航，真实鼠标点击可进 Controls　PASS

- 提示可见时（DOM 标题为 `Cockpit view / Press V…`）打开菜单，几何实测：提示矩形 `[x465, y70, w350, h228.5]`（底边 298.5），Controls 导航图标矩形 `[x756, y16, w50, h44]`（底边 60）→ **不相交**；`document.elementFromPoint(781,38)` 返回 `button-inner | data-name=controls`。
- Playwright 真实 `page.mouse.click(781, 38)` 后：`game.menu.current.name === 'controls'`、`.controls-content.is-visible === true`、座舱投影 `pm5=1.3032253728412058` 保持。
- 截图：`t8v-bvc04-hint-over-menu.png`（提示在下、导航在上，无重叠）、`t8v-bvc04-after-click-controls.png`（成功进入 Controls 页，游戏pad 图标高亮）。

### BVC-05　首次 wandering 一次性引导　PASS

- 新会话首入 wandering（约 61s）出现引导，DOM：`Camera view / Press V to switch between the chase and cockpit cameras`；触发时刻过滤器快照为 `["wandering"]`（intro 期间过滤器为 `intro`，未触发——触发条件由代码门控 + 实测过滤器快照双重证明）。
- 去重：等待后连续手动调用 `updateWanderingGuide()` 5 次 + 真实打开/关闭菜单，`viewToggleGuide` 日志与 DOM 均保持 **1 次**；`view.guideShown === true`。
- 菜单打开不会二次触发（过滤器切为 `menu` 时该方法直接早退）。
- 截图：`t8v-bvc05-guide.png`。

### BVC-06　触屏 Camera 按钮清晰可辨　PASS

- 触屏模式 + wandering 下 `.viewToggle` 可见（`is-visible`），计算样式：`font-size 40px`、`background radial-gradient(rgba(37,31,43,.94), rgba(29,23,33,.94))`、`border 1px solid rgba(255,255,255,.8)`、`border-radius 8px`、`color rgb(255,255,255)`，rect 128×80，底部居中。
- 元素级截图 `t8v-bvc06-button-element.png`：白字深底圆角框，在实景中一眼可辨；全屏图 `t8v-bvc06-touch-button.png` 中底部布局正常（该状态下仅 viewToggle 一个触屏按钮可见，无重叠/错位）。
- 真实鼠标点击按钮中心：mode 1→3，落稳后 `pm5=1.3032253728412058`，可同时作为触屏入口回归。

### 回归　PASS

| 项 | 结果 |
|---|---|
| 默认追尾画面 | `t8v-default-chase.png` 与 T7 基线 `bvc-04-chase-idle.png` 构图一致（同为出生点高位追尾），无回归 |
| V 键往返 | 追尾 ⇄ 座舱数值精确往返（4.510708503662058 ⇄ 1.3032253728412058） |
| 连按冻结 | 250ms 内连按两次：模式序列 `[1, 3]`（只切一次），第二次被忽略；结束后单按正常切回 1 |
| `npm test` | 30/30 pass，0 fail（本轮实测输出） |
| `npm run build` | ✓ built in 2.44s，无 error |
| console error / pageerror | 0 / 0（整轮会话采集） |

## 非阻塞观察（不计入 6 项，供后续决策）

1. `SocialArea` 的 FWA 彩蛋用 `setMode(MODE_FREE)`（非用户请求），会被新增的 `userMode` 守卫挡住：若玩家此时处于座舱，进入该彩蛋可能不切自由视角。需要触发 FWA 事件才能实测，本次未验证，也不属于本次 6 项范围。
2. 通知容器 `top:70px` 按 1280×720 横屏调校；极端竖屏/小缺口机型建议真机再看。
3. 低帧率沙箱中通知停留时间被拉长（4s 标称 → 数分钟），属环境现象；真机为正常时长。
4. T7 遗留的真机触屏 tap（非鼠标模拟）仍未验，建议真机补一次。

## 证据文件清单（均在本目录，前缀 `t8v-`）

| 文件 | 内容 |
|---|---|
| `t8v-default-chase.png` | 默认追尾（25°） |
| `t8v-bvc01-cockpit.png` / `t8v-bvc01-cockpit-drive.png` | 座舱 75° 静止 / 行驶 |
| `t8v-chase-back.png` | 切回追尾 |
| `t8v-bvc03-hint-keyboard/gamepad/touch.png` | 三平台提示文案 |
| `t8v-bvc04-hint-over-menu.png` / `t8v-bvc04-after-click-controls.png` | 提示与导航无重叠 / 真实点击进 Controls |
| `t8v-bvc05-guide.png` | 首次 wandering 引导 |
| `t8v-bvc06-touch-button.png` / `t8v-bvc06-button-element.png` | 触屏按钮全景 / 元素特写 |

原始逐帧数据：`/tmp/t8v/results2.json`（含全部采样与判定依据；临时文件，未入库）。

## 总结论

T8 对 T7 提出的 6 项问题逐项闭环，实测数值与声明一致，未发现回归或两套切换逻辑并存。**PASS，允许进入下一阶段**；唯一保留项为真实手柄硬件的端到端复测（桩级已验，风险低）。
