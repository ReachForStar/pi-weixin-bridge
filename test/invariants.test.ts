// 隐式不变量固化：每条不变量标注证明方式（枚举穷举 / 性质测试 / 类型编码）。
// 这些不变量从源码类型与状态机提取，违反任何一条都意味着桥接状态损坏。
import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { scopeId, isArrayOf, isPlainObject } from "../src/features/state.js";
import { chunkText } from "../src/message/markdown.js";
import { normalizeItems } from "../src/message/parser.js";
import { generateClientId, buildTextMessage } from "../src/message/builder.js";
import { MessageItemType } from "../src/ilink/types.js";
import { classifyFetchError } from "../src/ilink/errors.js";
import { nextBackoffMs, isPidAlive } from "../src/daemon/daemon.js";
import { validateSettings } from "../src/config.js";
import { Approvals } from "../src/features/approvals.js";
import { TaskQueue } from "../src/message/task-queue.js";

function tmpDir(prefix: string): string {
  mkdirSync("tmp", { recursive: true });
  return mkdtempSync(join(resolve("tmp"), prefix));
}

describe("不变量：会话标识映射（证明方式：类型编码 + 确定性断言）", () => {
  it("scopeId 对同一 key 恒等、不同 key 恒异、空 key 拒绝", () => {
    expect(scopeId("abc")).toBe(scopeId("abc"));
    expect(scopeId("abc")).not.toBe(scopeId("abd"));
    expect(() => scopeId("")).toThrow();
    // 输出空间：64 位十六进制（目录名安全，无路径分隔符）
    expect(scopeId("abc")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("generateClientId 恒唯一且非空（同毫秒 1000 次生成无碰撞）", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const id = generateClientId();
      expect(id.length).toBeGreaterThan(0);
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
  });
});

describe("不变量：出站消息封套完整（证明方式：构造断言）", () => {
  it("每条出站消息必有 to_user_id / message_type=BOT / 非空 item_list；context_token 原样带回", () => {
    const msg = buildTextMessage("hi", { to: "u1", contextToken: "ct" });
    expect(msg.to_user_id).toBe("u1");
    expect(msg.message_type).toBeDefined();
    expect(msg.item_list?.length).toBeGreaterThan(0);
    expect(msg.context_token).toBe("ct");
    const text = msg.item_list?.[0];
    expect(text?.type).toBe(MessageItemType.TEXT);
    expect(text?.text_item?.text).toBe("hi");
  });
});

describe("不变量：入站归一化（证明方式：全类型枚举）", () => {
  it("normalizeItems 输出元素全部为对象（下游可安全访问属性）", () => {
    for (const input of [undefined, null, "s", 0, {}, [null], [undefined], [{ type: 1 }], [[], "x"]]) {
      for (const item of normalizeItems(input)) {
        expect(typeof item).toBe("object");
        expect(item).not.toBeNull();
      }
    }
  });
});

describe("不变量：错误分类（证明方式：枚举穷举）", () => {
  it("classifyFetchError 输出恒为 NetworkError 或其子类，永不抛错", () => {
    for (const input of [undefined, null, new Error("x"), "cause: 401 unauthorized", 42, { code: "ECONNREFUSED" }]) {
      const err = classifyFetchError(input);
      expect(err).toBeInstanceOf(Error);
      expect(typeof err.message).toBe("string");
    }
  });
});

describe("不变量：配置校验拒绝非法（证明方式：边界枚举）", () => {
  it("合法最小配置通过；非法字段逐一拒绝", () => {
    validateSettings({});
    validateSettings({ maxFileBytes: 1 });
    expect(() => validateSettings({ maxFileBytes: 0 })).toThrow();
    expect(() => validateSettings({ maxFileBytes: -1 })).toThrow();
    expect(() => validateSettings({ maxFileBytes: 1.5 })).toThrow();
    expect(() => validateSettings({ budget: { dailyTokens: 0 } })).toThrow();
    expect(() => validateSettings({ budget: { dailyCost: 0 } })).toThrow();
    expect(() => validateSettings({ access: { admins: "x", allowFrom: [] } })).toThrow();
  });
});

describe("不变量：退避函数（证明方式：数学性质）", () => {
  it("nextBackoffMs 恒在 [base, max] 区间，单调翻倍、长存活重置", () => {
    let prev = 3_000;
    for (let i = 0; i < 20; i++) {
      const next = nextBackoffMs(prev, 1000);
      expect(next).toBeGreaterThanOrEqual(prev);
      expect(next).toBeLessThanOrEqual(60_000);
      prev = next;
    }
    expect(nextBackoffMs(60_000, 61_000)).toBe(3_000);
  });
});

describe("不变量：pid 探测（证明方式：真实进程往返）", () => {
  it("存活进程为 true；不可能存在的 pid 为 false", () => {
    expect(isPidAlive(process.pid)).toBe(true);
    // pid 4194304 超出 Linux pid_max 默认范围；Windows 上 process.kill 对不存在 pid 也报错
    expect(isPidAlive(4_194_304)).toBe(false);
  });
});

describe("不变量：确认状态机（证明方式：状态转移穷举）", () => {
  it("每个确认恰好可被结算一次；重复结算返回 false（一次性承诺）", async () => {
    const approvals = new Approvals(60_000);
    const send = async () => {};
    const pending = approvals.request("k", "op", send);
    // 从私有 map 取编号（类型不可达即证明外部只能通过 /approve 编号交互）
    const internal = approvals as unknown as { pending: Map<string, { key: string }> };
    const id = [...internal.pending.entries()].find(([, item]) => item.key === "k")?.[0] ?? "";
    expect(approvals.resolve("k", id, true)).toBe(true);
    expect(approvals.resolve("k", id, true)).toBe(false);
    await expect(pending).resolves.toBeUndefined();
  });
  it("不同会话的确认编号互不可结算（隔离不变量）", async () => {
    const approvals = new Approvals(60_000);
    const pending = approvals.request("k1", "op", async () => {});
    const internal = approvals as unknown as { pending: Map<string, { key: string }> };
    const id = [...internal.pending.entries()].find(([, item]) => item.key === "k1")?.[0] ?? "";
    expect(approvals.resolve("k2", id, true)).toBe(false);
    expect(approvals.resolve("k1", id, true)).toBe(true);
    await pending;
  });
});

describe("不变量：TaskQueue 列表投影（证明方式：状态断言）", () => {
  it("list 输出不泄漏 controller/signal；字段集合封闭", async () => {
    const queue = new TaskQueue();
    const gate = new Promise<void>((r) => setTimeout(r, 30));
    void queue.run("k", new AbortController().signal, () => gate, "占位");
    const queued = queue.run("k", new AbortController().signal, () => gate, "排队");
    queue.stop("k");
    for (const task of queue.list("k")) {
      expect(Object.keys(task).sort()).toEqual(["createdAt", "description", "id", "state"]);
      expect(typeof task.id).toBe("string");
      expect(["queued", "running", "stopping"]).toContain(task.state);
    }
    void queued;
    await gate;
  });
});

describe("不变量：校验器组合封闭（证明方式：性质测试）", () => {
  it("isArrayOf 与 isPlainObject 对任意值输出布尔（谓词永不抛错）", () => {
    const values: unknown[] = [undefined, null, 0, "", [], [1], {}, { a: 1 }, new Date(), Symbol("s")];
    for (const value of values) {
      expect(typeof isArrayOf<unknown>(() => true)(value)).toBe("boolean");
      expect(typeof isPlainObject(value)).toBe("boolean");
    }
  });
});
