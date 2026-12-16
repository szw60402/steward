# Front desk + async workers (runtime model v0.2)

> Status: implemented as the local reference runtime (2026-12-16). This document records the
> design, the evidence behind it, and the pitfalls found while running it on a real WeChat bridge.

## 1. Why this model

The first steward prototype worked, but the user experience had two concrete failures:

- **Slow replies.** Every request — even "where are we at?" — ran inside one long tool loop and
  only answered at the end.
- **One thunderous final message.** Progress was buffered and dumped in a single long reply.

At the same time the personal assistant ran as one long-lived chat session. It was reset after
30 minutes of inactivity to stop context bloat, which also threw away useful continuity. Heavy
work (reading large files, coding, searching) was executed inside the same session, so its
context grew quickly and every turn re-uploaded the whole history.

The v0.2 model separates the two jobs:

```text
                 lightweight: chat, confirmation, short answers
   user ──▶ Front desk (steward session) ─────────────────────────────▶ reply in 1-3 sentences
                 │
                 │ heavy / multi-step / long-running
                 ▼
            dispatch (ticket ledger, durable)
                 │
                 ▼  detached worker-runner
            Worker session  ──▶  claude -p (new | resume | fork)
                 │                in workspace, own context window
                 │
                 ├─▶ result stored on ticket + run log
                 └─▶ short push message back to the chat channel
```

The front desk never blocks on heavy work. It answers immediately with a ticket id and the worker
pushes the outcome when it finishes.

## 2. Front-desk rules

1. **Fast path stays in the front desk.** Chit-chat, acknowledgement, simple questions, looking up
   something already known, small reads (< ~30 seconds) → answer directly, 1–3 sentences.
2. **Heavy work is delegated immediately.** Anything that reads large files/logs, searches across
   many sources, edits code, runs commands, or takes more than ~30 seconds / two steps →
   `dispatch ... --detach` and nothing else.
3. **No silent waiting.** The front desk replies `已派给 worker #T-xxxx` and ends the turn.
4. **Explicit vs. ambiguous.** A clear request is dispatched without a second confirmation.
   Ambiguous, destructive, or external-side-effect actions ask one short question first.
5. **The front desk keeps its own context thin.** It never reads large files or long tool output.
   It reads ticket summaries only. This is what makes relying on auto-compaction safe.

## 3. Workers

A worker is a normal `claude -p` process with `--output-format json`, started detached from the
workspace recorded on the ticket. It has its own context window, session id, timeout, and log.

### Session reuse

Workers can reuse past conversations in three ways:

| Mode | Command | When |
|---|---|---|
| `new` | (default) | Independent task; fresh context + Task Brief |
| `resume` | `--resume <session-id>` | The task is a direct continuation of that exact window |
| `fork` | `--resume <session-id> --fork-session` | Continue from a window's context without mutating the original |

Past windows are discoverable from two local sources:

- **cc-connect session index** (`~/.cc-connect/sessions/*.json`) — every chat window (`s14`, …)
  with its `agent_session_id`, first user message, message count, last activity.
- **Claude Code transcripts** (`~/.claude/projects/<cwd-slug>/<uuid>.jsonl`) — raw sessions per
  working directory, with title, size, and last modified time.

**Rule of thumb:** default to a new worker with a compact Task Brief. Resume only when the task
truly depends on that window's context, and prefer `fork` when you do not want to alter it.
Resuming a large/stale window reintroduces its bloat and latency — and may exceed a provider's
request-body limit before compaction can run.

### Parallelism and isolation

- Tickets can carry a `parent` id; a large project is split into child tickets executed by
  multiple workers.
- The reference runtime takes a per-workspace lock: only one writing worker per workspace at a
  time. `--parallel` overrides it for tasks whose file sets do not overlap.
- Tickets in different workspaces are independent and can run concurrently.
- The ledger file is protected by a lock file because detached workers update it concurrently.

### Delivery

The detached runner writes the result to the ticket and calls `cc-connect send` with a short
summary (≤ 700 chars) when done. If the push fails, the ticket still holds the full result and
log — the front desk can always `show <ticket>`.

