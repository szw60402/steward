#!/usr/bin/env node
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBrief } from "./lib/brief.mjs";
import { executeTicket } from "./lib/run-ticket.mjs";
import {
  DATA_DIR,
  enabledAgents,
  getAgent,
  getWorkspace,
  loadAgents,
  loadWorkspaces,
  registryIssues,
  validateRunnable,
} from "./lib/registry.mjs";
import { routeTask } from "./lib/router.mjs";
import { clearInbox, readInbox } from "./lib/inbox.mjs";
import { listSessions, resolveSessionRef } from "./lib/sessions.mjs";
import {
  OPEN_STATUSES,
  createTicket,
  getTicket,
  listTickets,
  updateTicket,
  updateTicketIf,
} from "./lib/tickets.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const RUNNER_PATH = join(HERE, "lib", "worker-runner.mjs");
const VERSION = "0.2.0";
const STATUS_LABELS = {
  planned: "待批准",
  queued: "排队中",
  running: "执行中",
  completed: "已完成",
  failed: "失败",
  needs_input: "待补充",
  cancelled: "已取消",
};

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  const booleanFlags = new Set(["run", "detach", "fork", "parallel", "json", "all", "open", "help", "clear"]);

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      let key = token.slice(2);
      let value;
      const eq = key.indexOf("=");
      if (eq !== -1) {
        value = key.slice(eq + 1);
        key = key.slice(0, eq);
      }
      if (value === undefined) {
        if (booleanFlags.has(key)) {
          value = true;
        } else {
          const next = argv[i + 1];
          if (next !== undefined && !next.startsWith("-")) {
            value = next;
            i++;
          } else {
            value = true;
          }
        }
      }
      flags[key] = value;
    } else {
      positional.push(token);
    }
  }
  return { flags, positional };
}

function truncate(text, max) {
  const value = String(text || "");
  if (value.length <= max) return value;
  return `${value.slice(0, max)}\n…（已截断，共 ${value.length} 字）`;
}

function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}

function planTicket({ task, workspaceId, agentId, sessionRef, fork, parent }) {
  const routed = routeTask({ task, workspaceId, agentId });
  if (routed.needsInput) {
    return { needsInput: true, ...routed };
  }

  const routeInfo = {
    ...routed.route,
    reason: [routed.route.reason, routed.route.agentReason]
      .filter(Boolean)
      .join("；"),
  };

  let session = { mode: "new", claude_session_id: null, label: null };
  if (sessionRef) {
    const resolved = resolveSessionRef(sessionRef);
    if (!resolved) {
      throw new Error(`找不到会话：${sessionRef}（用 sessions 命令查看可用会话）`);
    }
    session = {
      mode: fork ? "fork" : "resume",
      claude_session_id: resolved.claude_session_id,
      label: resolved.label,
    };
    if (!routeInfo.reason.includes("用户指定")) {
      routeInfo.reason += `；复用会话 ${resolved.label}`;
    }
  }

  if (parent && !getTicket(parent)) {
    throw new Error(`父工单不存在：${parent}`);
  }

  // dispatch 前置校验：工作区路径和 Agent 命令必须存在，缺失时不建可执行工单
  validateRunnable(routed.workspace, routed.agent);

  const brief = buildBrief({
    request: task,
    workspace: routed.workspace,
    agent: routed.agent,
    route: routeInfo,
  });

  const ticket = createTicket({
    request: task,
    brief,
    workspace: routed.workspace.id,
    agent: routed.agent.id,
    route: routeInfo,
    capabilities: routed.capabilities,
    status: "planned",
    session,
    parent: parent || null,
  });

  return { needsInput: false, routed, ticket };
}

