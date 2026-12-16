# Roadmap

> Status: early design. Dates are intentions, not promises.

## Guiding rule

Ship a narrow, trustworthy dispatcher before adding channels or autonomy. A system that reliably
does one thing with a clear audit trail is more valuable than a demo that touches everything.

## Phase 0 — Design (current)

- [x] Write the architecture and domain model.
- [x] Survey the platform matrix and prior art.
- [x] Define the Agent Card and Task Brief schemas.
- [ ] Validate the model with 5–10 real personal tasks.
- [ ] Choose the first runtime language and channel base.

**Exit criteria:** a concrete MVP scope and a list of what is explicitly out of scope.

## Phase 1 — Manual dispatcher (MVP)

**Goal:** a working local loop from one chat channel to one of several agents, with a durable
ticket and a manual dispatch command.

- [x] Channel adapter: reuse cc-connect for WeChat + Feishu (or one of them).
- [x] Static Agent Cards for 3–4 local agents.
- [~] SQLite ticket ledger — reference runtime uses a locked JSON ledger for now.
- [x] `/dispatch <profile> <request>` command.
- [x] Text-only reply rendering.
- [x] Basic ticket status: open, running, done, failed.
- [ ] A kill switch.

**2026-12-16 reference runtime additions (v0.2):**

- [x] Front desk / worker split: instant front-desk replies, detached background workers.
- [x] Completion push via the chat bridge; full result kept on the ticket.
- [x] Session reuse: list past windows; `--resume`, `--fork-session`, and per-ticket
  `session_id`/cost capture (`--output-format json`).
- [x] Parent/child tickets + per-workspace lock (`--parallel` override).
- [x] Idle session reset removed in favour of auto-compact + a lower compaction window;
  documented the byte-limit pitfall in [frontdesk-worker.md](frontdesk-worker.md).

**Not in scope:** automatic routing, prompt compilation, proactive work, groups, multimodal input.

**Exit criteria:** 20 real tasks dispatched manually, with no lost tickets and no credential leaks.

## Phase 2 — Smart dispatcher

**Goal:** the user can send a vague request without naming an agent.

- [ ] Cheap-model intent classifier + clarification loop.
- [ ] Structured Task Brief compiler with original request preserved.
- [ ] Deterministic filters + semantic routing over Agent Cards.
- [ ] `observe` mode with a review panel.
- [ ] Per-ticket budgets: tokens, wall time, retries, concurrency, money.
- [ ] One-tap approval in chat.
- [ ] Acceptance checks and an optional reviewer agent.
- [ ] Failure escalation: retry → switch profile → split task → ask human.

**Exit criteria:** 50 tasks, routing accuracy acceptable to the user, no budget overruns, and a
useful `would_accept` review trail.

## Phase 3 — Multi-channel and multi-agent

- [ ] WeCom, DingTalk, and QQ adapters.
- [ ] Cross-channel ticket continuity.
- [ ] Multimodal inputs: image, voice, video, file.
- [ ] Group chat with per-group policies.
- [ ] A2A Agent Card import/export.
- [ ] GUI agent adapter.
- [ ] Capability discovery: propose a new profile or skill when no agent matches.
- [ ] Replay/fork of ticket events.

**Exit criteria:** a task can start in one channel, be approved in another, and finish with a
complete audit trail.

## Phase 4 — Team and hosted mode

- [ ] Multi-user identities and per-user budgets.
- [ ] Tenant isolation.
- [ ] Web control plane.
- [ ] Policy management UI.
- [ ] Evaluation harness for routing quality.

## Success metrics

- **Dispatch accuracy:** percentage of tasks routed to a profile the user would have chosen.
- **Completion rate:** percentage of tickets that reach `done` without human rescue.
- **Cost per completed ticket.**
- **Time to first useful response.**
- **Audit completeness:** percentage of side effects with a ticket, mandate, and acceptance record.
- **User interruption rate:** how often the system asks for help when it did not need to.

## Main risks

| Risk | Mitigation |
|---|---|
| The router becomes the most expensive component | Cheap classifier, deterministic filters, hard budgets |
| Prompt rewriting changes the user's intent | Structured brief, preserve original request, list assumptions |
| A worker claims success without verification | Acceptance criteria and a separate verifier |
| Channel differences leak into the core | Normalize the envelope; capability-aware renderer |
| Credentials leak to workers | Scoped environments; separate OS users/containers |
| Too many agents, no clear choice | Start with 3–4 profiles; add only when a real gap appears |
| Autonomy causes irreversible damage | Observe mode, approvals, sandboxing, kill switch |

## First implementation decision

Do not rebuild the channel layer for the MVP. Reuse cc-connect or OpenClaw, and build the
dispatcher as a separate service that speaks to the chosen gateway. The dispatcher is the product;
the adapters are infrastructure.