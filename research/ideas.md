# Small ideas

Product ideas and clever touches. Effort: S = hours, M = days, L = weeks.

| ID | Idea | Why it is nice | Effort | Status |
|---|---|---|---|---|
| I01 | One-tap approval | Reply `1` to approve, `2` to reject, `3` to reassign; no web UI needed | S | seed |
| I02 | Capability cards in chat | `/agents` shows what each profile can do, cost tier, queue, last success | S | seed |
| I03 | "Would dispatch" log | In observe mode, show the chosen profile and estimated cost before enabling auto | S | seed |
| I04 | Ticket replay/fork | Replay the event stream; fork to try a different profile | M | seed |
| I05 | Shadow execution | Run a speculative task in an isolated worktree, deliver only after human promote | M | seed |
| I06 | Capability gap detection | "No profile can edit video; install X or add a skill to Y" | M | seed |
| I07 | Cross-channel continuity | Start in WeChat, review a card in Feishu, approve in DingTalk | L | seed |
| I08 | Budget traffic light | Show estimated cost/time before dispatch; ask above a threshold | S | seed |
| I09 | Silent mode | Only speak when done, blocked, or a decision is needed | S | seed |
| I10 | Task templates | Turn a repeated request into a routine with the same brief and acceptance | M | seed |
| I11 | Agent health pulse | Check login, quota, version, dependencies before dispatch | S | seed |
| I12 | Acceptance as code | The ticket carries a command or script that must pass | M | seed |
| I13 | Reviewer profile | A separate read-only profile verifies the worker's result | M | seed |
| I14 | Failure escalation ladder | Retry → switch profile → split task → ask human, with a hard cap | M | seed |
| I15 | Handoff bundle | A compact package: goal, context paths, prior attempts, acceptance | M | seed |
| I16 | Artifact manifest | Every ticket lists files, links, diffs, and where they live | S | seed |
| I17 | Semantic dedupe | Hash the normalized intent so repeated requests reuse a ticket | M | seed |
| I18 | Agent scorecard | Track success rate, median time, cost, and common failure modes per profile | M | seed |
| I19 | Policy simulator | "If I tighten this rule, which open tickets are affected?" | M | seed |
| I20 | Weekly cost report | Which profiles and tasks consumed the most; what could be cheaper | S | seed |
| I21 | Local triage model | Use a small local model for classification and dedupe | M | seed |
| I22 | Human takeover | A ticket can hand control to a person with full context | S | seed |
| I23 | Kill switch scopes | Stop one ticket, one profile, one channel, or everything | S | seed |
| I24 | Reply style per channel | WeChat short text, Feishu card, DingTalk approval card, QQ plain text | S | seed |
| I25 | Group policy presets | "Mention only", "allowlist only", "quiet hours" | M | seed |
| I26 | Bot-to-bot relay | Let two profiles exchange a short thread, with a turn cap | M | seed |
| I27 | Agent Card import/export | Export local profiles as A2A-style cards; import a remote card | L | seed |
| I28 | Ticket dependency graph | A ticket can block on another; show the DAG in chat | L | seed |
| I29 | "Why this agent?" | One-line explanation of the routing decision, stored with the ticket | S | seed |
| I30 | Dry-run mode | Compile the brief and show the plan without creating a ticket | S | seed |
| I31 | Confidence display | Show intent confidence and what would raise it | S | seed |
| I32 | Assumption list | Every brief lists assumptions; the user can correct one with a reply | S | seed |
| I33 | Artifact preview | Send a screenshot/diff preview before asking for approval | M | seed |
| I34 | Resume from checkpoint | Long tasks report a checkpoint and can resume after a crash | M | seed |
| I35 | "Needs login" ticket | Auth failures become actionable tickets, not silent errors | S | seed |
| I36 | Cost-aware profile ladder | Try the cheap profile first; escalate only if acceptance fails | M | seed |
| I37 | Nightly cleanup | Close stale tickets, archive artifacts, report unresolved blockers | S | seed |
| I38 | Local-only mode | No cloud calls except the model provider; all state stays local | M | seed |
| I39 | Escape hatch | A single message that stops the current ticket and returns control | S | seed |
| I40 | Feedback loop | After a ticket, ask one question: "Was this the right agent?" | S | seed |

## Filter

Before adding an idea, ask:

1. Does it reduce a real pain in `pain-points.md`?
2. Does it make the system more trustworthy, cheaper, or easier to understand?
3. Can it be tested with one or two real tasks?

If the answer is no to all three, leave it in the inbox.