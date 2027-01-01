# T2 独立黑盒验收报告：folio-2025 远端推送复核

- 验收人角色：独立验收方（未参与实现与推送）
- 验收时间：2027-01-01
- 远端仓库：https://github.com/Feixu2015/folio-2025.git
- 本地工作区：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 克隆位置（一次性，不复用旧克隆）：`/tmp/folio-verify`

## 一、结论速览

**PASS**

| 项目 | 结论 |
|---|---|
| 远端 HEAD = `171d464` | 一致 |
| 父提交 = `70764a9` | 一致 |
| force-push 痕迹 | 未发现 |
| 变更文件数 | 48（新增 42 / 修改 6 / 删除 0），与执行方报告一致 |
| 截图混入 | 无（docs 下 png/jpg/jpeg/webp = 0） |
| 凭据文件 | 无（仅 `.env.example`；无任何密钥内容命中） |
| 垃圾文件 | 无（无 dist / node_modules / .DS_Store / 日志 / 压缩包等） |
| resources 资源完整性 | 112 个文件，`resources/renders/` 含渲染图 |
| 关键文件存在性 | 6/6 全部存在 |
| 与本地工作区 cmp | 8/8 完全一致 |
| 独立 npm test | 43 pass / 0 fail |

## 二、逐项证据

### 1. 浅克隆与提交链

```
$ git clone --depth 5 https://github.com/Feixu2015/folio-2025.git /tmp/folio-verify
$ git rev-parse HEAD
171d46402f9b5e0cdac3e577cab6fbca8c966327
$ git log --oneline -5
171d464 feat: 车尾追拍视角 + 切换提示文案风格化
70764a9 :rocket: Bump up dependencies (not Rapier because of sleep bug)
41046b5 :fire: Remove 2026 Easter
3007ce9 :sparkles: Add 2026 Easter event
92a499b :egg: 94D18423
$ git rev-parse HEAD^
70764a94756cc4de564e493c8ba46c4b5fe03ed1
```

远端引用直查：

```
$ git ls-remote ... HEAD refs/heads/main
171d46402f9b5e0cdac3e577cab6fbca8c966327	HEAD
171d46402f9b5e0cdac3e577cab6fbca8c966327	refs/heads/main
```

force-push 痕迹判定：HEAD 与声明的 `171d464` 相同，HEAD^ 与声明的父提交 `70764a9` 相同；浅克隆内历史线性无断裂；本地工作区 `git status` 干净且 `HEAD` 同为 `171d464`，`origin` 指向同一 URL。无任何重写迹象。

### 2. 变更统计

```
$ git diff-tree --no-commit-id --name-status -r HEAD | awk '{print $1}' | sort | uniq -c
 42 A
  6 M
$ git diff-tree --no-commit-id --name-only -r HEAD | wc -l
      48
$ git show --stat --oneline HEAD | tail -1
 48 files changed, 23901 insertions(+), 43 deletions(-)
```

修改的 6 个文件：`.gitignore`、`package.json`、`sources/Game/View.js`、`sources/index.html`、`sources/style/interactiveButtons.styl`、`sources/style/notifications.styl`。

新增文件按目录分布：`快速开始.txt` ×1、`docs/plans/2026-12-31-driver-cockpit-view` ×13、`docs/plans/2027-01-01-behind-car-chase` ×23、`docs/plans/2027-01-01-git-remote-push/task-book.md` ×1、`docs/releases/release-note-2026-12-31-driver-cockpit-view.md` ×1、`docs/releases/release-note-2027-01-01-behind-car-chase.md` ×1、`package.json`(M) 外 `sources` ×5、`tests/chase-camera-math.test.mjs` ×1。

顶层目录列表：`.env.example`、`.git`、`.gitignore`、`docs`、`license.md`、`package-lock.json`、`package.json`、`readme.md`、`resources`、`scripts`、`sources`、`static`、`tests`、`vite.config.js`、`快速开始.txt`。

### 3. 安全与垃圾文件核查

