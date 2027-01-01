---
type: index
updated: 2027-01-01
---

# Wiki 索引

> 人工/Agent 显式查阅用的完整目录；会话中的导航由 wiki-memory hook 注入的目录树提供。
> 格式：`[页面标题](相对路径) — 一行摘要`。

## 实体 entities

- [桥接运行可靠性](entities/bridge-reliability.md) — 退出等待、请求超时、扫码中断与文本分块边界。
- [对话恢复与任务通知](entities/conversation-recovery.md) — 持久会话、全流程串行、任务查询与精确取消、进度及失败通知。
- [入站文档自动转换](entities/inbound-documents.md) — 附件保存、文档转换和失败通知。
- [anydoc 依赖](entities/anydoc.md) — 固定版本、格式识别与禁止自动云端 OCR。
- [后台守护进程](entities/background-daemon.md) — 后台启动、独占锁、等待扫码与先温和后强杀的停止流程。
- [微信功能服务与权限](entities/feature-services.md) — 十项功能、模型选择、执行权限与验证边界。
- [供应方读取与会话模型配置](entities/model-configuration.md) — 扫码后默认模型选择、会话独立切换与 CLI 帮助。

- [CLI 配置入口](entities/config-command.md) — 独立交互配置、模型选择、字段校验与生效边界。

- [Windows macOS Linux 适配](entities/platform-support.md) — 系统工具、自启方式、旧路径兼容与三平台 CI。
- [Windows 原生 COM 绑定](entities/windows-native-com.md) — 固定版本 winax、构建要求与原生模块安装校验。

## 概念 concepts

## 源总结 sources

## 决策 decisions

- [发布前人工确认](decisions/manual-release-confirmation.md) — 确认后修改版本并推送，CI 仅在版本变化时发布。
- [npm 统一安装与版本分发](decisions/npm-distribution.md) — GitHub 保存源码，用户从 npm 安装和更新。

## 规格 specs

- [适配 pi 核心到 1.10.0](specs/pi-core-1-10-upgrade.md) — 问题陈述、验收标准、设计约束与验证方式。
- [提速百倍、删减死代码与不变量固化](specs/speedup-prune-invariants.md) — 死代码清单、历史修复→属性映射、不变量证明方式与测试提速。
- [适配 pi 核心到 1.12.0](specs/pi-core-1-12-upgrade.md) — 1.11.0/1.12.0 变更核对、退出收尾与 `@` 路径还原的验收与决策。
- [发布 1.7.7 规格](specs/release-1-7-7.md) — 先适配 pi 1.12.0 再发布的范围、验收标准与决策。
- [在线更新方法：微信 /update 与 update --check](specs/online-update.md) — 新增微信端在线更新入口与只检查模式的问题、验收与决策。
- [命令行别名 pwb 代替 pi-weixin-bridge](specs/pwb-alias.md) — 双 bin 入口、帮助与示例改用 pwb 的验收与决策。
- [发布 1.8.0 规格](specs/release-1-8-0.md) — 发布 pwb 别名与在线更新功能的版本位、验收标准与决策。

## 查询沉淀 queries

- [发布前可靠性检查](queries/pre-release-reliability.md) — 发布确认约束与消息处理待修复问题。
- [后续功能候选](queries/feature-candidates.md) — 早期候选已实现，当前状态见微信功能服务。
- [微信桥接功能扩展调研](queries/feature-roadmap-research.md) — 文件回传、会话管理、资料库与自动化等十项候选及协议约束。

- [1.7.0 发布记录](queries/release-1-7-0.md) — 发布授权、版本检查与 npm/GitHub 实际结果。

- [Windows 全局更新 EBUSY](queries/npm-global-install-ebusy.md) — 旧后台占用 npm 包目录与升级后模型配置要求。

