# Steward — 前台管家 + 后台 worker（v0.2）

把一句模糊的话，路由到合适的项目与 harness，建工单。**轻量的事秒回；重活立刻派给后台 worker，完成后推送结果。**

> 产品介绍见仓库根目录 [README.md](../README.md)；首次部署见 [docs/新手部署教程.md](../docs/新手部署教程.md)；worker 表设计见 [docs/steward-product-design-v2.md](../docs/steward-product-design-v2.md)，草案示例在 `config/workers.example.json`。

## 快速开始

```powershell
cd C:\Users\19237\wechat-bridge

# 看状态
node steward/steward.mjs status

# 看注册表
node steward/steward.mjs workspaces
node steward/steward.mjs agents

# 列出可复用的过去窗口（cc-connect 的 s14 等 + Claude Code 原始会话）
node steward/steward.mjs sessions --limit 20

# 只出计划，不执行（默认）
node steward/steward.mjs dispatch "修一下微信桥的启动脚本"

# 后台派活（秒回，完成后用 cc-connect send 推结果）
node steward/steward.mjs dispatch "整理 cc-connect 升级差异" --detach --json

# 复用旧窗口（--fork 表示分叉，不改原窗口）
node steward/steward.mjs dispatch "继续把剩下的部分做完" --workspace wechat-bridge --session s14 --fork --detach

# 大项目拆子任务
node steward/steward.mjs dispatch "子任务：..." --parent <父工单号> --detach

# 看工单 / 结果
node steward/steward.mjs tickets --open
node steward/steward.mjs show <ticket-id>

# 取消工单（排队中直接取消；执行中按锁文件核验 pid 后定向结束进程树）
node steward/steward.mjs cancel <ticket-id>
```

## 工单生命周期

```
dispatch → planned（待批准）
         → --detach → queued → running（worker 执行中）
                 → completed / failed
         → cancel → cancelled
```

- `dispatch` 默认只建 `planned` 工单，不花钱、不动文件；派单前会校验工作区路径和 Agent 可执行命令，缺失直接中文报错、不建工单
- `--detach` 立刻返回，detached `worker-runner` 执行；完成后 `cc-connect send` 推送短摘要（≤700 字），完整结果和日志留在工单
- 取消入口：CLI `cancel <ticket-id>` 或 HTTP `POST /tickets/<id>/cancel`。`planned`/`queued` 直接改 `cancelled`；`running` 会先核对 `steward/data/locks/<workspace>.lock` 里的 pid 与工单归属，再做定向进程树结束（Windows `taskkill /PID <pid> /T /F`），并写入 `run.cancelled_at` / `run.ended_at`；runner 收尾时不会把 `cancelled` 覆盖成 `completed`/`failed`
- 运行信息：`run.pid`（detached worker 进程号）、`run.heartbeat_at`（运行中每 30 秒刷新）、`run.started_at`/`ended_at`、`run.cancelled_at`、`run.failure_kind`（如 `context_overflow`）、`run.artifacts`（工单开始后工作区新增/修改的文件，最多 20 个），`show` 都会显示
- 同一工作区默认串行（`steward/data/locks/<workspace>.lock`）；后台 worker 遇到锁被占用会保持 `queued`、每 5 秒轮询等待，直到拿到锁、超时或被取消（不再立刻失败）；确认文件不冲突可加 `--parallel`
- 工单账本 `steward/data/tickets.json`（带文件锁）；日志 `steward/data/runs/<ticket-id>.log`

## 微信推送

文案规范见 `docs/steward-product-design-v2.md` 8.1 节，实际效果：

```text
【已完成】T-20261216-232549-d788
（结果要点，保留换行，最多 480 字）

详情：node steward/steward.mjs show T-20261216-232549-d788
```

失败推送分两类（`steward/lib/worker-runner.mjs`）：

- **推送微信（用户可行动）**：错误里含「需要用户 / 待补充 / needs_input」、配置或路径缺失（`ENOENT`、找不到工作区/会话、agent 命令不存在）、权限被拒（`EACCES` / `EPERM` / permission denied）等。首行 `【失败】`，正文优先是错误原因，并多一行 `重试：node steward/steward.mjs run <id> --detach`。
- **不推微信（管家自己看）**：其余失败，如 `context_overflow`、API 400/5xx、超时、无输出、worker 内部错误。此时工单 `run.notified=false`、`run.notify_suppressed=<原因>`（如 `context_overflow` / `timeout` / `no_output` / `worker_error`），并追加一行到 `steward/data/inbox.jsonl`（`time`、`ticket_id`、`status`、`error` 摘要、`artifacts` 若有、`notify_suppressed`）。

