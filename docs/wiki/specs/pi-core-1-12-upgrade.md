---
title: 适配 pi 核心到 1.12.0
type: spec
tags: [依赖升级, pi-sdk, 会话, 凭据, 自定义工具]
created: 2027-01-01
updated: 2027-01-01
sources: []
status: active
---

## 问题陈述

桥接固定依赖 `@earendil-works/pi-coding-agent@1.10.0`，用户指出上游已更新。npm `latest` 为 1.12.0（中间经过 1.11.0，2026-12-21 与 2026-12-25 发布）。需要核对两个版本的变更是否影响桥接，接入新增宿主职责，并保证升级后会话、工具权限、扩展事件、自定义工具路径与退出凭据落盘仍然正确。

## 验收标准

- 成功：`package.json` 固定依赖 `1.12.0`，锁文件所有 `resolved` 为 `registry.npmjs.org`；`npm run typecheck`、`npm run build`、`npm test` 通过且通过数不减（基线 211 通过、7 按平台跳过，新增适配用例后 213 通过）。
- 失败：类型检查报错、任一测试失败、锁文件出现非 npm 官方主机、README/CHANGELOG 仍声称依赖 1.10.0 或过期审计结论。
- 成功：1.11.0 与 1.12.0 每条对桥接可能有影响的变更逐一核对并记录结论。
- 成功：退出路径使用 `ModelRuntime.dispose()`，停止新的 OAuth 刷新并等待已开始的写入；真实启动后收到退出信号可正常结束。
- 成功：`send_weixin_image`、`send_weixin_file` 对 `@路径` 还原为去掉 `@` 的真实路径，不带 `@` 的路径原样传递。
- 失败：模型传入 `@报告.pdf` 时工具按字面路径查找并报找不到文件。

## 设计决策

沿用 1.6.1 / 1.10.0 升级约束：固定精确版本、不做开发依赖顺带升级、SDK 新增宿主收尾接口在桥接退出边界接入、锁文件主机归一化。

- 退出收尾：`settleCredentialWrites()` 只等待已开始的写入；1.11.0 后 API 变为 `dispose()`，同时停止新刷新并等写入，退出窗口更完整，因此以 `retireRuntime()` 替换原 `settleCredentialWrites()` 包装，避免保留两个语义重叠的入口。
- `@` 前缀：1.11.0 起 SDK 内置文件工具不再剥掉 `@`，并删除路径辅助的 `stripAtPrefix` 选项，自定义工具需自行处理；在 `src/pi/sessions.ts` 的工具 `execute` 内还原，`features.filePath` 与 `/send` 等命令语义不变。
- 不引入 `AgentSessionRuntime`：桥接自管会话并与所有会话共享一个 `ModelRuntime`，SDK 文档明确共享同一运行时的工厂模式受支持，不向它返回已停用的运行时。

## 验证方式

- 静态：`npm run typecheck`、`npm run build`。
- 行为：`npm test` 全量；`test/tool-permissions.test.ts` 用真实 SDK 验证 `@` 还原、`retireRuntime()` 调用 `dispose()`、只读拦截与导出；真实 SDK 脚本验证 `session_start` 在 `bindExtensions({})` 前后计数 0 → 1；`PI_WEIXIN_HEADLESS=1` 真实启动后 SIGTERM 观察退出日志。
- 依赖：`npm audit --omit=dev` 与完整 `npm audit`，核对 README 审计声明。
- 产物：`npm pack --dry-run`。

## 关联

- [升级 pi 核心到 1.12.0](../queries/pi-core-1-12-upgrade.md)
- [发布 1.7.7 规格](release-1-7-7.md)
- 相关页面：[SDK 会话不触发 session_start](../queries/sdk-session-start-hooks.md)、[桥接运行可靠性](../entities/bridge-reliability.md)、[供应方读取与会话模型配置](../entities/model-configuration.md)