## 4. Context management: auto-compact vs. idle reset

**Question:** if Claude Code compacts automatically, can the 30-minute idle reset be removed?

**Answer:** yes, with caveats — and only when the front-desk session stays thin.

What is true today (verified 2026-12-16 against Claude Code 2.1.251):

- Auto-compaction is built into Claude Code, on by default (`autoCompactEnabled: true`). It
  applies to every Claude Code session, including the one bridged by cc-connect.
- On 2.1.251 its default trigger is derived from the model's context window (~967K tokens on a
  1M-window model). Settings/environment can lower it: `autoCompactWindow` /
  `--autocompact` / `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (100K–1M tokens).
- Compaction is token-based. **Third-party API gateways can impose a byte-based request-body
  limit that trips first.** Observed failure: a long-running homework session grew to ~42 MB of
  history (many screenshots/PDF chunks/tool dumps) and every request was rejected with
  `400 Exceeded limit on max bytes to request body : 16777216` (16 MB, Alibaba DashScope)
  *before* auto-compaction ever fired. The session appeared "full" and could not continue.
- Compaction replaces history with a summary. Fine-grained decisions survive only if they are
  written to durable places (ticket ledger, repo files, CLAUDE.md/memory).

Therefore:

1. **Remove the idle reset** (`reset_on_idle_mins = 0`). Continuity is valuable; the front desk's
   own turns are tiny, so its window grows slowly.
2. **Lower the auto-compact window** (e.g. 400K tokens) so compaction fires earlier — keeps
   latency low and leaves headroom before byte limits.
3. **Keep durable state outside the model context:** ticket ledger, run logs, Task Briefs.
4. **Don't let one session accumulate media/tool dumps:** that is the worker's job, in its own
   isolated session, and oversized outputs stay in the ticket/log, not in the front desk.

## 5. Pitfalls observed or expected

| # | Pitfall | Mitigation |
|---|---|---|
| 1 | Orchestrator-worker amplifies tokens (~4× single agent; Anthropic's research system ~15× chat) | Delegate only genuinely heavy/independent work; keep front desk cheap |
| 2 | Vague delegations produce duplicated or missed work | Task Brief preserves the original request verbatim + acceptance criteria |
| 3 | Orchestrator drift (re-dispatching done work) | Ticket ledger is the single source of truth; front desk checks `tickets --open` |
| 4 | Token-based auto-compact vs. byte-based provider limits | Earlier compaction window + thin front desk + offload big reads |
| 5 | Auto-compact summary loses detail | Durable tickets/logs; restart from files, not memory |
| 6 | Resumed old windows are bloated or stale | Prefer `new`; `fork` when branching; check session size/mtime first |
| 7 | Two workers edit the same workspace | Per-workspace lock by default; `--parallel` only for disjoint files |
| 8 | Detached worker dies on reboot/crash | Ticket shows `queued`/`running` with pid/staleness; re-run or inspect log |
| 9 | Push notification fails (bridge momentarily down) | Result always saved on ticket/log; `show` retrieves it |
| 10 | Concurrent ledger writes lose tickets | File lock around read-modify-write; atomic rename |
| 11 | Worker runs with bypassPermissions | Workspace-scoped dispatch, explicit ambiguity check, kill switch via PID/timeout, no secrets in briefs |
| 12 | Prompt injection via untrusted content in worker context | Host-enforced policy; workers are scoped to their workspace |
| 13 | "Very large project" split has tight coupling | Parallelise only independent subtasks; coupled work stays in one worker |
| 14 | Cost invisible until the end | Record `total_cost_usd` from `--output-format json` on each ticket |

## 6. Open questions

- Automatic acceptance checks after a worker finishes (reviewer pass, tests, artifact diff).
- Retry / reassign policy when a worker fails or times out.
- Whether the front desk should classify tasks with a deterministic rule set or a cheap model.
- Cross-channel worker pools (feishu + wechat sharing one ticket ledger).
- Worker heartbeat streaming so the chat can show a one-line progress update without front-desk
  tool calls.