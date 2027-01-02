# 事实清单：目标、收集与进度（folio-2025）

> 调研范围：成就系统、各「目标型」区域、街机小玩法、统计/监测、存档与设置、新手引导。
> 口径：只写源码里能指到的结论；行号为该结论在**当前工作区**文件中的位置。UI 文案按原文摘录，中文只作解释。
> 本文对应任务书 T1c，交付物供 T2 汇总使用。

## 总览（先给结论）

- 这是一个「开小车逛作品集」的开放世界：核心收集是 **38 个成就条目**（分属 33 组，其中 cookie、distanceDriven 各有多档阶梯），集满后记录「通关用时」（但 `hacker` 一条按设计永远拿不到，理论最高 37/38）；成就进度存在浏览器本地（`localStorage`），不需要登录。
- 成就不是「打勾清单」一种形态：有**计数类**（按喇叭 10 次）、**阶梯类**（里程 1/10/100 公里、饼干 1/10/100/1000 个）、**收集类（Unique）**（逛遍 13 个区域、看完 8 个项目 / 13 个实验、炸掉任意 20 个爆炸桶——世界里共有 23 个，必须逐个不重复）、**单次事件类**（下水、被雷劈、献祭、撞倒雕像等）。
- 成就解锁有即时反馈：撒花 + 音效 + 右上角通知（点击直接打开成就菜单）；另有 **6 档车身涂装奖励**，按累计成就数自动解锁（0/8/15/23/30/38，由公式算出），可在成就页点击切换。
- 世界里真正「有目标」的地方：成就之柱（区域中心）、职业墙、项目/实验室浏览、赛道计时排行榜、保龄球、饼干摊、祭坛全球计数器；其余多为观赏或单次彩蛋。
- 在线功能（排行榜、低语、全球饼干/灾难计数）依赖一个 WebSocket 服务器（地址来自构建变量 `VITE_SERVER_URL`）；离线时这些功能不可用，但成就与主线玩法不受影响。

---

## 玩法点 1：成就系统总览（数量 / 机制 / 反馈 / 奖励）

### 说明

成就数据是「按组分」的：同名条目共享一条进度条，进度到顶即达成。数据共 **38 条**（`sources/data/achievements.js:6-237`），其中 4 组带 `unique` 标记（`sources/data/achievements.js:12-18,19-25,26-32,99-105`），这 4 组的进度是一个**集合（Set）**，每收集一个不同对象才算一步（`sources/Game/Achievements.js:295-306`），所以「逛遍所有区域」必须真的每个区域都去到，不能靠反复刷同一个。

进度与成就是否已达成，全部持久化在浏览器本地：键 `achievements`（`sources/Game/Achievements.js:46-76`）。首次进入没有存档时按 0 计算（`sources/Game/Achievements.js:67-75`）。另存三个时间/选择键：`achievementsTimeStart`、`achievementsTimeEnd`、`achievementsReward`（`sources/Game/Achievements.js:95-111,211-217,242`）。

顶部有「已完成 / 总数」和「本次用时」显示；当 38 条全部完成，会记录从本轮开始到全达成的时间并给进度条加上完成态样式（`sources/Game/Achievements.js:113-149`）。这个「一轮」的计时起点会在点「Reset achievements」时重置（`sources/Game/Achievements.js:152-164`）。

### 达成/参与方式

玩家在世界里做各种动作，由各处代码调用 `setProgress`（设定值）或 `addProgress`（累加 1）来推进（`sources/Game/Achievements.js:549-577`）。触发点散布在区域、玩家物理、天气、服务器消息里，下文逐条给出。

解锁瞬间的反馈（非静音路径）：

1. 成就条目加上已完成样式（`sources/Game/Achievements.js:433-437`）；
2. 在玩家当前位置撒 3 次彩纸（`sources/Game/Achievements.js:443-449`）；
3. 播放「Money Reward 2」音效（`sources/Game/Achievements.js:451-452,494-500`）；
4. 弹出通知卡片，4 秒后消失，点击可直接打开成就菜单（`sources/Game/Achievements.js:454-478`）。

**奖励（涂装）**：成就页下方有 6 个奖励格（红/橙/白/黑/火焰/深渊），红色默认解锁，其余按「累计成就数 ÷ 总数」的固定阈值解锁；解锁前带锁和 tooltip 显示门槛数字（`sources/index.html:531-572`、`sources/Game/Achievements.js:178-206,250-288`）。阈值由公式 `round(i/(6-1)*38)` 得出，即 **0 / 8 / 15 / 23 / 30 / 38**。点击已解锁的奖励会把车身涂装切成对应颜色（`sources/Game/Achievements.js:188-198,221-248`），并发事件让车辆应用（`sources/Game/World/VisualVehicle.js:293-302`）。选择会记住（`localStorage['achievementsReward']`）。

**隐藏/特殊**：`hacker`（“Hacker”，描述原文 “This one can’t be achieved.”）在全库中没有任何触发调用，属于永远拿不到的彩蛋条目（`sources/data/achievements.js:232-237`；全库检索无 `setProgress('hacker')`）。另有若干注释掉的成就（如速度、后轮）未启用（`sources/Game/Player.js:652-656` 速度成就整段注释、`sources/Game/Player.js:412-442` 后轮成就整段注释）。

**重置**：成就页有「Reset achievements」按钮，需要连点 3 次确认（文案依次变为 Are you sure? / Definitely? / Done!），会把所有组成绩清零、里程归零、重计一轮时间（`sources/Game/Achievements.js:511-547,579-614`）。

