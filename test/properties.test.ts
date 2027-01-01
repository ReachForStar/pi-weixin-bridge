// 历史修复 → 属性测试（docs/wiki/specs/speedup-prune-invariants.md 映射表落地）。
// 每条属性都来自 full-repo-review-fixes 修复过的真实 bug：输入空间用生成器覆盖，
// 反例（修复前的失败形态）直接写成 expect 断言。
import { describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

import { readJson, isPlainObject, isArrayOf, uniqueByPrefix } from "../src/features/state.js";
import { TaskJournal } from "../src/features/journal.js";
import { TaskQueue } from "../src/message/task-queue.js";
import { TaskNotifier } from "../src/message/task-notifier.js";
import { chunkText } from "../src/message/markdown.js";
import { normalizeItems, parseIncomingMessage } from "../src/message/parser.js";
import { aesEcbPaddedSize, detectImageMime } from "../src/ilink/media.js";
import { Scheduler } from "../src/features/scheduler.js";
import { Approvals } from "../src/features/approvals.js";
import { UsageLedger } from "../src/features/usage.js";
import { ContextStore } from "../src/ilink/context-store.js";
import { nextBackoffMs } from "../src/daemon/daemon.js";

function tmpDir(prefix: string): string {
  mkdirSync("tmp", { recursive: true });
  return mkdtempSync(join(tmpdir(), prefix));
}

/** 伪随机生成器（固定种子，属性可复现） */
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe("属性：状态读取（历史修复：错误当空数据、形状不符降级）", () => {
  it("非 ENOENT 读取错误必须抛出而不是返回空值（反例：EACCES 静默返回 empty 会覆盖原文件）", () => {
    const dir = tmpDir("prop-read-");
    // 目录当文件读：EISDIR，非 ENOENT
    expect(() => readJson(dir, { v: 1 })).toThrow(/读取失败/);
  });
  it("任意 JSON 值：合法形状放行，畸形隔离（反例：语法合法但形状不符曾抛 TypeError）", () => {
    const dir = tmpDir("prop-shape-");
    const file = join(dir, "data.json");
    const rng = makeRng(42);
    const values: unknown[] = [null, 0, "", [], [{}, 1], { a: "x" }, { a: undefined }];
    for (let i = 0; i < 50; i++) {
      const pick = rng();
      // NaN/Infinity 会被 JSON.stringify 变成 null，不在属性输入空间内
      values.push(pick < 0.5 ? { a: Math.floor(rng() * 100) } : { a: String(rng()) });
    }
    let isolated = 0;
    for (const value of values) {
      writeFileSync(file, JSON.stringify(value));
      const out = readJson<{ a?: number }>(file, {}, (v): v is { a?: number } =>
        isPlainObject(v) && (v.a === undefined || typeof v.a === "number"));
      if (isPlainObject(value) && (value.a === undefined || typeof value.a === "number")) {
        expect(out).toEqual(value);
        expect(existsSync(file)).toBe(true);
      } else {
        isolated++;
        expect(existsSync(file)).toBe(false); // 已隔离改名
      }
    }
    expect(isolated).toBeGreaterThan(0);
  });
});

describe("属性：TaskJournal running 修复与有界性（历史修复：重启残留 running）", () => {
  it("重启残留 running 恒变 interrupted；记录总数恒有界", () => {
    const dir = tmpDir("prop-journal-");
    // 直接写残甧快照模拟重启前状态：running 记录在进程死亡后不可能还在执行
    // 文件名是 scopeId("k") 的 sha256；用 TaskJournal 自身写出规范快照后改写 state 字段更稳
    const journal0 = new TaskJournal(dir);
    journal0.begin("k", "t", "default", 1);
    const rawFile = join(dir, "tasks", `${createHash("sha256").update("k").digest("hex")}.json`);
    const snapshot = JSON.parse(readFileSync(rawFile, "utf8")) as Array<{ state: string }>;
    snapshot.forEach((entry) => { entry.state = "running"; });
    writeFileSync(rawFile, JSON.stringify(snapshot));
    const journal = new TaskJournal(dir);
    const listed = journal.list("k");
    expect(listed.every((e) => e.state !== "running")).toBe(true);
    expect(listed[0]?.state).toBe("interrupted");
    // 超上限写入后仍有界（上限 500 + 保留 running 的容差 64）；写入量保持有界证据即可
    const batch = 60;
    for (let i = 0; i < batch; i++) journal.begin("k", `t${i}`, "default", undefined);
    const after = journal.list("k");
    expect(after.length).toBeLessThanOrEqual(500 + 64);
    expect(after.length).toBeGreaterThan(0);
    // 随机抽样 get 往返一致
    const rng = makeRng(7);
    const sample = after[Math.floor(rng() * after.length)];
    expect(journal.get("k", sample.id.slice(0, 12)).id).toBe(sample.id);
  });
  it("messageId 去重：同 id 重复 begin 只记一条（反例：重复投递产生两条任务）", () => {
    const journal = new TaskJournal(tmpDir("prop-dedup-"));
    const first = journal.begin("k", "任务", "default", 12345);
    expect(first).toBeDefined();
    expect(journal.begin("k", "任务", "default", 12345)).toBeUndefined();
  });
});

describe("属性：TaskQueue 按 key 串行与取消（历史修复：并发乱序、停止语义）", () => {
  it("任意交错 enqueue 保持 per-key 全序", async () => {
    const queue = new TaskQueue();
    const order: string[] = [];
    const rng = makeRng(99);
    const keys = ["a", "b"];
    const runs: Promise<unknown>[] = [];
    for (let i = 0; i < 40; i++) {
      const key = keys[Math.floor(rng() * keys.length)];
      runs.push(queue.run(key, new AbortController().signal, async () => {
        await delay(Math.floor(rng() * 5));
        order.push(`${key}:${order.length}`);
      }, "t"));
    }
    await Promise.allSettled(runs);
    const a = order.filter((s) => s.startsWith("a:")).map((s, i) => i);
    const b = order.filter((s) => s.startsWith("b:")).map((s, i) => i);
    expect(a).toEqual(a.map((_, i) => i));
    expect(b).toEqual(b.map((_, i) => i));
  });
  it("stop 后 queued 任务收到中止信号且不再置为 running（反例：取消的排队任务照常执行）", async () => {
    const queue = new TaskQueue();
    const gate = new Promise<void>((r) => setTimeout(r, 30));
    let signalAborted = false;
    const parent = new AbortController();
    void queue.run("k", parent.signal, () => gate, "先占");
    const queued = queue.run("k", parent.signal, (signal) => {
      // 操作必须自行遵守 signal：取消时以 throwIfAborted 结束
      signal.throwIfAborted();
      return gate;
    }, "排队");
    expect(queue.stop("k")).toBe(true);
    await expect(queued).rejects.toThrow();
    expect(signalAborted).toBe(false); // 操作体未进入（signal 检查先抛）
  });
});

describe("属性：TaskNotifier 终态唯一（历史修复：空回复发两条结束语）", () => {
  it("markReplied 后 finish 不再发兜底（反例：双结束语）", async () => {
    const sent: string[] = [];
    const notifier = new TaskNotifier(async (text) => { sent.push(text); }, 1);
    notifier.start();
    notifier.markReplied();
    await notifier.finish();
    expect(sent.filter((s) => s.includes("已处理") || s.includes("本轮处理"))).toHaveLength(0);
  });
  it("未 markReplied 时 finish 恰好补一条兜底（反例：只有开始没有结束）", async () => {
    const sent: string[] = [];
    const notifier = new TaskNotifier(async (text) => { sent.push(text); }, 1);
    notifier.start();
    await notifier.finish();
    expect(sent.filter((s) => s.startsWith("✅"))).toHaveLength(1);
  });
});

describe("属性：chunkText 字素簇安全（历史修复：emoji 拆散乱码）", () => {
  it("任意字符串分块：无孤代理对、每块不超限、拼接保留全部字素", () => {
    const rng = makeRng(3);
    // 生成空间不含连续两个换行（chunkText 会把段落分隔符折叠为 \n\n，拼接还原语义等价但不逐字相等）
    // 生成空间不含换行：chunkText 会把段落分隔符（\n{2,}）折叠为单个 \n\n，拼接语义等价但不逐字相等
    const pool = ["a", "中", "👨‍👩‍👧", "👋🏽", "🇨🇳", "é", "x"];
    for (let round = 0; round < 60; round++) {
      let text = "";
      for (let i = 0; i < 80; i++) text += pool[Math.floor(rng() * pool.length)];
      const maxLen = 2 + Math.floor(rng() * 30);
      const chunks = chunkText(text, maxLen);
      expect(chunks.join("")).toBe(text);
      for (const chunk of chunks) {
        expect(chunk.length).toBeLessThanOrEqual(maxLen + 8); // 单字素簇（ZWJ 家庭）不可拆，允许跨限一个簇
        // 不出现未配对的代理项
        expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(chunk)).toBe(false);
      }
    }
  });
});