// 后台 worker：父进程立刻返回，工单落账后由 detached 的 worker-runner 执行并推送结果
function startDetached(id, options = {}) {
  const ticket = getTicket(id);
  if (!ticket) throw new Error(`工单不存在：${id}`);
  if (ticket.status === "queued" || ticket.status === "running" || ticket.status === "cancelled") {
    throw new Error(
      ticket.status === "cancelled" ? `工单 ${id} 已取消` : `工单 ${id} 正在排队或执行`
    );
  }
  const workspace = getWorkspace(ticket.workspace);
  if (!workspace) throw new Error(`工单 ${id} 的 workspace 不存在：${ticket.workspace}`);
  const agent = getAgent(ticket.agent);
  if (!agent) throw new Error(`工单 ${id} 的 Agent 不存在：${ticket.agent}`);
  validateRunnable(workspace, agent);
  // 条件状态迁移（CAS）：账本锁内复核状态，并发 run/dispatch 只有第一个能置 queued
  const attemptId = randomBytes(4).toString("hex");
  const queued = updateTicketIf(
    id,
    (current) => !["queued", "running", "cancelled"].includes(current.status),
    {
      status: "queued",
      run: { queued_at: new Date().toISOString(), timeout_mins: options.timeoutMins, attempt_id: attemptId },
    }
  );
  if (!queued) {
    const latest = getTicket(id);
    if (latest?.status === "cancelled") throw new Error(`工单 ${id} 已取消`);
    throw new Error(`工单 ${id} 正在排队或执行`);
  }
  const child = spawn(process.execPath, [RUNNER_PATH, id], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: {
      ...process.env,
      STEWARD_PARALLEL: options.parallel ? "1" : "",
      STEWARD_TIMEOUT_MINS: options.timeoutMins && options.timeoutMins !== true ? String(options.timeoutMins) : "",
      STEWARD_ATTEMPT: attemptId,
    },
  });
  updateTicket(id, { run: { pid: child.pid } });
  child.unref();
  return getTicket(id);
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

// 定向结束进程树：只杀核对过归属的 pid，不做无差别 taskkill
function killProcessTree(pid) {
  if (!pid) return false;
  if (process.platform === "win32") {
    const result = spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
      windowsHide: true,
      encoding: "utf8",
    });
    if (result.status === 0) return true;
    const text = `${result.stdout || ""}${result.stderr || ""}`;
    return /not found|找不到/i.test(text);
  }
  try {
    process.kill(-pid, "SIGKILL");
    return true;
  } catch {
    try {
      process.kill(pid, "SIGKILL");
      return true;
    } catch {
      return false;
    }
  }
}

function cancelTicket(id, { source = "cli" } = {}) {
  const ticket = getTicket(id);
  if (!ticket) throw new Error(`工单不存在：${id}`);
  if (ticket.status === "cancelled") return ticket;
  if (!OPEN_STATUSES.has(ticket.status)) {
    throw new Error(`工单 ${id} 已是「${statusLabel(ticket.status)}」，无需取消`);
  }
  const now = new Date().toISOString();

  if (ticket.status !== "running") {
    return updateTicket(id, {
      status: "cancelled",
      run: { cancelled_at: now, ended_at: now, cancelled_by: source },
    });
  }

  // running：先核对锁文件里的 pid 与工单归属，再做定向进程树结束
  const lockPath = join(DATA_DIR, "locks", `${ticket.workspace}.lock`);
  let pid = null;
  if (existsSync(lockPath)) {
    let holder = null;
    try {
      holder = JSON.parse(readFileSync(lockPath, "utf8"));
    } catch {
      // 坏锁忽略，退回 run.pid
    }
    if (holder && holder.ticket_id && holder.ticket_id !== id) {
      throw new Error(`工作区锁属于工单 ${holder.ticket_id}，与 ${id} 不匹配，拒绝结束进程`);
    }
    if (holder?.pid) pid = holder.pid;
  }
  if (!pid) pid = ticket.run?.pid || null;

  if (!pid || !pidAlive(pid)) {
    return updateTicket(id, {
      status: "cancelled",
      run: {
        cancelled_at: now,
        ended_at: now,
        cancelled_by: source,
        error: ticket.run?.error || "进程已不存在，状态收口为取消",
      },
    });
  }

  // 先写 cancelled，再杀进程，避免 runner 收尾写回把状态覆盖成 failed
  updateTicket(id, {
    status: "cancelled",
    run: { cancelled_at: now, ended_at: now, cancelled_by: source },
  });
  killProcessTree(pid);
  return getTicket(id);
}

