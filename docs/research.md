# 已有研究与可借鉴之处

> 调研快照：2026-12-11。链接和功能会变，依赖前请先核实。
>
> 这里是整理好的摘要。持续更新的笔记（含原始记录和待定问题）见 [../research/prior-art.md](../research/prior-art.md)。

Steward 不是这个方向上的第一个项目。我们的目标是把合适的零件组合起来，而不是重新发明一遍。本文记录已经存在的东西，以及哪些值得借鉴。

## DeepSeek Super-agent

**是什么：** DeepSeek Harness 团队在 2026-10-31 发布的设计探索，附带一个 MIT 许可的研究原型（`dsh-superagent-prototype`）。社区里还有一个与执行器无关的实现 `dsh-super-agent`。

**形态：** 一个长期存在的 Router 会话，加上每张工单一个 Worker 会话。

```text
Source → Trigger → Thread → Eval → Mandate → Ticket → Assignment → Executor
```

**值得借鉴的地方**

- **快路径 / 慢路径。** 白名单、@ 提及和去重用确定性代码处理；只有语义判断才用模型。
- **明确 vs 推断。** 人主动找机器人说话是明确请求；机器人自己注意到的属于推断，需要有条文规则允许。
- **观察模式。** 只记录 `would_accept` 不执行。看过决策记录后，再切到 `auto`。
- **Ticket + Mandate。** 工单是工作本身；授权凭据记录为什么被授权、依据哪个策略版本。
- **持久状态。** 先写意图再做副作用；崩溃后能恢复。
- **注意力预算。** 回复要短，通常一句话，不要轰炸用户。
- **隔离。** 每张工单一个 worktree/目录；执行器放在子进程边界之后。

**Steward 的不同之处**

- DeepSeek 的原型限定在单个 GitHub 仓库和编码智能体。Steward 面向各种本地智能体，也面向非编码任务。
- DeepSeek 的路由器是一个智能体会话。Steward 把路由器和 worker 分开，并增加了能力注册表。
- Steward 增加了结构化任务书编译器，以及跨渠道的连续性。

链接：

- https://github.com/vicfei/dsh-super-agent
- https://github.com/deepseek-ai/dsh-superagent-prototype

## OpenClaw

**是什么：** 一个本地优先、MIT 许可的个人 AI 网关。一个 Gateway 进程掌管渠道、会话、智能体、技能和工具。支持多种消息平台，也支持多个相互隔离的智能体。

**值得借鉴的地方**

- **网关作为控制面。** 一个进程负责路由、会话、鉴权和自动化。
- **渠道抽象。** 统一的渠道接口，加上按平台划分的适配器。
- **多智能体路由。** 用绑定关系把某个渠道/账号/联系人映射到一个智能体 ID。
- **子智能体。** 后台 worker，上下文隔离，工具面受限制。
- **技能。** 基于 Markdown 的能力包，可以热加载。
- **配对与白名单。** 对陌生发送者有挺好的默认保护。

**Steward 的不同之处**

- OpenClaw 按静态绑定（渠道、账号、联系人）路由。Steward 按任务能力路由。
- OpenClaw 的子智能体是由智能体自己拉起来的。Steward 的调度器从全局注册表里挑选 worker。
- OpenClaw 是一个完整的助理平台。Steward 可以坐在它上面，也可以放在它旁边。

链接：

- https://docs.openclaw.ai/concepts/multi-agent
- https://docs.openclaw.ai/concepts/subagents

## cc-connect

**是什么：** 一个 Go 写的桥接工具，把本地 AI 编码智能体（Claude Code、Codex、Gemini CLI、Cursor、Qwen、OpenCode 等）接到各种消息平台（飞书、钉钉、企业微信、个人微信、QQ、Telegram、Slack、Discord……）。

**值得借鉴的地方**

