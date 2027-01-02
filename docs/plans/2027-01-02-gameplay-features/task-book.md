# 任务书：五大玩法功能（垂钓 / 天气昼夜控制 / 车辆装饰 / 尾翼风线 / 儿童模式 / 自选歌单）

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 前置：三份架构调研已完成（玩法骨架 / 渲染天气粒子 / 音频 HUD 存储），结论见本文件「现状基准」。

## 目标与成功标准

一句话：在游戏内新增 6 组功能（需求 1~6），每组均可被玩家从 UI/交互感知，且通过「单元测试 + 构建 + Playwright E2E + BVC 第一次使用走查」。

通用成功标准：`npm test` 全绿（含新增纯函数单测）；`npm run build` 成功；`#debug` 面板可观测；不破坏既有玩法（追逐相机、区域、赛事、成就、喷漆、尾翼）；无新增第三方依赖；不提交 git（除非另行指示）。

## 现状基准（调研结论，决定方案边界）

1. 玩家只有「车内」一种形态：`Player.js` 无步行/下车状态机；相机三种模式 DEFAULT/FREE/CHASE（`View.js`）。
2. 昼夜/天气已存在：`DayCycles`（240s 循环，`override.start/end`）、`Weather`（7 属性 + `override.start/end`）、`Ligthing` 自动跟随。**需求 2 的增量是「可控的时间/天气 UI 与调速」，不是从零造**。
3. 音乐已有 Howler 封装 + 3 首 CC0 硬编码歌单（`Audio.js:150-163`），切歌通知样式就绪；无歌单编辑/持久化/导入；**无 We Will Rock You 音频与授权**。
4. 车辆装饰已有基础：车漆 `paints.changeTo`、尾翼 4 变体（`VehicleSpoiler.js`）、天线/转向灯等配件挂载范式；变体存内存态不落盘。
5. 无鱼/钓具/码头资产与贴图；水面为程序化 `WaterSurface` + 地形水掩码 `terrainData.b`；有 GPU compute 粒子骨架 `Leaves.js`、风线样板 `WindLines.js`。
6. 无统一暂停/锁定 API；输入门禁用 `inputs.filters`（ObservableSet + category）；载具锁 `Player.state`；计时参照 `player.timePlayed`（真实时长、1s 落盘）。
7. 成就系统：加条目即可自动生成 UI（`sources/data/achievements.js`），解锁走通知+彩带+音效。
8. 存储全是裸 localStorage key，无封装/版本；无 HUD 层。

## 子任务清单（DAG 节点）

| ID | 子任务 | 输入/落点 | 期望产出 | 依赖 |
|---|---|---|---|---|
| G1 | 共享地基：统一 storage 封装（带版本/迁移）、新设置页 DOM 骨架、新输入 actions/categories 注册、debug 约定文档 | utilities/storage.js（新）；index.html options 区；Inputs actions 表 | storage.js + 注册清单 + evidence/g1-foundation.md | 无 |
| F1a | 垂钓数学：难度曲线/咬钩时序/渔获表（物种×稀有度×权重）纯函数 | utilities/fishingMath.js（新） | 单测覆盖（tests/fishing-math.test.mjs）+ 设计说明 | G1 |
| F1b | 垂钓管理器：水边停车检测（Zones + 车速≈0）、E 交互、抛竿/等待/收杆状态机、小游戏判定、渔获入成就、鱼群游动渲染（compute/instanced，程序化几何） | Game/Fishing.js（新）+ World 水边 zone + achievements 数据追加 | 运行期可用 + evidence/f1-fishing.md | F1a |
| F2 | 时间与天气控制：时间倍率/跳转/预设（昼夜+天气），设置页 UI 与持久化 | utilities/timeControlMath.js（新）+ Game/WeatherControl.js（新）+ Options 接线 | 单测 + UI 可用 + evidence/f2-weather.md | G1 |
| F3 | 车辆装饰：部件独立颜色（引擎盖/车顶/轮毂/饰条至少 4 组）+ 配件安装/卸载（前铲、顶箱等 2~3 种），持久化 | utilities/vehicleDecorationMath.js（新）+ Game/VehicleDecoration.js（新）+ VisualVehicle/Spoiler 复用 | 单测 + 实车可见 + evidence/f3-decoration.md | G1 |
| F4 | 尾翼风线粒子：加速（boost 或高速区间）时尾翼锚点出现细微风线，强度随速度 | utilities/windLinesMath.js（新）+ Game/SpeedWindLines.js（新，池化 WindLines 变体） | 单测 + 实车可见 + evidence/f4-windlines.md | G1（可再依赖 F3 的锚点导出，若需要） |
| F5 | 儿童模式：会话计时（默认 10min）→ 到时锁定（终止活动 + 输入 filters + Overlay 遮罩 + 剩余时间提示），重置/解锁策略待确认 | utilities/playtimeLimit.js（新）+ Game/KidMode.js（新） | 单测 + 流程可演示 + evidence/f5-kidmode.md | G1 |
| F6 | 自选歌单：playlist 数据化 + 菜单音乐页（列表/选歌/下一首）+ 本地音频导入 + 载入失败剔除守卫 + 偏好持久化；默认位含 We Will Rock You（版权路径待确认） | Audio.js 重构（保持兼容）+ index.html 新内容页 + Menu 注册 | 单测（纯函数部分）+ UI 可用 + evidence/f6-music.md | G1 |
| V0 | 玩家界面集成（唯一 UI 属主）：Game.init 装配六个 install、index.html/Options/Menu/样式接线（设置页行、音乐页、装饰选择、儿童模式开关与遮罩）、跨功能事件编排 | 各 F* 的 install API + g1-foundation 约定 | 游戏可从正常菜单使用全部功能 + evidence/v0-ui-integration.md | F1..F6 |
| V1 | 集成回归：npm test / build / 全功能 E2E（Playwright） | 全部 F* 与 V0 证据 | evidence/v1-integration.md | V0 |
| V2 | BVC：第一次使用视角逐功能走查 + release-note + 钉钉 | V1 结论 | release-note-2027-01-02-gameplay-features.md + 通知回执 | V1 |

