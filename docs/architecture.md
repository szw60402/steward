# Architecture

> Status: design draft. This document describes the intended runtime; it is not a description of
> shipped code.

## 1. Goals and non-goals

### Goals

- Let a user express a vague request in a chat app and have it routed to the right local agent.
- Keep the human in control of permissions, budget, and irreversible actions.
- Make every dispatch durable, auditable, and recoverable.
- Work across heterogeneous agents (CLI, ACP, MCP, GUI) and heterogeneous chat channels.
- Keep credentials and execution local by default.

### Non-goals

- Training or hosting models.
- Replacing the agent harness (Claude Code, Codex, DSH, OpenClaw, ...).
- Reimplementing every chat adapter. Use cc-connect or OpenClaw where possible.
- Becoming a general-purpose workflow engine. If a workflow is known up front, use a workflow tool.

## 2. Domain model

```text
Source ──▶ Trigger ──▶ Thread
                        │
                        ▼
                     Decision ──▶ Mandate
                        │
                        ▼
                     Ticket ──▶ Assignment ──▶ Worker Session
                        │
                        ├── Events (append-only)
                        ├── Artifacts
                        └── Status
```

### Profile

A persistent specialist. It owns:

- identity and display name
- skills and example tasks
- tools and MCP servers
- modalities (text, image, audio, video, file)
- working directory / workspace
- permission policy
- cost tier and concurrency limit
- health check and authentication state

### Session

A continuous conversation context for one profile. Sessions are cheap to create and safe to
discard. A Ticket may use several Sessions over its lifetime.

### Ticket

The durable unit of work. A Ticket owns:

- `goal`, `constraints`, `acceptance_criteria`, `deliverable`
- `mandate`: who authorized it, under which policy version, with which scope
- `assignments`: one or more dispatches to workers
- `events`: append-only state changes
- `artifacts`: files, links, diffs, reports
- `status`: `open`, `running`, `blocked`, `review`, `done`, `cancelled`, `failed`

### Mandate

An immutable authorization snapshot. It records:

- requester identity and channel
- policy version
- scope (workspace, tools, external actions)
- strength (`explicit` or `inferred`)
- matching rules

When a closed Ticket resumes, the mandate is revalidated against the current policy. Weakening a
rule can revoke a resumption.

## 3. Layers

### 3.1 Channel layer

Adapters for WeChat personal (ClawBot/iLink), WeCom, Feishu, DingTalk, and QQ.

Each adapter normalizes inbound content into a common envelope:

```json
{
  "channel": "feishu",
  "account_id": "...",
  "conversation_id": "...",
  "message_id": "...",
  "sender": { "id": "...", "display_name": "..." },
  "content": [
    { "type": "text", "text": "..." },
    { "type": "image", "path": "..." }
  ],
  "reply_to": "...",
  "raw": {}
}
```

Outbound rendering is capability-aware:

- rich card if the channel supports it;
- markdown if supported;
- otherwise plain text with attachments;
- never assume a button, thread, or edit API exists.

### 3.2 Intake and admission

Two stages:

1. **Deterministic fast path.** Allowlists, source rules, explicit mention, dedupe, rate limits.
2. **Semantic slow path.** Only when the event is an inferred candidate and a rule allows it.

Accept modes:

- `off`: ignore inferred work.
- `observe`: evaluate and record `would_accept`, execute nothing.
- `auto`: accept a positive assessment and create a Ticket.

Explicit requests from allowed humans work in every mode.

Bots may produce inferred candidates only if listed. A bot can never create an explicit request or
cancel a ticket.

### 3.3 Intent and Task Brief

The router should ask at most three clarifying questions. If the request is still ambiguous but the
risk is low, choose a default profile and state the assumption. If the risk is high, stop and ask.

The Task Brief is a structured object, not an inflated prompt:

```yaml
goal: "Fix the slow deployment from yesterday"
original_request: "..."
context:
  - "repo: acme/api"
  - "deploy log: artifacts/deploy-2026-12-10.log"
constraints:
  - "Do not change the public API"
  - "Keep the change under 200 lines"
acceptance:
  - "Deployment completes in under 5 minutes locally"
  - "Existing tests pass"
deliverable: "A pull request with a short explanation"
budget:
  max_tokens: 150000
  max_wall_minutes: 30
  max_retries: 2
assumptions:
  - "The slowdown is in the build step, not the database"
```

Rules:

