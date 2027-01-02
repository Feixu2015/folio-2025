# 世界与探索事实清单（folio-2025）

> 口径：本清单只写源码里能核对的内容，行号对应仓库内相对路径。技术名词只在必要时出现，并紧跟证据。
> 结论分「事实」（代码可直接核对）与「未验证」（见文末清单）两级。
> 本副本是 Bruno Simon Folio 2025 的本地改造版（含驾驶视角改造痕迹），与上游公开版本在" Easter / BlackFriday / Christmas "等模块的接线上有差异，已在下文逐条标注。

---

## 玩法点 1：世界整体长什么样

**说明**

这是一个被一片大地揽住的开放世界：一块约 192×192 米的起伏地形，中间有公路、有水面、有 13 个主题区域。岛缘之外就是深水，没有可见的墙；一块"基岩"平台是**跟着玩家移动的水下平台**（顶面与最深地形齐平 -1.5 米），在深水区从下方接住车辆，避免掉出世界（`Floor.js:155-174` 定义、`Floor.js:182-208` 判定与跟随）。水面比地面低，表面高度 -0.3 米、深处 -1.5 米（`Water.js:10-11`），水冷到零下时会结出一层可以站上去的冰（`WaterSurface.js:400-416`、`448-466`）。

地面由高度图驱动：先算出"沙地—草地—深水"的颜色渐变，再叠上草色和车轮压出的车辙（`Terrain.js:45-49`、`93-117`）；视觉地面是一块跟着镜头中心对齐、每格 1.5 米的大网格（`Floor.js:35-41`、`178-179`）。物理地面直接用模型顶点搭成高度场碰撞体（`Floor.js:120-152`）。公路是场景模型里一条真实存在的路，路面材质带会闪的颗粒（`Scenery.js:45-113`）。

天空没有独立的天空盒：背景颜色和雾都是由昼夜循环算出来的两色混合加距离雾（`Fog.js:16-22`、`41-49`），再加一盏会动的方向光提供太阳/月亮和阴影（`Ligthing.js:108-116`、`180-214`）。

分区数量：代码注册 **13 个区域**（`Areas.js:23-37`），与场景资源 `areas.glb` 里的 13 个根节点一一对应（landing / career / social / projects / lab / cookie / altar / toilet / bowling / circuit / behindTheScene / achievements / timeMachine，静态解析 GLB 节点名逐一核对）。另有 **18 个重生点**（`respawnsReferences.glb` 节点名），其中 **12 个**在地图上显示为可点击图钉（`Map.js:43-56`）。

**触发/参与方式**

无需触发，开车逛即可。世界会在玩家接近某个区域的"包围圈"时判定进入，离开时判定离开（`Area.js:72-102`）；同时还有一套"镜头视锥圈"决定该区域的装饰物是否显示（`Area.js:104-177`），所以远处区域会自动隐藏以省性能。

**证据**

- `sources/Game/World/World.js:47-86`（世界分批初始化）
- `sources/Game/Terrain.js:12-13`（subdivision 128 / size 192）、`:45-49`（高度配色）、`:93-117`（车辙与着色）
- `sources/Game/World/Floor.js:35-41`（网格尺寸）、`:120-152`（高度场物理）、`:155-208`（边界基岩）
- `sources/Game/World/Scenery.js:45-113`（公路）
- `sources/Game/Water.js:10-11`、`sources/Game/World/WaterSurface.js:81-90,128-150,400-416,448-466`
- `sources/Game/Fog.js:16-22,41-49`、`sources/Game/Ligthing.js:180-214`
- `sources/Game/World/Areas/Areas.js:23-37`、`sources/Game/Zones.js:33-81`、`sources/Game/World/Areas/Area.js:72-177`
- `sources/Game/Map.js:43-56`、`sources/Game/Respawns.js:14-38`

---

## 玩法点 2：有哪些区域/地点

**说明**

先说区别：**区域（area）**是地理概念，一片地方一个主题，走进去就算到过；**交互点（interactive point）**是"可以按按钮做点什么"的具体物件，全部区域的内容都挂在交互点上（机制见玩法点 6）。两者数量不等，下面表格先给区域，再给每个区域里真正"能玩"的东西。

