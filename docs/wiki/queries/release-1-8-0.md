---
title: 1.8.0 发布记录
type: query
tags: [发布, npm, GitHub, CLI, 更新]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题

用户要求发布新版本、写好 Release 说明并同步发布 npm。相对 1.7.7 的内容是两项用户可见新功能：

- 命令行别名 `pwb`：`package.json` 的 `bin` 同时提供 `pwb` 与完整名 `pi-weixin-bridge`，帮助、提示语与 README 示例改用 `pwb`。
- 在线更新：微信管理员 `/update`（含 `/update check`）与 CLI `pwb update --check`，配合独立更新助手执行停后台 → npm 安装最新版 → 重启。

## 根因与依据

- 发布前 registry `latest`/`version`、GitHub 最新 Release 与 main 版本均为 1.7.7；main 在 1.7.7 后有 5 个提交（`9e7e1a1`、`d8e1911`、`9d0a2f0`、`6356ab8`、`aec757d`），版本号未改，推送不会触发发布。
- 新增别名入口与两条在线更新命令属于用户可见功能，按语义化版本从 1.7.7 升次要号到 1.8.0。
- 上游 pi 核心仍为 1.12.0，本次无依赖变化，审计结论沿用（生产链 2 项 moderate，SDK 固定 `minimatch@11.0.13` 上游公告）。
- 用户本次指令即[发布前人工确认](../decisions/manual-release-confirmation.md)要求的确认。

## 解法

1. CHANGELOG 的 Unreleased 段确定为 `## [1.8.0] - 2027-01-01`（保留空的 `## [Unreleased]` 段），Added 段列出 `pwb` 别名、`/update` 与 `update --check`。
2. `npm version 1.8.0 --no-git-tag-version`：`package.json` 与 `package-lock.json` 根版本同步为 1.8.0，依赖树未变。
3. 提交 `75a4f69`（`chore(release): 发布 1.8.0`）推送 main 触发 CI 发布；GitHub Release 正文由 `scripts/extract-changelog.mjs 1.8.0` 从 CHANGELOG 提取。

## 验证

- 本地：`npm run typecheck`、`npm run build` 通过；`npm test` 31 文件通过 + 1 跳过，228 项通过 + 7 项按平台跳过（16.9s）。
- `node scripts/extract-changelog.mjs 1.8.0` 输出 Added 段三条，不含 1.7.7 内容。
- `npm pack --dry-run --json`：版本 1.8.0，59 个条目，包含 `scripts/update-helper.mjs`，不含 `test/`、`tmp/`、`docs/`。
- `npm audit --omit=dev`：2 项 moderate（SDK 固定的 `minimatch@11.0.13` 上游公告）。
- CI [53160874226](https://github.com/ReachForStar/pi-weixin-bridge/actions/runs/53160874226)：check 的 windows-2022、ubuntu、macos 与 publish 全部 success（约 3 分 28 秒）。
- registry：`npm view pi-weixin-bridge version dist-tags` 的 `version` 与 `latest` 均为 1.8.0；tarball `https://registry.npmjs.org/pi-weixin-bridge/-/pi-weixin-bridge-1.8.0.tgz` 返回 HTTP 200、142640 字节；解出 `package/package.json` 核对 `version=1.8.0`、`bin` 含 `pwb` 与 `pi-weixin-bridge`、依赖 `@earendil-works/pi-coding-agent=1.12.0`、包内含 `scripts/update-helper.mjs`。
- 已发布 tarball 安装到临时前缀：`bin/` 同时生成 `pwb` 与 `pi-weixin-bridge` 两个符号链接，`pwb help` 输出以「pwb — 微信 ClawBot ↔ pi 桥接服务」开头，退出码 0。
- [Release v1.8.0](https://github.com/ReachForStar/pi-weixin-bridge/releases/tag/v1.8.0)：非草稿、非预发布，指向 `75a4f69`，发布时间 2027-01-01T15:49:13Z，正文与 `node scripts/extract-changelog.mjs 1.8.0` 输出一致（忽略尾部空行）。

## 涉及模块

[发布 1.8.0 规格](../specs/release-1-8-0.md)、[命令行别名 pwb](pwb-cli-alias.md)、[在线更新：微信 /update 与 update --check](wechat-update-command.md)、[npm 统一安装与版本分发](../decisions/npm-distribution.md)、[发布前人工确认](../decisions/manual-release-confirmation.md)。

## 复发预防

- 新功能合并后保持版本号不变；发布时按变更类型选版本位（本次新增命令与别名 → 次要号 1.8.0）。
- 新 bin 入口要从**已发布 tarball**安装后实测，不能只用本地 `npm pack`；本次核实 registry 1.8.0 的 `bin` 已含 `pwb`。
- 发布说明直接决定 Release 正文，先写 CHANGELOG 版本段再提交与推送。
