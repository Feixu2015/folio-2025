# T3 构建回归证据：npm run build

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 被测改动：`sources/Game/Materials.js`（git status ` M`，5 处补 `side` / 透传 `side`）
- 结论：**SUCCESS**（构建通过；无本次改动引起的报错）

## 1. 命令与耗时

```bash
cd /Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31
mkdir -p docs/plans/2027-01-02-material-side-restore/evidence
( time npm run build ) > .../evidence/t3-build.log 2>&1
```

- 脚本：`vite build --mode production`（package.json `scripts.build`）
- 开始 2027-01-02 00:17:15，结束 2027-01-02 00:17:18
- 退出码 **0**
- 墙钟：`npm run build 2.09s user 0.84s system 98% cpu 2.985 total`；vite 报告 `✓ built in 2.59s`
- 转换规模：`✓ 669 modules transformed`；vite v8.3.5（rolldown，见 `[plugin builtin:vite-reporter]`）
- 完整日志：`docs/plans/2027-01-02-material-side-restore/evidence/t3-build.log`（84 行）

## 2. dist 基线 → 构建后对照

构建前基线（2027-01-01 21:31）：主 bundle `dist/assets/index-ObzknM6g.js`，**3,833,136 B**；`dist/index.html` 59,889 B。

构建后（2027-01-02 00:17:18，全部刷新）：

| 产物 | 时间戳 | 大小 |
|---|---|---|
| dist/assets/index-v0cVaPMg.js（主 bundle） | 2027-01-02 00:17:18 | **3,833,179 B** |
| dist/assets/index-B7IK-A4h.css | 2027-01-02 00:17:18 | 39,365 B（未变） |
| dist/assets/dist-BiW6BJVu.js | 2027-01-02 00:17:18 | 27,737 B（未变） |
| dist/index.html | 2027-01-02 00:17:18 | 59,889 B（未变） |

- 主 bundle 文件名哈希变化：`index-ObzknM6g.js` → `index-v0cVaPMg.js`；体积 **+43 B**（3,833,136 → 3,833,179）。gzip 961.29 kB（新）。
- 内容层面佐证：新 bundle 内可检索到 `DoubleSide` 标识符（旧产物已不可比，但新增的 `side` 传参使哈希变化与体积微增一致）。
- `dist/` 顶层静态目录仍为 **42 个**（achievements/areas/benches/bricks/…），未被删除。
- 说明：vite 默认 `emptyOutDir` 会清理被取代的旧哈希 chunk（旧 `index-ObzknM6g.js` 因此不在）。这是构建工具自身行为，非本任务手动删除；既有静态资源目录完整保留。

## 3. 日志中的非致命告警（与本次改动无关，均为存量）

- `../fonts/Pally-{Regular,Medium,Bold}.woff2|ttf referenced ... didn't resolve at build time`：字体运行时解析，构建期提示。
- `Some chunks are larger than 500 kB after minification`：主 bundle 3.83 MB 的既有体积告警。
- `[EVAL] Use of direct eval ... node_modules/vm-browserify/index.js:110`：三方 polyfill 内的既有 eval。
- 以上均非阻断，退出码 0。

## 4. 与「WebGPU/TSL 编译链路」的关系与残留风险

- 本构建为 JS 打包（rolldown/vite），不执行 TSL 节点图的运行时编译；`MeshDefaultMaterial` / `MeshBasicNodeMaterial` 的 `side` 是标准 Material 构造属性，构建期仅校验 JS 语法与模块依赖。
- 因此本次结果证明：**改动未破坏模块依赖、导入与打包链路**（无编译错误）。运行时 TSL 材质是否按 `side` 生效属运行期行为，由 T4 实测验收覆盖——构建成功为必要非充分条件。

## 5. 约束遵守

- 未 git commit / push；未修改 `sources/` 下业务代码（仅读 diff）；未手动删除 `dist` 任何既有内容。
- 新增文件：本证据 + `t3-build.log`（均在 `docs/plans/.../evidence/`）。