| 区域名 | 主题 | 看点 / 互动态 | 证据 |
| --- | --- | --- | --- |
| landing（着陆点） | 出生营地 | 推字母砖、地图亭、操作说明牌、篝火"Res(e)t"重置 | `LandingArea.js:24-119,121-255` |
| career（职业年表） | 一条石刻时间线 | 开过时石条升起露出年份与公司名，尽头是年份数字牌 | `CareerArea.js:63-149,151-258,268-375` |
| social（社交广场） | 一圈社交链接 + 粉丝 | 8 个链接交互点围成半圆；"OnlyFans"会喷出 30 个小粉丝；雕像可被撞倒 | `SocialArea.js:34-75,77-196,198-203,301-310` |
| projects（项目展厅） | 项目卡片放映厅 | 黑板（随输入设备切换键位提示）、牛顿摆、烤炉、磨刀石、铁砧；进入后镜头切电影机位翻项目 | `ProjectsArea.js:112-175,1103-1287,1296-1414` |
| lab（实验展厅） | 实验作品传送带 | 滚轮转动链条齿轮浏览 13 个实验缩略图；同样有黑板、牛顿摆、夜景烛火、大锅 | `LabArea.js:742-1028,1029-1267,1276-1404` |
| cookie（饼干摊） | 恶搞"接受 Cookie" | 按交互点弹出一块饼干、烤炉发亮、计数器 +1，并真的往浏览器写 `acceptedCookies` | `CookieArea.js:184-252,254-267,269-293,462-501` |
| altar（祭坛） | 献祭与末日计数 | 光柱 + 五芒星地面 + 环绕符文；走进脚下死亡区会被"献祭"，全球计数 +1 | `AltarArea.js:82-168,253-344,346-508,392-415` |
| toilet（野外厕所） | 彩蛋厕所 | 小木屋可以被撞倒；夜里有月亮 | `ToiletArea.js:16-32,42-54` |
| bowling（保龄球） | 真·保龄球 | 10 个瓶、一颗球、记分屏；全中放彩带；可开关护栏、可切歌 | `BowlingArea.js:73-202,251-342,344-409,411-516,587-606` |
| circuit（赛道） | 计时赛 | 红绿灯起跑、检查点光门、计时牌、每日排行榜、领奖台、三字母昵称提交 | `CircuitArea.js:36-63,112-308,309-510,581-611,789-975,1094-1145,1246-1350,1351-1628` |
| behindTheScene（幕后） | 一堵"传送门石板"墙 | 星光+辉光的石板幕墙（靠近车会波动），交互点打开幕后说明菜单 | `BehindTheSceneArea.js:31-148`、`Geometries/PortalSlabsGeometry.js:4-10` |
| achievements（成就殿堂） | 瀑布与成就柱 | 三层瀑布（静水/水幕/粒子），石柱上的符文显示总进度；瀑布后面藏有成就点 | `AchievementsArea.js:23-35,37-203,205-288,330-343` |
| timeMachine（时光机） | 旧作电视 | 屏幕被撞会切换画面（旧作品集 / MGS 风格）并播提示音；交互点直接打开作者 2019 年老站 | `TimeMachineArea.js:18-42,44-109` |

补充两个重要事实：

1. **EasterArea（复活节）在本副本不可达**。类还在、交互点文案还写着 "Easter event"，但区域注册表里没有 easter、场景模型里没有 easter 节点、`Game.js` 也不会构造 `Easter`（`Areas.js:23-37`；`sources/index.html` 无 easter 菜单；`Game.js:70-216` 资源列表无 easter 资源）。当前版本走进去不会有任何内容。
2. **BlackFriday（黑色星期五）在本副本不可达**。玩法代码完整保留（找 6 个字符碎片、集齐出折扣码 `bf2024`），但没有任何地方 `new BlackFriday()`，样式文件也是注释状态（`BlackFriday/BlackFriday.js:138-251`；`sources/style/index.styl:1`）。

**触发/参与方式**

- 进入区域：开车越过该区域的圆柱包围圈即触发 `boundingIn`，离开触发 `boundingOut`（`Area.js:72-102`、`Zones.js:50-81`）；每个区域首次进入会记一个"到此一游"进度（如 `LandingArea.js:257-267`、`AltarArea.js:510-516`）。
- 区域内的玩法几乎都通过「交互点」触发：靠近（2.5 米内）自动展开标签，按 interact 执行（详见玩法点 6）。
- 少数区域是"环境触发"而非按钮：把厕所撞倒、把雕像撞倒、把祭坛走到底、把保龄球打全中、把 TV 撞一下、把箱子撞炸。

**证据**

- 区域注册表：`sources/Game/World/Areas/Areas.js:23-37`
- 交互点创建点全集（17 处）：`grep interactivePoints.create` → Landing×3、Easter×1、Social×9（8 链接+OnlyFans）、Achievements×1、Bowling×3、Projects×1、Cookie×1、Circuit×1、TimeMachine×1、Lab×1、BehindTheScene×1
- 各区域证据见上表"证据"列对应文件行段

---

## 玩法点 3：天气系统

**说明**

天气不是"选一个晴/雨"，而是一套**连续变化的数值**，由电脑时间自动算出来，玩家不能手动切换。共有 7 个数值：温度（-15~40）、湿度（0~1）、电场（-1~1）、云量（-1~1）、风（0~1）、雨（0~1）、雪（-1~1）（`Weather.js:24-126`）。其中雨 = 湿度×云量的重映射，雪 = 雨的强度 × 冰冻程度（温度低于 0℃ 才结冰）再减去温度高于 0℃ 的融雪量（`Weather.js:102-126`）。每条数值都会叠加一个以日为周期的噪声波动（`Weather.js:28-100`、`134-137`）。

有两种"强制天气"手段（代码里叫 override，可平滑过渡）：龙卷风启动时强制湿/云/风拉满、电场 0.5，持续 20 秒（`Tornado.js:156-178`）；赛道起跑时强制晴、无风（`CircuitArea.js:1414-1421`）。另有一套未接入的 FWA 场景也会用同样的 override（`SocialArea.js:205-279`，死代码）。

天气对**视觉**的影响：

- 雨：雨丝密度 = 雨量²（`RainLines.js:44-54`），雨丝长度/速度随雨量变化，下雪时雨丝会变成短慢的雪粒（`RainLines.js:56-97`）。
- 雪：地面积雪高度按"雪量 × 当日时间推进速度 ×10"累积（约每分钟上限），车轮压过的地方雪被抹掉，温度回到 0℃ 以上开始融化（`Snow.js:55-59`、`95-109`、`78-87`）。
- 水面：涟漪强度随温度降低而增强（0℃ 到 -3℃ 拉满）；温度降到 -5℃ 以下出现冰面贴图，同时生成一层真实的低摩擦冰碰撞体（摩擦从 0.5 降到 0.02），车会打滑（`WaterSurface.js:81-90`、`128-150`、`448-466`）；下雨时水面有溅落纹（雨量²，`WaterSurface.js:168-177`）。
- 风：风的强度映射为 0.1~1，驱动树叶/草/花摇摆、落叶飘动、空气舞者、横幅晃动、赛道旗帜（`Wind.js:51-60`、`Foliage.js:99-108`、`Grass.js:174-176`、`Flowers.js:134-143`、`Leaves.js:195-201`、`CircuitArea.js:1662-1672`）。风力还会以白色流线形式偶尔可视化一阵子（`WindLines.js:142-191`）。
- 雷：打雷概率 = max(云,0) × max(电场,0) × 湿度，每秒判一次（`Lightnings.js:41-44`、`466-492`）。

