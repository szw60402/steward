# 已有项目

> 快照：2026-12-11。Star 数和活跃度只是大概，引用前请先核实。
> 目标不是照抄某个项目，而是把对的想法「偷」过来。

## 速查表

| 项目 | 是什么 | 亮点 | 对 Steward 的启发 | 链接 |
|---|---|---|---|---|
| DeepSeek Super-agent | 面向主动编码的路由者/工人研究原型 | 准入控制、观察模式、Ticket + Mandate | 信任是慢慢赚来的；工单比会话活得久 | [repo](https://github.com/deepseek-ai/dsh-superagent-prototype) |
| dsh-super-agent | 同一套设计、与执行器无关的实现 | 微信里回个数字就能批准，哈希链账本 | 批准交互可以极简；审计可以放在本地 | [repo](https://github.com/vicfei/dsh-super-agent) |
| OpenClaw | 本地优先的多渠道 AI 网关 | 网关 + 77 个以上渠道 + 多智能体路由 + 子智能体 | 一个控制面；光靠静态路由不够 | [docs](https://docs.openclaw.ai/concepts/multi-agent) |
| cc-connect | 把本地编码智能体接到聊天平台的桥 | 13 个平台、15 个以上智能体、项目、接力、定时任务 | 复用适配层，别重写 | [repo](https://github.com/chenhg5/cc-connect) |
| Claude Code | 带子智能体、团队、工作流的智能体框架 | 「计划由谁拿着」的视角；代码拿计划的工作流 | 规模上去之后，计划得放在模型上下文之外 | [docs](https://code.claude.com/docs/en/workflows) |
| Codex CLI | OpenAI 的编码智能体，多智能体 v2 | 用 TOML 定义角色，每个角色可用不同模型 | 按角色混用不同模型 | [docs](https://developers.openai.com/codex) |
| Agent Orchestrator | 面向 Codex/Claude 的 CLI 监督器 | 持久任务记录、显式验收 | 监督者可以很小、很严格 | [repo](https://github.com/matheuscoelhomalta/agent-orchestrator) |
| OpenRig | 3 智能体（Claude/Codex/Pi）组网 | 用一个便宜协调者来分派工作 | 协调者不该是最贵的部分 | [article](https://www.kunalganglani.com/blog/openrig-build-agent-network) |
| Bernstein | 支持 49 个适配器的多智能体编排器 | worktree、清理工、合并关卡 | 验收是一等公民 | [article](https://www.augmentcode.com/tools/open-source-agent-orchestrators) |
| Cloudroom | 并行编码智能体，Apache-2.0 | 每任务独立环境、GUI | 面板对建立信任很重要 | [site](https://www.cloudroom.dev/blog/open-source-agent-orchestrators) |
| amux | 自托管多智能体编排器 | 面板、API、用量限制、重启恢复 | 生产要考虑：上限、恢复、可见性 | [site](https://amux.io/blog/best-multi-agent-orchestrators-2026) |
| Claude Squad | 管理多个智能体的极简 tmux 应用 | 核心很小，兼容大量 CLI | 起步要比你想的还小 | [repo](https://github.com/smtg-ai/claude-squad) |
| oh-my-claudecode | Claude Code 的多智能体框架 | 角色分工、Ralph 循环 | 有界的循环胜过一条巨型提示词 | [repo](https://github.com/Yeachan-Heo/oh-my-claudecode) |
| claw-multi-ai-orchestrator | Claude + Codex + Gemini 委托层 | 提示词路由、监督守护进程、缓存优化 | 故障切换和路由本身就是产品功能 | [repo](https://github.com/jolulo/claw-multi-ai-orchestrator) |
| AstrBot | 支持大量适配器的 IM 机器人框架 | 插件生态、一键搭 QQ 机器人 | 渠道覆盖本身就是护城河 | [repo](https://github.com/AstrBotDevs/AstrBot) |
| LangBot | LLM IM 机器人平台 | 多平台、插件管线 | 好的适配层是可以复用的 | [repo](https://github.com/langbot-app/LangBot) |
| chatgpt-on-wechat | 微信聊天机器人桥 | 个人微信触达面很广 | 个人微信是分发渠道，不是平台 | [repo](https://github.com/zhayujie/chatgpt-on-wechat) |
| Dify | LLM 应用/工作流平台 | 可视化工作流、工具、RAG | 流程已知的场景是另一种产品 | [repo](https://github.com/langgenius/dify) |
| Coze | 机器人/工作流平台 | 快速建机器人、渠道多 | 低代码是互补，不是竞争 | [site](https://www.coze.com) |
| n8n | 自动化工作流引擎 | 400 多个集成、可自托管 | 集成很值钱，别自己重造 | [repo](https://github.com/n8n-io/n8n) |
| A2A Registry | Agent Card 发现 | 技能、端点、鉴权、签名名片 | 用 Agent Card 作为角色的 schema | [site](https://www.a2a-registry.org) |
| MCP | 智能体到工具的协议 | 标准的工具发现和调用 | 工具归智能体管；A2A 归调度器管 | [site](https://modelcontextprotocol.io) |
| Hermes Agent | 技能可自我进化的个人智能体 | 技能生成、整理、审计 | 技能不靠微调也能变强 | [repo](https://github.com/NousResearch/hermes-agent) |

## DeepSeek Super-agent

**为什么值得关注：** 在所有公开设计里，这是最接近 Steward「常驻调度器」想法的。

**形态**

```text
Source → Trigger → Thread → Eval → Mandate → Ticket → Assignment → Executor
```

- 一个长期存在的 Router 会话。
- 每张工单一个 Worker 会话。
- 先用确定性准入表，只有推断候选才交给模型判断。
- `off` / `observe` / `auto` 三种准入模式。
- Ticket + Mandate：工作项加上授权快照。
- 执行器在带 worktree 的子进程里跑。

**值得借鉴的地方**

- 信任阶梯：先观察、再审核、最后自动。
- 把「谁可以提请求」和「什么可以运行」分开。
- 工单作为持久对象。
- 注意力预算：短消息，默认一句话。
- 产生副作用之前先把状态持久化。

**不要照抄的地方**

- 只面向单个仓库、只做编码的范围。
- 假定 GitHub issue/PR 是主要交互界面。
- 研究原型的安全姿态（`danger-full-access`）；Steward 默认必须更安全。

## dsh-super-agent

**为什么值得关注：** 社区实现，把设计做成与执行器无关，还加上了实用的批准交互。

**亮点**

- 任何 CLI 智能体都能当 worker：Claude Code、Codex、opencode、aider、自定义 shell。
- 在微信里回一个数字就能批准。
- 每个决定都有哈希链账本。
- 推测式执行，人工把关后才交付。
- 观察模式记录 `would accept`。

**值得借鉴的地方**

- 批准交互：一个数字就够了。
- 账本是证据，不只是日志。
- 执行器边界：子进程，而不是进程内函数。

## OpenClaw

**为什么值得关注：** 开源项目里最完整的个人 AI 网关。

**亮点**

- 一个 Gateway 进程掌管渠道、会话、智能体、工具和鉴权。
- 77 个以上渠道集成。
- 按渠道/账号/联系人做多智能体路由。
- 子智能体上下文隔离、工具受限。
- Agent Teams 和智能体之间的消息传递。
- 技能是 Markdown 包，可以热加载。

**值得借鉴的地方**

- Gateway 作为控制面的架构。
- 渠道抽象和按渠道的访问策略。
- 配对/白名单的默认保护。
- 子智能体隔离和工具面限制。

**不要照抄的地方**

- 只靠静态绑定做路由。Steward 需要按能力路由。
- 把单一助理人设当成产品中心。Steward 是调度器，不是聊天机器人。

## cc-connect

**为什么值得关注：** 面向中国 IM 生态最实用的渠道桥。

**亮点**

- 13 个平台，包括个人微信、企业微信、飞书、钉钉、QQ、QQ 机器人。
- 15 个以上智能体，包括 Claude Code、Codex、Gemini、Cursor、OpenCode、Qoder。
- 项目模型：一个工作目录 + 一个智能体。
- 斜杠命令管会话、模型、模式、目录、定时任务。
- 多机器人接力。
- 发布节奏快，用户基数大。

**值得借鉴的地方**

- 适配层。MVP 直接用它，别重写。
- 项目/会话模型，但在上面加一层工单。
- 运维经验：内测渠道、重连、配额、媒体处理。

**不要照抄的地方**

- 只靠按项目路由。
- 把聊天会话当作工作单元。

## Claude Code 和 Codex 的多智能体原语

**为什么值得关注：** 它们定义了单个厂商原生能做到什么程度。

**Claude Code**

- 子智能体：一个会话里的 worker。
- Agent view：管理多个后台会话。
- Agent teams：一个主会话加一份共享任务列表。
- 动态工作流：一段 JavaScript 脚本编排大量子智能体；中间状态存在脚本里，不在模型上下文里。

**Codex CLI**

- 多智能体 v2：用 TOML 定义角色，每个角色可用不同模型。
- `/agent` 用来查看和引导各个线程。

**值得借鉴的地方**

- 「计划由谁拿着」的视角：模型拿计划 vs 代码拿计划。
- 硬性的并发上限和智能体总数上限。
- 按角色配置不同的模型和工具。

**不要照抄的地方**

- 厂商锁定。Steward 必须把 Claude Code 和 Codex 当作对等的存在。

## A2A 与 MCP

**为什么值得关注：** 它们是能力发现和工具访问的标准。

- **MCP：** 智能体到工具。通过 `server/discover` 和 `tools/list` 发现。
- **A2A：** 智能体到智能体。放在 `/.well-known/agent-card.json` 的 Agent Card 描述技能、端点、输入形式和鉴权。
- **注册中心：** 给名片建索引，用于按能力搜索。

**值得借鉴的地方**

- 把 Agent Card 作为角色的长期 schema。
- 把工具访问（MCP）和委托（A2A）分开。
- 在存在多个独立部署的智能体之前，不要上 A2A。

## 已有项目怎么看这个空缺

1. **网关这块已经解决了。** cc-connect、OpenClaw、AstrBot、LangBot 的渠道覆盖都很好，别在这里跟它们拼。
2. **编码编排很挤了。** Agent Orchestrator、Bernstein、Cloudroom、amux、Claude Squad 等已经覆盖了并行编码，别在这里拼。
3. **主动准入是新的。** DeepSeek 的 Super-agent 是最清晰的公开设计，但它专为编码/GitHub 场景做的。
4. **跨厂商的能力路由还缺。** 大多数路由器只会挑一个模型或一个静态智能体，而不是按任务能力挑角色。
5. **非编码任务没人管。** 大多数编排都默认有一个仓库和一份 diff。

Steward 的切入点就是这个组合：跨厂商、按能力、以工单为中心，并且能在普通聊天软件里直接用。

## 2026-12-16 调研轮：编排者-工人 + 原生会话原语

**Anthropic 的多智能体研究系统（编排者 + 并行工人）**

- 主智能体负责拆解任务，用*全新的*上下文窗口拉起 worker，再把提炼过的结果汇总回来。
- 在内部研究评测上比单智能体基线高 90.2%；token 消耗约是聊天的 15 倍、单智能体的 4 倍。光 token 用量就能解释约 80% 的方差。
- 适合广度优先、互不依赖的子任务；不适合耦合紧的工作（写代码、单个证明）。失败模式：委托含糊、编排者跑偏、重复劳动、worker 成为提示词注入的入口。
- 对 Steward 的启发：压缩才是关键——worker 必须返回简短的结构化结果；前台绝不能继承中间的工具输出。

**Claude Code 原生会话原语（v2.1.251，本地验证）**

- `claude -p --output-format json` 返回 `session_id`、`result`、`total_cost_usd`、`is_error`、用量和 `contextWindow`；会话 id 可以存到工单上。
- `--resume <id>` 接着过去的会话继续；`--fork-session` 分叉出一个新 id；`--session-id <uuid>` 指定新会话的 id。
- `claude --bg` / `claude agents --json` / `claude attach|logs|stop|rm` 暴露原生的后台会话；agent view 可以把一段对话分叉到后台副本（`/fork`）。
- 自动压缩：`autoCompactEnabled`（默认 true）、`autoCompactWindow` / `--autocompact` / `CLAUDE_CODE_AUTO_COMPACT_WINDOW`（100K–1M token）。在 2.1.251 上，默认触发点接近模型的上下文上限（1M 模型约 967K token）。issue #75335 希望支持用户自定义百分比，因为窗口还没满时质量就已经开始下降了。
- 后台智能体 resume 竞态存在已知 bug（#70170、#84270），所以 Steward 的 worker 生命周期不依赖 `--bg`；它自己拉起 detached 的 `claude -p`，并把会话 id 记在工单上。

**字节上限 vs token 上限**

- 阿里云 DashScope（本参考部署使用的服务）拒绝超过 16 MB 的请求体（`400 Exceeded limit on max bytes to request body : 16777216`）。一个包含 25 张截图、PDF 分块和一长串工具输出的会话撞上了这个上限，而此时它的 token 数还远远没到压缩触发线。包含大量字节的内容（图片/PDF/工具输出）意味着光靠按 token 压缩是不够的。
- 来源：Anthropic《How we built our multi-agent research system》（2025-06）；Claude Code 文档（会话、agent view、模型配置）；Claude Code issues #75335、#70170、#75037。