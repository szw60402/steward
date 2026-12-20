import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { resolveTimeoutMins, runAgent } from "./executor.mjs";
import { DATA_DIR, getAgent, getWorkspace, RUNS_DIR } from "./registry.mjs";
import { getTicket, updateTicket } from "./tickets.mjs";

const LOCKS_DIR = join(DATA_DIR, "locks");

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
      throw new Error(
        `工作区 ${workspaceId} 正被工单 ${holder.ticket_id || "?"} 占用；等它结束、换工作区，或加 --parallel 强行并行`
      );
    }
  }
  throw new Error(`拿不到工作区锁：${workspaceId}`);
}

export function buildSessionArgs(session) {
  if (!session || !session.claude_session_id) return [];
  const args = ["--resume", session.claude_session_id];
  if (session.mode === "fork") args.push("--fork-session");
  return args;
}

export async function executeTicket(id, options = {}) {
  const ticket = getTicket(id);
  if (!ticket) throw new Error(`工单不存在：${id}`);
  if (ticket.status === "running") throw new Error(`工单 ${id} 正在执行`);

  const workspace = getWorkspace(ticket.workspace);
  if (!workspace) {
    throw new Error(`工单 ${id} 的 workspace 不存在：${ticket.workspace}`);
  }
  const agent = getAgent(ticket.agent);
  if (!agent || agent.enabled === false) {
    throw new Error(`工单 ${id} 的 Agent 不存在或未启用：${ticket.agent}`);
  }

  const releaseLock = acquireWorkspaceLock(workspace.id, id, { parallel: Boolean(options.parallel) });
  updateTicket(id, {
    status: "running",
    run: {
      started_at: new Date().toISOString(),
      timeout_mins: resolveTimeoutMins(agent, options.timeoutMins),
    },
  });

  try {
    const result = await runAgent({
      agent,
      workspace,
      brief: ticket.brief,
      ticketId: id,
      timeoutMins: options.timeoutMins,
      extraArgs: buildSessionArgs(ticket.session),
    });

    const ok = result.exitCode === 0 && !result.timedOut && !result.isError;
    return updateTicket(id, {
      status: ok ? "completed" : "failed",
      session: result.sessionId ? { claude_session_id: result.sessionId } : undefined,
      run: {
        started_at: result.startedAt,
        ended_at: result.endedAt,
        exit_code: result.exitCode,
        timed_out: result.timedOut,
        timeout_mins: result.timeoutMins,
        log_path: result.logPath,
        error: result.error,
        output_tail: result.outputTail,
        result_text: result.resultText,
        cost_usd: result.costUsd,
      },
    });
  } finally {
    releaseLock();
  }
}

export { RUNS_DIR };