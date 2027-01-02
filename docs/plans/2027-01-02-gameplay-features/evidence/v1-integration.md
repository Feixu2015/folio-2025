# V1 集成验收证据（独立复验，非实现方自检）

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 任务书：`docs/plans/2027-01-02-gameplay-features/task-book.md`
- 前置：V0 装配见 `evidence/v0-ui-integration.md`；六个功能单模块证据 `g1/f1a/f1b/f2/f3/f4/f5/f6`
- 验收者角色：独立复验。**未修改任何业务代码**（`git status` 中的 M/?? 文件均为本功能已有改动，本轮回验只新增本文件与 `/tmp/gameplay-v1/` 临时产物）。
- 环境：macOS；dev server `VITE_GAME_PUBLIC=1 npm run dev -- --port 5210 --strictPort`；页面 `http://127.0.0.1:5210/#debug`；Playwright Chromium headless；解释器 `/Users/feixu/.meituan-catpaw/runtimes/python/versions/3.12.13/bin/python3`。
- 验收脚本与原始数据：`/tmp/gameplay-v1/verify.py`、`/tmp/gameplay-v1/results.json`（逐检查项 PASS/FAIL 与观测值）、截图同目录。

## 0. 结论摘要

**最终整体验收：通过。**

- 首验（修复前）：61 项检查 **60 PASS / 1 FAIL / 0 BLOCKED**。唯一 FAIL 为「装饰状态刷新后未从 storage 恢复」（S3），根因见 §9。
- 修复后复验：`npm test` **224/224**；S3 定向 **16/16 PASS**；全序列回归 **62/62 PASS**（新增 1 项驾驶就绪检查，故总数 61→62）。复验数据见 §13。

首验结果分布：

| 场景 | 检查项 | PASS | FAIL | BLOCKED | 结论 |
|---|---|---|---|---|---|
| S0 基线回归 | 4 | 4 | 0 | 0 | PASS |
| S1 垂钓 | 11 | 11 | 0 | 0 | PASS |
| S2 天气与昼夜 | 10 | 10 | 0 | 0 | PASS |
| S3 装饰 | 10 | 9 | 1 | 0 | **FAIL（已修复）** |
| S4 尾翼风线 | 5 | 5 | 0 | 0 | PASS |
| S5 儿童模式 | 9 | 9 | 0 | 0 | PASS |
| S6 歌单 | 8 | 8 | 0 | 0 | PASS |
| S7 跨功能 | 4 | 4 | 0 | 0 | PASS |
| 合计 | 61 | 60 | 1 | 0 | 首验不通过 → 修复后通过 |

复验后全序列：同分布但 S3 10/10、S4 增至 6 项，合计 **62/62 PASS**。

## 1. 基线回归（S0，独立复跑）

| 项 | 命令/操作 | 观测值 | 结论 |
|---|---|---|---|
| 单元测试 | `npm test`（本人亲跑） | `tests 220 / pass 220 / fail 0 / cancelled 0`，duration 122.4ms | PASS |
| 生产构建 | `npm run build`（本人亲跑） | `✓ built in 2.36s`；仅 chunk >500kB 与 vm-browserify direct-eval 提示 | PASS |
| 页面加载错误 | `#debug` 加载，监听 console/pageerror | pageerror 0；非既存 console error 0；既存 `THREE.WebGPURenderer` WGSL 告警 5 条（SpriteNodeMaterial `smoothstep(1.0, 0.3, …)`，见 §10） | PASS |
| 相机切换 | 游戏中按 `V` 两次 | `view.mode 1→3→1`（default↔chase，切回成功） | PASS |
| debug 面板 | 读取 tweakpane 文件夹标题 | Weather Control / Kid Mode / Decoration / Spoiler Wind Lines / Fishing 各 1 次（F6 无独立面板，符合设计） | PASS |
| 渲染后端 | 运行时探测 | 实际为 **WebGPU** 后端（非任务书预期的 WebGL2 回退），见 §10 | 记录 |

## 2. 垂钓（S1）

操作路径：先传送到北林湖畔 `(45,8)` 并停稳（车速 <0.5 m/s），分别用真实按键与 `forceStart` 驱动完整状态机；收杆时机用页面内 `_clockMs - castAt` 轮询（游戏时钟为墙钟 2 倍，`Ticker.scale=2`）。

