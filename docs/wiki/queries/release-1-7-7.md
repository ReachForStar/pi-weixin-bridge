---
title: 1.7.7 发布记录
type: query
tags: [发布, npm, GitHub, pi-sdk]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题

用户要求发布新版本、写好 Release 说明并同步发布 npm 版本；随后修正要求：先把 pi 核心适配到最新版本，再发布。相对 1.7.6 的改动分两段：

- 已在 main 未发布的：pi 核心 1.6.1 → 1.10.0 升级、死代码删除与等价收敛、属性测试与不变量用例、测试提速 62%、过期确认属性测试的未处理拒绝修复。
- 本次新增的：pi 核心 1.10.0 → 1.12.0 升级与两处适配（退出改用 `ModelRuntime.dispose()`、自定义文件工具还原 `@` 前缀）。

发布前 registry `latest`、GitHub 最新 Release 与 main 版本均为 1.7.6，工作区干净。

## 根因与依据

- npm 上 `@earendil-works/pi-coding-agent` 的 `latest` 已是 1.12.0（1.11.0 于 2026-12-21、1.12.0 于 2026-12-25 发布），桥接仍固定 1.10.0。两个版本均无 Breaking Changes 段，但有两条影响桥接的普通条目：`ModelRuntime.dispose()` 新增、内置文件工具不再剥掉路径前的 `@`（`stripAtPrefix` 选项被删除）。核对与适配过程见[升级 pi 核心到 1.12.0](pi-core-1-12-upgrade.md)。
- 版本号变化是 CI 发布的唯一触发条件；1.7.6 后的提交未改版本号，因此不会发布。
- 本次用户指令「适配完之后，发布新的版本，做好 releasenote，npm版本同步发布」即[发布前人工确认](../decisions/manual-release-confirmation.md)要求的确认。

## 解法

1. 适配 pi 1.12.0：`package.json` 固定依赖改 `1.12.0`、重生成锁文件；`PiSessionManager.settleCredentialWrites()` 改为 `retireRuntime()` 调用 `ModelRuntime.dispose()`；`send_weixin_image` / `send_weixin_file` 还原 `@` 前缀；新增两条真实 SDK 测试；README 中英文更新 SDK 版本与审计说明。
2. `npm version 1.7.7 --no-git-tag-version`：`package.json` 与 `package-lock.json` 根版本同步为 1.7.7（锁文件因依赖变化共 305 条 `resolved`，全部指向 `registry.npmjs.org`）。
3. CHANGELOG 的 Unreleased 段补全并定为 `## [1.7.7] - 2027-01-01`，保留空的 `## [Unreleased]` 段；通过 `scripts/extract-changelog.mjs 1.7.7` 核对提取结果。
4. 提交 `898568d`（`chore(release): 发布 1.7.7`，含代码、依赖、测试、README、CHANGELOG）推送 main，触发 CI 发布；GitHub Release 正文由工作流从 CHANGELOG 1.7.7 段提取。

## 验证

- 本地：`npm run typecheck`、`npm run build` 通过；`npm test` 30 文件通过 + 1 跳过，213 项通过 + 7 项按平台跳过，16.4s。
- `npm pack --dry-run`：57 个条目、137.0 kB 包体、390.9 kB 解包，不含 `test/`、`tmp/`、`docs/`。
- 实测：真实 `createAgentSession` 下 `session_start` 未绑定计数 0、`bindExtensions({})` 后 1（reason `startup`）；`PI_WEIXIN_HEADLESS=1` 启动真实 `src/index.ts` 后 SIGTERM，日志按「收到退出信号，正在停止... → 已退出。」结束并退出。
- 审计：`npm audit --omit=dev` 2 项 moderate，为 SDK 固定依赖 `minimatch@11.0.13` 的上游公告（`npm audit fix --force` 建议降级 SDK 到 1.4.0，不采纳）；完整审计 12 项（7 moderate、2 high、3 critical），其余均在开发依赖（`vitest@3.2.7` 链、测试用 `fast-xml-parser@5.11.2`）。`semver@7.8.5` 的公告随 SDK 升级到 `semver@7.8.6` 解除。
- CI [53155117498](https://github.com/ReachForStar/pi-weixin-bridge/actions/runs/53155117498)：check 的 ubuntu（约 59s）、macos（约 2m5s）、windows-2022（约 3m24s）与 publish（20s）全部 success。
- registry：`npm view pi-weixin-bridge version dist-tags` 的 `version` 与 `latest` 均为 1.7.7；tarball `https://registry.npmjs.org/pi-weixin-bridge/-/pi-weixin-bridge-1.7.7.tgz` 返回 HTTP 200、137030 字节；解出 `package/package.json` 核对 `version=1.7.7`、`@earendil-works/pi-coding-agent=1.12.0`，包内只有 bin、src、scripts、README/License 与 CHANGELOG。
- [Release v1.7.7](https://github.com/ReachForStar/pi-weixin-bridge/releases/tag/v1.7.7)：非草稿、非预发布，指向 `898568d`，发布时间 2027-01-01T15:00:51Z，正文与 `node scripts/extract-changelog.mjs 1.7.7` 输出一致（忽略尾部空行）。

## 涉及模块

[发布前人工确认](../decisions/manual-release-confirmation.md)、[npm 统一安装与版本分发](../decisions/npm-distribution.md)、[升级 pi 核心到 1.12.0](pi-core-1-12-upgrade.md)、[适配 pi 核心到 1.12.0 规格](../specs/pi-core-1-12-upgrade.md)、[发布 1.7.7 规格](../specs/release-1-7-7.md)、[提速百倍、删减死代码与不变量固化](../specs/speedup-prune-invariants.md)、[CI 未处理拒绝：过期确认编号属性测试](ci-property-approval-unhandled.md)、[桥接运行可靠性](../entities/bridge-reliability.md)。

## 复发预防

- 用户要求发布时先查上游依赖是否有新版本；先适配并实测再发布，不要直接发旧依赖的版本。
- 发布说明直接决定 GitHub Release 正文，CHANGELOG 版本段必须先于推送写入并写成用户可读的变更与修复。
- 升级 SDK 后重新核对 `npm audit --omit=dev`：本次 `semver` 公告随上游升到 7.8.6 自动解除，剩余 `minimatch` 公告仍待上游。
- npm 发布后的短暂传播延迟属正常；以 `dist-tags.latest`、tarball 实际内容与 Release 正文三项直接查询为准，不凭 CI 绿推断。