- **平台适配器。** 一套成熟、覆盖面广的适配层。MVP 阶段不要推倒重写。
- **项目模型。** 一个项目对应一个工作目录和一个智能体。
- **会话控制。** `/new`、`/list`、`/switch`、`/model`、`/mode`、`/dir`、`/cron`。
- **多机器人接力。** 机器人之间可以在群里互相说话。
- **实战运维经验。** 内测渠道、凭据配置、重连、配额。

**Steward 的不同之处**

- cc-connect 按项目路由。Steward 在多个角色之间做语义路由。
- cc-connect 把消息转发给智能体。Steward 会编译任务书并建工单。
- cc-connect 是桥。Steward 是调度器，可以把 cc-connect 当自己的渠道层用。

链接：https://github.com/chenhg5/cc-connect

## 编码编排器

Agent Orchestrator、OpenRig、Bernstein、Cloudroom、amux、Claude Squad、oh-my-claudecode、claw-multi-ai-orchestrator 这类项目，专注于并行地跑编码智能体。

**值得借鉴的地方**

- **Worktree 隔离。** 一个任务、一个分支、一个工作区。
- **监督循环。** 重试、改派、验收，把整个闭环管起来。
- **验收关卡。** 不能光听 worker 一句话就合并。
- **并行扇出。** 在硬上限下并发执行独立任务。
- **任务图。** 依赖关系、波次、合并关卡。

**Steward 的不同之处**

- 这些工具默认已经有一个明确编码任务，而且往往是开发者自己选好了智能体。
- Steward 从一句模糊的人类请求开始，并负责挑智能体。
- Steward 不绑定渠道，也不限于写代码。

## Claude Code 的原生原语

Claude Code 现在已经自带了几种多智能体原语：

- **子智能体（Subagents）：** 一个会话里的 worker，结果返回给调用方。
- **Agent view：** 一个管理多个后台会话的面板。
- **Agent teams：** 一个主会话监督多个对等会话，共享任务列表。
- **动态工作流（Dynamic workflows）：** 用一段 JavaScript 脚本编排大量子智能体；中间状态存在脚本里，不在模型上下文里。

**值得借鉴的地方**

- 「计划由谁拿着」这个视角：子智能体是模型拿计划；工作流是代码拿计划。
- 大规模扇出用动态工作流；小规模委托用子智能体。
- 硬性的并发上限和智能体总数上限。

**Steward 的不同之处**

- 这些原语都在单一厂商的运行时里。Steward 是跨厂商的。
- Claude Code 的编排者是 LLM 会话。Steward 的调度器是一个带持久账本和能力注册表的服务。

## A2A 与 MCP

- **MCP** 连接智能体和工具/数据。发现通过 `server/discover` / `tools/list`。
- **A2A** 连接智能体与智能体。放在 `/.well-known/agent-card.json` 的 Agent Card 描述技能、端点、输入形式和鉴权。注册中心可以把这些名片编成索引，用于按能力搜索。

**值得借鉴的地方**

- 把 Agent Card 作为 Steward 角色的长期 schema。
- 把智能体对工具（MCP）和智能体对智能体（A2A）分开。
- 在存在多个独立部署的智能体之前，不要上 A2A。对本地角色来说，一份 YAML 名片就够了。

链接：

- https://www.a2a-registry.org
- https://modelcontextprotocol.io

## Steward 填补的空缺

| 需求 | 现有工具 | Steward |
|---|---|---|
| 接入多种聊天渠道 | cc-connect、OpenClaw | 直接复用 |
| 聊天 → 单个智能体 | cc-connect | 增加任务理解 |
| 多个智能体、静态路由 | OpenClaw | 增加按能力路由 |
| 编码任务扇出 | 各类编码编排器 | 更靠前一步，从模糊意图开始 |
| 主动准入与工单 | DeepSeek Super-agent | 推广到代码/GitHub 之外 |
| 智能体能力发现 | A2A 注册中心 | 本地优先的角色名片 |

差异化在于组合：**模糊请求 → 结构化任务书 → 能力匹配 → 持久工单 → 受监督的执行 → 经过验收的结果**，而且跨厂商、跨渠道。