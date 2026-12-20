# Steward 产品设计 v2

**版本：** v2 草案（2026-12-16）
**范围：** worker 表 + 中文优先 + 新手引导。本次只出设计，不改执行逻辑。
**相关代码现状：** `steward/steward.mjs`、`steward/lib/sessions.mjs`、`steward/lib/tickets.mjs`、`steward/lib/run-ticket.mjs`、`steward/config/*.json`

---

## 1. 产品定位

Steward 是跑在本机的智能体总管：

- **前台管家**：接收用户一句模糊的话，秒回；轻问题直接答，重任务立刻派活。
- **后台 worker**：独立进程执行任务，完成后推送结果；任务书、日志、退出码全部落工单账本。
- **worker 表**（v2 新增核心）：把「谁在什么领域干活、负责什么、上次聊到哪」写成一张在使用过程中持续更新的表。每个 worker 实例对应一个独立、解耦的上下文窗口，同类任务上下文可复用。

目标用户是国内用户：通过微信 / 飞书 / 终端与自己的 AI 对话，不想记命令，也不想每次重新交代背景。

---

## 2. worker 表数据结构

### 2.1 存储位置与更新机制

| 项 | 设计 |
| --- | --- |
| 运行期文件 | `steward/data/workers.json`（本机状态，不进版本库，与 `tickets.json` 同级） |
| 设计草案/示例 | `steward/config/workers.example.json`（随仓库分发，只读模板） |
| 并发写 | 复用 `tickets.mjs` 的文件锁模式：`workers.json.lock` + 临时文件 `rename` 原子替换 |
| 更新时机 | 人工确认草案时、每次工单完成后（`stats`、`context.latest_session_id`）、上下文摘要刷新时 |
| 版本号 | 顶层 `version: 1`，便于后续迁移 |

### 2.2 顶层结构

```json
{
  "version": 1,
  "updated_at": "2026-12-16T23:40:00+08:00",
  "workers": [ /* Worker 实例数组，见 2.3 */ ]
}
```

### 2.3 Worker 实例字段

```jsonc
{
  "id": "w-ai-exam-pdf",                 // 稳定唯一 ID：w-<英文短横线 slug>
  "name": "人工智能课程 PDF",              // 中文显示名
  "slug": "ai-exam-pdf",                 // ID 用的 ASCII slug
  "status": "active",                    // active | candidate | paused | archived | stale
  "domain": "ai-exam",                   // 所属领域（通常对应 workspace id 或子领域）
  "domain_path": ["学习", "人工智能课程"],  // 领域层级，用于展示和未来分组
  "role": "负责人工智能课程的复习资料整理与 PDF 产出",
  "responsibilities": [                  // 职责范围
    "习题练习 PDF 的整理与修订",
    "抄写大全 PDF 的生成与校对",
    "复习提纲与课程笔记"
  ],
  "out_of_scope": [                      // 明确不归它管的事，减少误派
    "与课程无关的仓库改动"
  ],
  "workspace": "ai-exam",                // 绑定的工作区 id（workspaces.json）
  "agent": "claude-code",                // 默认执行器 id（agents.json）
  "capabilities": ["docs", "research", "notes"],
  "keywords": ["人工智能", "习题", "复习", "PDF", "抄写"],
  "context": {                           // 上下文窗口（与 session 的关系见第 3 节）
    "mode": "fork",                      // fork | new-with-digest | resume-in-place
    "claude_session_id": "15267476-…",   // 作为锚点的 Claude 会话 UUID
    "source": "cc-connect",              // cc-connect | claude-code | manual
    "source_ref": "s14",                 // cc-connect 的 s 编号（如有）
    "label": "s14 · 习题PDF 制作",        // 可读标签
    "size_mb": 33.13,                    // 锚点会话体积，用于风险判断
    "health": "ok",                      // ok | unverified | missing | too_large | stale；扫描/执行前检查后回写
    "checked_at": "2026-12-16T23:40:00+08:00", // 最近一次检查锚点（存在/体积/更新时间）的时间
    "token_estimate": 3313000,           // 粗估锚点上下文 token：size_mb × 100000（1MB≈10万 token，中英混合粗算），仅排序/提示，不用于计费
    "summary": "3~5 句上下文摘要：……",     // 从历史会话提炼，用于摘要注入
    "summary_updated_at": "2026-12-16T23:40:00+08:00",
    "latest_session_id": null,           // 最近一次工单产出的新会话 id
    "last_used_at": null
  },
  "session_policy": {                    // 复用策略，默认值来自全局配置
    "default_mode": "fork",
    "max_resume_mb": 8,                  // 超过只允许 new-with-digest
    "max_age_days": 14,                  // 超过只允许 new-with-digest
    "fallback": "new-with-digest"
  },
  "stats": {
    "tickets_total": 0,
    "tickets_completed": 0,
    "last_ticket_id": null,
    "cost_usd_total": 0,                 // 累计花费（来自工单 run.cost_usd 求和）
    "last_cost_usd": null                // 最近一次工单花费
  },
  "created_from": "bootstrap:2026-12-16", // 来源：bootstrap / manual / import
  "created_at": "2026-12-16T23:40:00+08:00",
  "updated_at": "2026-12-16T23:40:00+08:00",
  "notes": []                            // 追加式备注（每次任务完成可追加一行要点）
}
```