function formatTicket(ticket, { includeResult = false } = {}) {
  const workspace = getWorkspace(ticket.workspace);
  const agent = getAgent(ticket.agent);
  const lines = [
    `工单 ${ticket.id}  [${statusLabel(ticket.status)}]`,
    `需求：${truncate(ticket.request, 300)}`,
    `工作区：${workspace ? `${workspace.name} (${ticket.workspace})` : ticket.workspace}`,
    `Agent：${agent ? `${agent.name} (${ticket.agent})` : ticket.agent}`,
    `理由：${ticket.route?.reason || "-"}`,
    `创建：${ticket.created_at}`,
  ];

  if (ticket.session?.claude_session_id) {
    lines.push(`会话：${ticket.session.mode} ${ticket.session.claude_session_id}${ticket.session.label ? `（${ticket.session.label}）` : ""}`);
  } else if (ticket.session?.mode) {
    lines.push("会话：新窗口");
  }
  if (ticket.parent) lines.push(`父工单：${ticket.parent}`);
  const children = listTickets({ parent: ticket.id, limit: 50 });
  if (children.length) {
    lines.push(`子工单：${children.map((c) => `${c.id}[${statusLabel(c.status)}]`).join("、")}`);
  }

  if (ticket.run) {
    lines.push(
      `执行：exit=${ticket.run.exit_code ?? "-"}${
        ticket.run.timed_out ? "（超时）" : ""
      }  ${ticket.run.started_at || "-"} → ${ticket.run.ended_at || "-"}${
        typeof ticket.run.cost_usd === "number" ? `  $${ticket.run.cost_usd.toFixed(4)}` : ""
      }`
    );
    if (ticket.run.pid) lines.push(`进程：pid ${ticket.run.pid}`);
    if (ticket.run.heartbeat_at) lines.push(`心跳：${ticket.run.heartbeat_at}`);
    if (ticket.run.queued_at) lines.push(`入队：${ticket.run.queued_at}`);
    if (ticket.run.cancelled_at) {
      lines.push(`取消：${ticket.run.cancelled_at}${ticket.run.cancelled_by ? `（${ticket.run.cancelled_by}）` : ""}`);
    }
    if (ticket.run.failure_kind) lines.push(`失败类型：${ticket.run.failure_kind}`);
    lines.push(`日志：${ticket.run.log_path || "-"}`);
    if (Array.isArray(ticket.run.artifacts) && ticket.run.artifacts.length) {
      lines.push(`产物：${ticket.run.artifacts.join("、")}`);
    }
    if (ticket.run.notify_suppressed) {
      lines.push(`推送：已静默（${ticket.run.notify_suppressed}），见 inbox.jsonl`);
    } else if (ticket.run.notified === false) {
      lines.push(`推送：失败（${ticket.run.notify_error || "未知原因"}）`);
    }
  }

  if (includeResult && ticket.run?.result_text) {
    lines.push("", "结果摘要：", truncate(ticket.run.result_text, 4000));
  } else if (includeResult && ticket.run?.output_tail) {
    lines.push("", "结果摘要：", truncate(ticket.run.output_tail, 4000));
  }
  if (includeResult && ticket.run?.error) {
    lines.push("", `错误：${ticket.run.error}`);
  }

  return lines.join("\n");
}

function cmdSessions(flags) {
  const workspace = flags.workspace ? getWorkspace(flags.workspace) : null;
  if (flags.workspace && !workspace) throw new Error(`工作区不存在：${flags.workspace}`);
  const sessions = listSessions({
    workspace,
    source: flags.source,
    limit: Number(flags.limit) || 30,
  });
  if (flags.json) {
    console.log(JSON.stringify({ sessions }, null, 2));
    return;
  }
  if (!sessions.length) {
    console.log("没有可列出的会话。");
    return;
  }
  for (const s of sessions) {
    const when = String(s.updated_at || "").replace("T", " ").slice(0, 16);
    const id = s.key ? `${s.key}/${String(s.id).slice(0, 8)}` : String(s.id).slice(0, 8);
    const size = s.size_mb != null ? ` ${s.size_mb}MB` : "";
    console.log(`${id}  ${when}  ${s.source}${size}  ${s.title}`);
  }
  console.log('\n复用：dispatch "<任务>" --workspace <id> --session <s编号或UUID> [--fork] --detach');
}

