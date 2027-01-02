# 垂钓玩法说明（玩家可见 + 文档）

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 游戏内文案落点：`sources/index.html` controls 内容页底部「🎣 Fishing」小节（英文，未新增导航 Tab）
- 设计口径来源：`evidence/f1a-fishing-math.md`、`evidence/f1b-fishing.md`

## 1. 玩法一句话

把车开到水边钓点停稳，按 E 进入越肩抛竿小游戏；蓄力抛竿、等咬钩、把握时机收杆，钓起的鱼按稀有度计入成就。全程不需要下车，车和相机由游戏自动接管。

## 2. 两个钓点（地图上有新 pin）

| 钓点 | 世界坐标 (x,z) | 地图位置 | 环境 |
|---|---|---|---|
| Northwood Lake（北林湖畔） | (45, 8) | left 73.44% / top 54.17% | 内陆湖西岸草地，西侧 3–5 m 有公路 |
| Southbay Shore（南湾湖岸） | (59, 49.5) | left 80.73% / top 75.78% | 内陆水体北岸土路，南侧 2 m 内有公路 |

地图 pin 为静态标记（绿色），只指示位置，点击不会传送（没有对应 respawn 数据）。

## 3. 操作步骤（与游戏内 controls 文案一致）

1. 开车前往 **Northwood Lake** 或 **Southbay Shore** —— 地图上能看到新的绿色 pin。
2. 在岸边把车停稳，出现 `Press E to fish` 提示。
3. 按住 **E** 蓄力，松开抛竿（蓄力越久抛得越远，落在深水还是浅水会影响鱼种）。
4. 浮漂下沉**可能是假咬钩** —— 等明显的咬钩动作和提示出现后，再按 **E** 收杆。
5. 收杆时机越准评价越高：正中窗口中心为 **Perfect**。
6. 任意时刻按 **ESC** 退出垂钓。

进入与退出会自动锁定/恢复车辆输入和相机，无需手动操作。

鱼群可见性：把车停到钓点后，水面下能直接看到多条鱼在游动（不同物种颜色与大小不同）；抛竿收杆成功后，钓到的那条鱼会放大悬浮在镜头前旋转展示，结算结束自动回收。

## 4. 咬钩、假咬钩与判定

抛竿后进入等待，时间到才有一次真咬钩窗口。收杆时刻与「窗口中心」的偏差决定结果：

- `|偏差| ≤ perfectMs` → **Perfect**（最高评价）
- `|偏差| ≤ windowMs / 2` → 成功渔获
- 其余 → 脱钩（太早、太晚、或咬空）

假咬钩只发生在真咬钩之前，表现为浮漂轻点；此时收杆必判失败（“打窝”提示），稀有鱼出现假咬钩的概率明显更高。错过整个窗口后还有约 0.9 s 宽限，超时就鱼跑了。

## 5. 鱼种与难度梯度

| 档位 | 鱼种 | 稀有度 | 权重 | 尺寸 cm | 等待 ms | 咬钩窗口 ms | Perfect 区 ms | 假咬钩 |
|---|---|---|---|---|---|---|---|---|
| 1 | Crucian 鲫鱼 | Common | 40 | 10–24 | 700–1800 | 900 | 250 | 无 |
| 1 | Common Carp 鲤鱼 | Common | 30 | 25–60 | 1000–2400 | 850 | 230 | 无 |
| 2 | Rainbow Trout 虹鳟 | Uncommon | 18 | 20–45 | 2600–4500 | 620 | 160 | 50% 概率 1–2 次 |
| 2 | Catfish 鲶鱼 | Uncommon | 12 | 35–90 | 3200–5600 | 560 | 140 | 50% 概率 1–2 次 |
| 3 | Golden Koi 金鳞鲤 | Rare | 6 | 30–70 | 6000–9500 | 420 | 100 | 90% 概率 1–2 次 |
| 3 | Lake King 湖底之王 | Rare | 2 | 80–160 | 8000–14000 | 380 | 90 | 90% 概率 1–2 次 |

三档等待区间、窗口宽度、Perfect 区宽度互不重叠：稀有鱼一定更难得，且「完美收杆」的操作精度要求也更高。抛竿距离通过 `depthBias` 影响深浅水鱼种权重（投远偏 deep）。

## 6. 成就

首次钓起、累计 5 次 Perfect、钓起虹鳟/鲶鱼/金鳞鲤、集齐全部 6 种鱼，各有成就条目（`fishingFirst / fishingPerfect / fishingRainbowTrout / fishingCatfish / fishingGoldenKoi / fishingCollector`）。

## 7. 截图索引

| 文件（绝对路径） | 内容 |
|---|---|
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/controls-fishing-guide.png` | controls 页「🎣 Fishing」说明小节 |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/in-game-hint.png` | 湖边停车后的 `Press E to fish · Northwood Lake` 提示 |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/fishing-result.png` | 结算卡片 + 钓到的鱼本体（原全黑图已修复） |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/fish-school-lake.png` | 北林湖畔水中鱼群 |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/fish-closeup.png` | 鱼的特写（形态与颜色） |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/game-overview.png` | 游戏世界全景（低多边形开放世界汽车游戏） |
| `/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31/docs/plans/2027-01-02-gameplay-features/evidence/shots/map-fishing-pins.png` | 地图上的两个钓点 pin |

## 8. 已知限制

鱼群与浮漂为程序化低多边形几何，未做与水面半透排序的精细调优；浮漂不做真实抛物线，蓄力只决定水平距离；相机为固定后上方越肩视角，无遮挡处理；钓点仅 2 个，坐标来自地形贴图反解，地图改动后需重新核对；计时跟随全局 `Time.scale`。