### 2.4 字段来源

| 字段 | 来源 |
| --- | --- |
| `workspace`、`capabilities`、`keywords` | `workspaces.json` 关键词匹配 + 会话标题/首条消息关键词 + 历史工单 `route`/`request` |
| `role`、`responsibilities`、`out_of_scope` | 由 agent 根据会话摘要和工单记录起草，用户在确认草案时修改 |
| `domain`、`domain_path` | 默认取 workspace id；一个 workspace 下多个 worker 时按主题细分（如 `ai-exam/pdf`、`ai-exam/notes`） |
| `context.*` | `sessions.mjs` 扫描结果（UUID、`s` 编号、标题、体积、更新时间） |
| `context.health` / `checked_at` | `bootstrap` 扫描和每次 `dispatch --worker` 执行前用 `stat` 检查锚点文件（存在、体积、mtime）后回写 |
| `context.token_estimate` | 由 `size_mb` 粗略换算，只做展示/排序提示；真实花费以工单 `run.cost_usd` 为准 |
| `session_policy.*` | 全局默认 + 按会话体积/年龄推导 |
| `stats.*` | 工单完成回写（`updateTicket` 后同步更新 worker 表）；`cost_usd_*` 累加工单 `run.cost_usd` |

---

## 3. worker 实例与 session 的关系

核心原则：**worker 是长期岗位，session 是一次对话记录；一个 worker 绑定一个主上下文窗口，但执行任务时可以分叉出新 session。**

```text
Worker 实例（长期，存在 workers.json）
  ├─ 锚点 session：claude_session_id（历史对话，只读参考）
  ├─ latest_session_id：最近一次工单产生的会话
  └─ policy：怎么用这个窗口（fork / new-with-digest / resume-in-place）

Ticket 工单（一次性）
  └─ session：{ mode: new|fork|resume, claude_session_id }
       mode=new    → 新窗口 + 任务书（可注入 worker.context.summary）
       mode=fork   → --resume <锚点或最新 session> --fork-session（新 id，不污染原窗口）
       mode=resume → --resume <session> 原地续聊
```

对应关系细则：

