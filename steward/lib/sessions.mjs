// 历史窗口发现：把"过去的对话"变成可复用的 worker 会话。
// 两个来源：
//   1. cc-connect 的会话索引（~/.cc-connect/sessions/*.json）——每个微信/飞书窗口
//   2. Claude Code 的原始记录（~/.claude/projects/<目录slug>/*.jsonl）
// 只读，不改任何记录。resume 时把 claude_session_id 交给 claude --resume。

import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

const CLAUDE_PROJECTS_DIR = join(homedir(), ".claude", "projects");
const CC_CONNECT_SESSIONS_DIR = join(homedir(), ".cc-connect", "sessions");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Claude Code 用 cwd 当目录名：C:\Users\19237\wechat-bridge -> C--Users-19237-wechat-bridge
export function claudeProjectSlug(path) {
  return String(path).replace(/[:\\/]/g, "-");
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function readJsonSafe(path) {
  try {
    return JSON.parse(stripBom(readFileSync(path, "utf8")));
  } catch {
    return null;
  }
}

function clip(text, max = 80) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function firstTextFromContent(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    for (const block of content) {
      if (block && block.type === "text" && block.text) return block.text;
    }
  }
  return "";
}

// 只读开头 200KB 就能拿到第一条用户消息，避免把几十 MB 的 jsonl 整个读进内存
const TRANSCRIPT_HEAD_BYTES = 200_000;

function readClaudeTranscriptHead(path) {
  let raw;
  let fd = null;
  try {
    fd = openSync(path, "r");
    const buf = Buffer.alloc(TRANSCRIPT_HEAD_BYTES);
    const bytesRead = readSync(fd, buf, 0, TRANSCRIPT_HEAD_BYTES, 0);
    raw = buf.subarray(0, bytesRead).toString("utf8");
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
  }
  // 末尾可能截断在半个多字节字符或半行 JSON 上，按行解析时的 catch 会跳过
  let title = "";
  let sessionId = "";
  let createdAt = "";
  for (const line of raw.split(/\r?\n/)) {
    if (!line.includes('"type":"user"') && !line.includes('"type":"queue-operation"')) continue;
    try {
      const entry = JSON.parse(line);
      if (!sessionId && entry.sessionId) sessionId = entry.sessionId;
      if (!createdAt && entry.timestamp) createdAt = entry.timestamp;
      if (entry.type === "user" && entry.message && typeof entry.message === "object") {
        const text = firstTextFromContent(entry.message.content);
        // 跳过 cc-connect 塞进来的系统提示/占位消息
        if (text && !text.startsWith("Please analyze the attached image") && !text.startsWith("<")) {
          title = clip(text);
          break;
        }
      }
    } catch {
      // 单行 json 损坏就跳过
    }
  }
  const stat = statSync(path);
  return {
    source: "claude-code",
    id: sessionId || basename(path, ".jsonl"),
    title: title || "(无标题)",
    created_at: createdAt || new Date(stat.birthtimeMs || stat.mtimeMs).toISOString(),
    updated_at: new Date(stat.mtimeMs).toISOString(),
    size_mb: Number((stat.size / 1024 / 1024).toFixed(2)),
    project: basename(join(path, "..")),
    messages: null,
  };
}

function loadClaudeCodeSessions({ workspace } = {}) {
  const sessions = [];
  if (!existsSync(CLAUDE_PROJECTS_DIR)) return sessions;
  const dirs = workspace
    ? [join(CLAUDE_PROJECTS_DIR, claudeProjectSlug(workspace.path))]
    : readdirSync(CLAUDE_PROJECTS_DIR).map((name) => join(CLAUDE_PROJECTS_DIR, name));
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".jsonl")) continue;
      const base = basename(name, ".jsonl");
      // 只认会话主文件（UUID 命名），跳过 agent-*.jsonl 之类的旁支
      if (!UUID_RE.test(base)) continue;
      const info = readClaudeTranscriptHead(join(dir, name));
      if (info) sessions.push(info);
    }
  }
  return sessions;
}

function loadCcConnectSessions() {
  const sessions = [];
  if (!existsSync(CC_CONNECT_SESSIONS_DIR)) return sessions;
  for (const file of readdirSync(CC_CONNECT_SESSIONS_DIR)) {
    if (!file.endsWith(".json")) continue;
    const data = readJsonSafe(join(CC_CONNECT_SESSIONS_DIR, file));
    const map = data?.sessions;
    if (!map || typeof map !== "object") continue;
    for (const [key, s] of Object.entries(map)) {
      if (!s) continue;
      const history = Array.isArray(s.history) ? s.history : [];
      const firstUser = history.find((h) => h && h.role === "user" && firstTextFromContent(h.content));
      sessions.push({
        source: "cc-connect",
        key,
        id: s.agent_session_id || "",
        title: clip(s.name || firstTextFromContent(firstUser?.content) || `(空会话 ${key})`),
        created_at: s.created_at || "",
        updated_at: s.updated_at || s.created_at || "",
        size_mb: null,
        project: file.replace(/_a34e9bd3\.json$/, ""),
        messages: history.length,
      });
    }
  }
  return sessions;
}

export function listSessions({ workspace, source, limit = 30, includeEmpty = false } = {}) {
  const all = [];
  if (!source || source === "cc-connect") all.push(...loadCcConnectSessions());
  if (!source || source === "claude-code") all.push(...loadClaudeCodeSessions({ workspace }));
  const filtered = all
    .filter((s) => includeEmpty || (s.messages === null ? true : s.messages > 0))
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  return filtered.slice(0, limit);
}

// 用户可能给 cc-connect 的会话编号（s14），也可能直接给 Claude 的 session UUID
export function resolveSessionRef(ref) {
  const value = String(ref || "").trim();
  if (!value) return null;
  if (/^s\d+$/i.test(value)) {
    const found = loadCcConnectSessions().find((s) => s.key === value.toLowerCase());
    if (!found || !found.id) return null;
    return { claude_session_id: found.id, label: `${found.key} · ${found.title}`, source: found.source };
  }
  const found = listSessions({ limit: 500, includeEmpty: true }).find((s) => s.id === value);
  return {
    claude_session_id: value,
    label: found ? `${found.key || found.id.slice(0, 8)} · ${found.title}` : value,
    source: found?.source || "claude-code",
  };
}