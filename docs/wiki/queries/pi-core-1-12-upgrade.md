---
title: 升级 pi 核心到 1.12.0
type: query
tags: [依赖升级, pi-sdk, 会话, 凭据, 自定义工具, 审计]
created: 2027-01-01
updated: 2027-01-01
sources: []
status: active
---

## 问题

准备发布 1.7.7 时用户指出上游 pi 已更新，要求先适配最新版再发布。桥接固定依赖 `@earendil-works/pi-coding-agent@1.10.0`，npm `latest` 为 1.12.0（1.11.0 于 2026-12-21 发布，1.12.0 于 2026-12-25 发布）。需要核对 1.10.0 → 1.12.0 的变更对桥接的影响、接入新增宿主职责并实测。

## 变更核对

两个上游版本在 CHANGELOG 中均无 Breaking Changes 段。逐条核对与桥接相关项：

- 1.11.0 新增 `ModelRuntime.dispose()`：停止目录刷新与鉴权解析、不再发起新 OAuth 刷新，并等待已开始的凭据写入完成。`AgentSessionRuntime` 换会话时会停用旧运行时；使用共享运行时的工厂可以一直复用同一个，但不能返回已停用的运行时。桥接不使用 `AgentSessionRuntime`，但所有会话共享一个 `ModelRuntime`，退出时应调用 `dispose()`。
- 1.11.0 文件工具路径行为变化：内置文件工具不再剥掉路径前的 `@`，按原样使用；路径辅助的 `stripAtPrefix` 与 `normalizeUnicodeSpaces` 选项删除；自定义工具不再需要也不会再被替剥 `@`，文档改为要求工具按给定路径处理。桥接的 `send_weixin_image`、`send_weixin_file` 接收模型给的路径，需自行还原 `@` 前缀。
- 1.11.0 `models.json` 新增 `type: "classifier" | "image"` 决策与图像模型。核对 pi-ai `ModelRegistry`：`getModels()` / `getModel()` 只含 chat 模型，`getAllModels()` / `getModelsOfType()` 才含其他类型。桥接 `configuredModels()` 用 `getModels(provider)`、`resolveModel()` 用 `getModel()`，模型列表与选择不受影响。
- 1.11.0 其他变更：新增 Claude Opus 5.6 / Sonnet 5.6、Gemini Helium 等模型与 Radius 计费显示，终端渲染提速，Markdown 文件链接可点击，`ToolDefinition.directCallError` 可选钩子，`Provider.chatApis` 等内部路由；桥接未使用对应接口。
- 1.12.0：`semver` 升到 7.8.6 修复版本范围解析的 moderate ReDoS（GHSA-rfgr-cjwv-66j6）；修正 `bash` 工具对已退出 shell 的超时文案；Radius 文案与 Google 登录提示调整；无桥接受影响。
- 接口核对：`createAgentSession` 选项、`DefaultResourceLoader` 选项、`SessionManager.open/create/list`、`AgentSession.dispose()`、扩展 `tool_call` 事件形状均未变（`sdk.d.ts`、`resource-loader.d.ts`、`session-manager.d.ts`、`agent-session.d.ts`、扩展 `types.d.ts` 差异只有新增可选字段与注释）。`typebox` 仍去重为 SDK 固定的 `1.3.27`；SDK `engines.node` 仍为 `>=22.19.0`。

## 解法

1. `package.json` 依赖改为固定版本 `1.12.0`，`npm install` 重生成锁文件：305 条 `resolved` 全部指向 `registry.npmjs.org`；`undici` 保持 `8.12.4`，`semver` 7.8.5 → 7.8.6，`minimatch` 11.0.9 → 11.0.13。
2. 退出收尾：`PiSessionManager.settleCredentialWrites()` 改为 `retireRuntime()`，调用 `this.modelRuntime?.dispose()`；`src/index.ts` finally 在 `pi.dispose()` 前调用它，失败只记警告，不阻断实例锁释放。
3. `src/pi/sessions.ts` 增加 `stripAtPrefix()`，在 `send_weixin_image` 与 `send_weixin_file` 的 `execute` 内还原模型放在路径前的 `@`；返回文案使用还原后的路径。`features.filePath` 与 `/send` 等命令不变。
4. `test/tool-permissions.test.ts` 新增两条真实 SDK 用例：自定义工具对 `@报告.pdf`、`docs/报告.pdf`、`@图.png` 的还原与透传；`retireRuntime()` 对注入的真实 `ModelRuntime` 恰好调用一次 `dispose()`，未初始化时安全返回。
5. README 与 README_en 的 SDK 版本与审计说明更新为 1.12.0。

## 验证

- `npm run typecheck`、`npm run build` 通过。
- `npm test`：30 文件通过 + 1 跳过，213 项通过 + 7 项按平台跳过，16.4s（升级前 211 通过，新增 2 条适配用例）。
- `session_start` 实测（真实 `createAgentSession` + 扩展工厂）：未绑定时计数 0，`bindExtensions({})` 后 1，reason 为 `startup`；`bindExtensions({})` 补调保留。
- 退出实测：`PI_WEIXIN_HEADLESS=1` 启动真实 `src/index.ts`（临时 agent 目录、状态目录与工作目录），进入「后台模式无法扫码」后发 SIGTERM，日志按「收到退出信号，正在停止... → 已退出。」结束并退出进程；脚本内 `runtime.dispose()` 正常 resolve。
- 审计：`npm audit --omit=dev` 2 项 moderate，全部是 SDK 固定依赖 `minimatch@11.0.13` 的上游公告（GHSA-p9q2-3w37-w9wr、GHSA-69rp-mmxg-f33g、GHSA-x3pc-7mcg-p4r2）；`npm audit fix --force` 建议降级 SDK 到 1.4.0，不采纳。完整 `npm audit` 12 项（7 moderate、2 high、3 critical），其余均在开发依赖（`vitest@3.2.7` 链的 `@vitest/mocker`、`tinypool`、`vite`、`nanoid`、`source-map-js`、`glob`/`test-exclude` 的 minimatch，以及测试用 `fast-xml-parser@5.11.2`）。`semver@7.8.5` 的公告随 7.8.6 解除。

## 涉及模块

`package.json`、`package-lock.json`、`src/pi/sessions.ts`、`src/index.ts`、`test/tool-permissions.test.ts`、`README.md`、`README_en.md`、`CHANGELOG.md`；关联[适配 pi 核心到 1.12.0 规格](../specs/pi-core-1-12-upgrade.md)、[升级 pi 核心到 1.10.0](pi-core-1-10-upgrade.md)、[SDK 会话不触发 session_start](sdk-session-start-hooks.md)、[桥接运行可靠性](../entities/bridge-reliability.md)、[发布 1.7.7](release-1-7-7.md)。

## 复发预防

- 上游升级先读 CHANGELOG，再对比 `docs/` 与 `dist/**/*.d.ts` 的差异；没有 Breaking Changes 标题不代表行为不变（本次 `@` 路径与 `ModelRuntime.dispose()` 都在普通条目里）。
- 核对自定义工具时，既查桥接自身代码，也查上游是否删除了原来替工具做规整的层（`stripAtPrefix` 在 1.12.0 已不存在）。
- 模型列表接口要区分 chat-only 的 `getModels()` 与含全部类型的 `getAllModels()`。
- 新增宿主收尾接口优先于旧的收尾调用，避免保留两个语义重叠的入口。