1. **窗口标识统一用 Claude 会话 UUID**。cc-connect 的 `s14` 只是一个壳，它内部的 `agent_session_id` 才是真正的窗口；cc-connect 会话与 Claude Code 原始 jsonl 是**同一条会话的两种视图**，通过 `agent_session_id` / 第一条记录里的 `sessionId` 对得上，初始化时必须去重合并，不能让一个窗口变成两个 worker。
2. **一个 worker 一个独立上下文窗口**。worker 之间不共享 session，不互相 resume；跨 worker 交接只通过工单结果摘要和文件路径（沿用 v0.2 的「交接只给摘要和文件路径」原则）。
3. **默认不污染原窗口**。工单执行默认用 `fork` 或 `new-with-digest`，得到新的 `session_id` 后写入工单的 `session.claude_session_id`（现有行为），同时回写 worker 的 `context.latest_session_id` 和 `stats`。锚点 `claude_session_id` 只有用户确认「以新窗口为准」时才推进。
4. **`resume-in-place` 是显式例外**：仅当用户明确要求继续原窗口、且会话体积/年龄都在策略阈值内，才原地 resume。
5. **`--session` 兼容**：现有 `dispatch --session s14|<uuid>` 继续可用；后续可扩展 `--worker w-xxx`，由 worker 决定用哪个 session 和 mode。
6. **fork 目标的选择顺序**：先看 `latest_session_id`（最近一次工单分叉出的新窗口）——如果它存在、`size_mb ≤ max_resume_mb` 且在 `max_age_days` 内，优先以它为锚点分叉（越新越准、体积通常更小）；否则退回 `claude_session_id`；两者都超阈值就 `new-with-digest`。每次执行前必须 `stat` 一次目标 jsonl，结果写回 `context.health` / `checked_at`，不能只信表里的旧 `size_mb`。

---

## 4. 从已有会话自动/半自动生成 worker 实例

触发场景：用户把 Steward clone 到新电脑，本机已有 cc-connect 会话和 Claude Code 对话记录，希望不用手写注册表就得到一批实在可用的 worker。

入口（规划）：`node steward/steward.mjs bootstrap`。默认**只读扫描、只产出草案**，不执行工单、不调用模型（除非用户确认生成摘要）。

### 4.1 流水线

```text
扫描会话 → 过滤（去噪/去重/去 Steward 自产会话）
        → 聚类（按 workspace + 主题）
        → 打标（领域、职责、关键词、上下文模式）
        → 命名（中文显示名 + 英文 slug）
        → 写草案 workers.draft.json + 终端/微信表格
        → 用户确认（改名/删/合并/提升为 active）
        → 写入 steward/data/workers.json
```

### 4.2 数据来源（全部只读）

- `~/.cc-connect/sessions/*.json`：每个 `sN` 窗口 → `key`、`name`、`agent_session_id`、`history[]`（role/content/timestamp）、`updated_at`。
- `~/.claude/projects/<目录slug>/<uuid>.jsonl`：标题（首条用户消息，读头部 ≤200KB）、`size_mb`、`updated_at`、`project`。
- `steward/data/tickets.json`：历史工单的 `request` / `workspace` / `route` / `session`，用于补全领域属性和识别 Steward 自产会话。
- `steward/config/workspaces.json`：领域划分与关键词的「标准答案」。

### 4.3 筛选规则（可实现的具体条件）

| 步骤 | 规则 | 目的 |
| --- | --- | --- |
| 去重 | cc-connect 会话的 `agent_session_id` 与 Claude jsonl 的 UUID 相同 → 合并为一条，优先保留 cc-connect 的 `sN` 引用 | 一个窗口只对应一个候选 |
| 去自产 | 标题以 `# Steward Task Brief` 开头，或 UUID 出现在 `tickets.json` 的 `session.claude_session_id` 中 | 防止 worker 工单会话被当成新领域，生成套娃 worker |
| 去空 | `messages === 0` 或 `size_mb < 0.05` 且有效用户消息 < 2 条 | 过滤空会话 |
| 去低价值 | 只有一句指令且上下文很小（如「只回复两个字：可以」）→ 默认不进候选，可在 `--include-small` 下查看 | 一次性问答不是岗位 |
| 去旧 | `updated_at` 早于 45 天 → 默认不入选，标为 `stale` 候选 | 避免一堆过期窗口 |
| 去占位 | cc-connect 的 `default` 空壳、`agent_session_id` 为空的窗口 | 无可用上下文 |
| 聚类 | 同一 workspace 下关键词重叠 ≥ 2 或标题主题相同 → 合并为一个 worker 候选，锚点选体积最大且最近更新的会话 | 同一领域一个岗位，多个会话只作为证据 |
| 数量上限 | 首次 bootstrap 每个 workspace 最多 3 个、全局最多 10 个候选；按 `updated_at` 与消息数排序 | 草案可读、可确认 |
| 体积分级 | ≤8MB → `fork`；8–20MB → `new-with-digest`；>20MB → `new-with-digest` 且 `resume-in-place` 永久禁用 | 规避请求体上限风险 |
| 合并补全 | cc-connect 会话的 `size_mb` 为 `null`（`sessions.mjs` 只统计历史条数），去重合并时用对应 Claude jsonl 的实测 `size_mb` / `messages` 覆盖；找不到对应 jsonl 的 cc-connect 会话标 `health: "missing"`，只可作摘要来源、不可 `--resume` | 防止拿 `null` 体积误判 `fork` 或试图 resume 一个磁盘上不存在的窗口 |

