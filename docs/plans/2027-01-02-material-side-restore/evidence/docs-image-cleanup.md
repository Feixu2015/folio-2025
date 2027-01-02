# docs 证据截图清理报告

- 日期：2027-01-02
- 仓库：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 范围：`docs/` 下全部过程证据截图（用户已确认全部删除），并修复 md 中的失效图片引用
- 约束遵守：未执行任何 git commit / push / checkout；未改 `sources/`、`tests/`；未删非图片文件

## 一、删除数量与体积

清理前 `docs/` 下图片共 **91 张 PNG，65,781,200 字节（62.73 MB）**，分布如下：

| 目录 | 数量 | 体积 |
|---|---|---|
| `docs/plans/2027-01-01-behind-car-chase/evidence` | 37 | 25.96 MB |
| `docs/plans/2027-01-01-behind-car-chase/evidence/recon` | 4 | 2.85 MB |
| `docs/plans/2027-01-02-material-side-restore/evidence` | 28 | 17.47 MB |
| `docs/plans/2027-01-01-vehicle-spoiler/evidence` | 22 | 16.46 MB |
| 合计 | 91 | 62.73 MB |

清理后 `docs/` 下图片数量为 **0**，`docs/` 体积由 64 MB 降至 1.4 MB。

其中 80 张为 `.gitignore` 忽略的本地过程截图（`docs/**/evidence/**/*.png` 规则），11 张为 `vehicle-spoiler` 任务强制入库的交付证据（`git add -f`）。两者均已删除，合计即上表 91 张。

## 二、操作过程与一处异常说明

1. 先用 `find docs -type f \( -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' -o -name '*.webp' -o -name '*.gif' \)` 记录清单与体积（上表）。
2. 编辑 md 前，用 `rsync -a --include='*/' --include='*.md' --exclude='*'` 把全部 md 备份到 `/tmp/docs-md-backup`，随后用 `rsync -a --delete` 回灌。该回灌命令使用了 `--delete`，**误删了 `docs/` 下全部非 md 文件**（含 80 张忽略截图与 19 个被跟踪的 json/py 证据数据）。
3. 发现后立即用只读方式 `git show HEAD:<path>` 逐个回写被跟踪的 30 个非 md 文件（19 个 json/py + 11 张跟踪 PNG），并逐一核对存在性（miss=0）。该操作不是 git checkout/commit/push，未触碰工作区其他内容。
4. 最终按显式路径删除剩余 11 张跟踪 PNG（`find ... -print -delete`，输出 11 行），复核 `docs/` 下图片为 0。

结论：图片删除结果与用户要求一致（91 张全部清除）；非图片被跟踪文件已全部原样恢复，无数据丢失。此异常已如实记录。

清理前的 md 基线备份在工作区外 `/tmp/docs-md-backup/`，供审计比对（不属交付物）。

## 三、md 引用修复

共编辑 **18 个 md 文件**（含 2 个 release note、1 个 spec、2 个 task-book、13 个 evidence 报告）：

| 文件 | 变更行数（旧行计数） |
|---|---|
| `docs/releases/release-note-2027-01-01-vehicle-spoiler.md` | 7 |
| `docs/releases/release-note-2026-12-31-driver-cockpit-view.md` | 2 |
| `docs/plans/2026-12-31-driver-cockpit-view/evidence/t7-bvc.md` | 28 |
| `docs/plans/2026-12-31-driver-cockpit-view/evidence/t6-e2e.md` | 18 |
| `docs/plans/2026-12-31-driver-cockpit-view/evidence/t8-verify.md` | 13 |
| `docs/plans/2026-12-31-driver-cockpit-view/evidence/t8-fix.md` | 8 |
| `docs/plans/2026-12-31-driver-cockpit-view/evidence/t2t3-impl.md` | 3 |
| `docs/plans/2027-01-01-behind-car-chase/evidence/t3r-verify.md` | 14 |
| `docs/plans/2027-01-01-behind-car-chase/evidence/t3-e2e.md` | 12 |
| `docs/plans/2027-01-01-behind-car-chase/evidence/t4-bvc.md` | 11 |
| `docs/plans/2027-01-01-behind-car-chase/evidence/t5-fix.md` | 5 |
| `docs/plans/2027-01-01-behind-car-chase/specs/chase-behind-camera-spec.md` | 1 |
| `docs/plans/2027-01-01-behind-car-chase/task-book.md` | 3 |
| `docs/plans/2027-01-01-vehicle-spoiler/evidence/t1-impl.md` | 13 |
| `docs/plans/2027-01-01-vehicle-spoiler/evidence/t2-verify.md` | 4 |
| `docs/plans/2027-01-01-git-remote-push/task-book.md` | 1 |
| `docs/plans/2027-01-02-material-side-restore/evidence/t4-e2e.md` | 8 |
| `docs/plans/2027-01-02-material-side-restore/evidence/t5-bvc.md` | 15 |

处理规则：

- 全文不存在 Markdown 图片语法 `![...](...)`；实际引用均为反引号文件名或表格单元格。
- 表格中「首列为图片文件名」的行：首列统一改为 `【截图已清理】`，保留第二列及之后的画面描述、A/B 结果、PASS/ISSUE 结论。
- 正文/清单中的成串文件名：改为一句说明（如「截图证据已从仓库清理，数据见下表」「截图已清理」），原清单里的数量与类别文字（如「11 张，车尾追拍四款、默认机位四款……」）予以保留。
- 所有数值、坐标、误差、帧率、`文件:行号` 引用、JSON 证据指针均未改动；未新增任何虚构内容。
- 指向仍存在的上游素材（`static/`、`resources/`、`gamepad-cross/*.png` 等）的引用一律未改。
- 对描述「本地文件保留」的历史计划文本，补注「该批证据截图已于 2027-01-02 全部清理，见 docs-image-cleanup.md」。

## 四、全仓复核结果

- `docs/` 下图片文件：**0**。
- 全仓 Markdown 中指向已删图片的链接语法：**0**。唯一命中为 `readme.md:3` 的 `![image info](./static/social/share-image.png)`，指向上游仍存在的 `static/social/share-image.png`，与本次清理无关，保留。
- 已删 91 个文件名在 `docs/**/*.md` 中的残留：**0**。
- 保留的文字口径：`.gitignore` 三条 evidence 图片规则、`git-remote-push` 中的历史命令输出与 `resources/renders/*.png` 清单、各报告里「当时 png 数量」的历史快照（如「提交内 png 仅 9 张」「docs 下 png 共 11 张」）——这些是带日期的核验记录，未改写，部分已在邻近位置加注清理说明。

## 五、未改动项

`sources/`（`Materials.js`、`Foliage.js` 为任务前既有改动）、`tests/`、`.gitignore`、`docs` 下 19 个 json/py 证据数据、`static/`、`resources/` 均未改动。未执行 git commit / push / checkout。
