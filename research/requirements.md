# Requirements (candidate)

> Status: pre-implementation. These are candidates, not commitments. Move accepted items into
> `docs/` or an issue, then remove them here.

## User stories

- **US1:** As a user on my phone, I send a vague request in WeChat and Steward figures out what
  kind of work it is.
- **US2:** As a user, I do not want to choose between Claude Code, Codex, Gemini, or DSH for every
  task.
- **US3:** As a user, I want to see what Steward *would* do before it is allowed to act.
- **US4:** As a user, I want to approve an irreversible action with one short reply.
- **US5:** As a user, I want a task to survive an agent crash, a terminal restart, or a model
  switch.
- **US6:** As a user, I want to start a task in WeChat, review it in Feishu, and approve it in
  DingTalk without losing context.
- **US7:** As a user, I want to know what a task cost and why it chose that agent.
- **US8:** As a user, I want a single command that stops everything.

## Requirements

| ID | Requirement | Why | Priority | Status |
|---|---|---|---|---|
| R01 | One entry point across channels | The user should not remember which app maps to which agent | P0 | seed |
| R02 | Normalize inbound messages into a common envelope | The core should not depend on platform JSON | P0 | seed |
| R03 | Classify intent and risk | Routing needs to know what kind of task this is | P0 | seed |
| R04 | Ask at most three clarifying questions | Too many questions defeats the purpose | P0 | seed |
| R05 | Compile a structured Task Brief | A worker needs goal, context, constraints, acceptance | P0 | seed |
| R06 | Maintain a capability registry of profiles | Routing needs to know who can do what | P0 | seed |
| R07 | Apply deterministic filters before semantic ranking | Permissions and availability should not be model guesses | P0 | seed |
| R08 | Rank candidates by skill, cost, health, and queue | The cheapest capable agent should usually win | P0 | seed |
| R09 | Persist a durable Ticket ledger | Sessions are disposable; work is not | P0 | seed |
| R10 | Isolate each assignment in a workspace/worktree | Prevent cross-task contamination | P0 | seed |
| R11 | Provide an observe mode | Trust must be earned before autonomy | P0 | seed |
| R12 | Enforce allowlists and explicit-vs-inferred admission | Prevent prompt injection from granting authority | P0 | seed |
| R13 | Enforce hard budgets per ticket | Prevent runaway cost | P0 | seed |
| R14 | Require approval for irreversible actions | External sends, deletes, purchases, merges | P0 | seed |
| R15 | Verify results against acceptance criteria | Workers can claim success incorrectly | P1 | seed |
| R16 | Escalate failures: retry → switch → split → ask | Avoid infinite loops | P1 | seed |
| R17 | Continue a ticket across channels | Users move between apps | P1 | seed |
| R18 | Accept multimodal input | Screenshots, voice notes, files are common | P1 | seed |
| R19 | Support one-tap approve/reject/reassign/stop | Faster than a web UI | P1 | seed |
| R20 | Default to silence unless done/blocked/decision | Protect attention | P1 | seed |
| R21 | Save recurring requests as routines | Reduce repeated brief compilation | P2 | seed |
| R22 | Detect capability gaps and suggest a profile/skill | Do not silently use the wrong agent | P2 | seed |
| R23 | Check agent health before dispatch | Auth, quota, version, dependencies | P1 | seed |
| R24 | Append-only audit and replay/fork | Debugging and accountability | P1 | seed |
| R25 | Keep credentials and execution local | Privacy and control | P0 | seed |
| R26 | Support CLI, ACP, MCP, and GUI agents | Heterogeneous local stack | P0 | seed |
| R27 | Per-group policies for group chats | Avoid noise and data leaks | P1 | seed |
| R28 | Show cost per ticket and per profile | Make trade-offs visible | P2 | seed |
| R29 | Simulate a policy change before applying it | Avoid surprise revocations | P2 | seed |
| R30 | Provide an explicit human-handoff state | Some tasks need a person | P1 | seed |

## Non-goals for the MVP

- Training or fine-tuning models.
- Replacing Claude Code, Codex, DSH, OpenClaw, or Hermes.
- A general-purpose workflow engine.
- Multi-tenant SaaS, billing, or organization management.
- A full web IDE.
- Automatic merging without human review.

## Open questions

- Which channel should be first? Feishu gives the richest feedback; WeChat is the most personal.
- Is `Profile` the right domain word, or should it be `Specialist`?
- Does the first version need a reviewer agent, or are scripts enough?
- How much of the Agent Card can be inferred from `--help` and existing config?
- What is the minimum viable UI: chat only, or chat plus a local ticket panel?