### 4.4 命名规则

- **显示名 `name`（中文优先）**：`<领域/项目短名>` 或 `<领域> + <岗位>`，如「微信桥维护」「人工智能课程 PDF」「Obsidian 记忆整理」。从 workspace 名 + 会话标题高频词取，2~8 个汉字为宜。
- **标识 `id` / `slug`（ASCII）**：`w-` + 小写英文短横线，如 `w-wechat-bridge`、`w-ai-exam-pdf`；与 workspace id 同名时直接用 `w-<workspace.id>`。只用于命令行和文件，不展示给普通用户。
- 草案阶段允许 2~3 个备选名，由用户确认或改写；冲突时追加序号（`-2`）。

### 4.5 领域属性从哪来

优先级从高到低：

1. **workspace 注册表**（最可靠）：会话 jsonl 所在目录 slug 与 `workspaces.json` 的 `path` 转换结果一致 → 直接绑定对应 workspace；关键词再用 `workspace.keywords` 补全。
2. **历史工单**：`tickets.json` 里同 session 的工单已带 `workspace`、`route.reason`、`capabilities`，直接继承。
3. **会话内容**：标题（首条用户消息）+ 最近若干条消息的关键词，与 `router.mjs` 的 `CAPABILITY_RULES` 对照得出 `capabilities`。
4. **人工确认**：agent 给出草案表，用户在微信里回复「3 改名 xxx」「5 删掉」即可修正。

跨 workspace 路径不存在的会话（换电脑后旧路径没了）：仍生成 `candidate`，`workspace` 留空并提示用户重新绑定，不自动创建 workspace。

### 4.6 自动 vs 半自动

- **自动（无需确认）**：扫描、去重、过滤、聚类、生成本地草案文件 `steward/data/workers.draft.json`，终端打印表格。
- **半自动（必须确认）**：候选转正写 `workers.json`、生成 `summary`（需读会话内容，可走便宜模型或人工）、绑定到 workspace。默认**不在 bootstrap 时 resume 任何旧窗口**，避免慢和超 token 费用。

### 4.7 草案表示例（终端）

```text
Worker 候选（只读扫描，未写入）

#  名称               领域       会话锚点      体积     策略            最近更新      职责（自动提取）
1  微信桥维护          wechat-bridge  s17/9d4ed5e7  0.11MB  fork           12-16 23:12  管家、派活、工单
2  Obsidian 记忆整理   obsidian-vault 7df001b5     7.14MB  fork           12-16 17:06  笔记、踩坑、决策
3  人工智能课程 PDF    ai-exam        a3aa5114    23.66MB  new-with-digest 12-16 12:29  习题 PDF、抄写大全

确认：bootstrap --apply 1,2,3   或逐个改名/剔除后 --apply
```

---

## 5. 上下文复用方式