### 证据

- 数据总量与分组读取：`sources/data/achievements.js:4-238`
- Unique → Set：`sources/Game/Achievements.js:295-306`
- 存档读写：`sources/Game/Achievements.js:42-76`
- 总进度/全达成计时：`sources/Game/Achievements.js:78-167`
- 解锁反馈四件套：`sources/Game/Achievements.js:433-480`
- 奖励门槛与应用：`sources/Game/Achievements.js:169-289`、`sources/Game/World/VisualVehicle.js:293-302`
- 奖励格子 HTML：`sources/index.html:531-572`

---

## 玩法点 2：成就清单（38 条全表）

说明：「目标」列中，`N` 表示计数/阶梯的终点值；Unique 组的「目标」是收集对象总数。「怎么玩」为中文解释，「触发证据」指向实际调用处。

| # | key | 成就名（原文） | 原文描述 | 目标 | 怎么玩（中文） | 触发证据 |
|---|---|---|---|---|---|---|
| 1 | landingLeave | I’m going on an adventure! | Get out of the landing area. | 1 | 把车开出出生平台 | `sources/Game/World/Areas/LandingArea.js:263-266` |
| 2 | areas | Traveler | Vist every area.（原文拼写如此） | 13（Unique） | 13 个区域每个都进去一次 | `sources/Game/Achievements.js:295-306`；各区域 `boundingIn` 调用（见玩法点 4–14） |
| 3 | projects | But can you fix the wifi? | Check every project in the **projects** area. | 8（Unique，= `projectsData.length`） | 在项目区逐个打开 8 个项目 | `sources/data/projects.js:1-161`；`sources/Game/World/Areas/ProjectsArea.js:1357,1513` |
| 4 | lab | I'm a bit of a scientist myself | Check every project in the **lab** area. | 13（Unique） | 在实验区逐个打开 13 个实验 | `sources/Game/World/Areas/LabArea.js:1332,1449` |
| 5 | cookie | Wake & bake | Accept **1** cookies. | 1 | 在饼干摊接受 1 块饼干 | `sources/Game/World/Areas/CookieArea.js:500` |
| 6 | cookie | Making some dough | Accept **10** cookies. | 10 | 同上，累计 10 | 同上 |
| 7 | cookie | So baked right now | Accept **100** cookies. | 100 | 同上，累计 100 | 同上 |
| 8 | cookie | Cookie Clicker | Accept **1000** cookies. | 1000 | 同上，累计 1000 | 同上 |
| 9 | whisper | It's About Sending A Message | Post a whisper. | 1 | 用「低语」功能发一条留言（需联网） | `sources/Game/World/Whispers.js:302-330` |
| 10 | sea | Under the sea | Go make friend with the fishes. | 1 | 把车开到离世界中心 120 米以外（下海） | `sources/Game/Player.js:642-645` |
| 11 | upsideDown | Turtle | Get upside down. | 1 | 翻车倒扣后自动复位（倒扣程度 >0.75 才计数） | `sources/Game/Player.js:366-378` |
| 12 | frontFlip | Teeth first | Do a front flip and land on your 4 wheels. | 1 | 前空翻并四轮着地 | `sources/Game/Player.js:444-453` |
| 13 | backFlip | Flip of faith | Do a back flip and land on your 4 wheels. | 1 | 后空翻并四轮着地 | `sources/Game/Player.js:444-453` |
| 14 | suspensions | Lowrider | Use the vehicle suspensions. | 4 | 用 directional 悬挂键（不含跳跃）累计 4 次 | `sources/Game/Player.js:266-289` |
| 15 | honk | Honk | Honk me like one of your french driver. | 10 | 鸣笛累计 10 次 | `sources/Game/Player.js:503-520` |
| 16 | explosiveCrates | Great Explosion Murder God Dynamight | Blow up every explosive crate. | 20（Unique） | 世界里共有 23 个爆炸桶，撞炸其中任意 20 个（每个只算一次） | `sources/Game/World/ExplosiveCrates.js:30-52,146`；`sources/data/achievements.js:99-105` |
| 17 | goHigh | Limit the sky | Reach **15 meters** high. | 15 | 车底高度达到 15 米 | `sources/Game/Player.js:647-650` |
| 18 | strike | F*** it, dude. Let's go bowling | Accomplished a strike. | 1 | 保龄球一回合击倒全部瓶 | `sources/Game/World/Areas/BowlingArea.js:581-605` |
| 19 | toiletDown | Do not disturb | Knock down the latrine. | 1 | 把厕所隔间撞倒 | `sources/Game/World/Areas/ToiletArea.js:42-53` |
| 20 | circuitFinish | Participation medal | Finish a race. | 1 | 在赛道完成一整圈比赛 | `sources/Game/World/Areas/CircuitArea.js:1587-1590` |
| 21 | circuitFinishFast | KA-CHOW! | Finish a race in less than **30s**. | 1 | 30 秒内完成比赛 | `sources/Game/World/Areas/CircuitArea.js:1592-1593` |
| 22 | circuitLeaderboard | Early Bird gets the Worm | Make it to the leaderboard. | 1 | 完赛后输入 3 字母昵称提交成绩进前十（需联网） | `sources/Game/World/Areas/CircuitArea.js:1283-1303` |
| 23 | fullDay | Don’t you have work to do? | Spend a full day cycle here in one go. | 1 | 连续在线时长超过一昼夜（一昼夜 = 240 秒） | `sources/Game/Player.js:636-640`；`sources/Game/Cycles/DayCycles.js:16`（`super(..., 4 * 60, ...)`） |
| 24 | distanceDriven | Baby step | Drive 1km. | 1km | 累计行驶 1 公里 | `sources/Game/Player.js:658-675` |
| 25 | distanceDriven | Are we there yet? | Drive 10km. | 10km | 累计 10 公里 | 同上 |
| 26 | distanceDriven | Honey, I’m home! | Drive 100km. | 100km | 累计 100 公里 | 同上 |
| 27 | sacrifice | One for the god of Chaos | Sacrifice yourself into the altar. | 1 | 开车冲进祭坛中央的光柱「献祭」 | `sources/Game/World/Areas/AltarArea.js:392-414` |
| 28 | cataclysm | Witness me! | Witness a cataclysm | 1 | 靠近龙卷风（距离足够近）亲眼见证灾难 | `sources/Game/Tornado.js:236-242` |
| 29 | weatherSnow | Do you want to build a snowman? | Witness snowy weather. | 1 | 在雪天且已正式进入游戏后仍在下雪 | `sources/Game/World/Snow.js:433-437` |
| 30 | weatherRain | I’m singing in the rain | Witness a rainy weather. | 1 | 看到下雨（雨强达到阈值） | `sources/Game/World/RainLines.js:241-245` |
| 31 | lightning | 1.21 Gigawatts! | Get hit by a lightning. | 1 | 被闪电劈中（且已进入正式游玩阶段） | `sources/Game/World/Lightnings.js:443-446` |
| 32 | waterfall | Gamer instinct | What did you expect? A treasure? | 1 | 走到成就柱后面瀑布后的水帘区域 | `sources/Game/World/Areas/AchievementsArea.js:330-342` |
| 33 | fan | You’re my only fan | Spawn a fan. | 1 | 在社交区「OnlyFans」互动点召唤一个粉丝 | `sources/Game/World/Areas/SocialArea.js:137-169` |
| 34 | reset | Clean your room | Put back everything as it was. | 1 | 使用「重置」（菜单 Options 或出生点篝火）把世界复原 | `sources/Game/Game.js:218-273`（成就设在 `:268-272`） |
| 35 | statueDown | Revolution! | Tear that statue down. | 1 | 把社交区的雕像撞倒 | `sources/Game/World/Areas/SocialArea.js:301-309` |
| 36 | konami | Up up down down… | You know the rest. | 1 | 输入科纳米秘籍（↑↑↓↓←→←→ B A）换车 | `sources/Game/KonamiCode.js:13-24,52-77` |
| 37 | debug | It's not a bug, it's a feature | Access the debug UI. | 1 | 用 `#debug` 打开调试面板（自动获得） | `sources/Game/Debug.js:11-24`；`sources/Game/Game.js:211-215` |
| 38 | hacker | Hacker | This one can’t be achieved. | 1 | 无法获得（无任何触发） | `sources/data/achievements.js:232-237` |

