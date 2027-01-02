# 任务书：folio-2025 接入远端仓库并推送（摘除过程截图）

- 日期：2027-01-01
- 工作区：`/Volumes/Lexar1T/AI/games/folio-2025-driver-view-2026-12-31`
- 远端：`https://github.com/Feixu2015/folio-2025.git`（brunosimon/folio-2025 的**公开 fork**，`main` = 基线 `70764a9`）

## 一、目标与成功标准

把本地工作区接入远端仓库并把「车尾追拍」这一轮改动推上去，同时不把过程证据截图推入仓库。

成功标准：

1. 本地成为 git 仓库，`origin` 指向上述 URL，本地 `main` 以 `origin/main`（`70764a9`）为基线。
2. 上游 `resources/`（约 152MB 源素材）在仓库中**完整保留**，不被本次推送删除。
3. 本次改动全部进入一个提交：5 个修改文件 + 新增 `docs/`、`tests/chase-camera-math.test.mjs`、`sources/Game/utilities/chaseCameraMath.js`、`快速开始.txt`。
4. `docs/**/evidence/**/*.png|jpg`（41 张，约 28.9MB）**不进入提交**（写入 `.gitignore`，本地文件保留；该批证据截图已于 2027-01-02 全部清理，见 docs-image-cleanup.md）。
5. `.env`、`dist/`、`node_modules/` 均不进入提交。
6. `npm test` 全绿；推送后远端 `main` 指向新提交。

## 二、已确认口径（需求人 2027-01-01 拍板）

| 项 | 结论 |
|---|---|
| 截图 | 写入 `.gitignore` 不推送，**本地保留**（不物理删除） |
| `resources/` | **保留上游目录**，只叠加本次改动 |

## 三、子任务清单

| ID | 子任务 | 输入 | 期望产出 | 依赖 | 执行 |
|---|---|---|---|---|---|
| T1 | 仓库接入与推送 | 本任务书、本地工作区 | git 仓库 + 一个新提交 + 推送成功回执 | — | 子代理 |
| T2 | 独立验收 | 远端 URL、T1 回执 | 验收报告 `evidence/t2-verify.md` | T1 | 独立子代理 |
| T3 | 发布说明 | T1/T2 结果 | `docs/releases/release-note-2027-01-01-git-remote-push.md` + 推送 | T2 | 子代理 |
| T4 | 钉钉通知 | T3 结论 | 通知已发送 | T3 | 主会话 |

## 四、DAG

```mermaid
graph TD
    A[T1 仓库接入与推送] --> B[T2 独立验收]
    B --> C[T3 release-note + 推送]
    C --> D[T4 钉钉通知]
```

## 五、关键操作要点（T1 执行约束）

1. `git init -b main` → `git remote add origin <URL>` → `git fetch origin`。
2. 用 `update-ref` + `reset --mixed` 把本地 `main` 对齐 `origin/main`，**不得用 `checkout`/`reset --hard` 覆盖工作区**（本地有未提交改动）。
3. `git restore --source=main --worktree resources .gitignore` 恢复上游 `resources/` 与 `.gitignore`。
4. `.gitignore` 追加证据截图规则：`docs/**/evidence/**/*.png`、`docs/**/evidence/**/*.jpg`、`docs/**/evidence/**/*.jpeg`。
5. `git add -A` 后自查：无 `.env`、无 `dist/`、无 `node_modules/`、无 evidence 图片。
6. `npm test` 必须全绿；随后提交、`GIT_TERMINAL_PROMPT=0 git push -u origin main`。
7. 认证：优先用既有 credential helper；失败再用 `gh auth token` 构造 HTTPS URL。**禁止读取/打印任何密钥文件内容**。

## 六、风险与待确认项

- 若远端在 T1 执行前被他人推进，需先 `fetch` 再变基，不得强推覆盖。
- 公开仓库：提交内容即对外可见，提交前必须核对无密钥、无截图。