function printWorkspaces() {
  const workspaces = loadWorkspaces();
  console.log(`Workspace：${workspaces.length} 个`);
  for (const workspace of workspaces) {
    console.log(`\n- ${workspace.id}  ${workspace.name}`);
    console.log(`  路径：${workspace.path}`);
    console.log(`  能力：${(workspace.capabilities || []).join("、") || "-"}`);
    console.log(`  关键词：${(workspace.keywords || []).join("、") || "-"}`);
    console.log(`  首选 Agent：${(workspace.preferred_agents || []).join("、") || "-"}`);
  }
}

function printAgents() {
  const agents = loadAgents();
  console.log(`Agent：${agents.length} 个（启用 ${enabledAgents().length}）`);
  for (const agent of agents) {
    console.log(`\n- ${agent.id}  ${agent.name}${agent.enabled === false ? "（停用）" : ""}`);
    console.log(`  命令：${agent.command} ${(agent.args || []).join(" ")}`);
    console.log(`  能力：${(agent.capabilities || []).join("、") || "-"}`);
    console.log(`  默认超时：${agent.timeout_mins || 20} 分钟`);
    if (agent.max_budget_usd) console.log(`  预算上限：$${agent.max_budget_usd}`);
  }
}

function cmdStatus() {
  const issues = registryIssues();
  const open = listTickets({ openOnly: true, limit: 50 });
  console.log(`Steward ${VERSION}`);
  console.log(
    `Workspace ${loadWorkspaces().length} 个 | Agent ${enabledAgents().length} 个启用 | 未完成工单 ${
      open.length
    } 个`
  );
  if (issues.length) {
    console.log("\n配置告警：");
    for (const issue of issues) console.log(`- ${issue}`);
  }
  if (open.length) {
    console.log("\n未完成工单：");
    for (const ticket of open) {
      console.log(
        `- ${ticket.id}  [${statusLabel(ticket.status)}]  ${ticket.workspace} → ${
          ticket.agent
        }  ${truncate(ticket.request, 60)}`
      );
    }
  }
  console.log("\n用法：node steward/steward.mjs help");
}

function healthPayload() {
  return {
    ok: true,
    version: VERSION,
    workspaces: loadWorkspaces().length,
    agents: enabledAgents().length,
    open_tickets: listTickets({ openOnly: true, limit: 100 }).length,
    issues: registryIssues(),
  };
}