天气对**驾驶**的影响：主要就是冰面打滑（低摩擦）与爆炸/雷击/龙卷风的冲击（见玩法点 5）。雨、雪本身不改变车辆参数。

**触发/参与方式**

被动体验，不用操作。想主动看天气，可以用调试面板里的 Weather 覆盖条（`Weather.js:151-172`），或用环境变量 `VITE_DAY_CYCLE_PROGRESS` / `VITE_YEAR_CYCLE_PROGRESS` 固定时间进度（`sources/.env.example:5-6`，`.env` 未读取）。

**证据**

- `sources/Game/Weather.js:24-126,134-137,195-223`
- `sources/Game/World/RainLines.js:44-97`
- `sources/Game/World/Snow.js:55-59,78-87,95-109`
- `sources/Game/World/WaterSurface.js:81-90,128-150,168-177,448-466`
- `sources/Game/Wind.js:51-60`、`sources/Game/World/WindLines.js:142-191`
- `sources/Game/World/Lightnings.js:41-44`

---

## 玩法点 4：昼夜循环与季节（年循环）

**说明**

**昼夜 = 4 分钟一轮**（`DayCycles.js:16`），预设关键帧为：白天（0.00–0.15）→ 黄昏（0.25）→ 夜晚（0.35–0.60）→ 黎明（0.80）→ 白天（0.90）（`DayCycles.js:51-61`）。每个预设里打包了光照颜色/强度、阴影色、雾色、reveal 颜色/强度、温度、电场等（`DayCycles.js:4-9`）。另外有两个"区间事件"：night（0.25–0.70）和 deepNight（0.35–0.60）（`DayCycles.js:64-70`），供别的系统监听。

光照跟着昼夜走：方向光的方位角/仰角以 progress 做正弦摆动，偏移量 9/16 周期；灯色、强度、雾的近远都由预设插值（`Ligthing.js:185-193`、`211-213`；`Fog.js:41-49`）。所以"太阳/月亮"是同一盏灯在转。

**夜间会多出来的东西**：路灯玻璃亮起、周围出现萤火虫（`PoleLights.js:120-141`）；厕所区域的月亮可见（`ToiletArea.js:23-32`）；实验室烛火点燃（`LabArea.js:1126-1174`）；地图界面切夜景贴图（`Map.js:109-119`）；蟋蟀声、猫头鹰、狼、公鸡等环境音按 night/deepNight 开关（`Audio.js:290-405`）。

**季节 = 一年一轮，且用的是真实日期**：年循环时长为 365 天（`YearCycles.js:9`），当前进度直接取 `Date.now()/时长`（`Cycles/Cycles.js:23,50`），预设顺序为冬→春→夏→秋，每个季节给出叶量、温度、湿度、云量、风五个基准值（`YearCycles.js:14-19`）。影响包括：落叶粒子的数量（叶量 0.25→1 映射为 2^7→2^11 个，`Leaves.js:17-18`）和温度/湿度的季节基准（`Weather.js:28-55`）。

**特殊日期**：代码里没有任何"几月几日触发什么"的判断（全仓搜索 `getMonth/getDate/getDay` 无业务命中）。虽然 `static/christmas/` 有圣诞树/礼物模型、`Audio.js` 注册了圣诞铃声音轨，但都没有被引用；因此"圣诞节变样"在本副本**未接入**。

**触发/参与方式**

被动。想跳时间可用 `VITE_DAY_CYCLE_PROGRESS`（0~1）与 `VITE_YEAR_CYCLE_PROGRESS` 固定初始进度（`.env.example:5-6`）。

**证据**

- `sources/Game/Cycles/DayCycles.js:4-9,16,51-70`
- `sources/Game/Cycles/YearCycles.js:9,14-19`
- `sources/Game/Cycles/Cycles.js:23,50,143-251`
- `sources/Game/Ligthing.js:185-193,211-213`、`sources/Game/Fog.js:41-49`
- `sources/Game/World/PoleLights.js:120-141`、`sources/Game/World/Areas/ToiletArea.js:23-32`、`sources/Game/World/Areas/LabArea.js:1126-1174`、`sources/Game/Map.js:109-119`、`sources/Game/Audio.js:290-405`、`sources/Game/World/Leaves.js:14-18`

---

## 玩法点 5：特殊事件与彩蛋

### 5.1 科乐美秘技（已接入）

**说明**：经典序列 ↑↑↓↓←→←→ B A（键盘上 W/S 可替代方向键，最后一步 A 或 Q 均可）（`KonamiCode.js:13-24`）。触发后：车辆外观在"老学校款"和"默认款"之间交替切换（每次换一款），车身周围连放三团彩带，并解锁成就 `konami`（`KonamiCode.js:52-77`；成就描述见 `sources/data/achievements.js` "Up up down down…"）。它在游戏初始化时就挂上监听（`Game.js:193`）。

**触发/参与方式**：任意时刻按上述按键序列。

