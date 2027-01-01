---
title: 发布 1.7.7 规格
type: spec
tags: [发布, npm, GitHub, CHANGELOG, pi-sdk]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题陈述

用户要求发布新版本、写好 Release 说明并同步发布 npm 版本；随后明确修正：先把 pi 核心适配到最新版本再发布。

当前 main 版本号与 npm `latest`、GitHub 最新 Release 均为 1.7.6。1.7.6 之后 main 已累积未发布的改动：

- `61589ca` pi 核心 `@earendil-works/pi-coding-agent` 1.6.1 → 1.10.0 升级与 README 审计说明更新。
- `29ec682` 死代码删除、等价收敛、属性测试与不变量用例、测试提速 62%。
- `adc7d21` 修正过期确认属性测试的未处理拒绝与空过断言。
- 三个 wiki 沉淀提交。

截至 2027-01-01，npm 上 pi 核心 `latest` 为 1.12.0（2026-12-25 发布，中间经过 1.11.0），桥接仍固定在 1.10.0。CHANGELOG 的 Unreleased 段只记录了 pi 1.10.0 升级与审计说明，缺少死代码与测试内容；版本号仍为 1.7.6，推送 main 不会触发 CI 发布。

## 验收标准

1. pi 核心固定依赖 `@earendil-works/pi-coding-agent` 为 `1.12.0`，锁文件所有 `resolved` 指向 `registry.npmjs.org`；1.11.0 与 1.12.0 的每条破坏性变更与宿主职责逐一核对并记录（成功例子：核对表列出无 Breaking Changes 标题、新增 `ModelRuntime.dispose()` 与 `@` 路径行为变化；失败例子：只改版本号不核对）。
2. 适配两处上游行为变化：
   - 退出路径调用 SDK 1.11.0 新增的 `ModelRuntime.dispose()`（桥接方法 `PiSessionManager.retireRuntime()`），先停止目录刷新与鉴权解析、不再发起新 OAuth 刷新，再等待已开始的凭据写入落盘（成功例子：注入真实 `ModelRuntime` 实测 `dispose()` 被调用一次；失败例子：仍只调 `settleCredentialWrites()`）。
   - `send_weixin_image`、`send_weixin_file` 还原模型放在路径前的 `@`（成功例子：`@报告.pdf` 传给回复上下文为 `报告.pdf`；失败例子：路径原样带 `@` 导致找不到文件）。
3. `bindExtensions({})` 补调经实测仍需保留（成功例子：真实 `createAgentSession` 未绑定时 `session_start` 计数 0，绑定后 1，reason 为 `startup`）。
4. 真实退出：`PI_WEIXIN_HEADLESS=1` 启动真实 `src/index.ts`，进入后台无法扫码等待后发 SIGTERM，日志按「收到退出信号 → 已退出」结束并退出进程。
5. 本地验证通过：`npm run typecheck`、`npm run build`、`npm test`（基线 213 通过、7 项按平台跳过，新增两条适配用例）。
6. 版本号按语义化版本定为 1.7.7（补丁：无新功能与新公开接口，仅有依赖升级、内部精简与测试补充）。`package.json` 与 `package-lock.json` 根版本均为 1.7.7。
7. CHANGELOG 的 Unreleased 段确定为 `## [1.7.7] - 2027-01-01`，保留空的 `## [Unreleased]` 段；内容面向用户说明 pi 核心升级与两处适配、内部精简、测试补充、以及剩余上游审计公告（成功例子：`node scripts/extract-changelog.mjs 1.7.7` 输出完整版本段；失败例子：提取为空或含下一版本段落）。
8. `npm pack --dry-run` 不含 `test/`、`tmp/`、`docs/`，包内 `package.json` 版本为 1.7.7。
9. 推送 main 后 CI check（ubuntu、windows-2022、macos）与 publish 全部成功；npm 官方 registry `dist-tags.latest` 与 `version` 均为 1.7.7，tarball 可下载且 `package.json` 版本 1.7.7、依赖 `@earendil-works/pi-coding-agent=1.12.0`。
10. GitHub Release `v1.7.7` 非草稿、非预发布，指向发布提交，正文与 CHANGELOG 1.7.7 段一致。
11. wiki 记录：`docs/wiki/queries/release-1-7-7.md`、`queries/pi-core-1-12-upgrade.md`、`specs/pi-core-1-12-upgrade.md`、`index.md`、`log.md` 与相关页面链接校验通过。

## 设计决策

- 先完成 pi 1.12.0 适配并本地验证，再把全部未发布改动一并作为 1.7.7 发布；版本取补丁位，与 1.7.6（pi 1.4.0→1.6.1）处理一致。
- 退出收尾改用 `ModelRuntime.dispose()` 而不是继续调 `settleCredentialWrites()`：新接口同时停止新的 OAuth 刷新并等待已开始的写入，覆盖退出瞬间刚发起刷新的窗口；返回类型为 Promise，退出路径继续捕获失败只记警告，不阻断实例锁释放。
- `@` 前缀在自定义工具边界还原，不在 `features.filePath` 全局剥离：只有模型调用路径工具时才可能带 `@`，`/send` 等用户命令保持原本语义。
- 发布说明直接从 CHANGELOG 1.7.7 段提取（`scripts/extract-changelog.mjs`）；用户本次指令即[发布前人工确认](../decisions/manual-release-confirmation.md)要求的确认；发布走既有 CI（推送 main 由版本号变化触发），不在本地 `npm publish`。
- 本次不夹带开发依赖升级（vitest 链、fast-xml-parser 等已知审计项保持原状，只在发布记录说明）。

## 验证方式

- 静态与行为：`npm run typecheck` → `npm run build` → `npm test`；真实 SDK 工具权限与 `session_start` 实测脚本；真实 `src/index.ts` SIGTERM 实测；`node scripts/extract-changelog.mjs 1.7.7`。
- 依赖：`npm audit --omit=dev` 与完整 `npm audit`；`npm pack --dry-run`。
- 推送后：`gh run view` 核对 check 与 publish；`npm view pi-weixin-bridge version dist-tags` 与下载 tarball 核对 `package.json`；`gh release view v1.7.7` 核对正文、草稿与目标提交。