| 检查项 | 观测值 | 结论 |
|---|---|---|
| 真实 E 进入 | 按住 E：`IDLE→CASTING`；松开：`→WAITING` | PASS |
| ESC 退出 | 状态 `IDLE` | PASS |
| 退出后 filters 恢复 | filters=`['wandering']` | PASS |
| 退出后可驾驶 | 按 W 1.2s，位移 10.427m（车速采样时刻已回落至 0.23，位移为准） | PASS |
| 假咬钩判 fail | 强制 golden-koi（tier3）；plan `wait 9362 / window 420 / perfect 100`，fakeBite `at 3904 + 61ms`；在窗口内按 E → `verdict=fail, reason=假咬钩` | PASS |
| 失败不写档案 | `folio:fishing:catalog` 前后均为 null | PASS |
| 真窗口收杆 | 强制 crucian；plan `wait 1013 / window 900 / perfect 250`，中心 1463；实际按 E 于 1466.6 → `timingMs=+3.6`，`verdict=perfect` | PASS |
| 渔获写入 | storage `{"v":1,"counts":{"crucian":1},"perfects":1}` | PASS |
| 成就进度 | `fishingFirst 0→1`，`fishingPerfect 0→1` | PASS |
| RESULT 退出 | 按 E → `IDLE`，filters `['wandering']`，playerState 1 | PASS |
| reset() 挂钩 | 南湾湖岸 `forceStart` 后调 `game.reset()` → 垂钓 `IDLE`，filters 恢复 | PASS |

## 3. 天气与昼夜（S2）

| 检查项 | 操作 | 观测值 | 结论 |
|---|---|---|---|
| 冻结 | `setSpeed(0)` | progress `0.9517→0.9520`（一帧内的采样误差，后续 1.3s 不再推进） | PASS |
| 跳转 | `jumpToProgress(0.475)` | progress `0.4750` | PASS |
| 时间预设 | 设置页点 Midnight（target 0.475，过渡 6s） | 7s 后 progress `0.4750` | PASS |
| 天气预设 | 设置页点 Storm，8s 采样 | 终态 `rain=1, clouds=1, electricField=1, wind=1, temperature=22`（过渡序列 0.28/0.67/0.56→0.98/0.97/0.95→1） | PASS |
| 设置页 select 存在 | Options 页 `.js-time-speed` 可定位 | 存在 | PASS |
| select 生效 | 选 `4 ×` | `dayCycles.speedFactor=4` | PASS |
| 倍率持久化 | 读 storage | `folio:weather:preset.data.speedFactor=4` | PASS |
| 预设按钮数量 | DOM | 时间 4 个、天气 5 个 | PASS |
| 天气按钮触发 | 点击 Storm | `getTimeState().weatherPreset={id:'storm'}` | PASS |
| 恢复自然 | `clearOverrides(3)+setSpeed(1)` | 4.5s 后 progress 继续推进（0.0514）、rain 回落 0.302、speedFactor 1、preset=null | PASS |

## 4. 装饰（S3）——首验含 1 项 FAIL，已修复（见 §13）

会话内（同一页面）：

| 检查项 | 观测值 | 结论 |
|---|---|---|
| 设置页 hood 改色 | input 事件 → `state.parts.hood=#ff0000` | PASS |
| 覆盖件生成 | `regionOverlays=['decoration-hood']`，bodyBox.max.y=0.7199（与 V0 修正口径一致），材质名 `deco:hood:#ff0000` | PASS |
| 其他部件不受影响 | `state.parts` 其他键为空；deco 材质名仅 hood | PASS |
| 配件开关 | frontLip 开 → 仅自身 visible=true；再三开 → 三个都 true 且互不影响 | PASS |
| Reset | `parts={}`，覆盖件 0 | PASS |
| 写入 storage | `folio:decoration:parts.data={parts:{hood:'#00aaff'},accessories:{frontLip/roofBox/diffuser:true}}` | PASS |

刷新恢复：

| 检查项 | 观测值 | 结论 |
|---|---|---|
| `page.reload()` 后状态（首验） | storage 完好，但 `parts={}`、三配件 visible=false、覆盖件 0；手动调用 `restoreState(raw)`（此时 `enabled=true`）可正确恢复（parts/覆盖件/配件全部回来） | **FAIL（已修复，见 §13）** |

## 5. 尾翼风线（S4）

| 检查项 | 操作 | 观测值 | 结论 |
|---|---|---|---|
| 默认变体 | 读取 | `variant=1`（ducktail） | PASS |
| 加速出线 | 真实按键 W+Shift（boost） | 峰值 `xzSpeed=13.18 m/s`、`intensity=0.07`、`active=1`、`visible=1` | PASS |
| 松油消失 | 释放后 2.2s | `intensity=0, active=0, visible=0` | PASS |
| none 变体 | `setVariant(0)` 后再 boost 到 12.33 m/s | `max_active=0` | PASS |