**证据**：`sources/Game/KonamiCode.js:13-24,52-77`、`sources/Game/Game.js:193`、`sources/Game/World/Confetti.js:66-71`（调用点）

### 5.2 龙卷风（末日 cataclysm）

**说明**：这是全服事件，不由本地触发。服务器通过 WebSocket 下发 `init` / `cataclysmUpdate`，字段 `cataclysmRunning` 为真就启动（`Tornado.js:121-141`）。启动效果：强度 20 秒线性拉满；沿一条样条曲线（由 `tornadoPathReferences.glb` 的参考点生成闭合 CatmullRom 路径）逆着时间绕场移动（`Tornado.js:47-76`、`202-213`、`220-224`）；同时强制天气为湿 1 / 云 1 / 风 1 / 电场 0.5，并把光照色调压成红紫黄昏（`Tornado.js:156-178`）。靠近龙卷风的车辆会被"吸过去+往上抬"，距离 20 米内开始受力、越近越强（`Tornado.js:233-253`）；被吸到足够近（力度>0.5）就解锁成就 `cataclysm`（`Tornado.js:238-242`）。视觉本体是一个抛物线扭曲的双面圆筒，Noise 驱动、顶端稀薄（`VisualTornado.js:13-31`、`54-151`、`163-169`）。

**触发/参与方式**：服务器开启期间开车靠近它（会被拽过去）。本地无法主动召唤（调试面板有 start/stop 按钮，需 debug 模式，`Tornado.js:39-44`）。

**证据**：`sources/Game/Tornado.js:39-76,116-141,143-200,202-253`、`sources/Game/World/VisualTornado.js:163-169`、`sources/Game/Server.js:105-114`

### 5.3 闪电（雷击）

**说明**：每个真实秒判一次。命中概率 = max(云,0)×max(电场,0)×湿度（`Lightnings.js:41-44`）。命中流程：先在玩家视野中心附近随机位置生成 5 秒的"聚集粒子"预告（`Lightnings.js:135-223`、`436`），随后落雷——播放近处雷声、生成闪电弧与爆炸粒子（`Lightnings.js:225-318`、`320-414`、`436-463`）。落雷点会触发一次"只作用于车辆"的爆炸冲击，冲力够大会进入**子弹时间**（`Explosions.js:26,33-79`；`Time.js:36-58`）。若车辆被这次雷劈中，解锁成就 `lightning`（`Lightnings.js:442-445`）。没命中的秒数也有概率只放一段远处雷声（`Lightnings.js:483-490`）。

**触发/参与方式**：阴天+高电场+高湿度时等着，或靠近雷击点。

**证据**：`sources/Game/World/Lightnings.js:26-45,135-223,225-414,416-492`、`sources/Game/Explosions.js:26-79`、`sources/Game/Time.js:36-58`

### 5.4 火焰球与爆炸箱

**说明**：世界里共有 **23** 个爆炸箱实例（`static/explosiveCrates/*.glb` 根节点实测 23；`ExplosiveCrates.js:28-59` 逐节点建 crate，id 0~22）。撞到箱子会先"咔哒"一声，0.4 秒后爆炸：生成一团火焰球（`Fireballs.js:33-107`）、对周围所有动态物体施加冲击（`Explosions.js:39-79`）、按箱子编号记录唯一进度（共 23 个，成就"Great Explosion Murder God Dynamight"目标硬编码 **20**——炸其中任意 20 个即可，见 `ExplosiveCrates.js:145-146`、`sources/data/achievements.js:100-104`）。爆炸同时会把冲击传给车辆，冲力超过阈值触发子弹时间（`Explosions.js:55-77`）。赛道起跑/结束时所有箱子会复位（`CircuitArea.js:1408-1409`、`1562-1563`）。

**触发/参与方式**：用车撞箱子；菜单"Reset"或复活时箱子集体复位。

**证据**：`sources/Game/World/ExplosiveCrates.js:28-59,123-189`、`sources/Game/World/Fireballs.js:33-107`、`sources/Game/Explosions.js:26-79`

### 5.5 低语 Whispers 与泡泡 Bubble

**说明**：低语是其他访客留在世界里的消息，最多同时存在 30 条（由 `VITE_WHISPERS_COUNT` 决定，示例值 30，`Whispers.js:16`；`.env.example:8`）。每条消息表现为地面上一团火焰（实例化平面 + 火焰贴图，`Whispers.js:53-98`）。当玩家走到某条低语 3 米以内，会浮出一个"对话泡泡"显示消息正文和发送者国旗（`Whispers.js:267-273`、`475-517`；泡泡实现 `Bubble.js:60-136,138-233`）。玩家自己也能留消息：按 T 打开"Leave a whisper"菜单，规则写得很清楚——人人可见、新消息挤掉旧消息（最多 30 条）、每人一条、可选国旗、禁止脏话、最多 30 字（`sources/index.html:640-652`；提交逻辑 `Whispers.js:302-330`）。消息内容由服务器存储与下发（`Whispers.js:239-265`；离线时不让发，`Whispers.js:332-338`）。

**触发/参与方式**：靠近火焰看泡泡；按 T 或菜单"whispers"发表。

**证据**：`sources/Game/World/Whispers.js:100-265,267-273,302-330,427-438,475-528`、`sources/Game/World/Bubble.js:138-233`、`sources/index.html:640-652`

### 5.6 五彩纸屑 Confetti

