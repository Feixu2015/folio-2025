# T0 环境与资源准备 — 执行报告

日期：2026-12-31 ｜ 仓库：`/mnt/data/catpaw/home/workspace/brunosimon--folio-2025`（brunosimon/folio-2025 稀疏克隆，tree sha `70764a94756cc4de564e493c8ba46c4b5fe03ed1`）

结论：环境就绪。npm install 成功、static/ 958/958 全部下载并逐文件校验通过、`npm run build` 成功产出 dist（204 MB）。未修改 `sources/` 下任何源码，未执行 git commit/push。

## 1. 工具链版本

| 项 | 值 |
| --- | --- |
| Node.js | v24.14.0（符合预期 Node 24） |
| npm | 11.9.0 |
| vite | 8.3.5（linux-x64） |
| sharp | 0.34.5（原生模块可正常加载） |

## 2. npm install --force

命令：`npm install --force`，结果 **成功**，退出码 0。

- 耗时约 8 秒（依赖已在本地缓存），`added 404 packages, and audited 405 packages`。
- 关键警告（均不影响使用）：
  - `npm warn using --force Recommended protections disabled.`（readme 指定 `--force`，属预期）。
  - `NODE_TLS_REJECT_UNAUTHORIZED=0` 已设置导致 TLS 校验关闭的 Node 提示（环境既有配置）。
  - `node-domexception@1.0.0` deprecated 提示。
  - 安全审计报 `25 vulnerabilities (6 low, 7 moderate, 9 high, 3 critical)`，仅提示未处理。
- sharp 未发生编译失败，无需重试；实测 `require('sharp')` 正常返回 0.34.5。
- 未使用 `--ignore-scripts`，未绕过任何安装脚本。

## 3. static/ 全量资源下载

数据源：仓库根 `.tree.json`（GitHub 递归树 API 结果，`truncated=false`）。提取以 `static/` 开头的 blob 共 **958** 个，清单声明的总大小 **202.64 MB**。

首轮并行下载（脚本 `./tmp-download-static.sh`，8 并发，每文件 jsdelivr 优先、镜像兜底、逐文件大小比对）：成功 955，失败 3。失败全部为超过 jsdelivr 20MB 上限的大文件：

| 文件 | 声明大小 | jsdelivr |
| --- | --- | --- |
| `static/sounds/musics/Boy.wav` | 46,856,584 B（44.68 MiB） | 403/超限 |
| `static/sounds/musics/Baguira.wav` | 44,637,202 B（42.57 MiB） | 403/超限 |
| `static/sounds/musics/Sudo.wav` | 44,431,636 B（42.37 MiB） | 403/超限 |

处置：任务给定的 `ghproxy.net` 实测速率仅约 25 KB/s（单文件 4 分钟仅取到 5.9 MB），不可用；改用可用镜像 `https://gh-proxy.com/https://raw.githubusercontent.com/brunosimon/folio-2025/main/<path>`，3 个大文件并行下载，字节数与清单完全一致。其余候选镜像（raw.githubusercontent.com、github.com/raw、ghfast.top、ghproxy.cc、mirror.ghproxy.com、hub.gitmirror.com、ghp.ci、gh.llkk.cc 等）在本环境分别超时、DNS 解析失败或 TLS 失败，均未采用。

最终校验（按 `.tree.json` 逐路径比对文件存在性与字节数）：

- 成功 **958 / 958**，失败 **0**。
- 总大小 **202.64 MB**（精确 202,641,001 B），与清单闭合。
- `static/` 内无多余文件（首轮残留的 3 个 `.wav.part` 临时分片已清理）。
- `.tree.json` 与 `static/` 均保留。

下载用的临时脚本 `./tmp-download-static.sh` 已删除；仓库内未留任何临时产物。

## 4. 基线构建

前置：仓库根原本不存在 `.env`，而 `.env.example` 存在，故先 `cp -n .env.example .env`（未读取、未回显其内容），再执行构建。

命令：`npm run build`（即 `vite build --mode production`），结果 **成功**，退出码 0，`✓ built in 2.42s`。

- 转换 666 个模块；产物 `dist/index.html` 58.87 kB（gzip 8.36 kB）、主 JS chunk `index-CBbpHye8.js` 3,818.96 kB（gzip 957.31 kB）。
- dist 总大小 **204 MB**（`du -sb` = 210,239,883 B），共 971 个文件，`publicDir` 指向的 static 资产已按目录结构复制进 dist（含 `dist/fonts/`、`dist/assets/` 等）。
- 输出结尾摘要中的警告（非错误）：部分 chunk > 500 kB 的建议、`node_modules/vm-browserify` 中直接 `eval` 的 EVAL 提示、以及 `../fonts/*.ttf`、`../ui/**.svg` 等 publicDir 引用「构建期未解析、运行时解析」的提示——这些文件在 dist 中实际存在，运行时可正常命中。

## 5. 遇到的问题与处置方式

1. npm install 顺利完成，无 native build 失败；未触发重试流程。
2. 3 个超大 WAV 被 jsdelivr 拒绝，且指定兜底镜像 ghproxy.net 速率过低；改用 `gh-proxy.com` 后按声明字节数精确命中，未做降级或截断。
3. 首轮脚本因 curl 非零退出时未清理 `.part` 临时文件，留下 3 个分片；已定位并删除，最终静态目录无冗余文件。
4. 构建前缺少 `.env`；按步骤说明复制 `.env.example` 为 `.env` 后构建通过。
5. 两处副作用已修复归零：
   - `npm install` 使 `package-lock.json` 少了 30 行（npm 11 规范化掉 optional 平台包的 `libc` 字段，仅元数据、无功能影响）；已 `git checkout -- package-lock.json` 还原。
   - 下载时 `curl` 重建文件导致 `static/draco/gltf/draco_encoder.js` 权限位从 100755 变为 100644（内容字节完全一致）；已 `chmod 755` 还原。
   - 修复后 `git status --porcelain` 中 `sources/` 与已跟踪文件均无内容改动，仅余 `.tree.json`、`docs/` 等本次新增未跟踪项。
6. 全程只读 `sources/`，未改动任何源码；未执行任何 git commit/push；下载资源与 `.tree.json` 完整保留。
