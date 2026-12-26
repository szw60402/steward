import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";
import { resolveTimeoutMins, runAgent } from "./executor.mjs";
import { DATA_DIR, getAgent, getWorkspace, RUNS_DIR } from "./registry.mjs";
import { getTicket, updateTicket } from "./tickets.mjs";

const LOCKS_DIR = join(DATA_DIR, "locks");
const HEARTBEAT_MS = 30_000;
const LOCK_POLL_MS = 5_000;
const MAX_ARTIFACTS = 20;
const ARTIFACT_SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  ".venv",
  "venv",
  "__pycache__",
  "dist",
  "build",
  "coverage",
  ".claude",
  ".steward",
  ".idea",
  ".vscode",
]);

export function detectFailureKind(text) {
  const value = String(text || "");
  if (/Exceeded limit on max bytes to request body/i.test(value)) return "context_overflow";
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// 同一个工作区同时只允许一个写文件的 worker，避免互相踩文件；显式 --parallel 可跳过
function acquireWorkspaceLock(workspaceId, ticketId, { parallel = false } = {}) {
  if (parallel) return () => {};
  mkdirSync(LOCKS_DIR, { recursive: true });
  const lockPath = join(LOCKS_DIR, `${workspaceId}.lock`);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(lockPath, "wx");
      writeFileSync(fd, JSON.stringify({ ticket_id: ticketId, pid: process.pid, started_at: new Date().toISOString() }));
      closeSync(fd);
      return () => {
        try {
          const cur = JSON.parse(readFileSync(lockPath, "utf8"));
          if (cur.ticket_id === ticketId) unlinkSync(lockPath);
        } catch {
          // 锁已经不在了
        }
      };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let holder = null;
      try { holder = JSON.parse(readFileSync(lockPath, "utf8")); } catch { /* 坏锁当作无主 */ }
      if (!holder || (holder.pid && !pidAlive(holder.pid))) {
        try { unlinkSync(lockPath); } catch { /* ignore */ }
        continue;
      }
      const busy = new Error(
        `工作区 ${workspaceId} 正被工单 ${holder.ticket_id || "?"} 占用；等它结束、换工作区，或加 --parallel 强行并行`
      );
      busy.code = "WORKSPACE_LOCKED";
      busy.holder = holder;
      throw busy;
    }
  }
  throw new Error(`拿不到工作区锁：${workspaceId}`);
}

// 扫描工作区里本工单开始后新增/修改的文件，失败工单也能告诉用户已经产出了什么
function collectArtifacts(workspacePath, sinceMs) {
  const found = [];
  let visited = 0;
  const MAX_VISITED = 5000;
  const MAX_DEPTH = 6;

  function walk(dir, depth) {
    if (depth > MAX_DEPTH || visited > MAX_VISITED) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (visited++ > MAX_VISITED) return;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (ARTIFACT_SKIP_DIRS.has(entry.name)) continue;
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        let stat;
        try {
          stat = statSync(full);
        } catch {
          continue;
        }
        if (stat.mtimeMs >= sinceMs) {
          found.push({ path: relative(workspacePath, full).replace(/\\/g, "/"), mtimeMs: stat.mtimeMs });
        }
      }
    }
  }

  try {
    if (existsSync(workspacePath)) walk(workspacePath, 0);
  } catch {
    // 扫描失败不影响工单落账
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, MAX_ARTIFACTS).map((item) => item.path);
}

export function buildSessionArgs(session) {
  if (!session || !session.claude_session_id) return [];
  const args = ["--resume", session.claude_session_id];
  if (session.mode === "fork") args.push("--fork-session");
  return args;
}

