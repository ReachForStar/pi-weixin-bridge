---
title: 命令行别名 pwb 代替 pi-weixin-bridge
type: spec
tags: [CLI, 别名, 安装]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题陈述

用户要求在命令行中用 `pwb` 作为别名代替 `pi-weixin-bridge`。当前 `package.json` 的 `bin` 只有 `pi-weixin-bridge` 一个名字，帮助文本、提示语与 README 示例也都写全名，用户每次都要输入长命令。

目标：安装后直接可用 `pwb <命令>`；帮助与提示语、README 示例改用 `pwb`；包名、配置目录、计划任务名、快捷方式文件名保持不变。

## 验收标准

1. `package.json` 的 `bin` 同时包含 `pwb` 与 `pi-weixin-bridge`，都指向 `./bin/pi-weixin-bridge.js`；`package-lock.json` 根包 `bin` 同步。
2. 真实安装产物可用：把 `npm pack` 的 tarball 安装到临时前缀后，生成 `pwb` 可执行入口，运行 `pwb help` 输出以 `pwb` 开头的帮助且 `用法: pwb <命令>`（成功例子：两者入口都指向同一文件且输出一致；失败例子：只改了文档、安装后没有 `pwb` 命令）。
3. CLI 帮助与用户提示统一使用 `pwb`：
   - `printHelp` 标题与用法、示例；`printDaemonHelp`；`config help` 与 config 修改后的重启提示；`config` 路径修改拒绝提示。
   - 运行时提示：`pwb login`（后台无法扫码、`daemon start` 等待登录、boot.ts systemd 提示）、`pwb config model`（wizard、会话初始化）、`pwb update`/`pwb daemon restart`（微信 `/update` 回复、`update --check`、更新助手失败日志）、`pwb daemon start`/`pwb status`/`pwb daemon install-boot`（安装完成提示与状态表）。
   - 失败例子：提示里仍出现 `pi-weixin-bridge <子命令>` 这类需要用户输入的长命令。
4. 保持不变的名称：npm 包名 `pi-weixin-bridge`（`npm install -g pi-weixin-bridge`、`pi-weixin-bridge@latest`、`npm uninstall -g pi-weixin-bridge`）、配置目录 `~/.pi-weixin-bridge`、Windows 计划任务名与 `.lnk`/`.cjs` 文件名、`bin/pi-weixin-bridge.js` 路径、消息 ClientId 前缀、Linux/macOS 服务标识。
5. README 中英文：CLI 示例全部改为 `pwb`，并在安装段注明「命令为 `pwb`，完整名 `pi-weixin-bridge` 作为等价别名同时可用」；npm 命令保持包名。
6. `npm run typecheck`、`npm run build`、`npm test` 全部通过（测试期望同步为 `pwb`）。
7. 不修改版本号（仍为 1.7.7，发布另行确认）；CHANGELOG Unreleased 的 Added 段记录 `pwb` 别名。

## 设计决策

- 通过 `package.json` 的 `bin` 增加第二个可用名实现别名，由 npm 在全局安装时同时生成 `pwb` 与 `pi-weixin-bridge` 两个入口；保留全名不删除，避免破坏已有脚本与文档。
- 不改 `bin/pi-weixin-bridge.js` 文件名与包名：入口路径被 daemon、快捷方式与测试引用，npm 包名决定发布位置。
- 帮助与提示直接写 `pwb` 字面量而非运行时读取 `argv[1]` 的调用名：避免 `node bin/pi-weixin-bridge.js` 或 Windows `.cmd` 包装器下提示不稳定，别名只是固定短名。
- 历史 wiki 页面与已发布 CHANGELOG 段保留当时的 `pi-weixin-bridge <子命令>` 写法，只更新当前状态页面与 README。

## 验证方式

- `npm pkg get bin`、`git diff package-lock.json` 核对两个入口。
- `npm pack` 到 `tmp/`，`npm install -g --prefix tmp/<dir> <tgz>`，运行 `<prefix>/bin/pwb help` 与 `<prefix>/bin/pi-weixin-bridge help` 比对。
- `npm run typecheck`、`npm run build`、`npm test`；`rg` 复核 src/scripts/README 不再有 `pi-weixin-bridge <子命令>` 形式的用户命令示例。
