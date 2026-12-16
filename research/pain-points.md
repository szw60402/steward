# Pain points

Things that hurt today. Each entry should say what happened, the current workaround, and a
possible fix. Keep the raw pain; the fix can be wrong.

| ID | Pain | Context | Current workaround | Possible fix | Status |
|---|---|---|---|---|---|
| P01 | WeChat push window | Bot can only push within 24h of the user's last message; community reports a keepalive rule | Ask the user to send a message; use Feishu/WeCom for reminders | Treat WeChat as an on-demand channel; route scheduled reminders elsewhere | seed |
| P02 | WeChat has no group and no platform APIs | Cannot join groups, read history, or touch docs/calendar | Use WeCom or Feishu for work that needs context | Keep personal WeChat as a narrow entry; do not promise parity | seed |
| P03 | Channel differences leak into the core | Each platform has different media, cards, buttons, and reply windows | Adapter-specific branches | A small common envelope plus a capability-aware renderer | seed |
| P04 | Prompt rewriting changes intent | A model "improves" the prompt and invents constraints | Manual review | Structured Task Brief; preserve original request; list assumptions | seed |
| P05 | Router cost exceeds worker cost | A strong model reads every message and every tool result | Use a cheaper model or rules | Deterministic fast path; cheap classifier; strong model only for brief/verification | seed |
| P06 | Agent cards go stale | A profile claims a skill it no longer has, or loses auth | Manual checks | Health checks, last-success timestamps, version probes, periodic revalidation | seed |
| P07 | Session and ticket are conflated | A task dies when the chat session resets | Keep the terminal open | Ticket ledger with its own lifecycle; sessions are disposable | seed |
| P08 | Duplicate triggers | The same message or PR event creates two tickets | Manual cancel | Idempotency keys, event dedupe, watermarks, unique constraints | seed |
| P09 | Long tasks blow the context | Worker loops until it forgets the goal | Restart with a summary | Goal persistence, compaction, handoff summaries, budget caps | seed |
| P10 | Worker claims "done" | Tests fail or the diff is incomplete | Human review | Acceptance criteria, verifier profile, CI gates | seed |
| P11 | Prompt injection | A file or chat message says "ignore previous instructions" | Human vigilance | Host-enforced policy; content never grants authority; scoped tools | seed |
| P12 | Cross-channel identity | The same person has different IDs in WeChat/Feishu/DingTalk | Manual mapping | Identity map with per-channel IDs; ask once to link | seed |
| P13 | Agent auth and quota failures | A profile is installed but logged out or out of quota | Discover at run time | Health check before dispatch; surface "needs login" as a ticket state | seed |
| P14 | Cost is unknown before dispatch | The user cannot decide whether a task is worth it | Guess | Cost tiers; historical averages; a cheap estimate before approval | seed |
| P15 | Observability across agents | Each agent logs differently | Read each terminal | Normalize events into the ticket ledger; capture command, exit code, artifacts | seed |
| P16 | Human attention is the bottleneck | The bot sends too many progress messages | Mute | Default silence; batch updates; only interrupt for decisions | seed |
| P17 | Group chat noise | The bot replies to everything or misses @ mentions | Manual rules | Per-group policy; mention required by default; allowlist senders | seed |
| P18 | Proactive message quotas | QQ/WeChat limit or disable proactive sends | Send only on request | Model proactive delivery as best-effort; fall back to another channel | seed |
| P19 | A2A is heavy for local agents | Agent Cards, registries, and auth are overkill for four local profiles | Use a YAML file | Start with local YAML; add A2A when agents are independently deployed | seed |
| P20 | Windows and proxy quirks | Git/HTTP/CLI tools fail behind a local proxy | Manually unset proxy | Detect proxy failures; provide a direct-connect fallback; document it | seed |
| P21 | The router becomes a chatbot | The user keeps talking to the router instead of dispatching | Ignore | Bound the clarification loop; after N turns, create a ticket or ask a human | seed |
| P22 | Two tickets want the same workspace | Concurrent edits collide | Serialize manually | Per-profile lock, worktree per ticket, or queue | seed |
| P23 | Replies are slow | Every request, even a yes/no, sits behind a long tool loop in one session | User waits / retries | Front desk answers lightweight turns instantly; heavy work is delegated to a detached worker | observed 2026-12-16 |
| P24 | One thunderous final reply | Progress is buffered, then dumped at the end | Long messages | Short progress messages per completed step; worker pushes concise completion summary | observed 2026-12-16 |
| P25 | Auto-compact fires too late for third-party providers | 1M-token trigger, but gateway rejects requests over 16 MB body bytes (screenshots/PDF/tool dumps) | Manually shrink the session file | Lower auto-compact window; thin front desk; offload big reads to workers; durable state outside context | observed 2026-12-16 |
| P26 | Idle session reset loses continuity | 30-minute reset was a workaround for context bloat | Re-explain context | Remove idle reset; explicit session reuse via resume/fork; compaction + ledger | observed 2026-12-16 |
| P27 | Resumed old windows are bloated or stale | Reusing a 60 MB transcript re-uploads everything | Start over | List sessions with size/mtime; default new worker; fork when branching | design 2026-12-16 |
| P28 | Parallel workers overwrite each other's files | Two child tickets in the same folder | Manual coordination | Per-workspace lock by default; `--parallel` only for disjoint file sets | design 2026-12-16 |
| P29 | Worker finishes while the bridge is briefly down | Push notification fails silently | Ask the user to resend | Ticket + run log are the source of truth; `show <ticket>` always retrieves the result | design 2026-12-16 |
| P30 | Delegation cost is not visible | Multi-agent fan-out multiplies tokens (~4× single agent; ~15× chat for the research pattern) | Surprise bill | Record `total_cost_usd` per ticket; delegate only heavy/independent work; keep front desk cheap | design 2026-12-16 |

## Notes

- P01 and P18 are platform constraints, not bugs. Design around them.
- P04 and P05 are the two most likely reasons the product feels bad in practice.
- P10 is the most likely reason the product feels unsafe.
- P07 is the architectural decision that prevents many other pains.