补充口径：

- 「撞东西」没有独立成就；碰撞类目标就是 16 号（爆炸桶）与 19/35（撞倒厕所、撞倒雕像）。
- 「下水」= 10 号，判定是**离世界中心水平距离 > 120**（`sources/Game/Player.js:643`），不是「车入水」的浮力判定。
- 「翻车」= 11 号，且要求倒扣比例超过 0.75 后才在自动翻转时计数（`sources/Game/Player.js:376-377`）。

---

## 玩法点 3：成就之柱区域（AchievementsArea，13 区之一）

### 说明

一座悬浮石碑 + 瀑布的区域。碑身周围飘着与成就总数相同的「符文」，已完成的成就对应的符文会从橙色变成蓝色，视觉上就是全服可见的进度条（`sources/Game/World/Areas/AchievementsArea.js:205-288`）。这里没有小游戏，定位是「成就系统的实体化展示 + 快捷入口」。

### 达成/参与方式

- 靠近互动点（文案 `Achievements`）打开成就菜单（`sources/Game/World/Areas/AchievementsArea.js:290-321`）。
- 走进瀑布正后方的水帘区 → 解锁 32 号「Gamer instinct」（`sources/Game/World/Areas/AchievementsArea.js:330-342`）。
- 进入该区域即计入 2 号「Traveler」的收集（`sources/Game/World/Areas/AchievementsArea.js:323-328`）。

### 证据

`sources/Game/World/Areas/AchievementsArea.js:10-21`（构造）、`:290-321`（互动点）、`:323-343`（成就）

---

## 玩法点 4：职业经历墙（CareerArea）

### 说明

一条「石头长出来」的时间轴：每条经历是一块刻了年份与雇主/角色图案的石碑，车开过时石碑升起、刻字显现（`sources/Game/World/Areas/CareerArea.js:63-149,268-353`）。场景里还有一个会随位置跳动的四位数年份计数器，从 2008 年开始（`sources/Game/World/Areas/CareerArea.js:151-258,355-374`）。素材是 6 张经历图：Freelancer、Hetic、IRL Teacher、Immersive Garden、Online Teacher、Uzik（`static/career/` 下 6 组 `.ktx/.png`，命名 `career<公司>.ktx`）。

### 达成/参与方式

纯观赏，无互动点、无收集物；只要开进该区域就计入 2 号「Traveler」（`sources/Game/World/Areas/CareerArea.js:260-266`）。查看方式就是「把车开到墙前慢慢开过」，石碑会依次升起展示。