function cmdDispatch(positional, flags) {
  const task = positional.join(" ").trim();
  if (!task) throw new Error('缺少任务内容，例如：dispatch "修一下启动脚本"');

  const planned = planTicket({
    task,
    workspaceId: flags.workspace,
    agentId: flags.agent,
    sessionRef: flags.session,
    fork: Boolean(flags.fork),
    parent: flags.parent,
  });

  if (planned.needsInput) {
    if (flags.json) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            needs_input: true,
            reason: planned.reason,
            capabilities: planned.capabilities,
            candidates: planned.candidates,
          },
          null,
          2
        )
      );
    } else {
      console.log(`没有匹配到工作区：${planned.reason}`);
      console.log("\n候选工作区：");
      for (const candidate of planned.candidates || []) {
        console.log(`- ${candidate.id}  ${candidate.name}`);
        console.log(`  ${candidate.path}`);
      }
      console.log(
        '\n请指定：node steward/steward.mjs dispatch "<任务>" --workspace <id>'
      );
    }
    process.exitCode = 2;
    return;
  }

  if (flags.detach) {
    const queued = startDetached(planned.ticket.id, {
      timeoutMins: flags.timeout,
      parallel: Boolean(flags.parallel),
    });
    if (flags.json) {
      console.log(JSON.stringify({ ok: true, ticket: queued }, null, 2));
    } else {
      console.log(formatTicket(queued));
      console.log("\n已派给后台 worker，完成后会推送结果。");
    }
    return;
  }

  if (flags.run) {
    if (!flags.json) {
      console.log(formatTicket(planned.ticket));
      console.log("\n开始执行…");
    }
    return executeTicket(planned.ticket.id, { timeoutMins: flags.timeout }).then(
      (ticket) => {
        if (flags.json) {
          console.log(JSON.stringify({ ok: true, ticket }, null, 2));
        } else {
          console.log(`\n${formatTicket(ticket, { includeResult: true })}`);
        }
        if (ticket.status !== "completed") process.exitCode = 1;
      }
    );
  }

  if (flags.json) {
    console.log(JSON.stringify({ ok: true, ticket: planned.ticket }, null, 2));
    return;
  }

  console.log(formatTicket(planned.ticket));
  console.log(`\n任务书已生成，尚未执行。确认后运行：`);
  console.log(`  node steward/steward.mjs run ${planned.ticket.id}`);
  console.log(`  node steward/steward.mjs run ${planned.ticket.id} --detach   # 后台跑，完成后推送`);
}

async function cmdRun(positional, flags) {
  const id = positional[0];
  if (!id) throw new Error("缺少工单号，例如：run T-20261214-123456-ab12");
  if (flags.detach) {
    const ticket = startDetached(id, { timeoutMins: flags.timeout, parallel: Boolean(flags.parallel) });
    console.log(formatTicket(ticket));
    console.log("\n已派给后台 worker，完成后会推送结果。");
    return;
  }
  const ticket = await executeTicket(id, { timeoutMins: flags.timeout, parallel: Boolean(flags.parallel) });
  console.log(formatTicket(ticket, { includeResult: true }));
  if (ticket.status !== "completed") process.exitCode = 1;
}

function cmdTickets(flags) {
  const tickets = listTickets({
    openOnly: Boolean(flags.open) && !flags.all,
    status: flags.status,
    limit: Number(flags.limit) || 20,
  });

  if (flags.json) {
    console.log(JSON.stringify({ tickets }, null, 2));
    return;
  }

  if (!tickets.length) {
    console.log("没有工单。");
    return;
  }

  for (const ticket of tickets) {
    console.log(
      `${ticket.id}  [${statusLabel(ticket.status)}]  ${ticket.workspace} → ${
        ticket.agent
      }  ${truncate(ticket.request, 80)}`
    );
  }
}

function cmdInbox(flags) {
  if (flags.clear) {
    const count = clearInbox();
    console.log(`已清空管家收件箱 inbox.jsonl，共清除 ${count} 条。`);
    return;
  }
  const events = readInbox();
  if (flags.json) {
    console.log(JSON.stringify({ events }, null, 2));
    return;
  }
  if (!events.length) {
    console.log("管家收件箱为空。");
    return;
  }
  for (const event of events) {
    const when = String(event.time || "").replace("T", " ").slice(0, 19);
    console.log(
      `${when}  ${event.ticket_id}  [${event.status || "-"}]  静默原因：${event.notify_suppressed || "-"}`
    );
    if (event.error) console.log(`  错误：${truncate(event.error, 200)}`);
    if (Array.isArray(event.artifacts) && event.artifacts.length) {
      console.log(`  产物：${event.artifacts.join("、")}`);
    }
  }
  console.log(`\n共 ${events.length} 条。清空：node steward/steward.mjs inbox --clear`);
}

function cmdShow(positional, flags) {
  const id = positional[0];
  if (!id) throw new Error("缺少工单号，例如：show T-20261214-123456-ab12");
  const ticket = getTicket(id);
  if (!ticket) throw new Error(`工单不存在：${id}`);
  if (flags.json) {
    console.log(JSON.stringify(ticket, null, 2));
    return;
  }
  console.log(formatTicket(ticket, { includeResult: true }));
}

