---
title: 在线更新方法：微信 /update 与 update --check
type: spec
tags: [更新, npm, 微信, 后台]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题陈述

用户问：发布新版本后别的用户怎么更新，是否只能重新用 npm 安装，能否增加一个更新的方法。

现状：已有 `pi-weixin-bridge update`（`src/cli.ts` 的 `update()`）：确认当前是 npm 全局安装 → `daemon stop` → `npm install -g pi-weixin-bridge@latest` → `daemon start`；README 已记录。但它只能在终端手动执行，用户需要记住命令并回到电脑前；`/help` 与微信端没有任何更新入口，也没有只检查不安装的方式。

目标：在保留 CLI `update` 的前提下，增加一条不依赖终端命令的在线更新入口（微信管理员发送 `/update`），并给 CLI 增加只检查的新版本查询（`update --check`），两者复用同一套检查与安装流程。

## 验收标准

1. 版本比较与最新版本查询（`src/update.ts`）：
   - 成功例子：`compareVersions("1.8.0","1.7.7") > 0`、`compareVersions("1.7.7","1.7.7") === 0`、`compareVersions("1.10.0","1.9.9") > 0`、`1.8.0-beta.1 < 1.8.0`；无法识别的版本号抛错。
   - 成功例子：`checkForUpdate` 注入最新版本查询（不访问网络）时，最新高于当前 `updateAvailable=true`，相等或更低为 `false`；`npm view --json` 输出 `"1.8.0"` 或纯文本 `1.8.0` 都能解析，警告文本等非版本输出抛错。
   - 失败例子：网络/npm 失败时静默返回「已是最新」或把错误文本当版本号。
2. CLI `pi-weixin-bridge update --check` 只查询并打印当前版本与 npm 最新版本，不停止后台、不执行 npm install、不写状态；`update` 原有行为（停后台 → 安装 → 重启；非全局安装拒绝）不变。
3. 微信命令 `/update`（仅管理员）：
   - 成功例子：管理员发送 `/update check` 得到当前/最新版本与是否有新版本；已是最新时 `/update` 回复无需更新且不触发任何进程。
   - 成功例子：有新版本且当前为后台 daemon 运行、且是 npm 全局安装时，回复更新说明，并在回复发送之后才启动更新助手（`afterSend`）；助手延迟后调用与 CLI 相同的 `update` 流程完成停后台、安装最新版、重启。
   - 失败例子：非管理员发送 `/update` 被拒绝（「此操作仅管理员可用」）；前台运行或非全局安装时明确拒绝并给出终端命令，不启动更新助手。
4. 更新助手（`scripts/update-helper.mjs`）在 daemon 被停止时不被进程树清理连带结束：
   - `--detach` 模式拉起独立的 `--run` 进程后立即退出；`--run` 等待指定延迟后运行 `node <入口> update`，把输出与结果（成功/失败退出码）追加到 `update.log`。
   - 成功例子：注入假入口与 `--delay 0` 实测 `--detach` 启动后退出，日志出现开始与完成记录；失败例子：子命令非零退出时日志记录失败与退出码，不记为成功。
   - Windows 上 `stopDaemon` 用 `taskkill /t /f` 杀 supervisor 进程树，因此 `--run` 进程必须是 `--detach` 中间进程的子进程且中间进程先退出，不能是桥接进程的直接子进程。
5. `bindExtensions` 等既有行为不受影响：`npm run typecheck`、`npm run build`、`npm test` 全通过。
6. 文档：README 中英文与 `/help` 文本记录 `/update` 与 `update --check`；CHANGELOG Unreleased 的 Added 段写明新方法，不修改已发布的 1.7.7 段与版本号（发布另需确认）。

## 设计决策

- 更新动作复用 `cli.ts` 的 `update()`，不在微信端另写一套安装逻辑：停后台、全局安装校验、安装失败保持停止的语义只有一处实现。
- 微信 `/update` 的触发放在回复发送之后（`afterSend`），由独立的更新助手进程执行；助手两次 detach，避免 Windows 上 `taskkill /t` 把正在执行更新的进程一并杀掉。
- 只在 `PI_WEIXIN_SUPERVISED=1`（supervisor 拉起的后台桥接）下允许微信内自更新：前台运行的进程不会被 `daemon stop` 停止，强行安装只会留下新旧两份进程。
- 最新版本用 `npm view pi-weixin-bridge version --json` 查询，沿用用户的 npm 配置、registry 与代理；不新增第三方依赖。
- 不在 `/status`、`/doctor` 等只读命令里自动联网查询：避免每次命令被网络延迟拖住，更新检查由用户显式触发。

## 验证方式

- 单元测试 `test/update.test.ts`：版本比较、最新版本输出解析、`checkForUpdate` 分支、更新助手 `--run`/`--detach` 真实子进程、`Features` 的 `/update` 管理员/前台/非全局/可更新分支（注入依赖，不访问网络）。
- `npm run typecheck`、`npm run build`、`npm test`；`npm pack --dry-run` 确认包含 `scripts/update-helper.mjs`。
- 真实 CLI：`pi-weixin-bridge update --check` 输出当前与最新版本（本机网络查询），不改动后台。