| 模式 | 什么时候用 | 实现 | 成本/风险 |
| --- | --- | --- | --- |
| `new-with-digest`（默认兜底） | 新领域、会话过大/过旧、锚点失效 | 新开 Claude 会话，任务书顶部注入 `worker.context.summary`（≤1000 字）+ 关键文件路径 | 最省、最安全；会丢细节，靠摘要和现场检查补 |
| `fork`（推荐默认） | 锚点 ≤8MB 且 14 天内更新 | `--resume <anchors> --fork-session`；新 session id 写回工单和 `latest_session_id` | 继承上下文，但可能有旧假设；任务书要求「先检查当前状态」 |
| `resume-in-place` | 用户明确要求续原窗口，且 ≤8MB、≤14 天 | `--resume <session>` | 最贴近原对话；会改原窗口，需用户确认 |

摘要维护：

- 每次工单完成，`worker-runner` 把结果摘要追加到 `notes`（单条 ≤200 字），超过 10 条时由下一次 fork/bootstrap 压缩成新的 `context.summary`。
- 摘要只放「结论、已改文件、待办」，不放完整日志；完整内容永远在工单 `run.result_text` 和 `data/runs/*.log`。

### 5.1 摘要模板（注入 `new-with-digest` 任务书顶部）

固定 5 段、总共 ≤1000 字（约 1200~1500 token），每段都要求带日期或文件路径，方便 worker 现场核对：

```text
【worker 上下文摘要 · 更新于 2026-12-16】
1. 目标：这个岗位长期负责什么（1~2 句）
2. 已定结论：已经拍板、不需要再讨论的事（列表，每条带日期）
3. 关键文件：路径 → 作用（只列真实存在、已确认的路径）
4. 禁忌/边界：不要动的文件、已否决的方案、out_of_scope 中的一项
5. 待办/下一步：上次没做完的事（没有就写「无」）
```

脱敏：生成摘要前把 token、`Authorization`、cookie、密码、手机号、身份证号、私钥片段替换为 `***`；摘要写入本机 `steward/data/workers.json`，不进版本库。

### 5.2 token 成本估算与省钱规则

| 模式 | 每次任务的上下文成本（粗估） | 省钱做法 |
| --- | --- | --- |
| `new-with-digest` | 任务书 + 摘要 ≈ 2k~4k token 固定开销 | 默认兜底；摘要压缩到 ≤1000 字，不要把日志整段塞进去 |
| `fork` | 继承锚点全量上下文；锚点每大 1MB 粗估多 10 万 token 输入，费用随锚点线性增长 | 优先分叉 `latest_session_id`（通常比老锚点小）；锚点 >8MB 一律不走 |
| `resume-in-place` | 同 fork，且后续每次继续叠加 | 仅用户明确要求时用；用完可考虑以新会话为准切换锚点 |

- 每次工单的 `run.cost_usd` 回写到 worker `stats.cost_usd_total` / `stats.last_cost_usd`；如果某 worker 连续任务花费明显偏高，先看 `stats.last_cost_usd` 是否因为锚点过大（`context.size_mb` / `token_estimate`），再把 `session_policy.default_mode` 切到 `new-with-digest`。
- 摘要刷新只在工单完成且结论/文件有变化时做，不做定时重算（避免为新摘要额外调用模型）。

### 5.3 锚点健康检查与故障降级

每次 `dispatch --worker` 选定模式之前，对目标会话做一次只读检查并回写 `context.health` / `checked_at`：

| 检查结果 | `health` | 采用的模式 | 用户可见提示 |
| --- | --- | --- | --- |
| jsonl 存在、≤8MB 且 ≤14 天 | `ok` | 按 `session_policy.default_mode`（默认 `fork`） | 无 |
| 存在但 8–20MB 或超过 14 天 | `too_large` / `stale` | 强制 `new-with-digest` | worker 表备注「锚点过大/过旧，已用摘要模式」 |
| 存在但 >20MB | `too_large` | 强制 `new-with-digest`，永久禁用 `resume-in-place` | 同上，并建议人工切锚点 |
| jsonl 已不在磁盘（被清理/换电脑） | `missing` | `new-with-digest`；`worker.status` 标 `stale` | 「锚点会话丢失，本次用摘要启动，请重新绑定会话」 |
| 找不到对应 jsonl 的 cc-connect 窗口 | `missing` | 只用其历史生成摘要，不可 `--resume` | 同上 |

