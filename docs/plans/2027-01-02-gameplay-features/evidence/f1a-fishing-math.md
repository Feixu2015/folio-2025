# F1a 垂钓数学模块 — 交付证据

- 日期：2027-01-02
- 子任务：F1a（车边定点垂钓·第一部分：难度曲线 / 咬钩时序 / 渔获结算纯函数）
- 落点（只新增，未改任何现有文件）：
  - `sources/Game/utilities/fishingMath.js`
  - `tests/fishing-math.test.mjs`
  - `docs/plans/2027-01-02-gameplay-features/evidence/f1a-fishing-math.md`（本文件）
- 约束遵守：无 git 提交/推送、无新增依赖（仅使用已有 `seedrandom`）、模块内不 new Materials/Game、全部为纯函数。

## 1. 鱼种表（含权重与窗口数值）

| id | 名称 | tier | 稀有度 | 权重 | 尺寸 cm | 水深偏好 | 等待 ms | 咬钩窗口 ms | perfect ms |
|---|---|---|---|---|---|---|---|---|---|
| crucian | 鲫鱼 | 1 | 常见 | 40 | 10–24 | shallow | 700–1800 | 900 | 250 |
| common-carp | 鲤鱼 | 1 | 常见 | 30 | 25–60 | deep | 1000–2400 | 850 | 230 |
| rainbow-trout | 虹鳟 | 2 | 少见 | 18 | 20–45 | deep | 2600–4500 | 620 | 160 |
| catfish | 鲶鱼 | 2 | 少见 | 12 | 35–90 | deep | 3200–5600 | 560 | 140 |
| golden-koi | 金鳞鲤 | 3 | 稀有 | 6 | 30–70 | shallow | 6000–9500 | 420 | 100 |
| lake-king | 湖底之王 | 3 | 稀有 | 2 | 80–160 | deep | 8000–14000 | 380 | 90 |

权重总和 = 108；最高/最低权重差 20 倍（鲫鱼 40 vs 湖底之王 2）。

## 2. 难度曲线设计说明

难度不是单点数值，而是三条相互独立的曲线叠加，避免「稀有鱼只是血厚」的单一维度：

其一是等待时长。tier1 在 0.7–2.4s 内咬钩，几乎不需要耐心；tier2 拉到 2.6–5.6s；tier3 要等 6–14s。三档等待区间完全不相交（上档最大值 < 下档最小值），所以「等得久」本身就能被玩家感知为稀有信号。

其二是咬钩窗口宽度。tier1 给到 900/850ms，反应宽容；tier2 收到 620/560ms；tier3 压到 420/380ms。同样地，三档窗口区间完全分离（tier1 最小值 850 > tier2 最大值 620 > tier3 最大值 420），杜绝「低档鱼更难钓」的反直觉情况。判定用的是半窗宽：收杆偏差落在窗口中心 ±windowMs/2 内即成功。

其三是 perfect 区宽度，也就是「完美收杆」的容错。tier1 为 250/230ms，tier2 为 160/140ms，tier3 只有 100/90ms。三档同样完全分离，让高稀有度的奖励（成就/分数倍率，由 F1b 决定）真正对应更高操作精度。

假咬钩是稀有度的第四根支柱，也是本模块留给 F1b 的主要博弈点。tier1 完全没有假咬钩；tier2 有 50% 概率出现 1~2 次；tier3 提到 90%。假咬钩一律发生在真咬钩之前（取等待时长的 15%~85% 处），单次时长 60~200ms 且恒小于真咬钩窗口——它是「提前收杆会被骗」的视觉/音效提示，而不是第二次机会。设计上不把假咬钩做成必现，是为了保留惊喜感；tier3 的高触发率则保证稀有鱼「会演」是常态。

`depthBias` 负责把「钓点水层」纳入抽取：取值 [-1, 1]，+1 时 shallow 鱼权重归零（只出 deep），-1 时反之，0 退化为纯权重。有效权重公式为 deep 用 `weight * (1 + depthBias)`、shallow 用 `weight * (1 - depthBias)`。这样 F1b 只需告诉数学模块浮漂打在浅水还是深水，不必自己维护两套鱼池。

## 3. 函数契约速览

