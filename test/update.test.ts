import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const HELPER = resolve("scripts/update-helper.mjs");
const ENV_KEYS = ["HOME", "USERPROFILE", "PI_WEIXIN_STATE_DIR", "PI_WEIXIN_WORKSPACE", "PI_WEIXIN_MODEL", "PI_CODING_AGENT_DIR", "PI_WEIXIN_SUPERVISED"];
const savedEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
let updateMod: typeof import("../src/update.js");
let Features: typeof import("../src/features/service.js").Features;
let saveSettings: typeof import("../src/config.js").saveSettings;

// 先在隔离的临时 HOME/状态目录下导入模块，再调用依赖配置路径的功能；配置与状态都不会触碰真实用户目录
beforeAll(async () => {
  mkdirSync("tmp", { recursive: true });
  const root = mkdtempSync(resolve("tmp", "update-check-"));
  process.env.HOME = root;
  process.env.USERPROFILE = root;
  process.env.PI_CODING_AGENT_DIR = join(root, "agent");
  process.env.PI_WEIXIN_STATE_DIR = join(root, "state");
  process.env.PI_WEIXIN_WORKSPACE = join(root, "workspace");
  process.env.PI_WEIXIN_MODEL = "openai/gpt-test";
  mkdirSync(process.env.PI_CODING_AGENT_DIR, { recursive: true });
  updateMod = await import("../src/update.js");
  ({ Features } = await import("../src/features/service.js"));
  ({ saveSettings } = await import("../src/config.js"));
});
afterAll(() => {
  for (const [key, value] of savedEnv) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
});

async function waitFor(predicate: () => boolean, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(100);
  }
  throw new Error(`等待条件超时（${timeoutMs}ms）`);
}

describe("版本比较与最新版本解析", () => {
  it("按语义化版本比较主次补丁号与预发布号", () => {
    const { compareVersions } = updateMod;
    expect(compareVersions("1.8.0", "1.7.7")).toBe(1);
    expect(compareVersions("1.7.7", "1.7.7")).toBe(0);
    expect(compareVersions("1.6.9", "1.7.0")).toBe(-1);
    expect(compareVersions("1.10.0", "1.9.9")).toBe(1);
    expect(compareVersions("2.0.0", "1.99.99")).toBe(1);
    expect(compareVersions("1.8.0-beta.1", "1.8.0")).toBe(-1);
    expect(compareVersions("1.8.0", "1.8.0-rc.1")).toBe(1);
    expect(compareVersions("1.8.0-beta.2", "1.8.0-beta.10")).toBe(-1);
    expect(compareVersions("1.8.0-beta", "1.8.0-beta.1")).toBe(-1);
    expect(() => compareVersions("not-a-version", "1.0.0")).toThrow("无法识别的版本号");
    expect(() => compareVersions("1.0.0", "1.0")).toThrow("无法识别的版本号");
  });

  it("解析 npm view 输出：JSON 字符串与纯文本接受，警告或非法内容拒绝", () => {
    const { parseLatestVersion } = updateMod;
    expect(parseLatestVersion('"1.8.0"\n')).toBe("1.8.0");
    expect(parseLatestVersion("1.8.0\n")).toBe("1.8.0");
    expect(parseLatestVersion("v1.8.0")).toBe("1.8.0");
    expect(parseLatestVersion("1.8.0-beta.1")).toBe("1.8.0-beta.1");
    expect(() => parseLatestVersion("npm warn config something\n")).toThrow("无法识别的版本号");
    expect(() => parseLatestVersion('{"version":"1.8.0"}')).toThrow("无法识别的版本号");
    expect(() => parseLatestVersion("")).toThrow("无法识别的版本号");
  });

  it("checkForUpdate 只在最新版本更高时可更新，查询失败向上抛出", async () => {
    const { checkForUpdate } = updateMod;
    expect(await checkForUpdate("1.7.7", async () => "1.8.0")).toEqual({ current: "1.7.7", latest: "1.8.0", updateAvailable: true });
    expect(await checkForUpdate("1.7.7", async () => "1.7.7")).toEqual({ current: "1.7.7", latest: "1.7.7", updateAvailable: false });
    expect(await checkForUpdate("1.7.7", async () => "1.7.6")).toEqual({ current: "1.7.7", latest: "1.7.6", updateAvailable: false });
    expect(await checkForUpdate("1.7.7", async () => '"1.10.0"')).toMatchObject({ latest: "1.10.0", updateAvailable: true });
    await expect(checkForUpdate("1.7.7", async () => Promise.reject(new Error("无法查询 npm 最新版本：网络不可用")))).rejects.toThrow("网络不可用");
    await expect(checkForUpdate("1.7.7", async () => "garbage")).rejects.toThrow("无法识别的版本号");
  });

  it("isInstalledUnder 按平台分隔符与大小写比较全局安装目录", () => {
    const { isInstalledUnder } = updateMod;
    expect(isInstalledUnder("/usr/lib/node_modules/pi-weixin-bridge", "/usr/lib/node_modules")).toBe(true);
    expect(isInstalledUnder("/usr/lib/node_modules/pi-weixin-bridge", "/usr/lib/node_modules/")).toBe(true);
    expect(isInstalledUnder("C:\\Users\\Me\\AppData\\Roaming\\npm\\node_modules\\pi-weixin-bridge", "c:/users/me/appdata/roaming/npm/node_modules")).toBe(true);
    expect(isInstalledUnder("/data/work/pi-weixin-bridge", "/usr/lib/node_modules")).toBe(false);
    // 仅前缀相同但不是子目录
    expect(isInstalledUnder("/usr/lib/node_modules-backup/x", "/usr/lib/node_modules")).toBe(false);
  });
});