- 降级一律不报错卡死：摘要还在就能继续干活；摘要也是空的才提示用户补一句背景。
- 路径失效（`workspaces.json` 的 `path` 不存在）时不自动改路径、不自动建 workspace，提示用户重新绑定。
- 权限边界：`workspace.allow_write === false` 时，任务书改写为只读要求（只出方案/报告，不写文件）；`out_of_scope` 命中的任务由前台管家先和用户确认再派。

---

## 6. 风险与对策

| 风险 | 现象/依据 | 对策 |
| --- | --- | --- |
| 旧窗口太大撞请求体上限 | 阿里云百炼有 16MB 请求体上限；本机实测存在 23.66MB、25.3MB、33.13MB 的 jsonl（AI 课程 PDF 子任务会话），42MB 历史曾直接 400 | 体积分级阈值（≤8MB fork，8–20MB 摘要，>20MB 禁用原地续聊）；默认 fork 而非 resume；每次复用前用 `stat` 检查最新体积 |
| 上下文污染 | fork 继承旧窗口里的过时认知 | 任务书固定写「先检查当前状态再动手」；摘要标注时间；关键事实要求查文件 |
| 套娃 worker | Steward 自己派出的工单会话被再次识别为领域 | 按标题 `# Steward Task Brief` 和 `tickets.json` 中 session id 双重排除 |
| 重复/碎片 worker | 同一窗口在 cc-connect 和 Claude Code 各出现一次；同一领域多个小会话 | 按 UUID 去重合并；按 workspace + 关键词聚类；每 workspace 候选上限 |
| 一次性问答被当成岗位 | 小会话、单句指令 | `messages < 2` / 小体积默认不进候选；候选状态必须人工确认才转正 |
| 摘要/worker 表泄漏隐私 | 会话里有路径、账号、token | `data/workers.json` 只存本机、不提交；摘要生成时脱敏（token/密码/cookie 替换为 `***`） |
| 锚点会话丢失 | 用户清理了 `~/.claude/projects` | worker 标 `stale`，自动降级为 `new-with-digest`，不报错卡死 |
| 并发写坏表 | 多个 worker 同时完成回写 | 复用文件锁 + tmp/rename 原子写，与 `tickets.json` 一致 |
| 误派 | worker 表变多后路由更乱 | `out_of_scope` 明确边界；路由仍以 workspace 为主键，worker 只在选定 workspace 内选上下文 |
| 扫描大目录吃内存 | `sessions.mjs` 原来整文件读入 jsonl 再切片，本机已有 23MB+ 会话 | 已改为只读文件头 200KB（`openSync` + `readSync`），标题取不到时退化 `(无标题)`，不再整文件读入 |
| 成本失控 | 大锚点每次 fork 都重复付大上下文费用 | worker 表记录 `token_estimate` / `stats.cost_usd_total`；默认摘要兜底；优先分叉 `latest_session_id` |

---

## 7. 插件扩展点（本期只留位，不实现）

设计原则：核心保持小而稳，外部能力通过 `steward/plugins/<插件名>/` 挂载，插件清单 `manifest.json` 声明能力与权限。默认不从网络自动安装插件。

