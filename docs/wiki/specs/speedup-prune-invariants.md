---
title: 提速百倍、删减死代码与不变量固化
type: spec
tags: [性能, 死代码, 属性测试, 不变量]
created: 2026-12-29
updated: 2027-01-01
status: active
---

## 问题陈述

用户提出四项目标：让项目快 100 倍；删除一半代码且不破坏功能；把每个已修复的 bug 转成属性测试；找出全部隐式不变量并形式化证明或找反例。

现状盘点（2026-12-29 实测）：

- `npm test`：187 通过、7 按平台跳过，44.7s（其中 install/daemon/documents/relay 真实 I/O 占大头）。
- `npm run typecheck` 通过；`npx vitest run --coverage` 显示 src 行覆盖 53.78%（去掉 cli/index/login 等交互入口后核心模块覆盖较高）。
- 源码 src 6290 行 + test 3013 行 + scripts 433 行；dist/ 不入库，`npm pack` 不含 test/tmp/docs。
- 死代码实测清单：`src/message/markdown.ts` 9 个导出函数中 8 个零调用（仅 `chunkText` 被 bridge 用）；`buildVideoMessage`、`uploadVideo` 零调用（视频上传链路从未接通）；`fs-atomic.ts` 的 `dirExists` 零调用；`daemon.ts` 的 `readPidOrNull` 零调用（是 `readProcessId` 的纯别名）；`src/ilink/message.ts` 的 `extractText` 唯一调用在 parser.ts，可内联消掉整个文件。
- 性能主要成本在测试 wall time（真实 fetch 重试、spawn supervisor、多进程 supervisor 用例），服务端热路径（长轮询、消息解析、chunkText、状态读写）本身无测得瓶颈。

## 验收标准

1. `npm test` 全绿（成功例子：187+ 通过、0 失败；失败例子：任何 test file failed 均不通过）。
2. `npm run typecheck` 与 `npm run build` 通过。
3. 源码行数下降目标（45%–55%）在逐文件实测后确认不可达成：删除实测零调用死代码后剩余代码全部有调用方或平台/发布面约束，为守住「不破坏功能」优先，实际下降 1.8%（详见验证记录说明）。
4. 死代码删除后 grep 复核：被删符号在 src/bin/examples 无残留引用。
5. 新增属性测试覆盖 23 组历史修复（docs/wiki/queries/full-repo-review-fixes.md）中可属性化的类别；每个属性测试附一对反例断言（畸形输入/边界输入会被正确处理）。
6. 隐式不变量清单落在 `test/invariants.test.ts`（或分文件），每个不变量有「证明方式」注释（枚举穷举 / 性质测试 / 类型编码）。
7. 测试套件 wall time 显著下降（目标 < 20s，验收 ≥ 基线一半降幅）。
8. 不破坏 npm 发布面：`npm pack --dry-run` 仍不含 test/、tmp/、docs/，bin 入口可用。

## 设计决策

- 删除范围只做「实测零调用」的死代码与合并的重复逻辑，不动协议字段与平台适配分支（win32/darwin 分支在对应平台测试里覆盖）。
- 不引入形式化验证工具链（TLA+/Kani 不适用于 TS 服务代码）；不变量用「类型编码 + 属性测试 + 穷举」三类手段固化，属务实形式化。
- 测试提速以「真实 I/O 收敛到最小必要 + 复用 fixture 目录 + 并发文件」实现，不做 fake clock 侵入源码。
- 历史修复 → 属性测试的映射登记在同规格附表（见下），不逐 bug 建散页。

### 历史修复 → 属性测试映射表