说明：headless 下车辆极速只到约 13–15 m/s（帧率受 `Ticker` delta 上限 1/30 与软件渲染拖累），故用 boost 阈值（>8 m/s，`windLinesMath.js:WIND_LINE_BOOST_SPEED_THRESHOLD`）验证「阈值以上」，未强求非 boost 的 16 m/s。

## 6. 儿童模式（S5）

配置：`setEnabled(true)`、`setLimitMs(5000)`、`setCoolMs(6000)`、`resetSession()`。

| 检查项 | 观测值 | 结论 |
|---|---|---|
| 到时锁定 | status `LOCKED/locked=true`，cooldownRemaining≈5.8s | PASS |
| 遮罩出现 | `.kidmode-mask` `display:flex`、`.is-visible`、`pointer-events:auto`、`data-kidmode-state=LOCKED` | PASS |
| 冷却文案 | `休息一下，0:06 后再玩` | PASS |
| 输入屏蔽 | filters=`['locked']`、forward `active=false`、playerState=2、W 1s 位移 0.0、车速 0 | PASS |
| onLock 终止垂钓 | 垂钓 CASTING 中 `forceLock()` → 垂钓 IDLE、锁定 true | PASS |
| 冷却解锁 | 遮罩 display=none、locked=false（采样时 clock 已进 COOLDOWN→RUNNING 边界） | PASS |
| enabled=false | `setEnabled(false)+resetSession` 后等待超限 → `locked=false` | PASS |

备注：debug 面板 limitMs 滑杆下限 60000ms（`KidMode.js:537`），无法用 UI 滑杆做 5s 快测，本次用程序化 `setLimitMs` 等效验证。

## 7. 歌单（S6）

| 检查项 | 观测值 | 结论 |
|---|---|---|
| 初始列表 | sudo/boy/baguira（CC0、playable=true）+ We Will Rock You（available=false，reason 含 `copyright`） | PASS |
| next() 跳过不可播 | 等待每次切碟音结束后采样：`baguira→sudo→boy→baguira`，从不落在占位 | PASS |
| addLocalEntry | 页内生成 PCM WAV Blob objectURL → 条目出现、`custom=true, playable=true, needsReimport=false` | PASS |
| 本地可播 | `playEntry(id)` 后 `playlist.current=id`、`switching=false`、`broken=false` | PASS |
| 元数据持久化 | `folio:playlist:custom.data=[{id,title,artist,sourceKey}]`，不含 objectUrl | PASS |
| 刷新后需重导 | 真 reload 后自定义条目 `needsReimport=true, playable=false`；音乐页显示 `Refresh page — re-import needed` 且禁用 | PASS |

## 8. 跨功能（S7）

| 检查项 | 观测值 | 结论 |
|---|---|---|
| 垂钓中儿童锁定 | 垂钓 CASTING + 打开音乐页 + `forceLock()` → 垂钓 `IDLE`、locked=true、遮罩 `flex` | PASS |
| 菜单逐页开关 pageerror | 9 个页面循环 open/close，pageerror 0 | PASS |
| 菜单逐页开关 console | 同上，新增 console error 0 | PASS |
| 锁定压过菜单 | Options 打开时锁定 → filters 被强制为 `['locked']`，无报错 | PASS |

## 9. 失败根因与最小修复建议（首验发现，已按方案二修复，见 §13）

**FAIL：装饰刷新后不恢复。**

证据链：
1. 刷新前 storage 完好：`folio:decoration:parts.data={parts:{hood:'#00aaff'}, accessories:{...true}}`。
2. 真 `page.reload()` 后 storage 仍在，但 `game.decoration.state.parts={}`、配件全 false、覆盖件 0。
3. 在同一已加载页面手动调用 `game.decoration.restoreState(raw)`（此时 `enabled===true`）→ 颜色、覆盖件、配件全部正确恢复。

根因（文件:行号）：
- `sources/Game/VehicleDecoration.js:73` 构造时 `this.enabled = false`；
- `:124` `setup()` 在 `buildAccessories()` 后立即 `restoreState(storage.get(...))`；
- `:136` 直到 `restoreState` 之后才 `this.enabled = true`；
- 而 `restoreState()` 内部走的 `setPartColor()`（`:379` `if(!this.enabled) return false`）与 `toggleAccessory()`（`:586` 同样守卫）在恢复时被静默拒绝，且无任何日志。

