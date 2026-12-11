# Prior art and what to borrow

> Research snapshot: 2026-12-11. Links and capabilities change; verify before relying on them.
>
> This is the polished summary. The living notebook, including raw notes and open questions, is
> [../research/prior-art.md](../research/prior-art.md).

Steward is not the first project in this space. The goal is to combine the right pieces, not to
reinvent them. This document records what exists and what is worth borrowing.

## DeepSeek Super-agent

**What it is:** A design exploration published by DeepSeek's Harness team on 2026-10-31, with an
MIT-licensed research prototype (`dsh-superagent-prototype`). A community, executor-agnostic
implementation exists as `dsh-super-agent`.

**Shape:** A long-lived Router session plus one Worker session per ticket.

```text
Source → Trigger → Thread → Eval → Mandate → Ticket → Assignment → Executor
```

**What to borrow**

- **Fast path / slow path.** Use deterministic code for allowlists, mentions, and dedupe. Use a
  model only for semantic judgment.
- **Explicit vs inferred.** A human addressing the bot is explicit. Something the bot notices on its
  own is inferred and needs a written rule.
- **Observe mode.** Record `would_accept` without executing. Review the decisions, then switch to
  `auto`.
- **Ticket + Mandate.** The ticket is the work; the mandate records why it was authorized and under
  which policy version.
- **Durable state.** Write intent before side effects; recover after a crash.
- **Attention budget.** Short replies, usually one sentence. Do not flood the user.
- **Isolation.** One worktree/directory per ticket; a subprocess boundary for the executor.

**What is different in Steward**

- DeepSeek's prototype is scoped to one GitHub repository and coding agents. Steward targets
  heterogeneous local agents and non-coding tasks.
- DeepSeek's router is an agent session. Steward separates the router from the worker and adds a
  capability registry.
- Steward adds a structured Task Brief compiler and cross-channel continuity.

Links:

- https://github.com/vicfei/dsh-super-agent
- https://github.com/deepseek-ai/dsh-superagent-prototype

## OpenClaw

**What it is:** A local-first, MIT-licensed personal AI gateway. A single Gateway process owns
channels, sessions, agents, skills, and tools. It supports many messaging platforms and multiple
isolated agents.

**What to borrow**

- **Gateway as control plane.** One process owns routing, sessions, auth, and automation.
- **Channel abstraction.** A unified channel interface with per-platform adapters.
- **Multi-agent routing.** Bindings map a channel/account/peer to an agent ID.
- **Subagents.** Background workers with isolated context and restricted tool surfaces.
- **Skills.** Markdown-based capability packages that can be hot-loaded.
- **Pairing and allowlists.** Good defaults for unknown senders.

**What is different in Steward**

- OpenClaw routes by static bindings (channel, account, peer). Steward routes by task capability.
- OpenClaw's subagents are spawned by an agent. Steward's dispatcher chooses the worker from a
  global registry.
- OpenClaw is a full assistant platform. Steward can sit on top of it or beside it.

Links:

- https://docs.openclaw.ai/concepts/multi-agent
- https://docs.openclaw.ai/concepts/subagents

## cc-connect

**What it is:** A Go bridge that connects local AI coding agents (Claude Code, Codex, Gemini CLI,
Cursor, Qwen, OpenCode, etc.) to messaging platforms (Feishu, DingTalk, WeCom, WeChat personal,
QQ, Telegram, Slack, Discord, ...).

**What to borrow**

- **Platform adapters.** A mature, broad adapter layer. Do not rebuild it for the MVP.
- **Project model.** One project maps to one working directory and one agent.
- **Session controls.** `/new`, `/list`, `/switch`, `/model`, `/mode`, `/dir`, `/cron`.
- **Multi-bot relay.** Bots can talk to each other in a group.
- **Practical operational knowledge.** Beta channels, credential setup, reconnection, quotas.

**What is different in Steward**

- cc-connect's routing is per project. Steward adds semantic routing across profiles.
- cc-connect forwards a message to an agent. Steward compiles a task brief and creates a ticket.
- cc-connect is a bridge. Steward is a dispatcher that can use cc-connect as its channel layer.

Link: https://github.com/chenhg5/cc-connect

## Coding orchestrators

Projects such as Agent Orchestrator, OpenRig, Bernstein, Cloudroom, amux, Claude Squad,
oh-my-claudecode, and claw-multi-ai-orchestrator focus on running coding agents in parallel.

**What to borrow**

- **Worktree isolation.** One task, one branch, one workspace.
- **Supervisor loop.** Retry, reassign, verify, and close the loop.
- **Acceptance gates.** Do not merge on the worker's word alone.
- **Parallel fan-out.** Run independent tasks concurrently with hard limits.
- **Task graphs.** Dependencies, waves, and merge gates.

**What is different in Steward**

- These tools assume a known coding task and often a developer-chosen agent.
- Steward starts with a vague human request and chooses the agent.
- Steward is channel-agnostic and not limited to code.

## Claude Code primitives

Claude Code now ships several multi-agent primitives:

- **Subagents:** workers inside one session; results return to the caller.
- **Agent view:** a dashboard for many background sessions.
- **Agent teams:** a lead session supervising peer sessions with a shared task list.
- **Dynamic workflows:** a JavaScript script that orchestrates many subagents; intermediate state
  lives in the script, not the model context.

**What to borrow**

- The "who holds the plan" framing: subagents = model holds the plan; workflows = code holds the
  plan.
- Dynamic workflows for large fan-out; subagents for small delegation.
- Hard concurrency and total-agent limits.

**What is different in Steward**

- These primitives are within one vendor's runtime. Steward is cross-vendor.
- Claude Code's orchestrator is an LLM session. Steward's dispatcher is a service with a durable
  ledger and a capability registry.

## A2A and MCP

- **MCP** connects an agent to tools and data. Discovery is via `server/discover` / `tools/list`.
- **A2A** connects agents to agents. An Agent Card at `/.well-known/agent-card.json` describes
  skills, endpoints, modalities, and auth. A registry can index cards for capability search.

**What to borrow**

- Use Agent Cards as the long-term schema for Steward profiles.
- Separate agent-to-tool (MCP) from agent-to-agent (A2A).
- Do not add A2A until there is more than one independently deployed agent. For local profiles, a
  YAML card is enough.

Links:

- https://www.a2a-registry.org
- https://modelcontextprotocol.io

## The gap Steward fills

| Need | Existing tools | Steward |
|---|---|---|
| Many chat channels | cc-connect, OpenClaw | Reuse them |
| Chat → one agent | cc-connect | Adds task understanding |
| Many agents, static routing | OpenClaw | Adds capability-based routing |
| Coding task fan-out | Coding orchestrators | Starts earlier, from vague intent |
| Proactive admission and tickets | DeepSeek Super-agent | Generalizes beyond code/GitHub |
| Agent capability discovery | A2A registries | Local-first profile cards |

The differentiator is the combination: **vague request → structured brief → capability match →
durable ticket → supervised execution → verified result**, across vendors and channels.