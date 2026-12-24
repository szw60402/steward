import { existsSync, readFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const STEWARD_DIR = join(HERE, "..");
export const CONFIG_DIR = join(STEWARD_DIR, "config");
export const DATA_DIR = join(STEWARD_DIR, "data");
export const RUNS_DIR = join(DATA_DIR, "runs");

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function readJson(path, label) {
  if (!existsSync(path)) {
    throw new Error(`${label} 不存在：${path}`);
  }
  try {
    const raw = stripBom(readFileSync(path, "utf8"));
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${label} 解析失败（${path}）：${error.message}`);
  }
}

export function loadAgents() {
  const data = readJson(join(CONFIG_DIR, "agents.json"), "agents.json");
  return Array.isArray(data.agents) ? data.agents : [];
}

export function loadWorkspaces() {
  const data = readJson(join(CONFIG_DIR, "workspaces.json"), "workspaces.json");
  return Array.isArray(data.workspaces) ? data.workspaces : [];
}

export function getAgent(id) {
  return loadAgents().find((agent) => agent.id === id) || null;
}

export function getWorkspace(id) {
  return loadWorkspaces().find((workspace) => workspace.id === id) || null;
}

export function enabledAgents() {
  return loadAgents().filter((agent) => agent.enabled !== false);
}

// 判断命令是否可用：绝对/相对路径看文件是否存在，裸命令名再去 PATH 里找
export function commandExists(command) {
  const value = String(command || "").trim();
  if (!value) return false;
  if (existsSync(value)) return true;
  if (/[\\/]/.test(value)) return false;
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of String(process.env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    for (const ext of ["", ...exts]) {
      try {
        if (existsSync(join(dir, value + ext))) return true;
      } catch {
        // 某些 PATH 项不可访问，跳过
      }
    }
  }
  return false;
}

// dispatch/startDetached 执行前置校验：路径或命令缺失直接中文报错，不建可执行工单
export function validateRunnable(workspace, agent) {
  if (!workspace.path) {
    throw new Error(`Workspace ${workspace.id} 缺少 path，无法派单`);
  }
  if (!existsSync(workspace.path)) {
    throw new Error(`工作区 ${workspace.id} 路径不存在：${workspace.path}`);
  }
  if (!agent.command) {
    throw new Error(`Agent ${agent.id} 缺少 command，请检查 steward/config/agents.json`);
  }
  if (!commandExists(agent.command)) {
    throw new Error(
      `Agent ${agent.id} 命令不存在：${agent.command}（请检查 steward/config/agents.json）`
    );
  }
}

export function registryIssues() {
  const issues = [];
  for (const agent of enabledAgents()) {
    if (!agent.command) {
      issues.push(`Agent ${agent.id} 缺少 command`);
    } else if (!commandExists(agent.command)) {
      issues.push(`Agent ${agent.id} 命令不存在：${agent.command}`);
    }
    if (!Array.isArray(agent.args)) issues.push(`Agent ${agent.id} 缺少 args 数组`);
    if (!agent.capabilities?.length) issues.push(`Agent ${agent.id} 缺少 capabilities`);
  }
  for (const workspace of loadWorkspaces()) {
    if (!workspace.path) {
      issues.push(`Workspace ${workspace.id} 缺少 path`);
    } else if (!existsSync(workspace.path)) {
      issues.push(`Workspace ${workspace.id} 路径不存在：${workspace.path}`);
    }
  }
  return issues;
}