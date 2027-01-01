#!/usr/bin/env node
// 微信内更新助手：桥接进程会被更新流程停止，因此由不在 daemon 进程树里的独立进程完成
// 「停后台 → npm 安装最新版 → 重启」；实际动作复用 CLI `update`，不在这里重复实现。
//
// 用法（由 src/update.ts 的 spawnUpdateWorker 启动）：
//   node update-helper.mjs --detach --delay <ms> --log <file>   拉起 --run 副本后立即退出
//   node update-helper.mjs --run --delay <ms> --log <file> [--bin <入口>] [--command update]
// 两层进程的原因：Windows 上 daemon stop 用 taskkill /t 结束 supervisor 进程树，
// 若 --run 是桥接进程的直接子进程会被一并杀掉；--detach 中间进程先退出后，--run 不再属于该树。
import { spawn } from "node:child_process";
import { appendFileSync, closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback;
};
const delayMs = Math.max(0, Number(option("delay", "3000")) || 0);
const logFile = option("log", "");
const pkgRoot = join(dirname(scriptPath), "..");
const bin = resolve(option("bin", join(pkgRoot, "bin", "pi-weixin-bridge.js")));
const command = option("command", "update");

const log = (text) => {
  if (!logFile) return;
  try {
    appendFileSync(logFile, `[${new Date().toISOString()}] [update-helper] ${text}\n`);
  } catch {
    // 日志失败不影响更新本身
  }
};

if (args.includes("--detach")) {
  const child = spawn(
    process.execPath,
    [scriptPath, "--run", "--delay", String(delayMs), "--log", logFile, "--bin", bin, "--command", command],
    { detached: true, stdio: "ignore", windowsHide: true, cwd: process.cwd() },
  );
  child.unref();
  process.exit(0);
}

if (args.includes("--run")) {
  if (logFile) {
    try {
      mkdirSync(dirname(logFile), { recursive: true });
    } catch {
      // 目录已存在或无权限：写日志时再降级
    }
  }
  await new Promise((resolveDelay) => setTimeout(resolveDelay, delayMs));
  log(`开始更新（node ${bin} ${command}）`);
  const code = await new Promise((resolveExit) => {
    let out = "ignore";
    let fd;
    if (logFile) {
      try {
        fd = openSync(logFile, "a");
        out = fd;
      } catch {
        out = "ignore";
      }
    }
    const child = spawn(process.execPath, [bin, command], {
      stdio: ["ignore", out, out],
      windowsHide: true,
      cwd: process.cwd(),
      env: { ...process.env, PI_WEIXIN_UPDATE_WORKER: "1" },
    });
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // 子进程已继承句柄，父进程关闭失败可忽略
      }
    }
    child.on("error", (error) => {
      log(`无法启动更新命令：${error.message}`);
      resolveExit(1);
    });
    child.on("close", (exitCode) => resolveExit(exitCode ?? 1));
  });
  log(code === 0 ? "更新完成。" : `更新失败（退出码 ${code}），后台保持停止；请在终端运行 pi-weixin-bridge update 重试。`);
  process.exit(code);
}

console.error("用法: node update-helper.mjs --detach|--run [--delay <ms>] [--log <file>] [--bin <入口>] [--command update]");
process.exit(2);