describe("更新助手真实子进程", () => {
  let root: string;
  let fakeBin: string;
  let marker: string;
  beforeAll(() => {
    root = mkdtempSync(resolve("tmp", "update-helper-"));
    fakeBin = join(root, "fake-bridge.mjs");
    marker = join(root, "fake-ran.json");
    writeFileSync(fakeBin, [
      'import { writeFileSync } from "node:fs";',
      'writeFileSync(process.env.FAKE_MARKER, JSON.stringify({ args: process.argv.slice(2), worker: process.env.PI_WEIXIN_UPDATE_WORKER }));',
      "process.exit(Number(process.env.FAKE_EXIT || '0'));",
    ].join("\n"), "utf8");
  });

  it("--run 延迟后调用入口并记录成功日志", () => {
    const log = join(root, "run-ok.log");
    const result = spawnSync(process.execPath, [HELPER, "--run", "--delay", "0", "--log", log, "--bin", fakeBin], { encoding: "utf8", env: { ...process.env, FAKE_MARKER: marker, FAKE_EXIT: "0" }, timeout: 20_000 });
    expect(result.status).toBe(0);
    expect(existsSync(marker)).toBe(true);
    const ran = JSON.parse(readFileSync(marker, "utf8")) as { args: string[]; worker: string };
    expect(ran.args).toEqual(["update"]);
    expect(ran.worker).toBe("1");
    const text = readFileSync(log, "utf8");
    expect(text).toContain("开始更新");
    expect(text).toContain("更新完成");
  });

  it("--run 对非零退出码记录失败且不记为完成", () => {
    const log = join(root, "run-fail.log");
    const result = spawnSync(process.execPath, [HELPER, "--run", "--delay", "0", "--log", log, "--bin", fakeBin], { encoding: "utf8", env: { ...process.env, FAKE_MARKER: marker, FAKE_EXIT: "3" }, timeout: 20_000 });
    expect(result.status).toBe(3);
    const text = readFileSync(log, "utf8");
    expect(text).toContain("更新失败（退出码 3）");
    expect(text).not.toContain("更新完成");
  });

  it("--detach 中间进程立即退出，独立子进程继续完成更新", async () => {
    const log = join(root, "detach.log");
    const detachMarker = join(root, "detach-ran.json");
    const result = spawnSync(process.execPath, [HELPER, "--detach", "--delay", "200", "--log", log, "--bin", fakeBin], { encoding: "utf8", env: { ...process.env, FAKE_MARKER: detachMarker, FAKE_EXIT: "0" }, timeout: 20_000 });
    expect(result.status).toBe(0);
    await waitFor(() => existsSync(detachMarker));
    expect((JSON.parse(readFileSync(detachMarker, "utf8")) as { args: string[] }).args).toEqual(["update"]);
    await waitFor(() => readFileSync(log, "utf8").includes("更新完成"));
  });

  it("无动作参数时拒绝执行", () => {
    const result = spawnSync(process.execPath, [HELPER], { encoding: "utf8", timeout: 20_000 });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("用法");
  });

  it("spawnUpdateWorker 以 --detach 参数启动助手", async () => {
    const fakeHelper = join(root, "fake-helper.mjs");
    const argsFile = join(root, "worker-args.json");
    writeFileSync(fakeHelper, `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));`, "utf8");
    updateMod.spawnUpdateWorker({ delayMs: 1234, logFile: join(root, "worker.log"), helperPath: fakeHelper, stateDir: root });
    await waitFor(() => existsSync(argsFile));
    const args = JSON.parse(readFileSync(argsFile, "utf8")) as string[];
    expect(args.slice(0, 4)).toEqual(["--detach", "--delay", "1234", "--log"]);
    expect(args[4]).toBe(join(root, "worker.log"));
  });
});

