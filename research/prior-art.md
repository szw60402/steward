# Prior art

> Snapshot: 2026-12-11. Star counts and activity are approximate; verify before quoting them.
> The goal is not to copy a project, but to steal the right idea.

## Quick map

| Project | What it is | Highlight | Lesson for Steward | Link |
|---|---|---|---|---|
| DeepSeek Super-agent | Router/Worker research prototype for proactive coding | Admission control, observe mode, Ticket + Mandate | Trust is earned; the ticket outlives the session | [repo](https://github.com/deepseek-ai/dsh-superagent-prototype) |
| dsh-super-agent | Executor-agnostic implementation of the same design | One-digit WeChat approval, hash-chain ledger | Approval UX can be tiny; audit can be local | [repo](https://github.com/vicfei/dsh-super-agent) |
| OpenClaw | Local-first multi-channel AI gateway | Gateway + 77+ channels + multi-agent routing + subagents | One control plane; static routing is not enough | [docs](https://docs.openclaw.ai/concepts/multi-agent) |
| cc-connect | Bridge from local coding agents to chat platforms | 13 platforms, 15+ agents, projects, relay, cron | Reuse the adapter layer; do not rebuild it | [repo](https://github.com/chenhg5/cc-connect) |
| Claude Code | Agent harness with subagents, teams, workflows | "Who holds the plan" framing; code-held workflows | Scale needs a plan outside the model context | [docs](https://code.claude.com/docs/en/workflows) |
| Codex CLI | OpenAI coding agent with multi-agent v2 | TOML-defined roles, different models per role | Heterogeneous model routing per role | [docs](https://developers.openai.com/codex) |
| Agent Orchestrator | CLI supervisor for Codex/Claude | Durable task records, explicit acceptance | Supervisor can be small and strict | [repo](https://github.com/matheuscoelhomalta/agent-orchestrator) |
| OpenRig | 3-agent Claude/Codex/Pi network | A cheap coordinator routes work | The coordinator should not be the most expensive part | [article](https://www.kunalganglani.com/blog/openrig-build-agent-network) |
| Bernstein | Multi-agent orchestrator with 49 adapters | Worktrees, janitor, merge gates | Verification is a first-class component | [article](https://www.augmentcode.com/tools/open-source-agent-orchestrators) |
| Cloudroom | Parallel coding agents, Apache-2.0 | Per-task environments, GUI | The dashboard matters for trust | [site](https://www.cloudroom.dev/blog/open-source-agent-orchestrators) |
| amux | Self-hosted multi-agent orchestrator | Dashboard, API, usage limits, reboot recovery | Production concerns: limits, recovery, visibility | [site](https://amux.io/blog/best-multi-agent-orchestrators-2026) |
| Claude Squad | Minimal tmux app for multiple agents | Small core, works with many CLIs | Start smaller than you think | [repo](https://github.com/smtg-ai/claude-squad) |
| oh-my-claudecode | Multi-agent harness for Claude Code | Role separation, Ralph loop | Bounded loops beat one giant prompt | [repo](https://github.com/Yeachan-Heo/oh-my-claudecode) |
| claw-multi-ai-orchestrator | Claude + Codex + Gemini delegation layer | Prompt routing, supervisor daemon, cache optimizer | Failover and routing are product features | [repo](https://github.com/jolulo/claw-multi-ai-orchestrator) |
| AstrBot | IM bot framework with many adapters | Plugin ecosystem, one-click QQ bot | Channel coverage is a moat | [repo](https://github.com/AstrBotDevs/AstrBot) |
| LangBot | LLM IM bot platform | Multi-platform, plugin pipeline | A good adapter layer is reusable | [repo](https://github.com/langbot-app/LangBot) |
| chatgpt-on-wechat | WeChat chatbot bridge | Broad personal WeChat reach | Personal WeChat is a distribution channel, not a platform | [repo](https://github.com/zhayujie/chatgpt-on-wechat) |
| Dify | LLM app/workflow platform | Visual workflows, tools, RAG | Known workflows are a different product | [repo](https://github.com/langgenius/dify) |
| Coze | Bot/workflow platform | Fast bot creation, channels | Low-code is complementary, not a competitor | [site](https://www.coze.com) |
| n8n | Automation workflow engine | 400+ integrations, self-hosted | Integrations are valuable; do not rebuild them | [repo](https://github.com/n8n-io/n8n) |
| A2A Registry | Agent card discovery | Skills, endpoints, auth, signed cards | Use Agent Cards as the profile schema | [site](https://www.a2a-registry.org) |
| MCP | Agent-to-tool protocol | Standard tool discovery and invocation | Tools belong to the agent; A2A belongs to the dispatcher | [site](https://modelcontextprotocol.io) |
| Hermes Agent | Personal agent with self-evolving skills | Skill generation, consolidation, audit | Skills can improve without fine-tuning | [repo](https://github.com/NousResearch/hermes-agent) |

## DeepSeek Super-agent

**Why it matters:** It is the closest public design to Steward's "always-on dispatcher" idea.

**Shape**

```text
Source → Trigger → Thread → Eval → Mandate → Ticket → Assignment → Executor
```

- A long-lived Router session.
- One Worker session per ticket.
- Deterministic admission table first; model judgment only for inferred candidates.
- `off` / `observe` / `auto` accept modes.
- Ticket + Mandate: the work item and the authorization snapshot.
- Executor runs in a subprocess with a worktree.

**What to borrow**

- The trust ladder: observe first, review, then auto.
- The separation between "who may ask" and "what may run".
- The ticket as the durable object.
- The attention budget: short messages, one sentence by default.
- Durable writes before side effects.

**What not to copy**

- The single-repository, coding-only scope.
- The assumption that a GitHub issue/PR is the primary interface.
- The research-prototype security posture (`danger-full-access`); Steward must be safer by default.

## dsh-super-agent

**Why it matters:** A community implementation that makes the design executor-agnostic and adds
practical approval UX.

**Highlights**

- Any CLI agent can be a worker: Claude Code, Codex, opencode, aider, custom shell.
- One-digit approval in WeChat.
- Hash-chain ledger for every decision.
- Speculative execution with a human delivery gate.
- Observe mode records `would accept`.

**What to borrow**

- The approval UX: a single digit is enough.
- The ledger as evidence, not just logs.
- The executor boundary: a subprocess, not an in-process function.

## OpenClaw

**Why it matters:** The most complete open-source personal AI gateway.

**Highlights**

- One Gateway process owns channels, sessions, agents, tools, and auth.
- 77+ channel integrations.
- Multi-agent routing by channel/account/peer.
- Subagents with isolated context and restricted tools.
- Agent Teams and agent-to-agent messaging.
- Skills as Markdown packages, hot-loaded.

**What to borrow**

- The Gateway-as-control-plane architecture.
- Channel abstraction and per-channel access policies.
- Pairing/allowlist defaults.
- Subagent isolation and tool surface restrictions.

**What not to copy**

- Static bindings as the only routing mechanism. Steward needs capability-based routing.
- A single assistant persona as the product center. Steward is a dispatcher, not a chatbot.

## cc-connect

**Why it matters:** The most practical channel bridge for the Chinese IM ecosystem.

**Highlights**

- 13 platforms, including WeChat personal, WeCom, Feishu, DingTalk, QQ, QQ Bot.
- 15+ agents, including Claude Code, Codex, Gemini, Cursor, OpenCode, Qoder.
- Project model: one working directory + one agent.
- Slash commands for sessions, models, modes, directories, cron.
- Multi-bot relay.
- Active release cadence and a large user base.

**What to borrow**

- The adapter layer. Use it for the MVP instead of rebuilding.
- The project/session model, but add a ticket layer on top.
- The operational knowledge: beta channels, reconnection, quotas, media handling.

**What not to copy**

- Per-project routing as the only routing model.
- Treating a chat session as the unit of work.

## Claude Code and Codex multi-agent primitives

**Why they matter:** They define what a single vendor can do natively.

**Claude Code**

- Subagents: workers inside one session.
- Agent view: many background sessions.
- Agent teams: a lead session with a shared task list.
- Dynamic workflows: a JavaScript script orchestrates many subagents; intermediate state lives in
  the script, not the model context.

**Codex CLI**

- Multi-agent v2: TOML-defined roles, different models per role.
- `/agent` to inspect and steer threads.

**What to borrow**

- The "who holds the plan" framing: model-held vs code-held plans.
- Hard concurrency and total-agent limits.
- Role-specific models and tools.

**What not to copy**

- Vendor lock-in. Steward must treat Claude Code and Codex as peers.

## A2A and MCP

**Why they matter:** They are the standards for capability discovery and tool access.

- **MCP:** agent-to-tool. Discovery via `server/discover` and `tools/list`.
- **A2A:** agent-to-agent. An Agent Card at `/.well-known/agent-card.json` describes skills,
  endpoints, modalities, and auth.
- **Registry:** indexes cards for capability search.

**What to borrow**

- Use the Agent Card as the long-term profile schema.
- Separate tool access (MCP) from delegation (A2A).
- Do not add A2A until there is more than one independently deployed agent.

## What the prior art says about the gap

1. **Gateways are solved.** cc-connect, OpenClaw, AstrBot, and LangBot cover channels well. Do not
   compete there.
2. **Coding orchestration is crowded.** Agent Orchestrator, Bernstein, Cloudroom, amux, Claude Squad,
   and others cover parallel coding. Do not compete there.
3. **Proactive admission is new.** DeepSeek's Super-agent is the clearest public design. It is
   coding/GitHub-specific.
4. **Cross-vendor capability routing is missing.** Most routers pick a model or a static agent, not
   a profile based on task capability.
5. **Non-coding tasks are underserved.** Most orchestration assumes a repository and a diff.

Steward's opening is the combination: cross-vendor, capability-based, ticket-centric, and usable
from ordinary chat apps.

## 2026-12-16 research round: orchestrator-worker + native session primitives

**Anthropic's multi-agent research system (orchestrator + parallel workers)**

- A lead agent decomposes a task, spawns workers with *fresh* context windows, and synthesizes
  distilled results.
- Reported +90.2% over a single-agent baseline on its internal research eval; ~15× chat tokens,
  ~4× a single agent. Token usage alone explained ~80% of variance.
- Wins on breadth-first, independent subtasks; loses on tightly coupled work (coding, single
  proof). Failure modes: vague delegation, orchestrator drift, duplicated work, worker prompt
  injection surface.
- Lesson for Steward: the compression is the point — workers must return short structured
  results; the front desk should never inherit intermediate tool output.

**Claude Code native session primitives (v2.1.251, verified locally)**

- `claude -p --output-format json` returns `session_id`, `result`, `total_cost_usd`,
  `is_error`, usage and `contextWindow`; the session id can be stored on the ticket.
- `--resume <id>` continues a past session; `--fork-session` branches it with a new id;
  `--session-id <uuid>` pins a new session id.
- `claude --bg` / `claude agents --json` / `claude attach|logs|stop|rm` expose native background
  sessions; agent view can fork a conversation into a background copy (`/fork`).
- Auto-compaction: `autoCompactEnabled` (default true), `autoCompactWindow` /
  `--autocompact` / `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (100K–1M tokens). On 2.1.251 the default
  trigger sits near the model's context limit (~967K tokens on a 1M model). Issue #75335 asks
  for a user-configurable percentage because quality degrades well before the window is full.
- Known bugs exist around background-agent resume races (#70170, #84270), so Steward does not
  depend on `--bg` for its worker lifecycle; it runs its own detached `claude -p` and records
  session ids on tickets.

**Byte limits vs token limits**

- Alibaba DashScope (used by this reference deployment) rejects request bodies over 16 MB
  (`400 Exceeded limit on max bytes to request body : 16777216`). A session with 25 screenshots,
  PDF chunks, and long tool dumps reached that limit while its token count was still far below
  the compaction trigger. Byte-heavy content (images/PDF/tool output) makes token-based
  compaction insufficient as a sole safeguard.
- Sources: Anthropic "How we built our multi-agent research system" (2025-06); Claude Code
  docs (sessions, agent view, model configuration); Claude Code issues #75335, #70170, #75037.