export async function executeTicket(id, options = {}) {
  const attemptId = options.attemptId || null;
  const ticket = getTicket(id);
  if (!ticket) throw new Error(`工单不存在：${id}`);
  if (ticket.status === "running") throw new Error(`工单 ${id} 正在执行`);
  if (ticket.status === "cancelled") return ticket;
  // 带 attempt 的后台 worker：只有本次派发的 queued 工单才允许执行，过期 attempt 直接放弃
  if (attemptId && (ticket.status !== "queued" || ticket.run?.attempt_id !== attemptId)) return ticket;

  const workspace = getWorkspace(ticket.workspace);
  if (!workspace) {
    throw new Error(`工单 ${id} 的 workspace 不存在：${ticket.workspace}`);
  }
  const agent = getAgent(ticket.agent);
  if (!agent || agent.enabled === false) {
    throw new Error(`工单 ${id} 的 Agent 不存在或未启用：${ticket.agent}`);
  }

  // 工作区锁被占用时：后台 runner 传 waitForLock，保持 queued 每 5s 轮询，直到超时或取消
  let releaseLock = null;
  const waitStarted = Date.now();
  const maxWaitMs = resolveTimeoutMins(agent, options.timeoutMins) * 60 * 1000;
  const pollMs = Number(options.lockPollMs) || LOCK_POLL_MS;
  while (!releaseLock) {
    const fresh = getTicket(id);
    if (!fresh) throw new Error(`工单不存在：${id}`);
    if (fresh.status === "cancelled") return fresh;
    // 等锁期间工单可能已被别的 worker 跑完，或已被重新派发（attempt 变化）
    if (attemptId && (fresh.status !== "queued" || fresh.run?.attempt_id !== attemptId)) return fresh;
    try {
      releaseLock = acquireWorkspaceLock(workspace.id, id, { parallel: Boolean(options.parallel) });
    } catch (error) {
      if (!options.waitForLock || error.code !== "WORKSPACE_LOCKED") throw error;
      if (Date.now() - waitStarted > maxWaitMs) {
        throw new Error(`等待工作区锁超时（${Math.round(maxWaitMs / 60000)} 分钟）：${error.message}`);
      }
      try {
        updateTicket(id, { run: { heartbeat_at: new Date().toISOString() } });
      } catch {
        // 心跳写失败不打断等待
      }
      await sleep(pollMs);
    }
  }

  // 拿到锁后重新读账本复核：已被取消、已被别的 run 跑完/接走，就放弃不重复执行
  const locked = getTicket(id);
  if (!locked) {
    releaseLock();
    throw new Error(`工单不存在：${id}`);
  }
  const staleAttempt = attemptId && (locked.status !== "queued" || locked.run?.attempt_id !== attemptId);
  if (locked.status === "cancelled" || (staleAttempt || (!attemptId && locked.status === "running"))) {
    releaseLock();
    return locked;
  }

  const startedAt = new Date().toISOString();
  updateTicket(id, {
    status: "running",
    run: {
      started_at: startedAt,
      heartbeat_at: startedAt,
      timeout_mins: resolveTimeoutMins(agent, options.timeoutMins),
    },
  });
  const heartbeat = setInterval(() => {
    try {
      updateTicket(id, { run: { heartbeat_at: new Date().toISOString() } });
    } catch {
      // 心跳写失败不影响执行
    }
  }, HEARTBEAT_MS);
  if (typeof heartbeat.unref === "function") heartbeat.unref();

  try {
    const result = await runAgent({
      agent,
      workspace,
      brief: ticket.brief,
      ticketId: id,
      timeoutMins: options.timeoutMins,
      extraArgs: buildSessionArgs(ticket.session),
    });

    const artifacts = collectArtifacts(workspace.path, new Date(startedAt).getTime() - 500);
    const latest = getTicket(id);
    const cancelled = latest?.status === "cancelled";
    const ok = !cancelled && result.exitCode === 0 && !result.timedOut && !result.isError;
    const failureKind = ok || cancelled
      ? null
      : detectFailureKind([result.error, result.resultText, result.outputTail].join("\n"));
    const patch = {
      session: result.sessionId ? { claude_session_id: result.sessionId } : undefined,
      run: {
        started_at: result.startedAt,
        ended_at: cancelled ? latest?.run?.ended_at || result.endedAt : result.endedAt,
        heartbeat_at: new Date().toISOString(),
        exit_code: result.exitCode,
        timed_out: result.timedOut,
        timeout_mins: result.timeoutMins,
        log_path: result.logPath,
        error: result.error,
        output_tail: result.outputTail,
        result_text: result.resultText,
        cost_usd: result.costUsd,
        artifacts,
        failure_kind: failureKind,
      },
    };
    // 工单已被取消时不要把 cancelled 覆盖成 completed/failed
    if (!cancelled) patch.status = ok ? "completed" : "failed";
    return updateTicket(id, patch);
  } finally {
    clearInterval(heartbeat);
    releaseLock();
  }
}

export { RUNS_DIR };