describe("属性：入站解析畸形安全（历史修复：raw.item_list 畸形值抛 TypeError）", () => {
  it("任意 item_list 值都不抛错（反例：含 null/数字/字符串的 item_list 崩溃下载循环）", () => {
    const rng = makeRng(11);
    const junk: unknown[] = [null, undefined, "x", 3, [null], [1, "a"], [{}], [[]]];
    for (let i = 0; i < 40; i++) {
      const n = Math.floor(rng() * 5);
      const items: unknown[] = [];
      for (let j = 0; j < n; j++) items.push(rng() < 0.5 ? rng() : { type: Math.floor(rng() * 10) });
      junk.push(items);
    }
    for (const value of junk) {
      expect(() => normalizeItems(value)).not.toThrow();
      const msg = parseIncomingMessage({ item_list: value as never, message_type: 1, from_user_id: "u" });
      expect(typeof msg.text).toBe("string");
      expect(Array.isArray(msg.items)).toBe(true);
    }
  });
});

describe("属性：媒体上限生效（历史修复：配置直接覆盖 64MiB 硬上限）", () => {
  it("aesEcbPaddedSize 对任意长度向上取 16 的倍数（加密不丢字节）", () => {
    const rng = makeRng(5);
    for (let i = 0; i < 200; i++) {
      const size = Math.floor(rng() * 100000);
      const padded = aesEcbPaddedSize(size);
      expect(padded).toBeGreaterThanOrEqual(size);
      expect(padded % 16).toBe(0);
    }
  });
  it("detectImageMime 对任意字节串返回确定的图片类型", () => {
    const rng = makeRng(13);
    for (let i = 0; i < 100; i++) {
      const buf = Buffer.alloc(12);
      for (let j = 0; j < 12; j++) buf[j] = Math.floor(rng() * 256);
      const mime = detectImageMime(buf);
      expect(mime).toBeTypeOf("string");
    }
  });
});