### 证据

`sources/Game/World/Areas/CareerArea.js:23-27,63-149,151-258,268-375`；`static/career/`

---

## 玩法点 5：项目作品区（ProjectsArea）

### 说明

一个「影院式」浏览模式：互动点文案 `Projects`（`sources/Game/World/Areas/ProjectsArea.js:86-110`）。进入后镜头切到固定机位、车辆暂时停用，屏幕变成一本作品画册（`sources/Game/World/Areas/ProjectsArea.js:1296-1358`）。

展示内容来自 `sources/data/projects.js`（**8 件在展作品**，另有 1 件 Chartogne Taillet 被整段注释未展出）：Three.js Journey、Bonhomme | 10 ans、Madbox、Luni、Scout、Prior Holdings、Orano、Citrix / Redbull。每件含：标题、角色/公司（attributes）、获奖标记（distinctions：awwwards / fwa / cssda）、3–5 张截图轮播、外链 URL（`sources/data/projects.js:1-161`；界面渲染 `sources/Game/World/Areas/ProjectsArea.js:254-1103`）。成就目标值直接取 `projectsData.length`（`sources/data/achievements.js:19-25`），所以是 8。

### 达成/参与方式

- 打开画册即记录当前这件作品为「已看」；左右切换作品同样记录（`sources/Game/World/Areas/ProjectsArea.js:1356-1357,1511-1513`）。8 件全看过 → 3 号「But can you fix the wifi?」。
- 操作：左/右（或手柄 L2/R2、方向盘）切图与切项目，`interact` 打开外链，关闭键退出（`sources/Game/World/Areas/ProjectsArea.js:112-174`）。
- 进区域即计入「Traveler」（`sources/Game/World/Areas/ProjectsArea.js:1288-1293`）。

### 证据

`sources/Game/World/Areas/ProjectsArea.js:86-110,112-174,1296-1358,1472-1513`；`sources/data/projects.js:1-161`

---

## 玩法点 6：实验室（LabArea）

### 说明

结构与项目区同构（同一套「影院浏览」骨架），但内容是 13 个技术实验/小作品：Black Hole、Infinite World、My Room in 3D、Particles System、Stylized Low Poly、Holographic terrain、Woodkid Volcano Robot、Bounce Friday、VFX flames、VFX tornado、DOOM Portal、Organic Sphere、Attractors（`sources/data/lab.js:1-79`）。每个条目含名称、外链、大图与缩略图。

与项目区的差别：实验室多了一条「缩略图滚动条」用于快速定位（`sources/Game/World/Areas/LabArea.js:742-1027`），且每次只展示一张主图。

### 达成/参与方式

- 打开即记录当前实验为「已看」，切换同样记录（`sources/Game/World/Areas/LabArea.js:1331-1332,1448-1449`）；13 个全看 → 4 号「I'm a bit of a scientist myself」。
- 打开某个实验的外链看实际效果（`sources/Game/World/Areas/LabArea.js:146-150,634-740`）。
- 进区域计入「Traveler」（`sources/Game/World/Areas/LabArea.js:1268-1273`）。

### 证据

`sources/Game/World/Areas/LabArea.js:89-113,115-175,1276-1333,1406-1449`；`sources/data/lab.js:1-79`

---

## 玩法点 7：社交区（SocialArea）

### 说明

一圈悬浮的社交链接牌（X、Bluesky、Youtube、Mail、Twitch、GitHub、LinkedIn、Discord），互动点对齐方式左右交错（`sources/Game/World/Areas/SocialArea.js:34-75`；数据 `sources/data/social.js:1-9`）。点击有链接的直接新窗口打开，Discord 打开站内弹窗（`discord` modal）。

这里还有三个小彩蛋/玩法：

- **粉丝召唤（OnlyFans 梗）**：互动点按住可扔出最多 30 个「粉丝」小人，第一次扔解锁 33 号成就（`sources/Game/World/Areas/SocialArea.js:77-170`）。
- **推倒雕像**：社交区有一座雕像，撞倒（倾斜到上向量 y < 0.25）解锁 35 号（`sources/Game/World/Areas/SocialArea.js:198-203,301-309`）。
- 另有注释掉的 FWA 彩蛋逻辑（`foty` 成就），未启用（`sources/Game/World/Areas/SocialArea.js:205-279`，构造函数里 `// this.setFWA()` 被注释，见 `:28-30`）。

### 达成/参与方式

进区域计入「Traveler」（`sources/Game/World/Areas/SocialArea.js:281-287`）；逛社交链接本身不计成就。

### 证据

`sources/Game/World/Areas/SocialArea.js:34-75,77-170,172-196,198-203,281-287,301-309`；`sources/data/social.js:1-9`

---

## 玩法点 8：赛道（CircuitArea）

### 说明

世界里的正式赛车玩法：起点有红绿灯倒计时（两短一长后变绿），计时牌跟在车旁，沿途有检查点门（到达会撒花、音效调高），跑完规定圈数回到起点线即完赛（`sources/Game/World/Areas/CircuitArea.js:16-19,112-139,141-307,309-435,612-653`）。

完赛流程：播放胜利音乐 → 黑屏转场 → 出现领奖台 → 若联网弹出成绩提交通关窗（可填 3 字母昵称 + 选国旗，提交后进当日排行榜）（`sources/Game/World/Areas/CircuitArea.js:1510-1628`、`:1246-1349`）。

