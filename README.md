# Steward

**A chief-of-staff for your local AI agents.**

Steward turns a vague chat message into a scoped task, routes it to the right agent or profile,
supervises the run, and reports back — without making you choose the tool.

> **Status: early design + local reference runtime.** This repository holds the architecture,
> platform research, and configuration examples. A local single-user reference runtime
> (`steward` 0.2.0, Node.js) is running privately; it is not yet published here.
> See [ROADMAP](docs/roadmap.md) and the v0.2 runtime model in
> [docs/frontdesk-worker.md](docs/frontdesk-worker.md).

---

## The problem

You already have several capable agents:

- Claude Code, Codex, Gemini CLI, DeepSeek Harness, OpenClaw, Hermes, Cursor, ...
- each with its own terminal, session, profile, permissions, and cost model.

The human becomes the router. You decide which agent to open, rewrite the request for that agent,
watch it run, copy the result somewhere else, and remember what happened. That does not scale.

Chat apps are where the request actually arrives — WeChat, WeCom, Feishu, DingTalk, QQ — but a chat
window is only a transport. It does not know which agent is good at what, what a task is allowed to
touch, or how much it should cost.

## The idea

Steward is a local-first dispatcher that sits between your chat apps and your agents.

1. Receive a message from a chat channel.
2. Normalize it into a channel-agnostic envelope.
3. Understand the intent; ask at most a few clarifying questions.
4. Compile a structured **Task Brief**.
5. Match the brief against a **capability registry** of agent profiles.
6. Create a durable **Ticket** and dispatch it to the best available agent.
7. Supervise progress, budget, retries, and acceptance.
8. Render the result back to the originating channel.

The user should be able to say:

> "Check why yesterday's deployment is slow, and fix it if it is obvious."

...and let Steward choose whether that means Claude Code, Codex, a browser agent, or a human.

## Core concepts

| Concept | What it is | Lifetime |
|---|---|---|
| **Profile** | A persistent specialist role: skills, tools, working directory, permissions, cost tier, concurrency, health. | Long-lived |
| **Session** | A continuous conversation context for one profile. | Minutes to hours |
| **Ticket** | A unit of work: goal, constraints, acceptance criteria, mandate, assignments, artifacts, status. | Until the outcome is settled |

A Ticket must be able to outlive a Session, a process restart, and an agent switch. This is the
single most important design decision in Steward.

## Architecture

```text
┌─────────────────────────────────────────────────────────────────────┐
│ Channels                                                            │
│ WeChat (ClawBot/iLink) · WeCom · Feishu · DingTalk · QQ             │
└───────────────────────────────┬─────────────────────────────────────┘
                                │ normalized message envelope
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Intake & Admission                                                  │
│ allowlist · explicit vs inferred · observe/auto · dedupe · limits   │
└───────────────────────────────┬─────────────────────────────────────┘
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Intent & Task Brief Compiler                                        │
│ classify · clarify (≤3 questions) · structured brief · assumptions  │
└───────────────────────────────┬─────────────────────────────────────┘
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Capability Registry & Router                                        │
│ deterministic filters → semantic match → profile/session selection  │
└───────────────────────────────┬─────────────────────────────────────┘
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Ticket Ledger (SQLite)                                              │
│ ticket · mandate · assignment · events · artifacts · status         │
└───────────────────────────────┬─────────────────────────────────────┘
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Executors                                                           │
│ Claude Code · Codex · Gemini CLI · DSH · OpenClaw · Hermes · ACP/MCP│
└───────────────────────────────┬─────────────────────────────────────┘
                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│ Supervisor & Verifier                                               │
│ progress · timeout · retry · escalate · acceptance · kill switch    │
└───────────────────────────────┬─────────────────────────────────────┘
                                ▼
                        Reply renderer
```

See [docs/architecture.md](docs/architecture.md) for the detailed design.

### Runtime model v0.2 — fast front desk + async workers

The chat-facing session is a **front desk**: it replies to lightweight turns immediately and
delegates anything heavy to a **background worker** (`claude -p`, own context window, own
session id). Workers can be new, can resume a past conversation (`--resume`), or fork it
(`--fork-session`); large projects fan out into child tickets. Results are written to the
ticket ledger and pushed back as one short message — the front desk never blocks and never ends
with a single giant reply.

Auto-compaction replaces scheduled idle session resets, **but** compaction is token-based:
third-party gateways can impose byte-based request-body limits (e.g. 16 MB) that trigger first.
The model therefore lowers the compaction window and keeps durable state in tickets/files.
See [docs/frontdesk-worker.md](docs/frontdesk-worker.md).

## What makes Steward different

- **Not another chat bridge.** cc-connect and OpenClaw already move messages well. Steward decides
  *which agent* should receive the task.
- **Not another coding orchestrator.** Coding orchestrators fan out a known task into parallel
  worktrees. Steward starts one step earlier: a vague human request that has not been decomposed.
- **Not a model router.** Model routers pick a model for one request. Steward picks an agent,
  profile, and session, then supervises a ticket.
- **Not a prompt rewriter.** Steward compiles a structured brief and preserves the user's original
  words, constraints, and acceptance criteria. It does not invent requirements.
- **Ticket-centric.** The work item is durable; the agent session is disposable.

## Target channels