| 扩展点 | 现状 | 插件化后的接口（规划） |
| --- | --- | --- |
| 会话来源 | `lib/sessions.mjs` 内置 cc-connect 与 Claude Code 两种 | `sources/<id>.mjs` 导出 `{ id, listSessions(ctx), resolveRef(ref) }`，返回统一 Session 结构 `{ source, key, id(claude_session_id), title, created_at, updated_at, size_mb, project, messages }` |
| 执行器（Agent） | `agents.json` 已可声明多个 CLI | 保持注册表方式，插件可提供 `agents.fragment.json` 自动合并 |
| 领域分类/摘要 | 内置规则 + agent 生成 | 钩子 `classifySession(session, workspaces)`、`summarizeContext(worker)` |
| worker 生成 | bootstrap 内置规则 | 钩子 `bootstrapCandidates(sessions, workspaces)`，可返回额外候选或过滤规则 |
| 工单完成回调 | `worker-runner.mjs` 硬编码调用 `cc-connect` 推送 | 事件 `ticket.completed` → 插件通道（微信、飞书、邮件、Webhook） |
| 入口/UI | CLI + HTTP API | HTTP API 保持稳定；插件可挂自定义路由或定时任务 |

`manifest.json` 草案：

```json
{
  "name": "steward-plugin-example",
  "version": "0.1.0",
  "kind": "session-source | notifier | classifier | ui",
  "permissions": ["read-sessions", "write-workers", "notify"],
  "entry": "./index.mjs",
  "hooks": ["listSessions", "ticket.completed"]
}
```

---

## 8. 中文优先策略

- **用户可见文本全中文**：README、教程、CLI 帮助与错误提示、工单状态、推送摘要、worker 表显示名。当前 `steward.mjs` 帮助文案与 `steward/README.md` 已是中文，无需大改。
- **标识符保留英文**：命令名、参数（`--detach`）、JSON 字段名、文件路径保持 ASCII，避免脚本、跨平台和复制粘贴出错。
- **英文内容隐藏**：不主动展示英文文档；未来如需保留，放 `docs/en/` 并在中文 README 中不置顶。
- **排版习惯**：中文标点、步骤编号、直接给可复制命令；面向微信场景的单条消息 ≤700 字（沿用 `notify.json` 的 `max_chars`）。

### 8.1 微信推送文案规范

后台 worker 完成/失败后推一条消息，目标是「一屏看完、知道下一步」：

```text
【已完成】T-20261216-232549-d788
（保留换行的结果要点，最多 480 字；超长截断并注明「完整结果看工单详情」）

详情：node steward/steward.mjs show T-20261216-232549-d788
```

```text
【失败】T-20261216-232549-d788
（优先推错误原因，最多 300 字）

重试：node steward/steward.mjs run T-20261216-232549-d788 --detach
详情：node steward/steward.mjs show T-20261216-232549-d788
```

规则：

- 首行固定 `【已完成】/【失败】+ 工单号`，状态一眼可辨；其余内容保留换行和列表，不把结果压成一整行。
- 微信不渲染 Markdown 表格/代码块，正文只用纯文本、短行、`-` 列表；整体不超过 `notify.json` 的 `max_chars`（默认 700）。
- 成功/失败推送都给出 `show` 命令；失败额外给出 `run … --detach` 重试命令，用户不用回去翻文档。
- 推送结果写回工单 `run.notified` / `run.notify_error`；`show` 会显示「推送：失败（原因）」，解决「没收到推送但不知道哪坏了」。
- 前台管家派活秒回文案保持一句：`已派给 worker #T-xxxx，完成后推给你。`；推送正文只发结果与下一步，不写「接下来我会……」。
- 多条工单同时完成的合并/静默时段属于 notifier 插件扩展位（第 7 节 `ticket.completed`），本期不实现。

---

## 9. 实施顺序建议（下一步）

1. 新增 `lib/workers.mjs`：读写 `data/workers.json`（文件锁）、`steward.mjs workers` 列表命令。
2. 新增 `lib/bootstrap.mjs`：实现 4.3 的过滤/去重/聚类，输出草案表与 `data/workers.draft.json`；`bootstrap --apply` 转正。
3. `dispatch` 增加 `--worker <id>`：按 `session_policy` 自动决定 `new-with-digest / fork / resume`；工单完成后回写 `stats` 与 `latest_session_id`。
4. 摘要注入：`buildBrief` 支持 `contextSummary` 参数。

本次不实施以上代码，只交付文档与注册表草案，供确认后再动手。