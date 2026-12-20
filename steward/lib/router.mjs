import { enabledAgents, getAgent, getWorkspace, loadWorkspaces } from "./registry.mjs";

const CAPABILITY_RULES = {
  code: ["代码", "改动", "修改", "修复", "实现", "重构", "函数", "脚本", "仓库", "项目", "编译", "构建", "测试", "部署", "feature", "bug", "fix"],
  shell: ["命令", "终端", "powershell", "bash", "cmd", "运行", "执行"],
  files: ["文件", "目录", "整理", "清理", "移动", "删除", "复制", "重命名"],
  debug: ["报错", "错误", "崩溃", "日志", "排查", "修复", "失败", "异常"],
  embedded: ["stm32", "esp32", "arduino", "固件", "串口", "gpio", "can", "i2c", "spi", "uart", "烧录"],
  docs: ["文档", "说明", "readme", "注释", "手册"],
  notes: ["笔记", "记忆", "obsidian", "vault", "记下来", "存进", "wiki", "踩坑"],
  research: ["查一下", "搜索", "调研", "资料", "了解一下", "研究"],
};

function normalize(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function keywordWeight(keyword) {
  if (keyword.length >= 5) return 4;
  if (keyword.length >= 3) return 3;
  return 2;
}

export function inferCapabilities(task) {
  const text = normalize(task);
  const found = [];
  for (const [capability, keywords] of Object.entries(CAPABILITY_RULES)) {
    if (keywords.some((keyword) => text.includes(keyword))) {
      found.push(capability);
    }
  }
  return found;
}

function scoreWorkspace(workspace, task, capabilities) {
  const text = normalize(task);
  const hits = [];

  for (const keyword of workspace.keywords || []) {
    if (text.includes(normalize(keyword))) {
      hits.push(keyword);
    }
  }

  let score = hits.reduce((sum, keyword) => sum + keywordWeight(keyword), 0);
  if (text.includes(normalize(workspace.id)) || text.includes(normalize(workspace.name))) {
    score += 8;
  }

  const capabilityHits = (workspace.capabilities || []).filter((capability) =>
    capabilities.includes(capability)
  );
  score += capabilityHits.length * 2;

  return { score, hits, capabilityHits };
}

function pickAgent(workspace, capabilities, explicitAgentId) {
  const agents = enabledAgents();
  if (!agents.length) {
    throw new Error("没有启用的 Agent，请检查 steward/config/agents.json");
  }

  if (explicitAgentId) {
    const agent = agents.find((item) => item.id === explicitAgentId);
    if (!agent) {
      throw new Error(`指定的 Agent 不存在或未启用：${explicitAgentId}`);
    }
    return { agent, reason: "用户指定" };
  }

  for (const id of workspace.preferred_agents || []) {
    const agent = agents.find((item) => item.id === id);
    if (agent) {
      return { agent, reason: `工作区首选 ${agent.name}` };
    }
  }

  const ranked = agents
    .map((agent) => {
      const overlap = (agent.capabilities || []).filter((capability) =>
        capabilities.includes(capability)
      ).length;
      return { agent, overlap };
    })
    .sort((a, b) => b.overlap - a.overlap);

  return { agent: ranked[0].agent, reason: "按能力匹配" };
}

export function routeTask({ task, workspaceId, agentId }) {
  if (!String(task || "").trim()) {
    throw new Error("任务内容为空");
  }

  const capabilities = inferCapabilities(task);
  const workspaces = loadWorkspaces();

  if (!workspaces.length) {
    throw new Error("没有注册任何 workspace，请检查 steward/config/workspaces.json");
  }

  let workspace;
  let route;

  if (workspaceId) {
    workspace = getWorkspace(workspaceId);
    if (!workspace) {
      throw new Error(`指定的 workspace 不存在：${workspaceId}`);
    }
    route = { score: 100, hits: [], capabilityHits: capabilities, reason: "用户指定工作区" };
  } else {
    const ranked = workspaces
      .map((item) => ({ workspace: item, ...scoreWorkspace(item, task, capabilities) }))
      .sort((a, b) => b.score - a.score);

    const top = ranked[0];
    if (!top || top.score <= 0) {
      const candidates = ranked.slice(0, 3).map((item) => ({
        id: item.workspace.id,
        name: item.workspace.name,
        path: item.workspace.path,
      }));
      return {
        needsInput: true,
        capabilities,
        candidates,
        reason: "没有关键词命中，无法确定工作区",
      };
    }

    workspace = top.workspace;
    route = {
      score: top.score,
      hits: top.hits,
      capabilityHits: top.capabilityHits,
      reason: [
        top.hits.length ? `命中关键词：${top.hits.join("、")}` : null,
        top.capabilityHits.length ? `能力匹配：${top.capabilityHits.join("、")}` : null,
        `得分 ${top.score}`,
      ]
        .filter(Boolean)
        .join("；"),
      candidates: ranked.slice(0, 3).map((item) => ({
        id: item.workspace.id,
        name: item.workspace.name,
        score: item.score,
      })),
    };
  }

  const { agent, reason: agentReason } = pickAgent(workspace, capabilities, agentId);

  return {
    needsInput: false,
    workspace,
    agent,
    capabilities,
    route: { ...route, agentReason },
  };
}