- [Windows 快捷方式脚本路径空格](queries/windows-shortcut-spaces.md) — 先前路径解析故障，已由终端无关机制取代。
- [终端无关运行机制与 Windows CI](queries/windows-shell-independence.md) — Node 入口、Windows 原生接口与真实验证边界。
- [GitHub 已知问题检查](queries/github-issues-review.md) — Issue #1 的五项旧版本缺陷与当前开发分支对应机制。
- [登录自启与模型失败通知验收](queries/login-notification-validation.md) — 真实系统登录、模型请求故障注入、通过判据和恢复方式。
- [Windows 登录任务注册账户错误](queries/windows-task-logon-failure.md) — 实际注册失败、进程 SID 与空 COM 密码参数。
- [用户 Windows 自启注册失败输出](sources/windows-task-registration-output.md) — 注册失败的终端证据与旧日志边界。
- [用户登录后后台与微信验收输出](sources/windows-login-validation-output.md) — 登录后后台在线及普通消息回复的实际证据。
- [Windows 进程运行时间时区错误](queries/windows-process-uptime-timezone.md) — VT_DATE 时区转换导致的零运行时间与真实进程验证。
- [真实微信模型失败通知验收结果](sources/model-failure-validation-output.md) — 模型连接失败提示、后台继续响应与配置恢复均经用户实际确认。
- [1.7.1 发布记录](queries/release-1-7-1.md) — 主分支合并发布授权、版本核验及 Issue 文案确认约束。
- [1.7.2 发布记录](queries/release-1-7-2.md) — pi 核心 1.4.0 升级发版、CI 三平台与 npm 实际结果。
- [npm-token-check 无法创建提醒 issue 与令牌轮换](queries/npm-token-check-issue-permission.md) — 空权限导致 403，换令牌需同步 TOKEN_EXPIRES。
- [SDK 会话不触发 session_start](queries/sdk-session-start-hooks.md) — 桥接需补调 bindExtensions，否则订阅该事件的 hook 全不生效。
- [合并 PR #3：pi 核心升级到 1.4.0](queries/pr-3-pi-core-upgrade.md) — 锁文件源主机冲突、保留与排除的改动、验证边界。
- [优雅停止与可中断登录](queries/graceful-shutdown-login-abort.md) — supervisor 先 SIGTERM 后强杀、扫码登录响应退出信号与二次信号兜底。
- [全库审查问题修复](queries/full-repo-review-fixes.md) — 332 条审查意见的确认项、误报核对与状态/配置/调度/会话修复。
- [1.7.5 发布记录](queries/release-1-7-5.md) — 审查修复补丁版发版、CI 三平台与 npm 实际结果。
- [升级 pi 核心到 1.6.1](queries/pi-core-1-6-1-upgrade.md) — 破坏性变更核对、凭据写入收尾、session_start 实测与 undici 告警解除。
- [1.7.6 发布记录](queries/release-1-7-6.md) — pi 核心 1.6.1 升级发版、生产链审计 0 项与开发依赖遗留告警。
- [升级 pi 核心到 1.10.0](queries/pi-core-1-10-upgrade.md) — 破坏性变更核对、session_start 实测保留补调、退出验证与新上游审计公告。
- [CI 未处理拒绝：过期确认编号属性测试](queries/ci-property-approval-unhandled.md) — 先等待后挂断言导致未处理拒绝；先挂断言并捕获真实编号。
- [升级 pi 核心到 1.12.0](queries/pi-core-1-12-upgrade.md) — 1.11.0/1.12.0 变更核对、退出改用 ModelRuntime.dispose()、自定义工具还原 `@` 路径、审计结论。
- [1.7.7 发布记录](queries/release-1-7-7.md) — pi 核心 1.12.0 适配与重发版、CI 三平台、npm 与 GitHub Release 实际结果。
- [在线更新：微信 /update 与 update --check](queries/wechat-update-command.md) — 新增微信端在线更新入口与只检查模式，含更新助手双层 detach 与验收结果。
- [命令行别名 pwb](queries/pwb-cli-alias.md) — package.json 双 bin 入口，帮助、提示语与 README 改用 pwb，真实安装验证。
- [1.8.0 发布记录](queries/release-1-8-0.md) — pwb 别名与在线更新发版、CI 三平台、npm tarball 与 GitHub Release 实际结果。