如果本工单开始后工作区有新增/修改文件，会追加一行 `已产出文件：…`（失败时也能看到产物）；已取消的工单推送首行是 `【已取消】`。

- 管家收件箱：`node steward/steward.mjs inbox` 列出静默失败事件，`node steward/steward.mjs inbox --clear` 清空；`show <id>` 里静默工单显示「推送：已静默（原因）」
- 推送结果会回写工单 `run.notified` / `run.notify_error`；如果没收到微信，先 `show <id>` 看有没有「推送：失败（原因）」或「推送：已静默（原因）」
- 总长度受 `config/notify.json` 的 `max_chars`（默认 700）限制
- **测试禁推**：设置环境变量 `STEWARD_NO_NOTIFY=1` 时 `notifyUser()` 直接跳过发送（返回 `sent:false, reason:disabled-by-env`）。所有冒烟测试命令都必须带它，严禁给用户微信发测试消息
- 多条工单同时完成的合并/免打扰留作 notifier 插件扩展位，本期未实现

## 会话复用

- `steward/lib/sessions.mjs` 只读扫描两个来源：
  - `~/.cc-connect/sessions/*.json` 里的每个对话窗口（`s15` 等 + 其 `agent_session_id`）
  - `~/.claude/projects/<目录slug>/<uuid>.jsonl` 的原始会话（标题、大小、更新时间）
- worker 通过 `claude -p --output-format json` 运行，记下 `session_id` / `total_cost_usd`
- `--session <s编号|UUID>` 传 `--resume`；加 `--fork` 传 `--fork-session`（新会话 id，不污染原窗口）
- 默认新 worker + 清晰任务书；旧窗口很大/很旧时别 resume（慢，可能撞阿里云 16MB 请求上限）

## 注册表与上下文护栏

- `steward/config/agents.json` — harness 注册表（本机 Claude Code，`--output-format json`）；可选字段 `max_budget_usd`，配置后 executor 会传 `--max-budget-usd <amount>` 给 claude
- 任务书（`steward/lib/brief.mjs`）内置硬性上下文约束：不直接 Read 大图片/整本 PDF/大 jsonl 原文，先提取文本/缩略图，边做边落盘，避免撞 16MB 请求体上限
- 失败输出包含 `Exceeded limit on max bytes to request body` 时记 `run.failure_kind = "context_overflow"`
- `steward/config/workspaces.json` — 项目注册表（wechat-bridge / cc-connect-source / obsidian-vault / sandbox）
- `steward/config/notify.json` — 完成后推送开关（默认走 `cc-connect send --stdin`）

## HTTP API

```powershell
node steward/steward.mjs serve --port 9820
```

```text
GET  /health
GET  /workspaces
GET  /agents
GET  /sessions?workspace=wechat-bridge
GET  /tickets?open=1&limit=20
GET  /tickets/<id>
POST /dispatch          { "task": "...", "workspace": "...", "session": "s14", "fork": true, "detach": true, "parent": "T-..." }
POST /tickets/<id>/run      # 202 立刻返回，交给独立后台 worker 执行（不在 serve 进程内跑）
POST /tickets/<id>/cancel   # 对 running 同样生效：核验锁文件 pid 归属后定向结束进程树
```

`/dispatch` 带 `run:true` 与 `/tickets/<id>/run` 都不在 `serve` 进程内执行 agent，而是拉起 detached 的 `worker-runner` 并返回 202；取消时只杀 worker 进程树，不会影响 API 服务。

设置 `STEWARD_TOKEN` 环境变量后，请求需带 `Authorization: Bearer <token>`。

## 安全边界

- 默认不执行，只出计划；`--detach` 才是用户明确要求执行
- 每个工单固定工作目录，不允许跨 workspace
- 超时会定向杀掉整个进程树（用 PID，不做无差别 taskkill）
- worker 完成后推送失败不影响结果落账，`show <id>` 永远能查到