**说明**：纯庆祝特效，对象池 4 组、每组 500 片，`pop(位置, 半径, 高度)` 一次喷一组（`Confetti.js:22-31,143-183`）。喷射时机：解锁成就时、科乐美秘技时、保龄球全中时、赛道每过一个检查点时、比赛结束领奖台循环喷（调用点：`Achievements.js:444-448`、`KonamiCode.js:66-71`、`BowlingArea.js:595-600`、`CircuitArea.js:392-395,1109-1112`；未接入的 FWA 也用，`SocialArea.js:210-223`）。

**触发/参与方式**：完成上述行为即自动触发。

**证据**：`sources/Game/World/Confetti.js:45-183` 及上述调用点

### 5.7 复活节活动（本副本不可达）

**说明**：设计上是"找彩蛋换折扣"：菜单里列出若干彩蛋，每个有折扣、描述与使用次数（`Easter.js:13-134`），数据来自服务器 `init/easterUpdate` 的 `easterEggs`（`Easter.js:136-167`）。场景里原本应有一个"Easter event"交互点打开该菜单（`EasterArea.js:13-37`）。但本副本：区域注册表不含 easter（`Areas.js:23-37`）、`areas.glb` 无 easter 节点（静态解析）、`Game.js` 不构造 `Easter`、不加载 easter 资源（`Game.js:70-216`）。结论：**当前版本无复活节内容**。

**证据**：`sources/Game/Easter.js:13-167`、`sources/Game/World/Areas/EasterArea.js:13-37`、`sources/Game/World/Areas/Areas.js:23-37`、`sources/Game/Game.js:70-216`

### 5.8 黑色星期五（本副本不可达）

**说明**：设计上是"开车收集空中碎片换折扣码"：世界里散着 6 个字符碎片（拼出 `bf2024`），车顶天线始终指向最近的可收集碎片，靠到 2 米内自动吸附；集齐 6 个后弹出折扣链接面板（`BlackFriday.js:138-251`、`FragmentObject.js:55-94`）。但本副本没有任何地方构造 `BlackFriday`（`grep` 全仓仅样式注释命中），属于保留代码。

**证据**：`sources/Game/BlackFriday/BlackFriday.js:52-251`、`sources/Game/BlackFriday/FragmentObject.js:8-94`、`sources/style/index.styl:1`

### 5.9 其他小彩蛋/环境互动（一句话归类）

- 降落点篝火交互写的是"Res(e)t"：按下会重置整个世界的可动物体，2 秒后点燃篝火并播柴火声（`LandingArea.js:217-255`）。
- 祭坛是"献祭"：走进脚下死亡区（半径 2.5 米的球）→ 敲钟两声、光柱与粒子爆发、玩家死亡、全球献祭计数 +1 并上报服务器，解锁成就 `sacrifice`（`AltarArea.js:392-415,417-445`）。
- 厕所隔间可被撞倒（成就 `toiletDown`）、社交区雕像可被撞倒（成就 `statueDown`）（`ToiletArea.js:42-54`、`SocialArea.js:301-310`）。
- 保龄球全中 → 彩带 + 成就 `strike`，记分屏亮出 STRIKE（`BowlingArea.js:587-606`、`305-318`）。
- 时光机 TV 被撞会切换屏幕画面并播提示音（`TimeMachineArea.js:63-85`）。
- 瀑布后面藏着一个成就点（`waterfallZone`，`AchievementsArea.js:330-343`）。

**证据**：见各条括号内文件行号

---

## 玩法点 6：InteractivePoints 交互点机制

**说明**

交互点是这个世界统一的"可操作物件"入口：一个悬浮的菱形标记 + 一行文字标签（Amatic SC 手写字体，Canvas 绘制）。它本质是一个带回调的按钮，每个区域的关键玩法都挂在这种点上。

- 三种状态：`HIDDEN`（彻底隐身、不可点）、`CONCEALED`（收起状态，只显示一个小菱形，靠近才展开）、`OPEN`（展开状态，显示完整菱形+文字+按键图标）（`InteractivePoints.js:12-14,425-512`）。
- 两种对齐：标签在标记左/右（`InteractivePoints.js:9-10,286`）。
- 展开条件（满足其一）：玩家与点距离 < 2.5 米（`InteractivePoints.js:592-616`），或鼠标射线瞄准（球形感应半径 0.75 米，`InteractivePoints.js:349-351`）。
- 按键图标：键盘显示"回车"图标；手柄自动识别类型——PlayStation 显示十字键图标、Xbox 显示 A 键图标（`InteractivePoints.js:95-159`）；触屏模式不显示按键图标（`InteractivePoints.js:151-154`）。资源里还有 B 键与圆圈键图标，但代码从未使用（`sources/Game/Game.js:161-163` 只加载 3 种）。
- 执行方式：鼠标瞄准后点击；或按 interact 动作（Enter / E / F / 手柄 cross / 触屏"Interact"按钮）（`InteractivePoints.js:161-178`；按键注册见 `Player.js:237`、`index.html:70`）。
- 全局遮蔽：某些界面打开时会临时把所有交互点藏起来，关闭后恢复（`InteractivePoints.js:643-663`），例如项目/实验室/赛道进入时（`ProjectsArea.js:1333,1366`；`LabArea.js:1301,1366`；`CircuitArea.js:1366`）。

全量交互点清单（17 处，文本为代码字面量）：