**排行榜**：场景中有一块电子成绩板 + 菜单里的榜单表格，显示排名/国旗/昵称/成绩；离线时显示 `OFFLINE` / 空榜文案（`sources/Game/World/Areas/CircuitArea.js:789-975,1146-1244`）。榜单按服务器给定时间每日刷新，菜单里显示「Resets in …」（`sources/Game/World/Areas/CircuitArea.js:976-1092`）。

**计时口径**：完赛成绩小于 30 秒额外解锁 21 号「KA-CHOW!」；成功提交进前十解锁 22 号「Early Bird gets the Worm」（`sources/Game/World/Areas/CircuitArea.js:1590-1593,1283-1303`）。完赛后视情况弹结算窗：成绩进入前十（或榜单为空）才显示输入框（`sources/Game/World/Areas/CircuitArea.js:1605-1617`）。

### 达成/参与方式

- 互动点文案 `Start race!` 开始；比赛中 `R` / 手柄 Select 重开；菜单中 ``（比赛时点击菜单按钮）也会切入赛道页（`sources/Game/World/Areas/CircuitArea.js:581-610,655-667`、`sources/Game/Menu.js:53-70`）。
- 菜单页提供 Restart / End / Controls 按钮（`sources/Game/World/Areas/CircuitArea.js:1207-1237`；按钮 HTML `sources/index.html` 赛道菜单段）。
- 进区域计入「Traveler」（`sources/Game/World/Areas/CircuitArea.js:1502-1507`）。

### 证据

`sources/Game/World/Areas/CircuitArea.js:14-61,581-610,789-975,1146-1244,1246-1349,1466-1500,1502-1508,1510-1628`

---

## 玩法点 9：保龄球（BowlingArea）

### 说明

一条真物理保龄球道：10 个瓶（按模型实例摆位），一颗球，车用去撞球或瓶都算数；旁边有记分屏跟随玩家位置，全倒时屏幕打出 STRIKE 字样并撒花（`sources/Game/World/Areas/BowlingArea.js:73-175,251-342,526-607`）。球或瓶被动过后会出现 `Restart` 互动点一键复位（`sources/Game/World/Areas/BowlingArea.js:225-249,640-642`）。

附两个小机关：`Bumpers` 互动点升降护栏（防止洗沟，`sources/Game/World/Areas/BowlingArea.js:344-409`）；`Change song` 互动点切歌（`sources/Game/World/Areas/BowlingArea.js:411-516`）。

### 达成/参与方式

一回合内 10 瓶全倒 → 18 号「F*** it, dude. Let's go bowling」（`sources/Game/World/Areas/BowlingArea.js:587-605`）；进区域计入「Traveler」（`:518-523`）。玩法本质是「开车把球撞向球瓶」，没有专门的操作教学。

### 证据

`sources/Game/World/Areas/BowlingArea.js:73-175,177-202,225-249,251-342,344-409,411-516,518-524,526-644`

---

## 玩法点 10：饼干摊（CookieArea）

### 说明

一个「接受 Cookie」的玩梗互动：互动点文案 `Accept cookie`，按一下就会有一只 3D 饼干从烤炉飞出，同时响收银机声，本地 `document.cookie` 写入 `acceptedCookies=<次数>`（`sources/Game/World/Areas/CookieArea.js:269-293,462-501`）。摊位上有计数器牌，显示已接受总数（`sources/Game/World/Areas/CookieArea.js:295-452`）。

联网时这个计数会与全球总计同步：每秒把本地点击增量上报（`cookiesInsert`），收到服务器 `init`/`cookiesUpdate` 时取较大值显示（`sources/Game/World/Areas/CookieArea.js:404-452`）。

### 达成/参与方式

每接受一次累加 1，逐级解锁 5–8 号（1/10/100/1000）；进区域计入「Traveler」（`sources/Game/World/Areas/CookieArea.js:454-459`）。注意：1000 次是货真价实的点击/按键刷量，没有捷径。

### 证据

`sources/Game/World/Areas/CookieArea.js:184-252,254-267,269-293,295-452,454-460,462-501`

---

## 玩法点 11：祭坛（AltarArea）

### 说明

恶魔祭坛 + 通天光柱，中心是「死亡区域」，冲进去会被献祭：播放钟声、人车消失后重生，同时向世界公布「灾难计数 +1」（`sources/Game/World/Areas/AltarArea.js:82-168,346-390,392-415`）。

计数牌显示的是**全球累计献祭次数**：本地每次献祭上报 `cataclysmInsert`，服务器广播 `init`/`cataclysmUpdate` 带回 `cataclysmCount` 与进度（`sources/Game/World/Areas/AltarArea.js:417-445`）。离线时计数牌显示 `...`（`sources/Game/World/Areas/AltarArea.js:38-45`）。

### 达成/参与方式

冲进去即得 27 号「One for the god of Chaos」；28 号「Witness me!」不是在这里拿的，而是靠近龙卷风（`sources/Game/Tornado.js:236-242`）。进区域计入「Traveler」（`sources/Game/World/Areas/AltarArea.js:510-516`）。

### 证据

`sources/Game/World/Areas/AltarArea.js:82-168,170-251,253-344,346-390,392-415,417-445,447-508,510-516`

---

## 玩法点 12：厕所（ToiletArea）

### 说明

一座夜间会亮灯的厕所隔间（`sources/Game/World/Areas/ToiletArea.js:23-32`），无互动点、无教学，定位是破坏类彩蛋。