| Channel | Role | Notes |
|---|---|---|
| WeChat personal (ClawBot/iLink) | Everyday personal entry | DM-first; 24h push window; no group access; narrow platform permissions |
| WeCom | Enterprise WeChat | Groups, proactive messages, CLI/MCP office capabilities |
| Feishu | Richest agent platform | Cards, granular scopes, docs/calendar/tasks, groups and DMs |
| DingTalk | Workflow-heavy organizations | Stream mode, cards, approvals, OA |
| QQ | C-end and community reach | Groups/channels, rich media, stricter review and proactive limits |

See [docs/platform-matrix.md](docs/platform-matrix.md) for the modality and permission comparison.

## Target agents

- Claude Code
- OpenAI Codex
- Gemini CLI
- DeepSeek Harness (`dsh`)
- OpenClaw
- Hermes
- Cursor Agent
- any ACP/MCP-compatible agent

Agent profiles are described by an **Agent Card**. See
[examples/agent-card.yaml](examples/agent-card.yaml).

## Repository layout

```text
docs/
  architecture.md       Detailed system design
  frontdesk-worker.md   v0.2 runtime model: front desk + async workers, pitfalls
  platform-matrix.md    Channel modalities, permissions, and limits
  research.md           Prior art and what to borrow
  roadmap.md            Milestones and MVP scope
examples/
  agent-card.yaml       Example capability registry
  config.yaml           Example dispatcher configuration
research/
  README.md             Living research notebook (temporary)
  requirements.md       Candidate requirements and user stories
  pain-points.md        Things that hurt; workarounds; possible fixes
  ideas.md              Small product ideas
  prior-art.md          Similar projects, highlights, and lessons
  decisions.md          Decisions and reasoning
  sources.md            Links and references
```

The `research/` folder is a scratchpad. It should shrink as items are promoted into `docs/` or
code. See [research/README.md](research/README.md).

## Design principles

1. **The channel is transport, not permission.** The IM platform only decides whether a message
   can arrive. The dispatcher decides what the agent may do.
2. **Host-enforced admission.** A message or document cannot grant itself permission. Start with
   code-level allowlists, then use a model for semantic judgment.
3. **Observe before auto.** In `observe` mode, record what the system *would* dispatch and spend;
   execute nothing. Review the record, then promote rules to `auto`.
4. **Tickets outlive sessions.** Persist the work item before starting the worker. Recover after a
   crash; never rely on a chat session as the source of truth.
5. **Structured briefs, not black-box prompt rewriting.** Preserve the original request and
   acceptance criteria. List assumptions explicitly.
6. **Budgets are hard stops.** Token, time, retry, concurrency, and money limits per ticket.
7. **Everything is auditable and replayable.** Append-only events; replay and fork for debugging.
8. **Local-first.** Credentials, memory, and execution stay on hardware you control.

## Roadmap

- **Phase 1 (MVP):** one channel, static agent cards, manual `/dispatch`, SQLite ticket ledger,
  text replies.
- **Phase 2:** intent classification, Task Brief compiler, semantic routing, `observe` mode,
  budgets, one-tap approval, acceptance checks.
- **Phase 3:** multi-channel continuity, multimodal inputs, group support, A2A Agent Cards,
  GUI agents, automatic capability discovery.

See [docs/roadmap.md](docs/roadmap.md).

## Contributing

This is an early design repository. Issues and design discussions are welcome. If you want to
implement a piece, open an issue first so we can keep the scope small and the architecture coherent.

Please do not commit credentials, tokens, private chat logs, or customer data.

## License

MIT. See [LICENSE](LICENSE).

---

## 中文简介

**Steward（智能体总管）** 是一个跨厂商的本地智能体调度器。

你在微信、飞书、钉钉、QQ 里只说一句模糊的需求，Steward 负责把它整理成结构化任务书，
按能力、权限、成本和可用性选择最合适的 Agent/Profile，派发任务、监督执行、验收结果，
最后把结果回到原来的聊天窗口。

它不是另一个聊天桥，也不是另一个编码编排器。它补的是中间那层：
**模糊意图 → 任务书 → 能力匹配 → 工单分发 → 监督验收**。

核心设计：
- **Profile / Session / Ticket 三分**：角色长期存在，会话是上下文，工单是可追踪的工作项。
- **权限在调度器，不在 IM**：聊天平台只负责消息进出。
- **先观察再自动**：`observe` 模式先记录“本来会派给谁、本来会花多少”，再开自动。
- **结构化任务书**：保留用户原话、约束和验收标准，不做黑盒提示词扩写。
- **工单账本**：SQLite 持久化，支持重试、恢复、审计和回放。
- **硬预算**：token、时长、重试、并发、金额都有上限。

当前仓库记录架构与调研；另有一个本地单用户的参考运行时（steward 0.2.0，Node.js）在私有环境运行。
v0.2 运行时模型：**前台管家秒回 + 后台 worker 异步执行**——管家只处理轻量对话，重活派给
独立上下文的 worker（可新开、`--resume` 复用旧窗口、`--fork-session` 分叉），结果写进工单账本并推送
一条短消息。用 Claude Code 自动压缩替代 30 分钟空闲重置，但注意自动压缩按 token 触发，第三方网关
可能有字节级请求体上限（如 16 MB），所以同时调低压缩窗口并把状态落在工单/文件里。
详见 [docs/frontdesk-worker.md](docs/frontdesk-worker.md)。