| 交互点文本 | 所属区域 | 动作 | 证据 |
| --- | --- | --- | --- |
| Map | landing | 打开地图 | `LandingArea.js:43-66` |
| Controls | landing | 打开操作说明菜单 | `LandingArea.js:77-100` |
| Res(e)t | landing | 重置世界 + 点火 | `LandingArea.js:218-254` |
| （8 个链接名）X/Bluesky/Youtube/Mail/Twitch/GitHub/LinkedIn/Discord | social | 打开网址或 Discord 弹窗 | `SocialArea.js:34-75` |
| OnlyFans | social | 喷一个粉丝 | `SocialArea.js:172-196` |
| Projects | projects | 进入项目展厅 | `ProjectsArea.js:86-110` |
| Lab | lab | 进入实验展厅 | `LabArea.js:89-113` |
| Accept cookie | cookie | 弹饼干 + 计数 | `CookieArea.js:269-293` |
| （棋盘）Restart | bowling | 复位保龄球 | `BowlingArea.js:225-249` |
| Bumpers | bowling | 升降护栏 | `BowlingArea.js:386-408` |
| Change song | bowling | 切歌 | `BowlingArea.js:479-504` |
| Start race! | circuit | 开始比赛 | `CircuitArea.js:581-611` |
| Behind the scene | behindTheScene | 打开幕后菜单 | `BehindTheSceneArea.js:117-142` |
| Achievements | achievements | 打开成就菜单 | `AchievementsArea.js:290-321` |
| Time Machine | timeMachine | 打开作者 2019 年老站 | `TimeMachineArea.js:18-42` |
| Easter event | easter（未接入） | 打开复活节菜单 | `EasterArea.js:13-37` |

**触发/参与方式**：靠近自动展开 → 按 interact。已建成区域里"没有交互点"的区域行为（撞倒、全中、献祭、撞电视、撞箱子）走的是各自的碰撞/区域检测，不经过这套机制。

**证据**：`sources/Game/InteractivePoints.js:9-14,95-178,180-344,349-384,390-536,541-559,576-663`、调用点见上表

---

## 玩法点 7：开场流程（标题 → Intro → 正式世界）

**说明**

严格说没有"标题画面"：页面打开后浏览器标签页标题会变成 `Bruno🚗🌳🌳…` 的字符动画，小车随车速在树之间前进（`Title.js:9-16,24-90`）。真正的开场是 3D 里的"reveal"仪式：

1. **加载圈**：世界先用少量资源起一个紫色圆环，进度随资源加载填充（`World/Intro.js:51-114`；进度由 `Game.js:175-179` 回调）。
2. **步骤 0（资源齐 + 3 秒后自动）**：圆环收缩消失 → 地面显示出紫色网格遮罩 → 一道 reveal 冲击波从出生点扩散（3.5 米）→ 镜头从近景推到高空 → 操作提示牌与静音按钮弹出（`Reveal.js:46-148`；网格显隐 `Grid.js:91-101`）。这一步玩家什么都不用做。
3. **等待玩家确认**：点击提示牌（射线球半径 3.5 米）或按 Enter/W/D/↑/↓/手柄 cross 继续（`Reveal.js:120-146`）。URL 带 `skip` 时自动快进，速度 ×4（`Reveal.js:48,100-103`）。
4. **步骤 1**：初始化音频、放 reveal 音效、冲击波扩大到 30 米、隐藏提示牌、输入模式切到 wandering、镜头焦点锁定车辆并拉到最远（`Reveal.js:149-210`）。
5. **步骤 2**：恢复所有交互点、创建低语系统、销毁开场网格与圆环、把转场布盖到最上层、启动服务器连接、尝试 preopen 菜单（`Reveal.js:211-227`；`Game.js:206-209`）。

**界面开关顺序**（ClosingManager）：Esc / 手柄十字 = 依次尝试：关低语旗子选择 → 关赛道旗子选择 → 关弹窗 → 关菜单 → 比赛中打开赛道菜单 → 关项目/实验室 → 都没开则打开主菜单；手柄 Start = 暂停（开/关 home 菜单）（`ClosingManager.js:15-73`）。转场用一块全屏图案"擦除布"（`Overlay.js:114-142`）。通知是右上角队列卡片，可点击跳转，同 id 去重（`Notifications.js:59-175`）。

**触发/参与方式**：打开网页即自动进入；步骤 0 之后需要一次点击/按键确认。

**证据**：`sources/Game/Title.js:24-90`、`sources/Game/World/Intro.js:23-114,116-200,261-309,311-342`、`sources/Game/Reveal.js:46-230`、`sources/Game/Game.js:97-115,175-179,206-209`、`sources/Game/ClosingManager.js:15-73`、`sources/Game/Overlay.js:114-142`、`sources/Game/Notifications.js:59-175`

---

## 玩法点 8：传送 / 出入场 / 卡死自救

**说明**

世界里**没有区域之间的传送门**。名字里带 "Portal" 的 `PortalSlabsGeometry` 只是幕后区那堵装饰石板墙的几何体（8 个三角面组成的盒子板，`PortalSlabsGeometry.js:4-10`；仅 `BehindTheSceneArea.js:48` 使用），不传送任何东西。

可用的"位移"手段有这些：

- **地图图钉传送**：打开地图（M 键或右上按钮），点击任一图钉 → 全屏转场后玩家在该重生点复活（`Map.js:80-87`；按钮 `Map.js:122-134`、按键 `Map.js:136-152`）。
- **手动重生**：R 键 / 手柄 Select → 送到离当前位置最近的重生点（`Player.js:227,469-488`）。选项面板里的"I'm stuck! Respawn"做同一件事（`Options.js:42-51`）。
- **卡死自救**：车辆被判定卡住时，触屏按钮区出现"Unstuck"，点了就重生（`Player.js:395-409`）。
- **翻车自救**：翻车后约 3 秒自动跳起翻正，长时间翻车有成就（`Player.js:345-393`）。
- **死亡复活**：在祭坛被献祭后约 2 秒自动在最近重生点复活（`Player.js:490-501`）。
- **赛道内**：R 键随时重启比赛；跌出赛道（y 低于阈值）自动送回到最后一个检查点（`CircuitArea.js:655-709`、`1646-1660`、`1466-1500` 的重启绑定见 `655-668`）。
- **世界边界**：岛缘外是深水，基岩平台（跟随玩家的水下平台）从下方接住车，不存在"掉出世界"（`Floor.js:155-208`）。

