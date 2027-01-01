---
title: 在线更新：微信 /update 与 update --check
type: query
tags: [更新, npm, 微信, 后台]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题

用户问：这个版本更新后，其他用户要怎么更新；是否只能重新用 npm 安装；能否增加一个更新的方法。

原先只有 CLI `pwb update`（`src/cli.ts`）：校验 npm 全局安装 → `daemon stop` → `npm install -g pi-weixin-bridge@latest` → `daemon start`。它能免去手动 npm 重装，但必须在有终端的机器上执行，微信端与 `/help` 没有任何更新入口，也没有只检查不安装的命令。

## 根因与依据

- 更新能力已经存在但没有"第二入口"：用户只看到"重新 npm 安装"，因为 CLI 之外没有暴露。
- 若在后台桥接进程内直接触发更新，`daemon stop` 会杀掉桥接自身；Windows 上 `stopDaemon` 用 `taskkill /pid <supervisor> /t /f` 结束 supervisor 进程树，桥接的直接子进程也会被连带杀掉，更新进程必须脱离该进程树。
- 更新前正在运行的包目录会被替换，Windows 上若进程工作目录仍在包内会导致 npm 重命名目录失败（EBUSY，见 [Windows 全局更新 EBUSY](npm-global-install-ebusy.md)）；更新助手必须使用包外的工作目录。

## 解法

1. 新增 `src/update.ts`（CLI 与微信共用）：
   - `compareVersions`：语义化版本比较（x.y.z 与 `-预发布` 标识符，数字标识符低于字母标识符；无法识别的版本号抛错）。
   - `parseLatestVersion`：接受 `npm view --json` 的 `"1.8.0"` 与纯文本 `1.8.0`，拒绝警告文本等非版本输出。
   - `queryLatestVersion`：`node <npm-cli.js> view pi-weixin-bridge version --json` 异步查询，沿用用户 npm 的 registry/代理/鉴权。
   - `checkForUpdate(current?, latest?)`：返回 `{current, latest, updateAvailable}`；`latest` 可注入用于测试。
   - `npmGlobalRoot` / `isInstalledUnder` / `globalInstallProblem` / `isGlobalInstall`：npm 全局安装校验，与 CLI 原逻辑合并到一处。
   - `spawnUpdateWorker`：以 `--detach` 参数 detached 启动 `scripts/update-helper.mjs`，工作目录为状态目录（包外），立即返回。
2. 新增 `scripts/update-helper.mjs`（随 `scripts/*.mjs` 进入 npm 包）：
   - `--detach`：拉起 `--run` 副本（detached，stdio ignore）后立即退出，作为中间进程让 `--run` 脱离 daemon 进程树（Windows `taskkill /t` 不再覆盖它）。
   - `--run`：等待 `--delay`（默认由调用方传 3 秒，留出微信回复送达时间）→ 运行 `node <bin> update`（与 CLI 完全同一流程）→ 输出与「更新完成」/「更新失败（退出码 N），后台保持停止」写入 `--log`（默认状态目录 `daemon/update.log`）。
3. `src/features/service.ts` 的 `Features.command` 增加 `/update` 与 `/update check`，注入 `UpdateDeps`（`checkForUpdate`/`spawnUpdateWorker`/`isGlobalInstall`，测试可替换）：
   - 非管理员：`此操作仅管理员可用`，不查询也不触发。
   - `/update check`：只报告当前与最新版本；已是最新时 `/update` 回复无需更新、不触发。
   - 有新版本时依次检查：`PI_WEIXIN_SUPERVISED=1`（supervisor 拉起，可由 CLI `daemon stop` 停止）→ `isGlobalInstall()`；不满足时回复终端命令，不启动助手。
   - 可更新时返回 `afterSend`；`src/bridge.ts` 在 `await sendText(reply)` 之后才调用 `afterSend` 启动更新助手。
4. `src/daemon/supervisor.ts`：子进程环境新增 `PI_WEIXIN_SUPERVISED=1`。
5. `src/cli.ts`：`update --check` 只打印当前与 npm 最新版本；`update()` 改用共享的 `globalInstallProblem()`；help 文本与 `src/command.ts` 的 `/help` 增加 `/update` 说明。README 中英文与 CHANGELOG Unreleased 的 Added 段同步。

## 验证

已随 1.8.0 发布到 npm（见 [1.8.0 发布记录](release-1-8-0.md)）：发布 tarball 实测通过，`pwb update --check` 与 `/update` 需更新到 1.8.0 后可用。

- `npm run typecheck`、`npm run build` 通过。
- `npm test`：31 文件通过 + 1 跳过，228 项通过 + 7 项按平台跳过（新增 `test/update.test.ts` 15 项）。
- `test/update.test.ts` 覆盖：版本比较与预发布规则、`npm view` 输出解析与拒绝、`checkForUpdate` 四分支与错误传播、全局安装路径比较；更新助手真实子进程的 `--run` 成功/失败退出码与日志、`--detach` 子进程在中间进程退出后继续完成、无参数拒绝；`spawnUpdateWorker` 的启动参数；`Features` 的 `/update check`、已是最新、可更新时 `afterSend` 才触发、前台/非全局拒绝、非管理员拒绝且不查询；真实 CLI `bin/pi-weixin-bridge.js update --check` 输出格式且不停止后台。
- 本机真实查询：`node bin/pi-weixin-bridge.js update --check` 输出「当前版本 v1.7.7，npm 最新 v1.7.7：已是最新版本。」退出码 0。
- `npm pack --dry-run --json`：59 个条目，包含 `scripts/update-helper.mjs`。
- 未覆盖：没有用真实微信账号发送 `/update` 做端到端触发；没有执行真实的 `npm install -g` 全局更新（避免替换机器上已安装的 1.7.7）；Windows 进程树行为按 `taskkill /t` 语义设计，只在 Linux 实测了 detached 链路，Windows 由 CI 运行同一组单元测试（不含真实 taskkill 场景）。

## 涉及模块

`src/update.ts`、`scripts/update-helper.mjs`、`src/features/service.ts`、`src/bridge.ts`、`src/daemon/supervisor.ts`、`src/cli.ts`、`src/command.ts`、`test/update.test.ts`、`README.md`、`README_en.md`、`CHANGELOG.md`；关联[规格](../specs/online-update.md)、[npm 统一安装与版本分发](../decisions/npm-distribution.md)、[微信功能服务与权限](../entities/feature-services.md)、[后台守护进程](../entities/background-daemon.md)。

## 复发预防

- 自更新类动作复用同一条安装流程（CLI `update`），不复制第二套停后台/安装/重启代码。
- 需要在回复后停止自身进程的命令，必须把回复发送完成与后续动作分开（`afterSend`），不要在命令处理里直接启动会杀掉自己的操作。
- 会被停止进程启动的独立任务要脱离进程树：POSIX 用 detached 新进程组，Windows 需经中间进程退出后再运行，避免被 `taskkill /t` 连带结束。
- 更新进程的工作目录不能在包目录内，避免 Windows npm 全局安装替换目录时 EBUSY。
