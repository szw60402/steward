import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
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

export function registryIssues() {
  const issues = [];
  for (const agent of enabledAgents()) {
    if (!agent.command) issues.push(`Agent ${agent.id} 缺少 command`);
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