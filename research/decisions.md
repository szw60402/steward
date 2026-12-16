# Decisions

Architecture decisions and the reasoning. Keep them short. Supersede rather than rewrite.

## D01 — Ticket-centric, not session-centric

**Date:** 2026-12-11
**Status:** accepted

A Session is a model conversation; a Ticket is the work. Sessions are disposable. The ticket,
mandate, assignments, events, and artifacts are durable.

**Consequence:** SQLite (or an append-only log) is required from the first version. A chat session
can never be the source of truth.

## D02 — The channel is transport, not permission

**Date:** 2026-12-11
**Status:** accepted

The IM platform decides whether a message can arrive. Steward decides what the agent may touch.
WeChat personal, Feishu, DingTalk, QQ, and WeCom have different permission models; do not leak those
differences into the core policy.

**Consequence:** A channel adapter must not be able to grant a tool or a path. Policy lives in the
dispatcher.

## D03 — Reuse a channel gateway for the MVP

**Date:** 2026-12-11
**Status:** accepted

Do not rebuild WeChat/Feishu/DingTalk/QQ adapters. Reuse cc-connect or OpenClaw as the channel
layer. Build Steward as a separate dispatcher that talks to the gateway.

**Consequence:** The first version may be a service plus a gateway, not a single binary. The
dispatcher is the product.

## D04 — Observe before auto

**Date:** 2026-12-11
**Status:** accepted

Proactive or inferred work starts in `observe` mode: record `would_accept` and the projected cost,
execute nothing. Move to `auto` only after reviewing the trail.

**Consequence:** The ledger needs a decision record even when no work runs.

## D05 — Structured Task Brief, not black-box prompt rewriting

**Date:** 2026-12-11
**Status:** accepted

Preserve the user's original request verbatim. Compile goal, context, constraints, acceptance,
deliverable, and budget. List assumptions. Never invent requirements.

**Consequence:** The brief is inspectable and diffable. The user can correct one assumption instead
of rewriting the whole prompt.

## D06 — Two-stage routing

**Date:** 2026-12-11
**Status:** accepted

First apply deterministic filters: permissions, modalities, health, cost, concurrency. Then rank the
remaining profiles semantically by skills and recent success.

**Consequence:** A model is never the only gate for a security decision. If no profile matches,
return `no_capable_agent` instead of falling back silently.

## D07 — Profile, Session, Ticket are separate words

**Date:** 2026-12-11
**Status:** accepted

- Profile: a persistent specialist.
- Session: a conversation context.
- Ticket: a unit of work.

**Consequence:** The UI and the API must not use these words interchangeably. A profile can have
many sessions; a ticket can have many assignments.

## D08 — SQLite for the first ledger

**Date:** 2026-12-11
**Status:** accepted

SQLite is enough for a single user or a small team. It gives transactions, indexes, and a simple
backup story.

**Consequence:** The schema should be portable to Postgres later. Avoid SQLite-only features in the
domain layer.

## D09 — MIT license

**Date:** 2026-12-11
**Status:** accepted

Use MIT for the initial public repository. It is simple and permissive.

**Consequence:** The copyright holder is the repository owner, not an AI tool. Contributions are
inbound under MIT.

## D10 — Name: Steward

**Date:** 2026-12-11
**Status:** accepted

"Steward" conveys resource management, delegation, supervision, and budget. It is short and easy to
remember. The Chinese subtitle is "智能体总管".

**Consequence:** The repository is `steward`; the fallback handle is `agent-steward`.

## Open decisions

- First runtime language: TypeScript or Go.
- First channel: Feishu or WeChat personal.
- Whether the first version needs a reviewer profile.
- Whether to expose Steward itself as an MCP server.
- How to evaluate routing quality without a labeled dataset.

## D11 — Front desk and workers are two different roles

**Date:** 2026-12-16
**Status:** accepted

The chat-facing Steward session is a **front desk**: it answers lightweight turns immediately
(1–3 sentences) and delegates anything heavy (≥2 steps, >30 s, big reads, edits, searches) to a
background worker. It never blocks on heavy work and never dumps a giant final reply.

**Consequence:** the front desk window stays thin; its context grows slowly. Slow replies and
"thunderous final message" become protocol violations rather than tuning problems.

## D12 — Workers run detached and push results

**Date:** 2026-12-16
**Status:** accepted

A dispatched ticket is executed by a detached worker process (`queued` → `running` →
`completed`/`failed`). Completion is delivered to the chat as a short push message; the full
result and log stay on the ticket. The front desk does not poll or wait.

**Consequence:** the ledger must be safe for concurrent writers (lock file + atomic rename), and
push delivery must be best-effort because the ticket remains the source of truth.

## D13 — Reuse past windows explicitly, default to fresh workers

**Date:** 2026-12-16
**Status:** accepted

A worker can start fresh, resume a past session (`--resume <id>`), or fork it
(`--resume <id> --fork-session`). Past windows come from the cc-connect session index and Claude
Code's per-project transcripts. Default is a new worker with a compact Task Brief; resume is for
true continuations, fork for branching without mutating the original.

**Consequence:** old, large windows are not resumed casually — they reintroduce bloat/latency and
can breach third-party request-body limits before compaction runs. A session listing command is
part of the runtime so the choice is based on real metadata (size, mtime, message count).

## D14 — Rely on auto-compact, drop the 30-minute idle reset, but lower the window

**Date:** 2026-12-16
**Status:** accepted

Claude Code compacts automatically (default on), so the 30-minute idle session reset is disabled
(`reset_on_idle_mins = 0`) and continuity is kept. However auto-compact is token-based and can
fire too late: a real session hit DashScope's 16 MB request-body limit long before the ~1M token
trigger. So the compaction window is lowered (400K tokens), durable state lives in tickets/files,
and the front desk never accumulates big outputs.

**Consequence:** long-lived sessions stay usable, but the system must not treat compaction as a
memory guarantee. Recovery is "read the ticket/files", not "hope the summary kept it".

## D15 — Parent/child tickets for big projects, workspace lock by default

**Date:** 2026-12-16
**Status:** accepted

Large projects are split into child tickets (`parent` field) executed by multiple workers.
Parallel workers are only safe when they do not write the same files: the runtime takes a
per-workspace lock by default and requires an explicit `--parallel` override.

**Consequence:** tightly coupled work stays in one worker; parallel fan-out is reserved for
independent subtasks (the case where orchestrator-worker actually wins).

## Superseded

None yet.