**UI 属主约定（2027-01-02 修订）**：为避免多代理并发改 index.html/Options.js/Audio.js 造成写冲突，F1~F6 只交付「管理器 + install(game) API + 纯函数 + 单测 + debug 面板（当被装配时）」，不直接改 Game.js / index.html / Options.js / Menu / 样式文件；所有玩家可见 UI 由 V0 单点集成。F1b 依赖 F1a，其余相互独立。

## DAG 图

```mermaid
graph TD
    G1[G1 共享地基<br/>storage/输入/页面骨架]
    G1 --> F1a[F1a 垂钓数学] --> F1b[F1b 垂钓系统]
    G1 --> F2[F2 天气/昼夜控制]
    G1 --> F3[F3 车辆装饰]
    G1 --> F4[F4 尾翼风线]
    G1 --> F5[F5 儿童模式]
    G1 --> F6[F6 自选歌单]
    F1b --> V0[V0 玩家界面集成<br/>唯一 UI 属主]
    F2 --> V0
    F3 --> V0
    F4 --> V0
    F5 --> V0
    F6 --> V0
    V0 --> V1[V1 集成回归<br/>npm test/build/E2E]
    V1 --> V2[V2 BVC + release-note + 钉钉]
    style G1 fill:#2980b9,color:#fff
    style V1 fill:#27ae60,color:#fff
    style V2 fill:#8e44ad,color:#fff
```

并行策略：G1 完成后，F1a 与 F2/F3/F4/F5/F6 六个分支并行（F1b 等 F1a）；每个分支内部「实现 → 单测 → 自检」串行。注意 F3 与 F4 都会碰 `VisualVehicle/VehicleSpoiler` 邻近代码，F4 只读锚点不改 F3 文件；若 F4 需要新挂点，统一放到 F3 的锚点导出处。

## 风险与待确认项

| # | 事项 | 需你决策 |
|---|---|---|
| D1 | 垂钓交互形态 | **已定**：车边定点垂钓——车停水边 → 按 E 进入越肩 cinematic 抛竿小游戏；不改 Player 状态机 |
| D2 | We Will Rock You | **已定**：默认条目占位 + 菜单内「本地导入」入口（用户自备音频），载入失败自动剔除；仓库不携带版权内容 |
| D3 | 儿童模式重置口径 | **已定**：会话满 10 分钟锁定并终止活动 → 冷却 5 分钟可再玩；总开关在设置页，默认开启 |
| D4 | 车辆装饰范围 | **已定**：标准包——4 组部件色（引擎盖/车顶/轮毂/饰条）+ 3 种配件（前铲/顶箱/天线），程序化建模 + 持久化 |

（2027-01-02 用户跳过逐项确认，授权按推荐默认执行。）
| R1 | 全局 timeScale 与墙钟两套时间口径并存，时间控制只做展示层调速，不改 Time.scale 语义 | 已知 |
| R2 | 水面 renderOrder/深度：鱼群与浮漂需在 WaterSurface 之下正确混合 | 工程风险 |
| R3 | 鱼群渲染预算：走 GPU compute + 距离门控，避免全量常显 | 工程风险 |
| R4 | 无鱼/钓具资产：全部程序化几何，风格需与现有低多边形美术一致 | 美术风险 |

## 验收挂钩（每个 F 节点）

单测：从 sources/Game/utilities/* 抽纯函数，node --test 断言；E2E：VITE_GAME_PUBLIC=1 dev server + Playwright + window.game 取数；BVC：普通玩家路径可达（非仅 debug）。
