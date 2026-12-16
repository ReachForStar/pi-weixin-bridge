---
title: 升级 pi 核心到 1.10.0
type: query
tags: [依赖升级, pi-sdk, 会话, 扩展事件, 审计]
created: 2026-12-16
updated: 2026-12-16
sources: []
status: active
---

## 问题

桥接固定依赖 `@earendil-works/pi-coding-agent@1.6.1`，npm 最新稳定版本为 1.10.0（中间经过 1.7.0、1.8.0、1.9.0、1.9.1、1.10.0）。需要核对上游破坏性变更对桥接的影响，确认新接口与宿主职责，并验证升级后会话创建、工具权限、扩展事件、退出凭据落盘与全量测试。

## 变更核对

1.6.1 → 1.10.0 的 Breaking Changes 均未影响桥接：

- 1.7.0：删除安装遥测（`/api/report-install`、`enableInstallTelemetry` 设置项与 `PI_TELEMETRY`）。桥接不调用遥测接口或设置管理器。
- 1.8.0：`getShellConfig()` 在 Git Bash 等 Windows `bash.exe` 下返回 `commandTransport: "env"`，命令改由 `SHELL_COMMAND_ENV_VAR` 环境变量传递。桥接不调用 `getShellConfig()`，也不自行派生 shell。
- 1.8.0：`SessionManager.open(path)` 未传 `sessionDir` 时，`/new`、`/fork`、`/clone` 的新会话改存到会话 cwd 的默认目录。桥接 `ConversationStore` 的 4 处 `SessionManager.open()` 一直显式传入会话目录与工作目录，行为保持不变。
- 1.8.0：OpenRouter 对话补全图像 API 由 `openrouter-images` 重命名为 `openrouter-chat-images`。桥接不维护供应方模型配置。
- 1.9.0 / 1.9.1：无 Breaking Changes。
- 1.10.0：codemode 的 `reachesTools` 不再返回延迟注册的工具，改由 `pi.registerPendingNamespace()` 声明。桥接不使用 codemode，也不在 `tool_call` 中延迟注册工具。

宿主职责核对：`ModelRuntime.settleCredentialWrites()` 接口仍在，退出路径已接入；无其他新增宿主收尾接口。`typebox` 由 1.10.0 SDK 固定为 1.3.27，桥接依赖 `^1.1.38` 去重到同一版本；自定义工具仍只用 `Type.Object` 与 `Type.String`。

## 解法

1. `package.json` 依赖改为固定版本 `1.10.0`，执行 `npm install` 重新生成锁文件；锁文件共 246 条 `resolved`，全部指向 `registry.npmjs.org`。
2. 桥接业务代码无需改动，`src/pi/sessions.ts` 与 `src/index.ts` 维持既有 `bindExtensions({})` 补调与退出前 `settleCredentialWrites()` 等待。
3. 中英文 README 更新 SDK 版本与审计说明；CHANGELOG 在 Unreleased 记录升级与剩余上游公告。

## 验证

- `npm run typecheck`、`npm run build` 通过，桥接业务代码零类型改动。
- `npm test`：187 通过、7 按平台跳过（28 个文件通过、1 个文件整体跳过），与升级前基线一致；其中「真实 SDK 工具权限与导出」使用 1.10.0 真实 `createAgentSession` 验证工具拦截与 HTML 导出。
- `session_start` 实测：真实 `createAgentSession` + 扩展工厂，未绑定时计数 0，`bindExtensions({})` 后计数 1，reason 为 `startup`；1.10.0 的 `dist/core/sdk.js` 仍无 `bindExtensions` 调用，补调保留。
- 退出路径实测：`PI_WEIXIN_HEADLESS=1` 启动真实 `src/index.ts`（临时 agent 目录、状态目录与工作目录），进入「后台模式无法扫码」后发送 SIGTERM，退出码 0，日志按「收到退出信号 → 已退出」结束。
- 引擎要求：SDK 仍要求 Node `>=22.19.0`，`engines.node` 已一致。
- `npm audit --omit=dev`：3 项（1 low、2 moderate），为 SDK 固定依赖 `minimatch@11.0.9` 与 `semver@7.8.5` 的上游公告；完整 `npm audit` 10 项（1 low、4 moderate、3 high、2 critical），其余均在开发依赖（`vitest@3.2.7` 链、`vite@7.3.6`/`postcss` 链、测试用 `fast-xml-parser@5.11.2`）。`undici@8.12.4` 未变，此前 undici 告警保持解除。

## 涉及模块

`package.json`、`package-lock.json`、`README.md`、`README_en.md`、`CHANGELOG.md`；关联[供应方读取与会话模型配置](../entities/model-configuration.md)、[SDK 会话不触发 session_start](sdk-session-start-hooks.md)、[微信功能服务与权限](../entities/feature-services.md)、[桥接运行可靠性](../entities/bridge-reliability.md)、[适配 pi 核心到 1.10.0 规格](../specs/pi-core-1-10-upgrade.md)。

## 复发预防

- 升级 pi 核心后逐条核对 Breaking Changes，并核实桥接调用点是否显式传入 SDK 新行为依赖的参数。
- 继续用「绑定前后各数一次 `session_start`」实测扩展事件，不只读源码推断。
- SDK 固定依赖出现上游审计公告时，确认是否能在不偏离上游的情况下升级；不为消除告警擅自降级 SDK。
- README 的 SDK 版本与审计结论随每次升级重新核对。
