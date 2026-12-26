import { existsSync, mkdirSync, openSync, closeSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { DATA_DIR } from "./registry.mjs";

const TICKETS_PATH = join(DATA_DIR, "tickets.json");
const LOCK_PATH = join(DATA_DIR, "tickets.json.lock");
const LOCK_STALE_MS = 15_000;
const LOCK_WAIT_MS = 8_000;
export const OPEN_STATUSES = new Set(["planned", "queued", "running", "needs_input"]);

function ensureStore() {
  mkdirSync(DATA_DIR, { recursive: true });
  if (!existsSync(TICKETS_PATH)) {
    writeFileSync(TICKETS_PATH, JSON.stringify({ version: 1, tickets: [] }, null, 2), "utf8");
  }
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// 多个后台 worker 会并发读写 tickets.json，用文件锁保证 read-modify-write 不丢写
function withStoreLock(fn) {
  ensureStore();
  const start = Date.now();
  let fd = null;
  while (fd === null) {
    try {
      fd = openSync(LOCK_PATH, "wx");
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      try {
        const stat = statSync(LOCK_PATH);
        if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
          try { unlinkSync(LOCK_PATH); } catch { /* 别的进程先删了 */ }
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - start > LOCK_WAIT_MS) {
        throw new Error("工单账本被占用（tickets.json.lock 超时）");
      }
      sleepSync(50);
    }
  }
  try {
    writeFileSync(fd, String(process.pid));
    return fn();
  } finally {
    try { closeSync(fd); } catch { /* ignore */ }
    try { unlinkSync(LOCK_PATH); } catch { /* ignore */ }
  }
}

function loadStore() {
  ensureStore();
  try {
    const raw = readFileSync(TICKETS_PATH, "utf8");
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    const data = JSON.parse(text);
    return {
      version: data.version || 1,
      tickets: Array.isArray(data.tickets) ? data.tickets : [],
    };
  } catch (error) {
    throw new Error(`工单账本损坏（${TICKETS_PATH}）：${error.message}`);
  }
}

function saveStore(store) {
  ensureStore();
  const tmp = `${TICKETS_PATH}.tmp`;
  writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
  renameSync(tmp, TICKETS_PATH);
}

function nowIso() {
  return new Date().toISOString();
}

function makeTicketId() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `T-${stamp}-${randomBytes(2).toString("hex")}`;
}

export function createTicket(fields) {
  return withStoreLock(() => {
    const store = loadStore();
    const ticket = {
      id: makeTicketId(),
      created_at: nowIso(),
      updated_at: nowIso(),
      status: fields.status || "planned",
      request: fields.request,
      brief: fields.brief,
      workspace: fields.workspace,
      agent: fields.agent,
      route: fields.route || {},
      capabilities: fields.capabilities || [],
      // session: { mode: "new" | "resume" | "fork", claude_session_id, label }
      session: fields.session || { mode: "new", claude_session_id: null, label: null },
      parent: fields.parent || null,
      run: null,
      notes: [],
    };
    store.tickets.push(ticket);
    saveStore(store);
    return ticket;
  });
}

export function getTicket(id) {
  const store = loadStore();
  return store.tickets.find((ticket) => ticket.id === id) || null;
}

// run / session 是嵌套对象：合并而不是整块覆盖，避免后台 runner 写回时丢字段
function mergeTicket(current, patch) {
  return {
    ...current,
    ...patch,
    run: patch.run ? { ...(current.run || {}), ...patch.run } : current.run,
    session: patch.session ? { ...(current.session || {}), ...patch.session } : current.session,
    updated_at: nowIso(),
  };
}

export function updateTicket(id, patch) {
  return withStoreLock(() => {
    const store = loadStore();
    const index = store.tickets.findIndex((ticket) => ticket.id === id);
    if (index === -1) {
      throw new Error(`工单不存在：${id}`);
    }
    const merged = mergeTicket(store.tickets[index], patch);
    store.tickets[index] = merged;
    saveStore(store);
    return merged;
  });
}

// 条件更新（CAS）：在同一账本锁内检查条件，不满足返回 null；用于防止同一工单被重复派发
export function updateTicketIf(id, predicate, patch) {
  return withStoreLock(() => {
    const store = loadStore();
    const index = store.tickets.findIndex((ticket) => ticket.id === id);
    if (index === -1) return null;
    const current = store.tickets[index];
    if (!predicate(current)) return null;
    const merged = mergeTicket(current, patch);
    store.tickets[index] = merged;
    saveStore(store);
    return merged;
  });
}

export function listTickets({ status, openOnly = false, limit = 20, parent } = {}) {
  let tickets = loadStore().tickets;
  if (openOnly) {
    tickets = tickets.filter((ticket) => OPEN_STATUSES.has(ticket.status));
  }
  if (status) {
    tickets = tickets.filter((ticket) => ticket.status === status);
  }
  if (parent) {
    tickets = tickets.filter((ticket) => ticket.parent === parent);
  }
  return tickets
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}