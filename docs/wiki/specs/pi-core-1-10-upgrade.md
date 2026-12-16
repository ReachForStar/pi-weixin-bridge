---
title: 适配 pi 核心到 1.10.0
type: spec
tags: [依赖升级, pi-sdk, 会话, 凭据]
created: 2026-12-16
updated: 2026-12-16
sources: []
status: active
---

## 问题陈述

桥接固定依赖 `@earendil-works/pi-coding-agent@1.6.1`，npm 最新稳定版本为 1.10.0（中间经过 1.7.0、1.8.0、1.9.0、1.9.1、1.10.0）。需要确认上游破坏性变更是否影响桥接，接入与桥接相关的新宿主职责，并保证升级后会话创建、工具权限、扩展事件、退出凭据落盘与全部测试仍然正确。

## 验收标准

- 成功：`package.json` 固定依赖 `@earendil-works/pi-coding-agent` 为 `1.10.0`，锁文件所有 `resolved` 均为 `registry.npmjs.org`；`npm run typecheck`、`npm run build`、`npm test` 通过，测试通过数与升级前基线一致（187 通过、7 按平台跳过）。
- 失败：类型检查报错、任一测试失败、锁文件出现非 npm 官方主机、README/CHANGELOG 仍声称依赖 1.6.1 或过期审计结论。
- 成功：1.7.0–1.10.0 每条 Breaking Change 都被逐一核对并记录是否影响桥接；`createAgentSession` 是否仍不触发 `session_start` 经实际实测确认，`bindExtensions({})` 补调保留或移除有依据。
- 失败：只升级版本号未核对破坏性变更，或凭来源码推断扩展事件而不做实测。
- 成功：退出路径在 `dispose()` 前继续等待 `settleCredentialWrites()`；真实启动后收到退出信号可正常结束。
- 失败：会话创建、工具确认或退出流程出现回归。

## 设计决策

沿用 [1.6.1 升级记录](../queries/pi-core-1-6-1-upgrade.md) 的约束：固定精确版本、不引入新工具链、SDK 新增宿主职责在桥接边界接入、锁文件主机归一化。1.8.0 的 `SessionManager.open(path)` 行为变化由桥接始终显式传入 `sessionDir` 规避。

## 验证方式

- 静态：`npm run typecheck`、`npm run build`。
- 行为：`npm test` 全量；真实 SDK 工具权限与导出用例；`PI_WEIXIN_HEADLESS=1` 启动后发 SIGTERM 观察退出日志。
- 依赖：`npm audit --omit=dev` 与完整 `npm audit`，核对 README 已知问题声明。
- 产物：`npm pack --dry-run` 核对发布文件列表。

## 关联

- 任务清单：`task_pi_1.10.0.md`
- 相关页面：[供应方读取与会话模型配置](../entities/model-configuration.md)、[SDK 会话不触发 session_start](../queries/sdk-session-start-hooks.md)、[桥接运行可靠性](../entities/bridge-reliability.md)
