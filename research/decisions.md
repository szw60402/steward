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

## Superseded

None yet.