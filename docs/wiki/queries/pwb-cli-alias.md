---
title: 命令行别名 pwb
type: query
tags: [CLI, 别名, 安装]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题

用户要求命令行中用 `pwb` 作为别名代替 `pi-weixin-bridge`。此前 `package.json` 的 `bin` 只有 `pi-weixin-bridge` 一个入口，帮助、提示语与 README 示例都写全名。

## 根因与依据

- npm 全局安装根据 `package.json` 的 `bin` 字段为每个键各生成一个入口包装；只有一个键时用户只能输入全名。
- CLI 帮助与运行时提示（登录、模型选择、`config`、`update`、`daemon start` 等）是用户输入命令的主要来源，只加入口不改文案，用户仍会被引导回长命令。

## 解法

1. `package.json` 的 `bin` 增加 `pwb`，与 `pi-weixin-bridge` 都指向 `./bin/pi-weixin-bridge.js`；`package-lock.json` 根包 `bin` 由 `npm install --package-lock-only --ignore-scripts` 同步。
2. 帮助与提示语统一写 `pwb`：
   - `src/cli.ts`：`printHelp` 标题与 `用法: pwb <命令>（等价全名 pi-weixin-bridge）`、示例、`printDaemonHelp`、安装完成提示、`status` 空状态提示、`update --check` 提示。
   - `src/config-command.ts`：`config help` 与示例、路径修改拒绝提示、保存后的重启提示。
   - 运行时提示：`src/daemon/daemon.ts`（等待登录）、`src/daemon/boot.ts`（systemd 不可用）、`src/index.ts`（后台无法扫码的日志）、`src/wizard.ts`、`src/pi/sessions.ts`（未选默认模型）、`src/features/service.ts`（微信 `/update` 回复）、`src/update.ts`（全局安装提示）、`scripts/update-helper.mjs`（失败日志）。
3. README 中英文的 CLI 示例全部改为 `pwb`，安装段注明「命令为 `pwb`，完整名 `pi-weixin-bridge` 作为等价别名同时可用」；`test/update.test.ts` 的期望同步为 `pwb update`。
4. 保持不变的名称：npm 包名与 npm 命令（`npm install -g pi-weixin-bridge`、`pi-weixin-bridge@latest`、`npm uninstall -g pi-weixin-bridge`）、配置目录 `~/.pi-weixin-bridge`、计划任务名 `pi-weixin-bridge` / 快捷方式 `start-pi-weixin-bridge.lnk` 等文件名、`bin/pi-weixin-bridge.js` 路径、消息 ClientId 前缀 `pi-weixin-bridge:`、Linux/macOS 服务标识。
5. CHANGELOG Unreleased 的 Added 段记录别名；版本号仍为 1.7.7（发布另行确认）。

## 验证

- `npm pkg get bin`：两个键都指向 `./bin/pi-weixin-bridge.js`；`git diff package-lock.json` 只有根包 `bin` 增加一行。
- `npm run typecheck`、`npm run build` 通过；`npm test`：31 文件通过 + 1 跳过，228 项通过 + 7 项按平台跳过。
- 真实安装验证：`npm pack --pack-destination tmp/pwb-pack` 生成 tarball，`npm install -g --prefix tmp/pwb-prefix <tgz>` 后 `bin/` 下同时出现 `pwb` 与 `pi-weixin-bridge` 两个符号链接（均指向 `../lib/node_modules/pi-weixin-bridge/bin/pi-weixin-bridge.js`）；`pwb help` 输出以「pwb — 微信 ClawBot ↔ pi 桥接服务」「用法: pwb <命令>（等价全名 pi-weixin-bridge）」开头，与 `pi-weixin-bridge help` 输出逐字一致；`pwb config help`、`pwb daemon help` 标题为 `pwb config [子命令]`、`pwb daemon <子命令>`。
- `rg` 复核 `src`、`scripts`、`test`、README 中不再出现 `pi-weixin-bridge <子命令>` 形式的命令示例；保留的 `pi-weixin-bridge` 仅为包名、npm 命令、路径、文件名、任务名与协议标识。
- 局限：真实安装验证使用临时前缀（不是本机全局安装）；未在 Windows 上验证 `.cmd` 包装器生成的 `pwb.cmd`。已随 1.8.0 发布到 npm（见 [1.8.0 发布记录](release-1-8-0.md)）：已发布 tarball 的 `bin` 含 `pwb` 与 `pi-weixin-bridge`，临时前缀安装后 `pwb help` 实测可用；使用旧版本的用户需要先执行一次终端更新（`pwb update` 或 `npm install -g pi-weixin-bridge@latest`）才能获得 `pwb` 命令。

## 涉及模块

`package.json`、`package-lock.json`、`src/cli.ts`、`src/config-command.ts`、`src/daemon/daemon.ts`、`src/daemon/boot.ts`、`src/index.ts`、`src/wizard.ts`、`src/pi/sessions.ts`、`src/features/service.ts`、`src/update.ts`、`scripts/update-helper.mjs`、`test/update.test.ts`、`README.md`、`README_en.md`、`CHANGELOG.md`；关联[规格](../specs/pwb-alias.md)、[npm 统一安装与版本分发](../decisions/npm-distribution.md)、[CLI 配置入口](../entities/config-command.md)、[在线更新：微信 /update 与 update --check](wechat-update-command.md)。

## 复发预防

- 新增或改名 CLI 入口只改 `package.json` 的 `bin` 与文档，不重命名入口文件与包名。
- 改命令名时同时搜帮助文本、运行时提示、README 双语与测试期望，不只改 `bin`。
- 用户可见的命令名用字面量，不依赖 `argv` 推断调用名，避免不同包装器下输出不一致。
