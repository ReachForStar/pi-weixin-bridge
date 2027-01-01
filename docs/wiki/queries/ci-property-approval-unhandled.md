---
title: CI 未处理拒绝：过期确认编号属性测试
type: query
tags: [CI, vitest, 测试, 确认]
created: 2027-01-01
updated: 2027-01-01
status: active
---

## 问题

提交 `29ec682` 的 CI 在三平台（ubuntu-latest、windows-2022、macos-latest）Unit tests 步骤全部失败，本地 `npm test` 同样复现：211 项测试通过、7 项跳过，但 vitest 以退出码 1 结束，报告 1 个未处理拒绝，来源 `test/properties.test.ts` 的「过期的确认编号不可再 resolve（反例：过期后仍放行）」。

## 根因

该用例用 1ms 超时的 `Approvals`：

```ts
const pending = approvals.request("k", "操作", async () => {});
await delay(20);
// 之后才 await expect(pending).rejects.toThrow();
```

`request()` 在超时后以「操作未获确认，已拒绝或超时」拒绝，但断言在 20ms 等待结束后才挂上。拒绝发生在等待期间，Node 视为未处理拒绝，vitest 捕获后作为 Unhandled Rejection 计入失败。测试断言本身全部通过，失败只来自时序：`Approvals.request` 行为正确，是用例没有先接管拒绝。

同一文件其余用例在调用后立即 `await expect(...)` 或立即同步断言，未出现该问题。

## 解法

改为请求后立即挂上拒绝断言，并在等待前同步读取确认编号（`pending` map 在 `request()` 首次 await 前已写入）：

```ts
const pending = approvals.request("k", "操作", async () => {});
const rejected = expect(pending).rejects.toThrow("操作未获确认");
const resolveVia = ...;
const id = [...resolveVia.pending.entries()].find(([, item]) => item.key === "k")?.[0] ?? "";
expect(id).not.toBe("");
await delay(20);
expect(approvals.resolve("k", id, true)).toBe(false);
await rejected;
```

顺带修正原用例的隐性空过：原代码在 20ms 后从 pending map 取编号，此时超时清理已删除条目，`id` 恒为空串，`resolve` 必然返回 false。现在等待前捕获真实编号并断言非空，过期后仍不可 resolve 才真正被验证。

## 验证

- 修复前：`npx vitest run test/properties.test.ts` 复现 1 个 Unhandled Rejection（退出码 1）。
- 修复后：同命令 19 项通过、0 错误；`npm run typecheck`、`npm run build`、`npm test` 全通过（30 文件通过、1 跳过，211 项通过、7 项按平台跳过）。

## 涉及模块

[提速百倍、删减死代码与不变量固化](../specs/speedup-prune-invariants.md)、[桥接运行可靠性](../entities/bridge-reliability.md)。关键文件 `test/properties.test.ts` 与 `src/features/approvals.ts`。

## 复发预防

断言失败类 Promise 时，必须在触发失败（超时、abort、外部取消）之前挂上 `expect(promise).rejects`，不能用 `await delay(...)` 与拒绝赛跑。vitest 默认把未处理拒绝判为失败，这类用例在快机器上也可能偶发失败，不能依赖本地通过。`test/invariants.test.ts` 与 `test/features.test.ts` 的审批用例均先取断言再触发拒绝，可作范例。