### 达成/参与方式

用车把隔间撞倒（上方向量 y < 0.4）→ 19 号「Do not disturb」（`sources/Game/World/Areas/ToiletArea.js:42-53`）；进区域计入「Traveler」（`:34-40`）。

### 证据

`sources/Game/World/Areas/ToiletArea.js:5-14,16-21,23-32,34-40,42-54`

---

## 玩法点 13：时间机器（TimeMachineArea）

### 说明

一台老电视 + 一个互动点（文案 `Time Machine`），作用是「穿越回作者 2019 年的作品集」：点击直接新窗口打开 `https://2019.bruno-simon.com`（`sources/Game/World/Areas/TimeMachineArea.js:18-42`）。电视屏幕可被车撞，画面会在两张截图之间切换并伴有警报声（`sources/Game/World/Areas/TimeMachineArea.js:44-109`）。

### 达成/参与方式

纯跳转外链，无收集目标；进区域计入「Traveler」（`sources/Game/World/Areas/TimeMachineArea.js:111-117`）。

### 证据

`sources/Game/World/Areas/TimeMachineArea.js:7-16,18-42,44-109,111-117`

---

## 玩法点 14：幕后（BehindTheSceneArea）

### 说明

一片「 portal 石板」视觉的区域，互动点文案 `Behind the scene`，打开的是站内说明页（菜单项 `behindTheScene`），内容是技术栈自述：Three.js / TSL、Three.js Journey 课程、开发日志、MIT 开源地址、音乐作者与素材 License、Rapier/Howler/字体等（`sources/index.html` behindTheScene-content 段）。

### 达成/参与方式

纯阅读，无成就；进区域计入「Traveler」（`sources/Game/World/Areas/BehindTheSceneArea.js:150-156`）。互动点打开菜单（`sources/Game/World/Areas/BehindTheSceneArea.js:117-148`）。

### 证据

`sources/Game/World/Areas/BehindTheSceneArea.js:8-29,45-115,117-148,150-156`；`sources/index.html`（behindTheScene-content）

---

## 玩法点 15：出生点 / 教学区（LandingArea）

### 说明

出生平台，也是唯一带「官方引导」的地方。三样东西：

- **Map 互动点**：打开世界地图弹窗（`map` modal）（`sources/Game/World/Areas/LandingArea.js:40-72`）。
- **Controls 互动点**：打开操作说明页；会根据当前输入方式自动切到对应标签页（键鼠 / 手柄 / 触屏）（`sources/Game/World/Areas/LandingArea.js:74-119`）。
- **篝火 Reset 互动点**：文案 `Res(e)t`，触发全世界重置（并因此解锁 34 号「Clean your room」）；重置后篝火与火焰重新点燃（`sources/Game/World/Areas/LandingArea.js:121-255`）。
- 平台上的巨型字母可以被车撞动、发出砖块碰撞声（`sources/Game/World/Areas/LandingArea.js:24-38`）。

离开该平台（boundingOut）→ 1 号「I’m going on an adventure!」（`sources/Game/World/Areas/LandingArea.js:257-267`）；进入则计入「Traveler」（`:259-262`）。

### 新手第一次会看到什么（开场流程）

1. 加载圈 → 世界以「网格 + 镜头推近」的方式揭示（`sources/Game/Reveal.js:46-98`）；
2. 出现标题字与「声音开关」按钮，等待玩家按任意指定键/点击才继续（`sources/Game/Reveal.js:87-118`；可交互键列表见 `:140`）；URL 加 `#skip` 可 4 倍速跳过（`sources/Game/Reveal.js:48,100-103`）；
3. 之后即可自由开车；地图与操作说明需要玩家自己到出生点的两个互动点查看——**没有强制的分步教程**。

### 证据

`sources/Game/World/Areas/LandingArea.js:24-38,40-72,74-119,121-255,257-267`；`sources/Game/Reveal.js:46-118,140`

---

## 玩法点 16：统计与调试（Monitoring / Debug）

### 说明

- **Monitoring**（帧率/CPU/GPU 监控）：类本身只在调试模式生效（`sources/Game/Monitoring.js:10-12`），但在 `Game.js` 里**被注释掉了**，正常游玩不会出现任何性能浮层（`sources/Game/Game.js:198`）。
- **Debug**：URL 带 `#debug` 才会开启调试面板（tweakpane），可按 `H` 隐藏；面板里按区域/系统分了无数可调参数（`sources/Game/Debug.js:6-25`；各区域自行 `addFolder`，例如 `sources/Game/World/Areas/CareerArea.js:14-21`）。开启调试会自动送 37 号成就（`sources/Game/Game.js:211-215`）。
- **玩法化的数据呈现**：赛道有计时牌、检查点、电子成绩榜与每日重置倒计时（玩法点 8）；饼干摊与祭坛有计数牌（玩法点 10/11）；**没有速度表**（HUD 元素清单中无速度显示，`sources/index.html`）。

### 证据

`sources/Game/Monitoring.js:1-38`；`sources/Game/Game.js:198`；`sources/Game/Debug.js:1-91`；`sources/Game/Game.js:211-215`

---

## 玩法点 17：存档与设置

### 说明（本地存档存了什么）

浏览器本地共 9 个相关键，全部是「进度/身份/偏好」，没有账号系统：