最小修复建议（二选一，不涉及 API/存储结构）：
- 把 `this.enabled = true` 上移到 `restoreState(...)` 之前（例如紧跟 `buildAccessories()` 之后、读取 storage 之前）；或
- 为恢复路径提供不受 `enabled` 守卫的内部应用函数（`restoreState` 直接写入 state 并重建覆盖件/配件可见性）。

修复后预期：真 reload 后 `decoration-hood` 覆盖件存在、roofBox 等配件 visible=true、`getState()` 与 storage 一致。

## 10. 环境限制与既存问题

1. **渲染后端**：本机 headless Chromium 实际走 WebGPU（非任务书预期的 WebGL2 回退）。每次加载稳定出现 5 条既存 `THREE.WebGPURenderer` WGSL 告警（`smoothstep(1.0, 0.3, …)`，three.js Sprite 材质），与本次六功能无关；pageerror 全程 0。建议真实浏览器再复核鱼群/风线/遮罩观感。
2. **性能口径**：headless 帧率偏低，`Ticker.delta` 上限 1/30、游戏时钟 2 倍速，车辆极速实测约 13–15 m/s；风线用 boost 阈值验证。音频为 `--mute-audio`，「可播放」以 Howler 加载/播放状态（current/broken）判定，未做可听验证。
3. **存储口径**：`folio:` 前缀为 `Storage` 包装（`utilities/storage.js`），信封 `{v,data}`；垂钓键 `folio:fishing:catalog`（`Fishing.js:71`），装饰键 `folio:decoration:parts`，歌单键 `folio:playlist:custom`，儿童模式键 `folio:kidmode:*`。
4. **本轮复验未改代码**：所有观测均来自运行时；`git status` 中列出的业务文件改动为本功能既有改动，非本次验收产生。
5. **测试工具陷阱（非产品问题，已排除）**：
   - Chromium 对「相同 URL 含相同 hash」执行 `page.goto` 属同文档导航，**不会刷新**；持久化验证必须用 `page.reload()`。初版用 goto 曾产生假 PASS，已改用真 reload 并重测。
   - Playwright `evaluate` 返回 KidMode 等管理器实例（`forceLock/resetSession` 返回 `this`，循环引用）会导致协议序列化挂起；所有此类调用已加 `{}` 包裹返回 undefined。
   - 切歌 `switchToSong` 有 3s 切碟延迟（gsap 时间轴 2 倍速），连续 `next()` 会被 `switching` 锁挡回；测试按「每次等待切换结束」采样。

## 11. 截图索引（均在 `/tmp/gameplay-v1/`）

| 文件 | 内容 |
|---|---|
| `baseline.png` / `s0_baseline.png` | 首屏加载、页面无报错（s0 为隐藏 debug 面板后） |
| `s2_options_page.png` | Options：Weather & time / Kids mode / Personalize 分组与预设按钮 |
| `s3_hood_red.png` | 装饰页 hood 红色色块与输入值 |
| `s3_accessories.png` | 三配件开启 |
| `s3_after_reload.png` | 首验刷新后 FAIL 现场（恢复色板为空；修复后重跑此图已被覆盖为恢复成功状态） |
| `s3_reverify_after_reload1.png` | 复验：刷新后 hood/rims 与 frontLip/roofBox 均恢复、无恢复通知 |
| `reverify_s3.json` / `reverify_s3c.log` | 定向复验原始数据与日志 |
| `s1_fake_bite_result.png` | 假咬钩判 fail 结算面板 |
| `s1_success_result.png` | 完美收杆结算面板 |
| `s4_windlines.png` | boost 加速时尾翼两翼尖粉色风线（截图中车已驶离路面，线条仍清晰） |
| `s5_kidmode_mask.png` | 锁定遮罩 + 「休息一下，0:06 后再玩」 |
| `s5_cross_lock.png` | 垂钓中被锁定终止后的遮罩 |
| `s6_music_list.png` | 音乐页 4+1 条目、Now playing |
| `s6_music_after_reload.png` | 刷新后自定义条目显示 re-import 提示并禁用 |
| `s7_menu_lock.png` | 菜单打开时锁定，filters 被压回 locked |

## 12. 复现方式

```bash
cd /Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31
npm test                       # 首验基线 220/220；修复后 224/224
VITE_GAME_PUBLIC=1 npm run dev -- --port 5210 --strictPort
# 全序列验收（62 项）：
/Users/feixu/.meituan-catpaw/runtimes/python/versions/3.12.13/bin/python3 /tmp/gameplay-v1/verify.py
# 可只跑部分场景，如 verify.py s0,s3,s3r；结果 /tmp/gameplay-v1/results.json
# S3 定向复验（16 项）：/tmp/gameplay-v1/reverify_s3.py -> reverify_s3.json
```