```
$ find . -path ./.git -prune -o -type f -name '.env' -print
(空)
$ find . -path ./.git -prune -o -type d \( -name dist -o -name node_modules \) -print
(空)
$ find docs -type f \( -iname '*.png' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.webp' \) | wc -l
0
$ find docs -type f \( -iname '*.md' -o -iname '*.json' -o -iname '*.py' \) | wc -l
39
```

凭据文件名扫描（仅计数，不打印内容）：

```
$ git ls-tree -r --name-only HEAD | grep -Ei '(^|/)\.env($|\.)|\.pem$|token|credential|\.key$|\.p12$|\.pfx$|id_rsa|secret'
.env.example          # 允许存在的模板文件，非真实凭据
$ git grep -I -l -E 'BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{36}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}' HEAD
（四类模式命中均为 0 个文件）
$ find . -path ./.git -prune -o -type f -name '*credentials*' -print
(空)
```

垃圾文件扫描（`.DS_Store`/`Thumbs.db`/`.tmp`/`.log`/`~`/`.bak`/screenshot/压缩包）：无命中。

`.gitignore` 已含过程证据截图规则：

```
docs/**/evidence/**/*.png
docs/**/evidence/**/*.jpg
docs/**/evidence/**/*.jpeg
```

补充观察：全仓库 `static/` 下确有大量图片（国旗、UI 图标、预览图等），均为游戏运行所需的静态资源，非本次改动引入的过程截图；本次新增的 docs 证据目录下只有 `.md` / `.json` / `.py`，无任何图片。

### 4. 上游资源完整性与关键文件

```
$ find resources -type f | wc -l
112
$ find resources/renders -type f | head -3
resources/renders/render-1-front.png
resources/renders/render-4.png
resources/renders/render-0-front.png
```

关键文件存在性（全部 OK）：

- `sources/Game/utilities/chaseCameraMath.js`
- `tests/chase-camera-math.test.mjs`
- `快速开始.txt`
- `docs/plans/2027-01-01-behind-car-chase/task-book.md`
- `docs/plans/2027-01-01-git-remote-push/task-book.md`
- `docs/releases/release-note-2027-01-01-behind-car-chase.md`

### 5. 与本地工作区逐文件比对

对以下 8 个文件执行 `cmp -s <clone> <workspace>`，结果全部 `SAME`：

`package.json`、`sources/Game/View.js`、`sources/index.html`、`sources/style/interactiveButtons.styl`、`sources/style/notifications.styl`、`.gitignore`、`sources/Game/utilities/chaseCameraMath.js`、`tests/chase-camera-math.test.mjs`。

本地工作区 `git status --short` 为空（干净），`HEAD` = `171d46402f9b5e0cdac3e577cab6fbca8c966327`。

### 6. 独立单测

```
$ cd /Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31 && npm test
ℹ tests 43
ℹ pass 43
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 90.42375
```

测试脚本为 `node --test tests/*.test.mjs`，与执行方报告的 43/43 一致。

## 三、发现的问题

无。

（说明：执行方报告中的「新增 42 / 修改 6 / 删除 0」「48 个文件」「npm test 43/43」三项数字均经独立复现确认。）

## 四、残余风险

1. 本次为浅克隆（`--depth 5`），只能核对当前 HEAD 及其邻近历史；无法覆盖更久远的历史完整性。若需审计完整历史，应做全量克隆。
2. 凭据扫描基于文件名模式与四类常见密钥正则，属于粗查；无法排除以非典型命名藏匿的密钥。但新增文件清单已逐条过目，未见可疑命名。
3. 仅验证了 `main` 分支 HEAD；仓库其他分支/标签未逐一核对。
4. 单测为单元级（node:test），未包含浏览器端 E2E；推送内容的运行时行为不在本次黑盒范围内。

## 五、验收结论

远端 `Feixu2015/folio-2025` 的 `main` 分支当前状态与执行方报告一致：提交 `171d464` 建立在预期父提交 `70764a9` 之上，无 force-push 痕迹，48 个文件变更（42 新增 / 6 修改 / 0 删除）结构清晰，docs 内无截图、无凭据、无构建产物或垃圾文件，resources 保持 112 个文件完整，与本地工作区 8 个关键文件逐字节一致，独立单测 43/43 通过。**验收 PASS。**