| 键 | 内容 | 证据 |
|---|---|---|
| `achievements` | 各组成绩（计数或已收集 id 数组） | `sources/Game/Achievements.js:46-76` |
| `achievementsTimeStart` / `achievementsTimeEnd` | 本轮全成就计时的起止时间 | `sources/Game/Achievements.js:95-111,137-161` |
| `achievementsReward` | 当前选用的涂装奖励名 | `sources/Game/Achievements.js:211-217,242` |
| `distanceDriven` | 累计行驶距离（米） | `sources/Game/Player.js:658-666` |
| `timePlayed` | 累计在线时长（秒） | `sources/Game/Player.js:455-467` |
| `uuid` | 本机匿名会话 ID | `sources/Game/Server.js:12-18` |
| `countryCode` | 国旗选择 | `sources/Game/InputFlag.js:50,201,209` |
| `soundToggle` | 静音开关 | `sources/Game/Audio.js:659-677` |
| `acceptedCookies`（cookie） | 已接受饼干数 | `sources/Game/World/Areas/CookieArea.js:259-267,497` |

画质档位（高/低）**不持久化**，每次启动按设备决定（移动端默认低，`sources/Game/Quality.js:13`）。

### 在线服务（只列功能）

客户端通过 WebSocket（地址为构建变量 `VITE_SERVER_URL`）用 msgpack 通信，断线每 2 秒重连（`sources/Game/Server.js:26-103`）。消息类型与用途：

- `circuitInsert` / `circuitUpdate` / `circuitLeaderboard` / `circuitResetTime`：赛道成绩与每日榜（`sources/Game/World/Areas/CircuitArea.js:1283-1303,1466-1500`）；
- `whispersInsert` / `whispersDelete` / init.whispers：低语留言（每人 1 条、最多 30 条、30 字符、选国旗，规则见 `sources/index.html` whispers-content 文案；逻辑 `sources/Game/World/Whispers.js:302-330`）；
- `cookiesInsert` / `cookiesUpdate` / init.cookiesCount：全球饼干计数（`sources/Game/World/Areas/CookieArea.js:404-452`）；
- `cataclysmInsert` / `cataclysmUpdate` / init.cataclysmCount：全球献祭计数（`sources/Game/World/Areas/AltarArea.js:417-445`）。

设置面板（Options）可选项：Audio（静音切换）、Quality（高/低，切换部分特效）、I'm stuck!（respawn，传送到最近复活点）、Reset（重置全部物件）、Renderer（仅状态显示 WebGL/WebGPU）、Server（仅状态显示 Online/Offline）（`sources/index.html:237-310`；行为 `sources/Game/Options.js:18-117`）。

### 证据

`sources/Game/Server.js:1-132`；`sources/Game/Options.js:1-117`；`sources/index.html:237-310`；`sources/Game/Quality.js:1-50`；`sources/Game/Audio.js:655-680`

---

## 玩法点 18：其他散落的目标触发点（不在专门区域内的）

说明：以下成就在开放世界的通用系统里触发，不属于某个区域，但属于「目标清单」的一部分，故单列。

- 天气类：雪（29）、雨（30）、雷劈（31），触发均需「已进入正式游玩阶段」（reveal.step === 2，即开场揭示完成），否则不算（`sources/Game/World/Snow.js:433-437`、`RainLines.js:241-245`、`Lightnings.js:443-446`）。
- 驾驶类：悬挂（14）、鸣笛（15）、翻车（11）、空翻（12/13）、高度（17）、里程（24–26）、下水（10）、连续在线一昼夜（23），全部在 `Player.js`（行号见总表）。
- 科纳米秘籍（36）：序列为 ↑↑↓↓←→←→ B A，效果是在「默认车 / 复古车」之间切换并撒花（`sources/Game/KonamiCode.js:13-24,52-77`）。
- 调试（37）：仅 `#debug` 开启时自动获得（`sources/Game/Game.js:211-215`）。
- 重置（34）：走菜单 Options→Reset 或出生点篝火都会触发（`sources/Game/Game.js:218-273`）。

---

## 已读文件清单