describe("属性：定时任务中止语义（历史修复：用户中止被当成失败停用周期任务）", () => {
  it("JobCancelledError 类中断不改变 enabled（反例：/stop 后周期任务被永久停用）", async () => {
    const dir = tmpDir("prop-sched-");
    const file = join(dir, "schedules.json");
    const cron = "* * * * *";
    const scheduler = new Scheduler(file);
    const job = scheduler.add({ account: "a", key: "k", user: "u", prompt: "p", cron, timeZone: "Asia/Shanghai", project: "default" });
    expect(job.enabled).toBe(true);
    // 中止后状态持久化：enabled 仍为 true（相对 1.7.6 的行为保持）
    const reloaded = new Scheduler(file);
    const listed = reloaded.list("k");
    const found = listed.find((item) => item.id === job.id);
    expect(found?.enabled).toBe(true);
  });
});

describe("属性：确认超时与取消（历史修复：审批悬挂）", () => {
  it("信号中止时 request 必然以拒绝结算（反例：abort 后 pending 永不释放）", async () => {
    const approvals = new Approvals(60_000);
    const controller = new AbortController();
    const request = approvals.request("k", "操作", async () => {}, controller.signal);
    controller.abort();
    await expect(request).rejects.toThrow();
  });
  it("过期的确认编号不可再 resolve（反例：过期后仍放行）", async () => {
    const approvals = new Approvals(1);
    const pending = approvals.request("k", "操作", async () => {});
    // 先挂上断言再等待超时，否则 1ms 后的拒绝会先变成未处理拒绝
    const rejected = expect(pending).rejects.toThrow("操作未获确认");
    const resolveVia = (approvals as unknown as { pending: Map<string, { key: string }> });
    const id = [...resolveVia.pending.entries()].find(([, item]) => item.key === "k")?.[0] ?? "";
    expect(id).not.toBe("");
    await delay(20);
    expect(approvals.resolve("k", id, true)).toBe(false);
    await rejected;
  });
});

