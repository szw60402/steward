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
```

## 工单生命周期

```
dispatch → planned（待批准）
         → --detach → queued → running（worker 执行中）
                 → completed / failed
         → cancel → cancelled
```

- `dispatch` 默认只建 `planned` 工单，不花钱、不动文件
- `--detach` 立刻返回，detached `worker-runner` 执行；完成后 `cc-connect send` 推送短摘要（≤700 字），完整结果和日志留在工单
- 取消工单目前只有 HTTP 接口：`POST /tickets/<id>/cancel`（CLI 暂无 `cancel` 子命令；执行中的工单暂不能取消）
- 同一工作区默认串行（`steward/data/locks/<workspace>.lock`）；确认文件不冲突可加 `--parallel`
- 工单账本 `steward/data/tickets.json`（带文件锁）；日志 `steward/data/runs/<ticket-id>.log`

## 微信推送

文案规范见 `docs/steward-product-design-v2.md` 8.1 节，实际效果：

```text
【已完成】T-20261216-232549-d788
（结果要点，保留换行，最多 480 字）

详情：node steward/steward.mjs show T-20261216-232549-d788
```

失败时首行是 `【失败】`，正文优先是错误原因，并多一行 `重试：node steward/steward.mjs run <id> --detach`。

- 推送结果会回写工单 `run.notified` / `run.notify_error`；如果没收到微信，先 `show <id>` 看有没有「推送：失败（原因）」
- 总长度受 `config/notify.json` 的 `max_chars`（默认 700）限制
- 多条工单同时完成的合并/免打扰留作 notifier 插件扩展位，本期未实现

## 会话复用

- `steward/lib/sessions.mjs` 只读扫描两个来源：
  - `~/.cc-connect/sessions/*.json` 里的每个对话窗口（`s15` 等 + 其 `agent_session_id`）
  - `~/.claude/projects/<目录slug>/<uuid>.jsonl` 的原始会话（标题、大小、更新时间）
- worker 通过 `claude -p --output-format json` 运行，记下 `session_id` / `total_cost_usd`
- `--session <s编号|UUID>` 传 `--resume`；加 `--fork` 传 `--fork-session`（新会话 id，不污染原窗口）
- 默认新 worker + 清晰任务书；旧窗口很大/很旧时别 resume（慢，可能撞阿里云 16MB 请求上限）

## 注册表

- `steward/config/agents.json` — harness 注册表（本机 Claude Code，`--output-format json`）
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
POST /tickets/<id>/run
POST /tickets/<id>/cancel
```

设置 `STEWARD_TOKEN` 环境变量后，请求需带 `Authorization: Bearer <token>`。

## 安全边界

- 默认不执行，只出计划；`--detach` 才是用户明确要求执行
- 每个工单固定工作目录，不允许跨 workspace
- 超时会定向杀掉整个进程树（用 PID，不做无差别 taskkill）
- worker 完成后推送失败不影响结果落账，`show <id>` 永远能查到