| 文件 | 行数 | 备注 |
|---|---|---|
| `sources/data/achievements.js` | 238 | 全文 |
| `sources/data/projects.js` | 161 | 全文（含 1 件注释） |
| `sources/data/lab.js` | 79 | 全文 |
| `sources/data/social.js` | 9 | 全文 |
| `sources/data/consoleLog.js` | 103 | 前 40 行 + 用途确认（仅控制台彩蛋） |
| `sources/data/countries.js` | 262 | 仅统计行数，未读（国旗数据，与玩法关系弱） |
| `sources/Game/Achievements.js` | 630 | 全文 |
| `sources/Game/Options.js` | 117 | 全文 |
| `sources/Game/Tabs.js` | 105 | 全文 |
| `sources/Game/Menu.js` | 284 | 全文 |
| `sources/Game/Modals.js` | 204 | 全文 |
| `sources/Game/Debug.js` | 90 | 全文 |
| `sources/Game/Monitoring.js` | 38 | 全文 |
| `sources/Game/Server.js` | 132 | 全文 |
| `sources/Game/Game.js` | 277 | 导入清单 + 关键段（180-275） |
| `sources/Game/Player.js` | 677 | 关键段（265-676） |
| `sources/Game/KonamiCode.js` | 78 | 全文 |
| `sources/Game/Reveal.js` | ~220 | 关键段（40-118） |
| `sources/Game/Title.js` | 91 | 全文（页面标题彩蛋） |
| `sources/Game/Easter.js` | — | 全文（未被实例化，见存疑） |
| `sources/Game/Quality.js` | ~50 | 关键行（13,40-50） |
| `sources/Game/Audio.js` | — | 关键行（655-680） |
| `sources/Game/InputFlag.js` | — | 关键行（50,201,209） |
| `sources/Game/Tornado.js` | — | 关键段（225-245） |
| `sources/Game/World/Whispers.js` | 340+ | 关键段（250-339） |
| `sources/Game/World/Snow.js` | — | 关键段（425-440） |
| `sources/Game/World/RainLines.js` | — | 关键段（235-248） |
| `sources/Game/World/Lightnings.js` | — | 关键段（435-455） |
| `sources/Game/World/ExplosiveCrates.js` | ~170 | 关键段（1-60,146,150-154） |
| `sources/Game/World/VisualVehicle.js` | — | 关键段（290-302） |
| `sources/Game/World/Areas/Areas.js` | 81 | 全文（区域清单） |
| `sources/Game/World/Areas/AchievementsArea.js` | 348 | 全文 |
| `sources/Game/World/Areas/CareerArea.js` | 375 | 全文 |
| `sources/Game/World/Areas/ProjectsArea.js` | 1555 | 关键段（86-209,1288-1526）+ 方法索引 |
| `sources/Game/World/Areas/LabArea.js` | 1458 | 关键段（89-175,1268-1452）+ 方法索引 |
| `sources/Game/World/Areas/SocialArea.js` | 317 | 全文 |
| `sources/Game/World/Areas/CookieArea.js` | 528 | 全文 |
| `sources/Game/World/Areas/AltarArea.js` | 516 | 全文 |
| `sources/Game/World/Areas/BowlingArea.js` | 644 | 全文 |
| `sources/Game/World/Areas/CircuitArea.js` | 1690 | 关键段（1-330,581-975,1146-1349,1466-1690）+ 方法索引 |
| `sources/Game/World/Areas/TimeMachineArea.js` | 117 | 全文 |
| `sources/Game/World/Areas/ToiletArea.js` | 54 | 全文 |
| `sources/Game/World/Areas/BehindTheSceneArea.js` | 167 | 全文 |
| `sources/Game/World/Areas/LandingArea.js` | 272 | 全文 |
| `sources/Game/World/Areas/EasterArea.js` | 37 | 全文（未挂载，见存疑） |
| `sources/Game/BlackFriday/*` | — | 仅目录与引用确认（未使用） |
| `sources/index.html` | — | 菜单/奖励/Options/各 content/弹窗段 |
| `readme.md` | — | 全文（游戏循环顺序） |
| `docs/releases/release-note-2026-12-31-driver-cockpit-view.md` | — | 参考（视角/操作背景） |
| `docs/releases/release-note-2027-01-01-vehicle-spoiler.md` | — | 参考（尾翼与涂装联动） |
| `docs/plans/2027-01-01-gameplay-summary/task-plan.md` | — | 任务书 |

已读（含精读与关键段）文件合计 **约 50 个**。

---

## 未验证/存疑清单

1. **EasterArea / Easter.js / BlackFriday**：代码存在，但 `Easter` 未在 `Game.js` 导入实例化（`sources/Game/Game.js:3-45` 无 Easter/BlackFriday），`EasterArea` 也不在 `Areas.js` 的 13 区清单里；`EasterArea` 打开的 `easter` 菜单在 `sources/index.html` 中不存在（全文检索无 `easter`）。推断为遗留/未启用内容，**未实机验证**。
2. **`foty` 成就**：`SocialArea.js:272-278` 有 `setProgress('foty', 1)`，但 `setFWA()` 在构造函数中被注释（`:28-30`），且成就数据里没有 `foty` 条目，调用不会生效。属注释残留。
3. **奖励阈值数字**：0/8/15/23/30/38 是按公式 `round(i/5*38)` 计算的推导值（`sources/Game/Achievements.js:184`），非源码字面常量；公式正确性已核对，未在运行时抓显示值。另因 `hacker` 不可达成，38 档实际不可达。
4. **一昼夜 = 240 秒**：取自 `DayCycles` 构造参数 `4 * 60`（`sources/Game/Cycles/DayCycles.js:16`）；`fullDay` 判定用 `timePlayed.session > duration`（`sources/Game/Player.js:636`），即连续在线略超 4 分钟。实际体感受 `VITE_DAY_CYCLE_PROGRESS` 等环境变量影响（未读 `.env`）。
5. **在线服务端行为**：只读了客户端发送/接收的消息类型与字段（不涉密钥）；服务器端逻辑、排行榜取前十规则、每日重置时刻均由服务器决定，**未验证**。
6. **HUD 细节**：`js-player` 元素、`Notifications`、`Overlay`、`Respawns` 的具体表现未逐一核对（与「目标/收集」关系弱）。
7. **`static/career` 6 张图与时间轴的对应关系**：只确认了贴图命名与 `career<Texture>Texture` 的拼接用法（`sources/Game/World/Areas/CareerArea.js:86`），未逐块石碑核对文字内容。
8. **是否存在速度表**：HUD 元素清单与样式检索未见速度显示，但未穷尽 `style/` 下所有类名，**未完全排除**。

> 已核实并移出本清单：爆炸桶数量。模型 `static/explosiveCrates/*.glb` 解析为 **23** 个根节点，成就目标硬编码 **20**（`sources/data/achievements.js:100-104`）——即「世界 23 个、成就只需任意 20 个」，两数不矛盾（2027-01-01 修订时补验）。