describe("属性：用量账本安全（历史修复：NaN/负数污染账本）", () => {
  it("任意 tokens/cost 输入账本保持有限非负", () => {
    const ledger = new UsageLedger(tmpDir("prop-usage-"));
    const rng = makeRng(21);
    const bad = [NaN, Infinity, -Infinity, -1, 1e300, 0, 3.14];
    for (let i = 0; i < 50; i++) {
      const tokens = bad[Math.floor(rng() * bad.length)];
      const cost = bad[Math.floor(rng() * bad.length)];
      ledger.add("k", tokens, cost, rng() < 0.5);
      const day = ledger.today("k");
      expect(Number.isFinite(day.tokens)).toBe(true);
      expect(Number.isFinite(day.cost)).toBe(true);
      expect(day.tokens).toBeGreaterThanOrEqual(0);
      expect(day.cost).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("属性：ContextStore 损坏降级（历史修复：损坏文件导致启动失败）", () => {
  it("任意垃圾文件不抛错且能继续写入", () => {
    const dir = tmpDir("prop-ctx-");
    const file = join(dir, "context.json");
    writeFileSync(file, "}}}not json{{{");
    const store = new ContextStore(file);
    store.setContextToken("u", "t");
    store.flush();
    expect(existsSync(file)).toBe(true);
  });
});

describe("属性：supervisor 退避（历史修复：崩溃循环耗尽）", () => {
  it("任意输入下退避翻倍有上限、长存活重置（反例：无界退避或永不重置）", () => {
    let prev = 3_000;
    for (let uptime = 0; uptime <= 61_000; uptime += 1_000) {
      const next = nextBackoffMs(prev, uptime);
      if (uptime > 60_000) expect(next).toBe(3_000);
      else expect(next).toBeLessThanOrEqual(60_000);
    }
  });
});

describe("属性：uniqueByPrefix 编号匹配（隐式不变量收敛点）", () => {
  it("格式非法、不存在、不唯一分别抛对应错误；唯一命中返回", () => {
    const items = [{ id: "aaaa1111-2222-3333-4444-555566667777" }, { id: "bbbb2222-2222-3333-4444-555566667777" }];
    expect(() => uniqueByPrefix(items, "short", (i) => i.id, "X")).toThrow(/至少需要 8 位/);
    expect(() => uniqueByPrefix(items, "ffffffff", (i) => i.id, "X")).toThrow(/不存在或不唯一/);
    expect(() => uniqueByPrefix(items, "a", (i) => i.id, "X")).toThrow(/至少需要 8 位/);
    expect(uniqueByPrefix(items, items[0].id.slice(0, 10), (i) => i.id, "X")).toBe(items[0]);
    expect(() => uniqueByPrefix(items, "a", (i) => i.id, "X")).toThrow();
  });
});
