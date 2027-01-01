---
title: 发布 1.8.0 规格
type: spec
tags: [发布, npm, GitHub, CHANGELOG, CLI]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题陈述

用户要求发布新版本、写好 Release 说明并同步发布 npm。当前 main 版本号、npm `latest` 与 GitHub 最新 Release 均为 1.7.7；1.7.7 之后 main 有 5 个未发布提交：

- `9e7e1a1` 新增跨 agent 共用的微信 `/update`、CLI `update --check` 与更新助手（`src/update.ts`、`scripts/update-helper.mjs`）。
- `d8e1911` 上述功能的 wiki 沉淀。
- `9d0a2f0` 清理测试新增的更新临时目录前缀。
- `6356ab8` 命令行别名 `pwb`（`package.json` 双 bin，帮助/提示语/README 示例改用 `pwb`）。
- `aec757d` `pwb` 别名的 wiki 沉淀。

两项用户可见新功能（在线更新入口、`pwb` 别名）尚未发布，CHANGELOG 的 Unreleased Added 段已记录，版本号仍为 1.7.7，推送不会触发发布。上游 pi 核心仍为 1.12.0，无新版本。

## 验收标准

1. 版本号按语义化版本定为 1.8.0（次要：新增命令行别名与微信在线更新命令，无破坏性变更）。`package.json` 与 `package-lock.json` 根版本均为 1.8.0，依赖无变动。
2. CHANGELOG 的 Unreleased 段确定为 `## [1.8.0] - 2027-01-01`，保留空的 `## [Unreleased]` 段；版本段面向用户说明 `pwb` 别名、微信 `/update` 与 `update --check`（成功例子：`node scripts/extract-changelog.mjs 1.8.0` 输出完整版本段且不含 1.7.7；失败例子：提取为空或仍含 Unreleased 标题）。
3. 本地验证通过：`npm run typecheck`、`npm run build`、`npm test`（基线 228 通过、7 项按平台跳过）。
4. `npm pack --dry-run --json`：包内 `package.json` 版本 1.8.0，`bin` 同时含 `pwb` 与 `pi-weixin-bridge`，包含 `scripts/update-helper.mjs`，不含 `test/`、`tmp/`、`docs/`。
5. 推送 main 后 CI check（ubuntu、windows-2022、macos）与 publish 全部成功；npm 官方 registry `dist-tags.latest` 与 `version` 均为 1.8.0，tarball 可下载且 `package.json` 版本 1.8.0、`bin` 含 `pwb`、依赖 pi 1.12.0。
6. GitHub Release `v1.8.0` 非草稿、非预发布，指向发布提交，正文与 CHANGELOG 1.8.0 段一致。
7. wiki 记录：发布记录 `docs/wiki/queries/release-1-8-0.md`、`index.md`、`log.md`，相关页面（`pwb-cli-alias.md`、`wechat-update-command.md`、`decisions/npm-distribution.md`）回填「已随 1.8.0 发布」并校验链接。

## 设计决策

- 版本取 1.8.0 而非补丁位：相对 1.7.7 新增了 `pwb` 命令入口与微信 `/update`、`update --check` 两条用户可见命令，按语义化版本升次要号；无破坏性变更。
- 发布说明直接从 CHANGELOG 1.8.0 段提取（`scripts/extract-changelog.mjs`），所以先写 CHANGELOG 再推送。
- 用户本次指令即[发布前人工确认](../decisions/manual-release-confirmation.md)要求的确认；发布走既有 CI（推送 main 由版本变化触发 npm publish 与 Release 创建），不在本地 `npm publish`。
- 本次不夹带依赖升级，审计结论沿用 1.7.7（生产链 2 项 moderate，SDK 固定的 minimatch 上游公告）。

## 验证方式

- 本地：`npm run typecheck` → `npm run build` → `npm test`；`node scripts/extract-changelog.mjs 1.8.0`；`npm pack --dry-run --json`；`npm audit --omit=dev`。
- 推送后：`gh run view` 核对 check 与 publish；`npm view pi-weixin-bridge version dist-tags`；下载 tarball 解出 `package/package.json` 核对版本、`bin` 与 pi 依赖，并在临时前缀安装后执行 `pwb help`；`gh release view v1.8.0` 核对正文、草稿与目标提交。