**触发/参与方式**：见上；全部需要玩家主动操作或系统自动兜底，没有自动跨区传送。

**证据**：`sources/Game/Map.js:43-56,80-87,122-152`、`sources/Game/Player.js:227,345-393,395-409,469-501`、`sources/Game/Options.js:42-51`、`sources/Game/World/Floor.js:155-208`、`sources/Game/World/Areas/CircuitArea.js:655-709,1646-1660`、`sources/Game/Geometries/PortalSlabsGeometry.js:4-10`

---

## 玩法点 9：纯装饰性内容（一句话归类）

以下系统只负责"好看/好听"，不产生玩法目标：

- **积雪 Snow**：地面积雪随下雪量累积、被车轮抹除、随温度融化（`Snow.js:55-109`）。
- **雨丝 RainLines**：雨/雪的可视线条，密度=雨量²，下雪时退化为短慢雪粒（`RainLines.js:44-97`）。
- **风线 WindLines**：偶尔出现的风力白色流线（`WindLines.js:60-191`）。
- **落叶 Leaves**：GPU 计算的落叶/花瓣粒子，会被车、爆炸推动（`Leaves.js:171-305`）。
- **植被 Trees/Bushes/Foliage/Grass/Flowers**：三种树（桦/橡/樱，`World.js:69-71`）、灌木、草叶、花，随风摇摆，靠近车辆时树叶半透明化（`Foliage.js:114-128`）。
- **道具 Lanterns/Benches/Bricks/Fences**：可撞动的动态小物件，带碰撞音效（各自文件 `:26-55` 区间）。
- **火焰球 Fireballs**：爆炸的视觉火球（`Fireballs.js:33-107`）。
- **闪电 Lightnings**：视觉电弧与粒子（`Lightnings.js:225-414`），同时承载雷击事件。
- **彩带 Confetti / 泡泡 Bubble**：庆祝与消息展示特效（见玩法点 5.5/5.6）。
- **开场网格 Grid**：紫色网格遮罩，只在 reveal 步骤 0~2 之间存在，随后销毁（`Grid.js:91-101`；`Reveal.js:57,216`）。
- **灯光 PoleLights/灯笼 Lanterns/路灯萤火虫**：夜间点亮（`PoleLights.js:120-141`）。

**证据**：对应文件已在文内标注。

---

## 已读文件清单

> 行数为本机 `wc -l` 结果；标注"部分"者为分段精读（已覆盖与结论相关的段落）。

