# T2 单元测试证据：车尾追拍纯函数

- 日期：2027-01-01
- 执行：T1+T2 代理（实现与单测同一人，已明示）
- 被测模块：`sources/Game/utilities/chaseCameraMath.js`
- 测试文件：`tests/chase-camera-math.test.mjs`（原 `tests/driver-camera-math.test.mjs` 已删除）
- 运行环境：Node v24.18.0；无第三方依赖新增

## 1. 运行记录

命令：`npm test`（即 `node --test tests/*.test.mjs`）

```
ℹ tests 40
ℹ pass 40
ℹ fail 0
```

另单独执行 `node --test tests/chase-camera-math.test.mjs` 同样 40/40 通过。

## 2. 用例清单（按函数分组）

### 模式常量（1 条）

1. 三个机位数值保持文档值：DEFAULT=1、FREE=2、CHASE=3。

### wrapAngle（3 条）

2. 规格示例：`wrapAngle(3π/2)` 与 `wrapAngle(-π/2 - 2π)` 都落在 `-π/2`。
3. 在 -40·0.37 到 40·0.37 的宽范围内，输出恒在 `(-π, π]`。
4. 端点处理：`±π` 都映射到 `π`；0、0.5、-1.2、π−1e-9 保持不变。

### dampAlpha（5 条，沿用）

5. `delta=0` 严格为 0。
6. `delta→0` 时趋 0，且一阶极限 `alpha/(k·delta)→1`。
7. k=6、delta=1/60 时落在 (0,1)，且等于 `1-exp(-0.1)`。
8. k>0、delta≥0 全组合下有限且 ∈[0,1]。
9. 固定 k 时随 delta 单调不减。

### extractYaw（4 条）

10. 竖直向前向量 `(0,-1,0)` 返回 fallback（1.2）。
11. XZ 投影低于 1e-6 时返回 fallback。
12. 四个基本方位与 `atan2(z,x)` 一致。
13. 只读 XZ 投影，俯仰不影响结果。

### followYaw（5 条）

14. 单步结果严格介于当前与目标之间。
15. 从 0 迭代至 π/2 收敛（600 步内误差 <1e-6）。
16. 任意单步位移不超过最短弧长（不过冲）。
17. 跨 ±2π 缝合缝的目标走最短方向（数值等于 -0.2·dampAlpha）。
18. `delta=0` 不动。

### computeChaseEye（5 条）

19. yaw=0 时等于 `position + offset*scale`。
20. 手算核对：offset=(-4.5,2.2,0.8)、yaw=π/2 → `(0.8, 2.2, 4.5)`。
21. scale 先乘偏移再旋转（scale=0.5 → `(0.4, 1.1, 2.25)`）。
22. 多个 yaw 下与 THREE 绕 +Y 旋转结果一致（验证旋转约定、确认不含 pitch/roll）。
23. 不修改入参。

### computeChaseLookTarget（3 条）

24. yaw=0 时水平前移 forwardDist、抬高 heightOffset。
25. yaw=π/2 时指向 -Z。
26. 与 THREE 绕 +Y 旋转一致。

### chaseDistanceScale（3 条）

27. ratio 0.5 / 0 / 1 分别得 1.0 / 1.4 / 0.6。
28. 区间外被钳制（≤0 →1.4，≥1 →0.6）。
29. 单调递减且恒在 [0.6, 1.4]。

### evaluateTransition（7 条，沿用）

30. t=0 等于起点姿态。
31. t=1 等于终点姿态。
32. 中点不低于两端最低点，且比线性中点高 arcHeight。
33. arcHeight=0 时退化为直线 lerp。
34. 全程四元数单位长度。
35. t 越界被钳制。
36. 不修改入参。

### clampAboveGround（4 条，沿用）

37. 低于地面余量时抬到该值。
38. 等于/高于限值时原样。
39. 支持非零地面高度。
40. 不修改入参。

## 3. 删除的旧用例

原测试中针对已移除纯函数的用例一并删除：`computeDriverEye`（4 条）、`computeDriverLookTarget`（5 条）、`nextMode`（3 条）、`resolveHiddenParts`（1 条）、`auditKeyConflicts`（1 条），共 14 条；保留的通用函数用例（dampAlpha/evaluateTransition/clampAboveGround）逐条平移并保留原断言意图。

## 4. 未覆盖与说明

- 本文件只覆盖纯函数；相机在运行时的集成行为（进入对齐、转弯跟随、zoom 隔离、SocialArea 保护）由 T3/T4 独立代理端到端复验。
- `extractYaw` 的 fallback 分支、倒扣保护属规格建议行为，已在单测中断言其数值契约。