describe("微信 /update 命令", () => {
  const ctx = (user = "owner") => ({ key: "k", user, signal: new AbortController().signal, send: async () => {}, sendFile: async () => {} });
  const status = (updateAvailable: boolean) => ({ current: "1.7.7", latest: updateAvailable ? "1.8.0" : "1.7.7", updateAvailable });
  function make(available: boolean, global = true) {
    let spawned = 0;
    const features = new Features({} as never, "acct", {
      checkForUpdate: async () => status(available),
      spawnUpdateWorker: () => { spawned++; },
      isGlobalInstall: () => global,
    });
    return { features, spawned: () => spawned };
  }

  it("管理员 check 只报告，不触发更新", async () => {
    process.env.PI_WEIXIN_SUPERVISED = "1";
    const { features, spawned } = make(true);
    const reply = await features.command("/update check", ctx());
    expect(reply?.reply).toContain("当前版本 v1.7.7");
    expect(reply?.reply).toContain("npm 最新 v1.8.0");
    expect(reply?.reply).toContain("有新版本");
    expect(reply?.afterSend).toBeUndefined();
    expect(spawned()).toBe(0);
  });

  it("已是最新版本回复无需更新且不触发", async () => {
    process.env.PI_WEIXIN_SUPERVISED = "1";
    const { features, spawned } = make(false);
    const reply = await features.command("/update", ctx());
    expect(reply?.reply).toContain("已是最新版本");
    expect(reply?.afterSend).toBeUndefined();
    expect(spawned()).toBe(0);
  });

  it("有新版本时回复说明，afterSend 才启动更新助手", async () => {
    process.env.PI_WEIXIN_SUPERVISED = "1";
    const { features, spawned } = make(true);
    const reply = await features.command("/update", ctx());
    expect(reply?.reply).toContain("发现新版本 v1.8.0");
    expect(reply?.reply).toContain("开始更新");
    expect(spawned()).toBe(0);
    reply?.afterSend?.();
    expect(spawned()).toBe(1);
  });

  it("前台运行或非全局安装时拒绝自动更新并给出终端命令", async () => {
    delete process.env.PI_WEIXIN_SUPERVISED;
    const foreground = make(true);
    const reply1 = await foreground.features.command("/update", ctx());
    expect(reply1?.reply).toContain("不是后台 daemon 运行");
    expect(reply1?.reply).toContain("pi-weixin-bridge update");
    expect(reply1?.afterSend).toBeUndefined();
    expect(foreground.spawned()).toBe(0);

    process.env.PI_WEIXIN_SUPERVISED = "1";
    const notGlobal = make(true, false);
    const reply2 = await notGlobal.features.command("/update", ctx());
    expect(reply2?.reply).toContain("不是 npm 全局安装");
    expect(reply2?.reply).toContain("npm install -g pi-weixin-bridge@latest");
    expect(reply2?.afterSend).toBeUndefined();
    expect(notGlobal.spawned()).toBe(0);
  });

  it("非管理员被拒绝，不查询也不触发", async () => {
    process.env.PI_WEIXIN_SUPERVISED = "1";
    saveSettings({ access: { admins: ["owner"], allowFrom: ["reader"] } });
    try {
      let checked = 0;
      const features = new Features({} as never, "acct", {
        checkForUpdate: async () => { checked++; return status(true); },
        spawnUpdateWorker: () => {},
        isGlobalInstall: () => true,
      });
      await expect(features.command("/update", ctx("reader"))).rejects.toThrow("此操作仅管理员可用");
      await expect(features.command("/update check", ctx("reader"))).rejects.toThrow("此操作仅管理员可用");
      expect(checked).toBe(0);
      const reply = await features.command("/update", ctx("owner"));
      expect(reply?.reply).toContain("开始更新");
      expect(checked).toBe(1);
    } finally {
      saveSettings({ access: undefined });
    }
  });
});

describe("CLI update --check", () => {
  it("真实命令输出当前版本与 npm 最新版本，不停止后台", () => {
    // 真实 npm 查询：有网络时校验输出格式；无网络时只要求明确报错而不是静默成功
    const result = spawnSync(process.execPath, [resolve("bin/pi-weixin-bridge.js"), "update", "--check"], { encoding: "utf8", timeout: 60_000 });
    const output = `${result.stdout}\n${result.stderr}`;
    expect(output).not.toContain("停止后台并从 npm 更新");
    if (result.status === 0) {
      expect(output).toMatch(/当前版本 v\d+\.\d+\.\d+，npm 最新 v\d+\.\d+\.\d+/);
    } else {
      expect(output).toContain("无法查询 npm 最新版本");
    }
  }, 70_000);
});
