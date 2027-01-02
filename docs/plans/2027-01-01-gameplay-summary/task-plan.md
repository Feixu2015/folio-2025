# 任务书：folio-2025 玩法总结文档

## 目标与成功标准

把 `folio-2025-driver-view-2026-12-31`（Bruno Simon Folio 2025 风格的三维驾驶作品集站点）的**玩法**，总结成一份面向"第一次打开这个网站的人"的中文说明文档。

成功标准：

1. 读者读完能回答四个问题：这是什么、怎么开、世界里有什么可看可玩、有哪些目标与收集。
2. 结论必须能追溯到源码或资源（证据写法 `文件:行号`），不臆测；拿不准的显式标注「未验证」。
3. 语言业务化（说人话），技术名词只作为「落点/证据」，不作为叙述主线。
4. 交付路径：`docs/plans/2027-01-01-gameplay-summary/gameplay-guide.md`。

边界：只读源码与现有文档，**不改任何代码**，不动 `.env`，不新增依赖。

## 子任务清单（MECE）

| ID | 子任务 | 输入 | 期望产出 | 依赖 | 执行方式 |
| --- | --- | --- | --- | --- | --- |
| T1a | 驾驶与操控事实调研 | `sources/Game/Inputs/**`、`Player.js`、`Physics/**`、`World/VisualVehicle.js`、`VehicleSpoiler.js`、`utilities/chaseCameraMath.js`、`vehicleSpoilerMath.js`、`Respawns.js`、`Tracks.js`、`Trails.js`、`Menu.js`(Controls)、`static/ui/controls`、`static/ui/actions`、`快速开始.txt` | `research/facts-control.md` | 无 | 并行 |
| T1b | 世界与探索事实调研 | `World/World.js`、`Terrain.js`、`Floor.js`、`Scenery.js`、`WaterSurface.js`、`Grid.js`、植被/装饰类、`Weather.js`、`Cycles/**`、`Wind.js`、`Tornado.js`、`VisualTornado.js`、`Fog.js`、`Reveal.js`、`Ligthing.js`、`Zones.js`、`InteractivePoints.js`、`Events.js`、`Easter.js`、`BlackFriday/**`、`KonamiCode.js`、`Title.js`、`Intro.js`、`ClosingManager.js`、`Notifications.js`、`Overlay.js` | `research/facts-world.md` | 无 | 并行 |
| T1c | 目标与收藏事实调研 | `sources/data/*.js`、`Achievements.js`、`AchievementsArea.js`、`CareerArea.js`、`ProjectsArea.js`、`SocialArea.js`、`LabArea.js`、`TimeMachineArea.js`、`AltarArea.js`、`CookieArea.js`、`BowlingArea.js`、`ToiletArea.js`、`BehindTheSceneArea.js`、`CircuitArea.js`、`LandingArea.js`、`Options.js`、`Server.js`、`Tabs.js`、`Modals.js`、`static/ui/achievements` | `research/facts-progression.md` | 无 | 并行 |
| T2 | 汇总撰写《玩法说明》 | T1a/T1b/T1c 三份事实清单 | `gameplay-guide.md` | T1a,T1b,T1c | 串行 |
| T3 | 独立验收 | gameplay-guide.md + 源码抽查 | `verify-report.md`（PASS/FAIL + 问题清单） | T2 | 串行 |
| T4 | 发布说明与通知 | gameplay-guide.md、verify-report.md | `../../releases/release-note-2027-01-01-gameplay-summary.md` + 钉钉通知 | T3 PASS | 串行 |

说明：Area 类文件被 T1b/T1c 共享——T1b 侧重「这个地方是什么、能看到/触发什么」，T1c 侧重「在这里要完成什么目标、解锁什么」，两边都需读但不重复输出同一结论。

## DAG 图

```mermaid
graph TD
    A[T1a 驾驶与操控调研] --> C[T2 撰写玩法说明]
    B[T1b 世界与探索调研] --> C
    D[T1c 目标与收藏调研] --> C
    C --> E[T3 独立验收]
    E -->|PASS| F[T4 release-note + 钉钉]
    E -->|FAIL| C
```

## 风险与待确认项

- 源码约 3 万行，子代理可能漏读边角系统；用「证据索引」强制其列明已读文件，便于验收反查。
- UI 文案（按钮/提示/成就描述）是玩法的一手描述，必须原文摘录，避免二次转述失真。
- `CircuitArea.js`(1690 行)、`LabArea.js`(1458 行)、`ProjectsArea.js`(1555 行) 是大文件，优先由对应子代理精读。
- 若某个系统纯装饰无玩法（如 Confetti），一句话带过即可，不展开。