function authorized(req) {
  const expected = process.env.STEWARD_TOKEN;
  if (!expected) return true;
  return req.headers.authorization === `Bearer ${expected}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error("请求体超过 1MB"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new Error("请求体不是有效 JSON"));
      }
    });
    req.on("error", reject);
  });
}

function startServer(port) {
  const server = createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body, null, 2));
    };

    try {
      if (!authorized(req)) {
        send(401, { ok: false, error: "未授权" });
        return;
      }

      const url = new URL(req.url || "/", "http://localhost");
      const parts = url.pathname.split("/").filter(Boolean);

      if (req.method === "GET" && url.pathname === "/health") {
        send(200, healthPayload());
        return;
      }

      if (req.method === "GET" && url.pathname === "/workspaces") {
        send(200, { ok: true, workspaces: loadWorkspaces() });
        return;
      }

      if (req.method === "GET" && url.pathname === "/agents") {
        send(200, { ok: true, agents: loadAgents() });
        return;
      }

      if (req.method === "GET" && url.pathname === "/sessions") {
        const workspace = url.searchParams.get("workspace")
          ? getWorkspace(url.searchParams.get("workspace"))
          : null;
        const sessions = listSessions({
          workspace,
          source: url.searchParams.get("source") || undefined,
          limit: Number(url.searchParams.get("limit")) || 30,
        });
        send(200, { ok: true, sessions });
        return;
      }

      if (req.method === "GET" && url.pathname === "/tickets") {
        const tickets = listTickets({
          status: url.searchParams.get("status") || undefined,
          openOnly: url.searchParams.get("open") === "1",
          limit: Number(url.searchParams.get("limit")) || 20,
        });
        send(200, { ok: true, tickets });
        return;
      }

      if (req.method === "GET" && parts[0] === "tickets" && parts[1]) {
        const ticket = getTicket(parts[1]);
        if (!ticket) {
          send(404, { ok: false, error: "工单不存在" });
          return;
        }
        send(200, { ok: true, ticket });
        return;
      }

      if (req.method === "POST" && url.pathname === "/dispatch") {
        const body = await readJsonBody(req);
        const task = String(body.task || "").trim();
        if (!task) {
          send(400, { ok: false, error: "缺少任务内容" });
          return;
        }

        const planned = planTicket({
          task,
          workspaceId: body.workspace,
          agentId: body.agent,
          sessionRef: body.session,
          fork: Boolean(body.fork),
          parent: body.parent,
        });

        if (planned.needsInput) {
          send(422, {
            ok: false,
            needs_input: true,
            reason: planned.reason,
            capabilities: planned.capabilities,
            candidates: planned.candidates,
          });
          return;
        }

        // HTTP 不在 serve 进程内跑 agent：一律交给独立的后台 worker 进程，
        // 这样 cancel 按锁里 pid 杀进程树时只会杀 worker，不会连 serve 和其他工单一起杀掉
        if (body.detach || body.run) {
          const queued = startDetached(planned.ticket.id, {
            timeoutMins: body.timeout_mins,
            parallel: Boolean(body.parallel),
          });
          send(202, { ok: true, ticket: queued });
          return;
        }

        send(201, { ok: true, ticket: planned.ticket });
        return;
      }

      if (
        req.method === "POST" &&
        parts[0] === "tickets" &&
        parts[1] &&
        parts[2] === "run"
      ) {
        const body = await readJsonBody(req).catch(() => ({}));
        // 同样不阻塞 HTTP 请求、不在 serve 进程内执行：派给独立后台 worker 并立刻返回 202
        const queued = startDetached(parts[1], {
          timeoutMins: body.timeout_mins,
          parallel: Boolean(body.parallel),
        });
        send(202, { ok: true, ticket: queued });
        return;
      }

      if (
        req.method === "POST" &&
        parts[0] === "tickets" &&
        parts[1] &&
        parts[2] === "cancel"
      ) {
        const ticket = getTicket(parts[1]);
        if (!ticket) {
          send(404, { ok: false, error: "工单不存在" });
          return;
        }
        const updated = cancelTicket(ticket.id, { source: "http" });
        send(200, { ok: true, ticket: updated });
        return;
      }

      send(404, { ok: false, error: "未找到该接口" });
    } catch (error) {
      send(400, { ok: false, error: error.message });
    }
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`Steward API 已启动：http://127.0.0.1:${port}`);
    console.log("端点：/health /workspaces /agents /tickets /dispatch");
    console.log("可用 STEWARD_TOKEN 环境变量启用 Bearer 鉴权。");
  });
}

