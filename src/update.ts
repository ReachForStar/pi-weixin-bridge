// 在线更新：版本比较、npm 最新版本查询、全局安装校验与后台更新助手启动。
// CLI `update`、`update --check` 与微信 `/update` 共用这一处实现；最新版本经 npm 查询以沿用用户的 registry 与代理配置。
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRIDGE_VERSION, STATE_DIR } from "./config.js";
import { logger } from "./logger/index.js";
import { npmCommand } from "./npm-command.js";

/** 包根目录（src 的上一级；dist 下同样指向包根） */
const PKG_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const UPDATE_PACKAGE = "pi-weixin-bridge";
export const UPDATE_HELPER_PATH = join(PKG_ROOT, "scripts", "update-helper.mjs");
export const UPDATE_LOG_FILE = join(STATE_DIR, "daemon", "update.log");

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function parseVersion(version: string): { core: [number, number, number]; pre: string[] } {
  const match = SEMVER.exec(version.trim());
  if (!match) throw new Error(`无法识别的版本号：${version}`);
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split(".") : [],
  };
}

/** 语义化版本比较（x.y.z，可带 -预发布）：left 大于 right 返回 1，相等 0，小于 -1 */
export function compareVersions(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i] ? 1 : -1;
  }
  if (!a.pre.length && !b.pre.length) return 0;
  if (!a.pre.length) return 1; // 正式版高于同号预发布
  if (!b.pre.length) return -1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i];
    const y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x);
    const yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) return Number(x) > Number(y) ? 1 : -1;
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1; // 数字标识符低于字母标识符
    return x > y ? 1 : -1;
  }
  return 0;
}

/** 解析 `npm view <包> version --json` 输出：JSON 字符串 `"1.2.3"` 或纯文本 `1.2.3` 都接受，其余内容拒绝 */
export function parseLatestVersion(output: string): string {
  const trimmed = output.trim();
  let value = trimmed;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === "string") value = parsed.trim();
  } catch {
    // 非 JSON 按纯文本处理
  }
  const match = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(value);
  if (!match) throw new Error(`npm 返回了无法识别的版本号：${trimmed.slice(0, 80)}`);
  return match[1];
}

/** 经 npm CLI 查询已发布的最新版本；使用 npm 自身配置，兼容 registry、代理与鉴权 */
export function queryLatestVersion(timeoutMs = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    const child = spawn(process.execPath, [npmCommand(), "view", UPDATE_PACKAGE, "version", "--json"], {
      windowsHide: true,
      timeout: timeoutMs,
    });
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
    child.on("error", (error) => reject(new Error(`无法查询 npm 最新版本：${error.message}`, { cause: error })));
    child.on("close", (code, signal) => {
      if (code !== 0) {
        const detail = stderr.trim().split(/\r?\n/).pop() || `npm view 退出码 ${code ?? signal ?? "未知"}`;
        reject(new Error(`无法查询 npm 最新版本：${detail.slice(0, 200)}`));
        return;
      }
      try {
        resolve(parseLatestVersion(stdout));
      } catch (error) {
        reject(error);
      }
    });
  });
}

export interface UpdateStatus {
  current: string;
  latest: string;
  updateAvailable: boolean;
}

/** 比较当前版本与 npm 最新版本；latest 查询可注入以便测试不访问网络 */
export async function checkForUpdate(
  current: string = BRIDGE_VERSION,
  latest: () => Promise<string> = queryLatestVersion,
): Promise<UpdateStatus> {
  const latestVersion = parseLatestVersion(await latest());
  parseVersion(current);
  return { current, latest: latestVersion, updateAvailable: compareVersions(latestVersion, current) > 0 };
}

/** npm 全局安装目录；npm 不可用时抛错（错误文案供 CLI 原样展示） */
export function npmGlobalRoot(): string {
  const result = spawnSync(process.execPath, [npmCommand(), "root", "-g"], { encoding: "utf8", timeout: 30_000, windowsHide: true });
  if (result.error || result.status !== 0) throw new Error("无法获取 npm 全局安装目录，请检查 npm 是否可用");
  const root = result.stdout.trim();
  if (!root) throw new Error("无法获取 npm 全局安装目录，请检查 npm 是否可用");
  return root;
}

/** 包目录是否位于给定的 npm 全局安装目录下（路径统一斜杠与大小写后比较） */
export function isInstalledUnder(packageRoot: string, globalRoot: string): boolean {
  const norm = (path: string) => path.replace(/\\/g, "/").replace(/\/$/, "").toLowerCase();
  return norm(packageRoot).startsWith(`${norm(globalRoot)}/`);
}

/** 能否使用在线更新：返回阻止原因，undefined 表示当前是 npm 全局安装 */
export function globalInstallProblem(packageRoot: string = PKG_ROOT): string | undefined {
  let root: string;
  try {
    root = npmGlobalRoot();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  if (!isInstalledUnder(packageRoot, root)) return "请先运行 npm install -g pi-weixin-bridge，再使用全局命令 pwb update";
  return undefined;
}

export function isGlobalInstall(packageRoot: string = PKG_ROOT): boolean {
  return globalInstallProblem(packageRoot) === undefined;
}

/**
 * 微信内更新：拉起更新助手后立即返回。
 * 助手经 `--detach` 中间进程再派生 `--run` 子进程，使真正的更新进程不在 daemon 的进程树里；
 * Windows 上 stopDaemon 用 taskkill /t 结束 supervisor 树时不会连带结束它。
 */
export function spawnUpdateWorker(options: { delayMs?: number; logFile?: string; helperPath?: string; stateDir?: string } = {}): void {
  const delayMs = options.delayMs ?? 3_000;
  const args = [
    options.helperPath ?? UPDATE_HELPER_PATH,
    "--detach",
    "--delay",
    String(delayMs),
    "--log",
    options.logFile ?? UPDATE_LOG_FILE,
  ];
  const child = spawn(process.execPath, args, {
    cwd: options.stateDir ?? STATE_DIR,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.on("error", (error) => logger.warn(`[update] 无法启动更新助手：${error.message}`));
  child.unref();
}