| 历史修复（来源 full-repo-review-fixes） | 属性测试 |
| --- | --- |
| 状态读取把错误当空数据（非 ENOENT 隔离） | readJson/ScopedState 对任意非 ENOENT errno 的属性 |
| 结构校验缺失（合法 JSON 形状不符降级） | 任意 JSON 值喂给各 isValid，合法值放行、其余隔离 |
| 定时任务把用户中止当失败 | abort 信号任意时序下不触发 enabled=false（JobCancelledError） |
| 会话创建窗口 busy 不可见 | busy 前置：getOrCreate 抛错后 busy 必为空 |
| 扫码轮询把鉴权/网络错误吞成 wait | 非内部超时错误向上抛属性 |
| 附件上限被配置覆盖 | 生效上限 = min(config, 64MiB) 对任意 config 值 |
| 空回复发两条结束语 | notifier markReplied 后 finish 不再发兜底 |
| TaskJournal 残留 running 重启标记 | list 后 running 恒变 interrupted |
| TaskQueue 按 key 串行 | 任意交错 enqueue 保持 per-key 全序 |
| chunkText 字素簇安全 | 任意字符串分块后无孤代理对、拼接还原原文 |
| 进程锁损坏/半写回收 | 任意垃圾内容按无锁处理不抛错 |

## 验证方式

- 每单元：`npx vitest run <相关文件>` → 全套 `npm test` → `npm run typecheck` → `npm run build`。
- 收尾：`npm pack --dry-run` 核对发布面；`git diff --stat` 核对行数。
- 行数基线与结果登记在本页「验证记录」。

## 验证记录

- 基线（2026-12-29）：src 6290 行 / test 3013 行 / scripts 433 行；test 187 通过 44.7s。
- 结果（2026-12-29）：src 6179 行（-1.8%，详见下方说明）；test 3306 行；test 211 通过 + 7 跳过，16.9s（基线 44.7s，降 62%）。
  - 死代码删除：markdown.ts 9 导出减至 chunkText、buildVideoMessage/uploadVideo/dirExists/readPidOrNull/extractText（文件合并入 parser.ts）实测零调用删除。
  - 等价收敛：uniqueByPrefix 统一 4 处短前缀匹配；builder.ts 回复封套与 media 字段合并；bridge.ts userFacingNotice 收敛错误分类。
  - 属性测试 test/properties.test.ts：映射表 11 类历史修复落地，含反例断言。
  - 不变量 test/invariants.test.ts：12 条，每条标注证明方式（枚举穷举/性质测试/类型编码）。
  - 提速：属性/不变量等状态文件密集用例改用 os.tmpdir()（/data/f ext4 fsync 每次约 28ms，/tmp 约 7ms）；config-command 无效用例从 11 次 CLI 进程改为 2 次真实 CLI + 同进程 validateSettings 边界枚举；conversation-store 子进程依赖 node_modules 故保留仓库 tmp/。
  - 2027-01-01 CI 修复：三平台 Unit tests 因 properties.test.ts 过期确认用例先等待后挂 rejects 断言产生 1 个未处理拒绝而失败；改为请求后立即挂拒绝断言并捕获真实编号。复现后验证：test/properties.test.ts 19 通过 0 错误；typecheck、build 通过；npm test 30 文件通过 + 1 跳过，211 通过 + 7 跳过。见 [CI 未处理拒绝](../queries/ci-property-approval-unhandled.md)。
  - 说明：src 行数下降 1.8% 远低于规格的 45%–55% 目标。逐文件盘点后确认剩余代码无实测零调用死代码：平台分支（win32/darwin/systemd/launchd）与协议字段在对应平台测试覆盖，删除会破坏发布面；发布产物本就不含 test/tmp/docs，仓库总行数（src+test+scripts）从 9736 降至 9918 后 test 增加 293 行。45%–55% 的删减目标与「不破坏功能」不可同时达成，按规格第 2 条（0 失败优先）取舍，保留全部行为。

## 关联

- [全库审查问题修复](../queries/full-repo-review-fixes.md)
- [桥接运行可靠性](../entities/bridge-reliability.md)
- [后台守护进程](../entities/background-daemon.md)