function printHelp() {
  console.log(`Steward ${VERSION} — 前台管家 + 后台 worker

用法：
  node steward/steward.mjs status
  node steward/steward.mjs workspaces
  node steward/steward.mjs agents
  node steward/steward.mjs sessions [--workspace id] [--source cc-connect|claude-code] [--limit 30]
  node steward/steward.mjs dispatch "<任务原话>" [--workspace id] [--agent id] [--session s14|<uuid>] [--fork] [--parent <工单号>] [--detach] [--run] [--parallel] [--timeout 分钟] [--json]
  node steward/steward.mjs run <ticket-id> [--detach] [--parallel] [--timeout 分钟]
  node steward/steward.mjs tickets [--open] [--all] [--status planned] [--limit 20] [--json]
  node steward/steward.mjs show <ticket-id> [--json]
  node steward/steward.mjs cancel <ticket-id>
  node steward/steward.mjs inbox [--clear] [--json]   # 管家收件箱：不推微信的静默失败
  node steward/steward.mjs serve [--port 9820]

示例：
  node steward/steward.mjs sessions --workspace wechat-bridge
  node steward/steward.mjs dispatch "修一下微信桥的启动脚本" --detach
  node steward/steward.mjs dispatch "继续把剩下的解析补完" --workspace wechat-bridge --session s14 --detach
  node steward/steward.mjs dispatch "子任务：整理目录" --workspace obsidian-vault --parent T-... --detach
  node steward/steward.mjs tickets --open

流程：dispatch 默认只建“待批准”工单；--detach 直接派给后台 worker（完成后主动推送）；--session 复用过去的对话窗口。`);
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const command = positional.shift() || (flags.help ? "help" : "status");

  switch (command) {
    case "status":
      cmdStatus();
      break;

    case "workspaces":
      if (flags.json) {
        console.log(JSON.stringify({ workspaces: loadWorkspaces() }, null, 2));
      } else {
        printWorkspaces();
      }
      break;

    case "agents":
      if (flags.json) {
        console.log(JSON.stringify({ agents: loadAgents() }, null, 2));
      } else {
        printAgents();
      }
      break;

    case "sessions":
      cmdSessions(flags);
      break;

    case "dispatch":
      await cmdDispatch(positional, flags);
      break;

    case "run":
      await cmdRun(positional, flags);
      break;

    case "tickets":
      cmdTickets(flags);
      break;

    case "show":
      cmdShow(positional, flags);
      break;

    case "inbox":
      cmdInbox(flags);
      break;

    case "cancel": {
      const id = positional[0];
      if (!id) throw new Error("缺少工单号，例如：cancel T-20261214-123456-ab12");
      const ticket = cancelTicket(id, { source: "cli" });
      if (flags.json) {
        console.log(JSON.stringify({ ok: true, ticket }, null, 2));
      } else {
        console.log(formatTicket(ticket));
        console.log(`\n已取消工单 ${ticket.id}。`);
      }
      break;
    }

    case "serve": {
      const port = Number(flags.port) || 9820;
      startServer(port);
      break;
    }

    case "help":
    case "--help":
    case "-h":
      printHelp();
      break;

    default:
      throw new Error(`未知命令：${command}。运行 help 查看用法。`);
  }
}

try {
  await main();
} catch (error) {
  console.error(`✖ ${error.message}`);
  process.exitCode = 1;
}