| 函数 | 入参 | 返回 | 说明 |
|---|---|---|---|
| `createFisherRng(seed)` | 任意 seed | rng 函数 | 同 seed 必同序列；内部用 `seedrandom` 的 alea |
| `pickSpecies(rng, { depthBias } = {})` | rng、可选偏差 | 鱼种对象（表内引用） | 加权随机，返回对象勿改写 |
| `planBite(species, rng)` | 鱼种、rng | `{ waitMs, windowMs, perfectMs, fakeBites:[{atMs,durationMs}] }` | 一次咬钩的完整时序 |
| `evaluateReel({ timingMs, windowMs, perfectMs })` | 偏差绝对值、窗口、perfect | `'perfect'\|'success'\|'fail'` | 两条边界都取包含 |
| `rarityLabel(tier)` | 1/2/3 | `'常见'\|'少见'\|'稀有'` | 展示文案 |
| `sizeForCatch(species, rng)` | 鱼种、rng | cm（一位小数） | 均匀分布，落在尺寸区间内 |

`evaluateReel` 的边界口径（精确到浮点）：`|timingMs| <= perfectMs` → perfect；否则 `|timingMs| <= windowMs/2` → success；否则 fail。负数按绝对值处理，与正侧对称。

确定性示例（seed=`demo-cast-001`，depthBias=0.4）：抽中鲤鱼（常见），waitMs=1041、windowMs=850、perfectMs=230、无假咬钩；尺寸 59.4cm；用同一 seed 重放抽中同一鱼种。

## 4. 测试输出摘要

新增 `tests/fishing-math.test.mjs` 共 24 个用例，覆盖：鱼种表结构与字段合法性、示例鱼种齐备、权重和为正且等于逐项求和、抽取分布近似权重（固定 seed，频率偏差 < 30%）、同 seed 序列一致、`depthBias` 三个取值行为与越界夹取、三档窗口/perfect/等待逐级单调且跨档不重叠、`planBite` 数值范围与确定性、tier1 无假咬钩、tier≥2 假咬钩 0~2 次且时序合法、tier3 触发率显著高于 tier2、`evaluateReel` 的 perfect/窗口两条边界与负值对称、每种鱼真实窗口边界复核、`rarityLabel`、`sizeForCatch` 区间与一位小数。

运行 `npm test`：**91 passed / 0 failed**（原基线 67，新增 24，无回归）。单独运行 `node --test tests/fishing-math.test.mjs` 为 24 passed / 0 failed。

## 5. 给 F1b 的接口约定

F1b 直接 `import { ... } from './utilities/fishingMath.js'` 即可，无需改动本模块。约定如下。

关于随机源与回放：一次抛竿建议共用同一个 rng，并按固定顺序调用——先 `pickSpecies`，再 `planBite`，最后 `sizeForCatch`（只有真正渔获时才调用第三步）。这样给定 seed 就能完整回放一次垂钓。seed 可由「玩家 + 钓点 + 第几竿」拼成，不要用 `Math.random()` 另起一路，否则回放会对不上。

关于状态机计时：`planBite().waitMs` 是抛竿到真咬钩的毫秒数；`fakeBites[].atMs` 是相对抛竿时刻的假咬钩起点，`durationMs` 是其持续时长。建议：等待期间只在 `fakeBites` 覆盖的时间段内做浮漂轻点/音效，真咬钩窗口从 `waitMs` 开始持续 `windowMs`。玩家在假咬钩期间收杆应判 fail（或进入脱钩），这是稀有鱼的主要博弈；具体惩罚由 F1b 决定，本模块只提供时序事实。

关于收杆判定：定义「窗口中心 = 真咬钩时刻 + windowMs/2」，取玩家按下收杆的时刻，计算与中心偏差的绝对值 `timingMs`，连同 `planBite` 给的 `windowMs` / `perfectMs` 传给 `evaluateReel`。返回值即最终判定：perfect 可给额外奖励，success 为普通渔获，fail 视为脱钩。注意边界是包含的：正好压在 perfect 边缘或窗口边缘都算成功一侧。

关于渔获结算：`sizeForCatch(species, rng)` 返回一位小数的厘米尺寸，可直接入成就/图鉴；展示稀有度用 `rarityLabel(species.tier)`。若 F1b 需要按钓点水深影响鱼种，传入 `pickSpecies(rng, { depthBias })`，正值偏 deep、负值偏 shallow，不要自行复制权重逻辑。

关于副作用边界：本模块不产生任何渲染、输入、定时器或网络副作用，也没有浏览器依赖，可在 plain node 下导入。F1b 负责把上述纯数据映射为浮漂动画、鱼群渲染与音效。另外 `pickSpecies` 返回的是表内对象引用，请勿原地修改鱼种字段。

## 6. 已知限制

`planBite` 的 `windowMs` / `perfectMs` 直接取自鱼种表、不做逐次抖动，因此同一鱼种的窗口形状恒定，变化只来自等待时长与假咬钩；若后续希望窗口也带随机浮动，需要新增参数并同步补测。`depthBias` 只做线性缩放，没有模拟昼夜/天气对鱼汛的影响，该维度留待后续需求接入。