- preserve `original_request` verbatim;
- never invent constraints or acceptance criteria;
- list assumptions;
- keep the brief short enough for a worker to read.

### 3.4 Capability registry

Each Profile publishes an Agent Card. Start with a local YAML file; later support A2A Agent Cards
and a registry.

```yaml
id: claude-code
display_name: Claude Code
kind: cli
command: claude
skills:
  - code-review
  - refactor
  - multi-file-edit
  - test-writing
modalities: [text, image, file]
permissions:
  filesystem: workspace
  shell: approval
  network: ask
cost_tier: subscription
concurrency: 1
health:
  command: claude --version
  timeout_seconds: 10
```

The registry should also record:

- last successful run;
- current queue depth;
- auth state;
- version;
- known limitations.

### 3.5 Router

Routing is two-stage:

1. **Deterministic filters**
   - Does the profile support the required modalities?
   - Does the policy allow the required tools and paths?
   - Is the profile healthy and authenticated?
   - Is the cost tier within the ticket budget?
   - Is concurrency available?

2. **Semantic ranking**
   - Match required skills against profile skills.
   - Prefer recent success on similar tasks.
   - Prefer the cheapest profile that clears a quality threshold.
   - Tie-break by queue depth and latency.

If no profile matches, return `no_capable_agent` and propose an install or a new skill. Do not
silently fall back to the default agent.

### 3.6 Ticket ledger

SQLite is enough for a single-user or small-team deployment.

Core tables:

- `tickets`
- `mandates`
- `assignments`
- `events` (append-only)
- `artifacts`
- `profiles`
- `policies`

Write the intent before the side effect. On restart, replay `events` to reconstruct state. Retries
create new assignments while preserving the ticket, workspace, and artifacts.

### 3.7 Executors

Adapters for:

- Claude Code (`claude -p`, print/JSON mode)
- Codex (`codex exec`)
- Gemini CLI (`gemini -p`)
- DeepSeek Harness (`dsh`)
- OpenClaw (gateway/subagent API)
- Hermes
- ACP agents
- MCP tools
- GUI agents via accessibility or computer-use APIs

Each assignment gets:

- its own workspace or git worktree;
- a scoped environment;
- a timeout;
- a budget;
- a kill switch.

### 3.8 Supervisor and verifier

The supervisor owns the loop:

- poll progress and heartbeat;
- enforce timeout and budget;
- retry transient failures;
- switch profiles on repeated failure;
- escalate to a human when the ticket is blocked or the action is irreversible;
- run acceptance checks;
- optionally ask a separate reviewer agent to verify.

Never accept "done" from the worker alone. Acceptance criteria belong to the ticket.

### 3.9 Reply renderer

Render the result for the originating channel:

- short summary first;
- link to the full ticket;
- attachments when supported;
- one-tap actions (`approve`, `reject`, `reassign`, `stop`).

Default to silence unless the ticket is done, blocked, or needs a decision.

## 4. Cost control

- Route and admit with a cheap model or deterministic rules.
- Compile briefs and verify results with a strong model.
- Give every ticket a hard budget: tokens, wall time, retries, concurrency, money.
- Prefer subscription-backed agents for heavy work; use API calls for light work.
- Summarize handoffs; do not pass full transcripts.
- Deduplicate events and make dispatch idempotent.
- Start in `observe` mode and review the projected cost before enabling `auto`.
- Keep replies short. Attention is a budget too.

## 5. Security

- Host-enforced admission. Message content cannot grant permission.
- Least privilege for every profile.
- Separate OS users or containers for untrusted work.
- Isolate credentials; never pass provider keys to a worker that does not need them.
- Treat prompt injection as expected input.
- Require human approval for irreversible actions: external sends, purchases, deletions,
  production changes, merges.
- Keep an append-only audit log with policy versions.
- Provide a global kill switch.

## 6. Deployment

Start as a single local process:

```text
stewardd
  ├── channel adapters (reuse cc-connect/OpenClaw)
  ├── SQLite ledger
  ├── profile registry (YAML)
  ├── router
  └── executor adapters
```

Later:

- split the dispatcher from the channel gateway;
- add a web control plane;
- add a hosted mode with per-tenant isolation.

## 7. Open questions

- How much of cc-connect/OpenClaw should be reused vs. reimplemented?
- Should the first runtime be TypeScript, Go, or Python?
- How should cross-channel ticket continuity work when the channels have different identity models?
- When is A2A worth the overhead for local agents?
- How do we evaluate routing quality without a labeled dataset?