| 文件 | 行数 | 读取方式 |
| --- | --- | --- |
| sources/Game/World/World.js | 244 | 全文 |
| sources/Game/Terrain.js | 132 | 全文 |
| sources/Game/World/Floor.js | 209 | 全文 |
| sources/Game/World/Scenery.js | 118 | 全文 |
| sources/Game/World/WaterSurface.js | 467 | 全文 |
| sources/Game/World/Grid.js | 101 | 全文 |
| sources/Game/Fog.js | 49 | 全文 |
| sources/Game/Reveal.js | 236 | 全文 |
| sources/Game/Ligthing.js | 214 | 全文 |
| sources/Game/Zones.js | 81 | 全文 |
| sources/Game/World/Areas/Areas.js | 81 | 全文 |
| sources/Game/World/Areas/Area.js | 177 | 全文 |
| sources/Game/World/Areas/LandingArea.js | 272 | 全文 |
| sources/Game/World/Areas/CareerArea.js | 375 | 全文 |
| sources/Game/World/Areas/SocialArea.js | 317 | 全文 |
| sources/Game/World/Areas/ProjectsArea.js | 1555 | 部分（结构+交互点/开合/黑板/烤箱/铁砧等段落） |
| sources/Game/World/Areas/LabArea.js | 1458 | 部分（交互点/摆锤/黑板/烛火/大锅/传送带段落） |
| sources/Game/World/Areas/CookieArea.js | 528 | 全文 |
| sources/Game/World/Areas/AltarArea.js | 516 | 全文 |
| sources/Game/World/Areas/ToiletArea.js | 54 | 全文 |
| sources/Game/World/Areas/BowlingArea.js | 644 | 全文 |
| sources/Game/World/Areas/CircuitArea.js | 1690 | 部分（计时/检查点/交互点/复活/领奖台/排行榜/结算/重启/完赛） |
| sources/Game/World/Areas/BehindTheSceneArea.js | 167 | 全文 |
| sources/Game/World/Areas/AchievementsArea.js | 348 | 全文 |
| sources/Game/World/Areas/TimeMachineArea.js | 117 | 全文 |
| sources/Game/World/Areas/EasterArea.js | 37 | 全文（确认未接入） |
| sources/Game/Weather.js | 229 | 全文 |
| sources/Game/Cycles/Cycles.js | 311 | 全文 |
| sources/Game/Cycles/DayCycles.js | 70 | 全文 |
| sources/Game/Cycles/YearCycles.js | 29 | 全文 |
| sources/Game/Wind.js | 77 | 全文 |
| sources/Game/Tornado.js | 255 | 全文 |
| sources/Game/World/VisualTornado.js | 170 | 全文 |
| sources/Game/Events.js | 64 | 全文 |
| sources/Game/Easter.js | 169 | 全文（确认未接入） |
| sources/Game/BlackFriday/BlackFriday.js | 251 | 全文（确认未接入） |
| sources/Game/BlackFriday/FragmentObject.js | 94 | 全文 |
| sources/Game/KonamiCode.js | 77 | 全文 |
| sources/Game/InteractivePoints.js | 663 | 全文 |
| sources/Game/World/Trees.js | 120 | 全文 |
| sources/Game/World/Bushes.js | 27 | 全文 |
| sources/Game/World/Foliage.js | 219 | 全文 |
| sources/Game/World/Grass.js | 210 | 全文 |
| sources/Game/World/Leaves.js | 305 | 全文 |
| sources/Game/World/Flowers.js | 177 | 全文 |
| sources/Game/World/Lanterns.js | 69 | 全文 |
| sources/Game/World/PoleLights.js | 141 | 全文 |
| sources/Game/World/Benches.js | 63 | 全文 |
| sources/Game/World/Bricks.js | 64 | 全文 |
| sources/Game/World/Fences.js | 66 | 全文 |
| sources/Game/World/ExplosiveCrates.js | 189 | 全文 |
| sources/Game/World/Whispers.js | 528 | 全文 |
| sources/Game/World/Bubble.js | 283 | 全文 |
| sources/Game/World/Confetti.js | 183 | 全文 |
| sources/Game/World/Fireballs.js | 107 | 全文 |
| sources/Game/World/Lightnings.js | 492 | 全文 |
| sources/Game/World/RainLines.js | 257 | 部分（前 120 行+绑定段） |
| sources/Game/World/Snow.js | 475 | 部分（前 140 行+高度/累积逻辑） |
| sources/Game/World/WindLines.js | 191 | 全文 |
| sources/Game/Title.js | 104 | 全文 |
| sources/Game/World/Intro.js | 342 | 全文 |
| sources/Game/ClosingManager.js | 109 | 全文 |
| sources/Game/Notifications.js | 175 | 全文 |
| sources/Game/Overlay.js | 142 | 全文 |
| sources/Game/Map.js | 192 | 全文 |
| sources/Game/Player.js | 676 | 全文 |
| sources/Game/Respawns.js | 67 | 全文 |
| sources/Game/Server.js | 132 | 全文 |
| sources/Game/Options.js | 117 | 全文 |
| sources/Game/Menu.js | 284 | 部分（导航/打开关闭/preopen） |
| sources/Game/Game.js | 276 | 全文 |
| sources/Game/Water.js | 26 | 全文 |
| sources/Game/Time.js | 84 | 全文 |
| sources/Game/Explosions.js | 81 | 全文 |
| sources/Game/View.js | 1233 | 仅 grep 相机模式常量（MODE_DEFAULT/FREE/CHASE） |
| sources/Game/Geometries/PortalSlabsGeometry.js | 172 | 部分（头部） |
| sources/index.html | 903 | 全文（UI 结构/文案） |
| sources/data/social.js | 9 | 全文 |
| sources/data/lab.js | 79 | 全文 |
| sources/data/projects.js | 161 | 部分（首部条目） |
| sources/data/achievements.js | 238 | 全文 |
| sources/style/index.styl | — | 仅首行（blackFriday 注释） |
| static/areas/areas.glb、static/respawns/respawnsReferences.glb | — | Node 解析 glTF JSON chunk 取节点名 |

---

## 未验证/存疑清单

1. **Easter / BlackFriday 的"不可达"结论基于静态检索**：确认了 `Game.js` 未构造、区域列表未注册、资源未加载、样式被注释；但未运行游戏做实机验证（本任务为只读调研）。若后续有人把它们接回，需重新核对。
2. **各区域的精确坐标与包围半径未逐个实测**：区域存在性用 GLB 节点名 + `Area.js` 通用逻辑核对，运行时打印各区域 `zone.radius` 未完成。
3. **5 个不在地图上的重生点用途未验证**：`respawnBridge`、`respawnControls`、`respawnBonfire`、`respawnOnlyFans`、`respawnTest` 不在 `Map.js:43-56` 的图钉列表中，推测供区域内部逻辑或调试使用（如 bonfire 可能对应篝火），未找到明确调用点。
4. **服务器端逻辑不可见**：cataclysm（龙卷风）、cookies、whispers、circuit 排行榜的服务端结算只确认了客户端协议字段（`type` 名称），实现不在本仓库。
5. **intro 提示牌与 loading 圈上的文字内容不可读**：那些文案在 `.ktx` 贴图上（`static/intro/*.ktx`），代码只负责按输入设备切换贴图；具体提示语未验证。
6. **VITE_DAY_CYCLE_PROGRESS / VITE_YEAR_CYCLE_PROGRESS / VITE_WHISPERS_COUNT 的运行时效果未实测**：仅确认读取位置（`DayCycles.js:15`、`YearCycles.js:8`、`Whispers.js:16`），未改 `.env` 做实验（约束禁止读取 `.env`）。
7. **环境音乐的换歌逻辑只读到注册**：播放列表 3 首歌、按 `Date.now()/180s` 取模选曲（`Audio.js:164`），实际听感与淡入淡出未验证。
8. **Christmas 资源与 jingleBells 音轨未接入的原因未验证**：`static/christmas/*` 与 `Audio.js:409-410` 均无引用方，推测为上游遗留或待启用内容。
9. **`<Text>` 渲染类内容（项目/实验室图片文字）依赖运行时纹理**，条目文案未逐条摘录；本清单只确认结构与数量（projects 条目数=projectsData.length，lab=13 条，`sources/data/lab.js:1-79`）。
