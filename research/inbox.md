# Inbox

Raw capture. Move items to the right file when they grow.

## 2026-12-11

- First runtime language: TypeScript or Go? cc-connect is Go; OpenClaw is TypeScript. Reusing a
  gateway may decide this.
- Should Steward sit on top of cc-connect via its Bridge API, or implement a custom agent adapter?
- What is the minimum Agent Card schema that is still useful? Skills, modalities, permissions,
  cost tier, concurrency, health.
- Can we estimate cost before dispatch? Maybe a small model plus historical ticket data.
- How do we represent "this agent is authenticated but out of quota" in the registry?
- Do we need a separate reviewer agent, or can acceptance be a script?
- What is the smallest useful UI? Chat-only, plus a local web panel for tickets.
- Should the first version support one channel only (Feishu or WeChat) to reduce variables?
- How do we test routing quality without labeling hundreds of tasks?
- Is "profile" the right word? Maybe "specialist" or "agent card" is clearer.
- Could the ticket ledger be an append-only JSONL file before SQLite? Simpler, but harder to query.
- What happens when two tickets want the same workspace? Queue, worktree, or reject?
- How do we handle a user changing the request mid-run? New ticket or append to the mandate?
- Should the dispatcher ever speak in the group without being addressed? Default: no.
- Do we need an explicit "human handoff" state, or is `blocked` enough?
- What is the kill switch's scope: one ticket, one profile, or everything?
- How do we avoid the router becoming a second chatbot that the user talks to endlessly?
- Is there a place for a local small model (Ollama) for triage and classification?
- Should Steward expose its own MCP server so other agents can dispatch work to it?
- Could the "capability gap" suggestion be a GitHub issue template?