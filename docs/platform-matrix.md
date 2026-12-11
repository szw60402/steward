# Platform matrix

> Last reviewed: 2026-12-11. Platform capabilities change quickly; treat this as a starting point,
> not a contract. Always verify against the official docs before shipping.

## Summary

| Channel | Connection | Modalities | Groups | Proactive push | Platform APIs | Permission model | Best for |
|---|---|---|---|---|---|---|---|
| WeChat personal (ClawBot / iLink) | HTTP long polling | Text, image, voice, video, file | No | 24h window; keepalive rules | None beyond messaging | Almost none; local agent's OS permissions decide | Personal, everyday entry |
| WeCom | WebSocket / webhook | Text, markdown, image, voice, video, file, cards | Yes | Yes | Messages, docs, sheets, mail, calendar, meetings, todos, drive, contacts (CLI/MCP) | Enterprise scopes, AI/human separation, approval, audit | Enterprise WeChat and formal business |
| Feishu | WebSocket | Text, rich text, image, audio, video, file, sticker, card, location, name card, vote, merged forward | Yes | Yes | Messages, docs, calendar, tasks, approvals, contacts | Fine-grained scopes, admin approval, version release | Richest agent interactions |
| DingTalk | Stream (WebSocket) | Text, markdown, image, voice, video, file, ActionCard, FeedCard, link | Yes | Yes | Messages, OA, approvals, calendar, forms, cards | App scopes, card streaming scopes, version release | Workflow-heavy organizations |
| QQ official bot | WebSocket / webhook | Text, markdown (audited), keyboard, image, video, voice, file | Yes (group, channel, DMS) | Limited quota; user can disable | Messages, group/channel management, interactions | App review, IP allowlist, group-owner grants, URL allowlist | C-end and community reach |

## WeChat personal (ClawBot / iLink)

**What it is:** Tencent's official plugin that connects a personal WeChat account to an OpenClaw
instance. It is a message channel, not a platform.

**Strengths**

- Official and legal; no reverse engineering or account hooks.
- Text, image, voice, video, and file messages.
- Typing indicator and media delivery.
- No public IP required.

**Hard limits**

- DM only. The bot cannot join a WeChat group.
- The bot cannot read chat history, contacts, or group messages.
- Proactive push is limited to a 24-hour window; community reports also mention a keepalive rule
  (for example, one user message per 10 bot messages).
- The official plugin does not support slash commands.
- No document, calendar, approval, or contact APIs.
- Content is subject to platform moderation.
- One WeChat account can bind one bot.

**What Steward should do**

- Treat it as a narrow personal entry point.
- Keep replies short and text-first.
- Do not rely on it for background notifications or unattended schedules.
- Put all permissions and budgets in the dispatcher, not in the channel.

## WeCom (Enterprise WeChat)

**What it is:** The enterprise version of WeChat. It has its own bot/app model and, since 2026,
a CLI/MCP surface for office capabilities.

**Strengths**

- DM and group chat.
- Proactive messages.
- Image, voice, video, file, and card messages over the long connection.
- CLI/MCP access to messages, mail, documents, sheets, smart sheets, smart docs, todos, calendar,
  meetings, drive, and contacts.
- AI and human permissions can be configured separately; critical actions can require approval;
  grants can expire; actions are audited.

**Limits**

- Enterprise account and admin setup.
- Some capabilities require approval and version release.
- Callback mode may need a public URL; the long-connection mode is easier for local agents.

**What Steward should do**

- Use WeCom as the "grown-up WeChat" channel for business tasks.
- Map WeCom scopes to Steward profiles; do not give every profile the full office scope.

## Feishu

**What it is:** The richest agent platform among the four for message-level interaction.

**Strengths**

- Receive: text, rich text, image, file, folder, audio, video, sticker, interactive card, location,
  name card, vote, merged forward.
- Send: text, rich text, image, audio, video, file, sticker, interactive card, name card.
- Cards with buttons, callbacks, streaming updates, threads, edit, recall, read receipts.
- Fine-grained scopes: message, resource, contacts, docs, calendar, tasks, approvals.
- WebSocket long connection; no public IP for most setups.

**Limits**

- App creation, scopes, events, and version release have a learning curve.
- Some scopes are sensitive and require admin approval.
- Rich cards are powerful but channel-specific; do not leak Feishu card JSON into the core.

**What Steward should do**

- Use Feishu as the reference implementation for rich interactions.
- Render tickets and approvals as cards when available; fall back to text elsewhere.
- Keep the core message model channel-neutral.

## DingTalk

**What it is:** A workflow- and approval-heavy enterprise platform with a strong bot/Stream model.

**Strengths**

- Stream mode: WebSocket long connection, no public IP.
- Send: text, markdown, image, voice, video, file, ActionCard, FeedCard, link.
- Receive: text, image, voice, video, file, cards.
- Cards, streaming AI cards, approval workflows, OA, calendar, forms.
- Rich enterprise process integration.

**Limits**

- Group chat media is asymmetric: the bot can send image/voice/video/file, but users cannot @ the
  bot with voice/video/file in a group.
- Group custom webhook bots can send but not receive; use an internal app bot for conversations.
- Card streaming scopes may require approval and version release.
- Some capabilities require a paid plan or quota.

**What Steward should do**

- Use DingTalk when the task ends in an approval, a form, or an OA action.
- Prefer text/card replies; treat media as attachments.
- Model approvals as first-class ticket states.

## QQ official bot

**What it is:** The official QQ Open Platform bot, covering C2C, groups, channels, and channel DMs.

**Strengths**

- Broad C-end and community reach.
- Text, markdown (with permission/audit), keyboard buttons, image, video, voice, file.
- Group and channel support.
- Interactive buttons and command panels.
- Good for community-facing assistants.

**Limits**

- App review and launch process.
- IP allowlist; some setups need a public callback.
- Group messages default to @-mention only; full-group access requires the group owner to grant it.
- Passive reply windows: about 60 minutes in DM, 5 minutes in groups.
- Proactive messages have a quota and can be disabled by the user.
- Markdown requires content review; URLs require a domain allowlist.
- Rich media and message formats are more restricted than Feishu.

**What Steward should do**

- Use QQ for reach and community tasks, not for high-privilege office automation.
- Keep replies plain-text-first unless markdown is approved.
- Respect the passive window; do not promise unattended proactive notifications.

## What this means for Steward

1. **Normalize, don't unify.** The core should understand a small common envelope; adapters handle
   channel-specific rendering.
2. **Permissions belong to the dispatcher.** The IM platform decides whether a message can arrive.
   Steward decides what the agent may touch.
3. **Use the right channel for the job.** Feishu for rich interaction, WeCom for enterprise WeChat,
   DingTalk for approvals, QQ for reach, personal WeChat for a narrow personal entry.
4. **Design for degraded mode.** If a channel cannot do cards, buttons, or proactive push, the
   ticket flow must still work with text and attachments.
5. **Audit at the ticket level.** Channel logs are fragmented; Steward's ledger is the source of
   truth.

## Sources

- WeChat ClawBot / iLink: Tencent's official plugin and community protocol write-ups.
- WeCom 5.0.10 CLI/MCP: WeCom official announcement, August 2026.
- Feishu message content structures: Feishu Open Platform docs, updated 2026.
- DingTalk robot message types: DingTalk Open Platform docs, updated 2026-11-27.
- QQ Bot API v2: QQ Open Platform docs, 2026.
- cc-connect platform matrix: https://github.com/chenhg5/cc-connect