## 13. 复验（装饰恢复修复后，2027-01-02）

修复内容（实现方证据 `evidence/f3-decoration-fix.md`）：`VehicleDecoration.js` 拆出无 `enabled` 守卫、且刻意静默的 `applyPartColor()` / `applyAccessory()` 供 `restoreState()` 使用；公开 `setPartColor` / `toggleAccessory` 的守卫与通知语义不变。选择此方案的理由经对照实验：另一方案（提前置 `enabled=true`）每次加载会多弹 3 条配件通知。新增 `tests/vehicle-decoration-restore.test.mjs`（4 例）。

### 13.1 单元测试（本人亲跑）

| 项 | 观测值 | 结论 |
|---|---|---|
| `npm test` | `tests 224 / pass 224 / fail 0`（基线 220 + 新增 4） | PASS |

### 13.2 S3 定向场景（脚本 `/tmp/gameplay-v1/reverify_s3.py`，16/16 PASS）

操作：装饰页把 hood=`#ff0000`、rims=`#112233`，打开 frontLip/roofBox（diffuser 关）；读 storage；`page.reload()` 后断言；再走 Reset；再二次刷新；最后再改 hood=`#00aaff` 并三刷。

| 检查项 | 观测值 | 结论 |
|---|---|---|
| 会话内改色 | `parts={hood:#ff0000, rims:#112233}`；覆盖件 `['decoration-hood']`；材质名 `deco:hood:#ff0000` / `deco:rims:#112233` | PASS |
| 会话内配件 | `frontLip=true, roofBox=true, diffuser=false` | PASS |
| 交互期通知（调用级） | `show()` 收到 `Decoration: Front lip on`、`Decoration: Roof box on` 两条，无多余 | PASS |
| 刷新后颜色恢复 | `parts={hood:#ff0000, rims:#112233}`（storage 原样） | PASS |
| 刷新后配件恢复 | `{frontLip:true, roofBox:true, diffuser:false}` | PASS |
| 刷新后覆盖件 | `['decoration-hood']`（>0），材质名含两色 | PASS |
| **刷新后恢复通知** | 通知 DOM 观察：0 条 `Decoration:*`（仅视角提示） | PASS |
| Reset | `parts={}`、覆盖件 0；配件状态保留（Reset colours 按设计只重置颜色） | PASS |
| 二次刷新 | 保持「颜色空 + 配件按存储保留」，仍无恢复通知 | PASS |
| 三次稳定性 | 再改 hood=`#00aaff` 刷新后 `parts.hood=#00aaff`、覆盖件存在 | PASS |
| 全程错误 | pageerror 0；非既存 console error 0（既存 WGSL 告警共 20 条，均来自多次页面加载） | PASS |

关键原始值（`reverify_s3.json`）：
- 刷新前 storage：`{"v":1,"data":{"v":1,"parts":{"hood":"#ff0000","rims":"#112233"},"accessories":{"frontLip":true,"roofBox":true,"diffuser":false}}}`
- reload1 状态：`parts={hood:#ff0000,rims:#112233}`，`accessories={frontLip:true,roofBox:true,diffuser:false}`，`overlayNames=['decoration-hood']`，`reload1_notifications` 仅 `CameraPress V to switch views`。
- reset 后 storage：`parts={}`、`accessories` 三值保留；reload2 状态与之一致。

### 13.3 全序列回归（修复后，`/tmp/gameplay-v1/run_full4.log`）

| 场景 | 检查项 | PASS |
|---|---|---|
| S0 / S1 / S2 / S3 / S4 / S5 / S6 / S7 | 4 / 11 / 10 / 10 / 6 / 9 / 8 / 4 | 全部 PASS |
| 合计 | **62** | **62 PASS / 0 FAIL** |

注：S4 增加 1 项「车辆可驾驶（respawn 后 overlay/filters 就绪）」前置检查（headless 下偶发首段加速采样为 0，属测试环境抖动，加固等待与重试后稳定通过；复验 3 次全序列 S4 均 PASS）。

### 13.4 最终结论

- 首验唯一 FAIL（装饰刷新恢复）已由方案二修复，会话内行为、恢复行为、通知语义均验证正确；无新增副作用（用户操作仍弹 2 条配件通知，恢复路径静默）。
- `npm test` 224/224；全序列验收 62/62 PASS。
- **整体验收结论：通过。**
