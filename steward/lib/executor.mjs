import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";
import { RUNS_DIR } from "./registry.mjs";

const MAX_TAIL = 20000;

function killTree(pid) {
  if (!pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(pid), "/T", "/F"], {
      windowsHide: true,
      stdio: "ignore",
    });
    return;
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // 进程可能已经退出
    }
  }
}

function parseJsonResult(stdout) {
  // claude -p --output-format json 最后一行是一个 JSON 对象
  const lines = String(stdout || "").trim().split(/\r?\n/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    try {
      const parsed = JSON.parse(lines[i]);
      if (parsed && typeof parsed === "object" && ("session_id" in parsed || "result" in parsed)) {
        return parsed;
      }
    } catch {
      // 不是 JSON 行，继续往前找
    }
  }
  return null;
}

export function resolveTimeoutMins(agent, override) {
  const value = Number(override || agent.timeout_mins || 20);
  if (!Number.isFinite(value) || value <= 0) return 20;
  return Math.min(Math.max(value, 1), 180);
}

export function runAgent({ agent, workspace, brief, ticketId, timeoutMins, extraArgs = [] }) {
  return new Promise((resolve) => {
    const debug = process.env.STEWARD_DEBUG === "1";
    const dbg = (...args) => {
      if (debug) console.error("[steward:exec]", ...args);
    };

    mkdirSync(RUNS_DIR, { recursive: true });
    const logPath = join(RUNS_DIR, `${ticketId}.log`);
    const log = createWriteStream(logPath, { flags: "w" });
    const startedAt = new Date().toISOString();

    let tail = "";
    let stdoutAll = "";
    let timedOut = false;
    let settled = false;

    const env = { ...process.env };
    // 避免嵌套 Claude Code 会话被环境变量干扰
    delete env.CLAUDECODE;
    delete env.CLAUDE_CODE_ENTRYPOINT;
    env.STEWARD_TICKET = ticketId;

    const args = [...(agent.args || []), ...extraArgs];
    if (Number.isFinite(Number(agent.max_budget_usd)) && Number(agent.max_budget_usd) > 0) {
      args.push("--max-budget-usd", String(Number(agent.max_budget_usd)));
    }
    dbg("spawn", agent.command, args.join(" "), "cwd=", workspace.path);
    const child = spawn(agent.command, args, {
      cwd: workspace.path,
      env,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });

    function append(chunk, isStdout) {
      const text = chunk.toString();
      dbg("chunk", JSON.stringify(text.slice(0, 120)));
      log.write(text);
      tail = (tail + text).slice(-MAX_TAIL);
      if (isStdout) stdoutAll = (stdoutAll + text).slice(-400_000);
    }

    child.stdout.on("data", (chunk) => append(chunk, true));
    child.stderr.on("data", (chunk) => append(chunk, false));

    const minutes = resolveTimeoutMins(agent, timeoutMins);
    const timer = setTimeout(() => {
      timedOut = true;
      append(`\n[steward] 超时（${minutes} 分钟），正在终止进程树 ${child.pid}\n`, false);
      killTree(child.pid);
    }, minutes * 60 * 1000);

    function finish(exitCode, error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      dbg("finish", exitCode, "tail_len=", tail.length);
      log.end();
      const parsed = parseJsonResult(stdoutAll);
      const resultText = parsed && typeof parsed.result === "string" ? parsed.result : tail;
      resolve({
        exitCode,
        timedOut,
        error: error || null,
        logPath,
        outputTail: tail,
        resultText,
        sessionId: parsed?.session_id || null,
        costUsd: typeof parsed?.total_cost_usd === "number" ? parsed.total_cost_usd : null,
        isError: Boolean(parsed?.is_error),
        startedAt,
        endedAt: new Date().toISOString(),
        timeoutMins: minutes,
      });
    }

    child.on("error", (error) => {
      append(`\n[steward] 启动失败：${error.message}\n`, false);
      finish(-1, error.message);
    });

    child.on("close", (code) => finish(code ?? -1, null));

    // prompt 走 stdin，避免 Windows 命令行长度和引号问题
    child.stdin.on("error", (error) => {
      // 命令不读 stdin 时会 EPIPE，忽略即可
      dbg("stdin error", error.message);
    });
    dbg("write brief len=", String(brief || "").length);
    const written = child.stdin.write(brief);
    dbg("stdin write returned", written);
    child.stdin.end();
    dbg("stdin ended");
  });
}