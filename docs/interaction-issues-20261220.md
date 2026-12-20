# 交互问题记录：2026-12-20 批量派发 worker 踩到的坑

**场景：** 微信管家一次派了 3 个后台 worker（AI 实验一、AI 实验二、Python 实验修订），并连续往微信发了 8 个文件。

---

## 问题 1：detached worker 丢失 `--timeout` 参数（已修复）

**现象**
`node steward/steward.mjs dispatch "..." --workspace ai-exam --parallel --timeout 120 --detach`
派出的 worker 仍在 30 分钟被终止（工单 `run.timeout_mins` 记的是 30），此时 worker 已经把 4 份报告全部写完，只差发文件/汇报环节被掐断。

**原因**
`cmdDispatch` 把 `timeoutMins` 传给了 `startDetached()`，但 `startDetached()` 只把 `STEWARD_PARALLEL` 放进子进程环境变量，没有把超时传下去；
`lib/worker-runner.mjs` 调 `executeTicket(id, { parallel })` 时也不带 `timeoutMins`，于是退回 `config/agents.json` 的默认值 `30`。只有前台同步 `--run` 模式才会用 `--timeout`。

**修复**
- `steward/steward.mjs` `startDetached()`：环境变量增加 `STEWARD_TIMEOUT_MINS`。
- `steward/lib/worker-runner.mjs`：读取 `STEWARD_TIMEOUT_MINS` 并传给 `executeTicket`。

**验证**
`node --check steward/steward.mjs steward/lib/worker-runner.mjs` 通过。

---

## 问题 2：worker 把大图/PDF 读进上下文，请求体超过 16MB 上限

**现象**
实验二 worker 运行约 30 分钟后 API 返回 `400 Exceeded limit on max bytes to request body : 16777216`，工单 failed；
但报告文件已经写完。事后查证：该 worker 的会话 jsonl 达 **32.4MB**（另一个 worker 10.9MB）。

**原因**
worker 把生成的图表 / PDF 页面预览 PNG 反复用 Read 读进上下文，图片以 base64 写入对话历史，越积越多，最终单次请求体超过网关的 16,777,216 字节上限。
（和 v0.2 设计里「>20MB 不续聊」的结论是同一个根因。）

**修复 / 规避**
- `steward/lib/brief.mjs` 的工作要求新增第 5 条：控制上下文体积，不要直接用 Read 读大 PDF/大图，改用文本提取或缩略图。
- 后续可做：派发时检查 `--session` 会话文件体积；worker 失败但产出已在磁盘时，由管家核验文件完整性后代为交付，不能只转发失败通知。

---

## 问题 3：微信 `context_token` 失效，连发文件后发送全部报 ret=-2

**现象**
一次性 `cc-connect send --file` 连发 8 个文件，前 5 个成功；第 6 个起报
`weixin: sendMessage ret=-2 (expired context_token); user must send a new message to refresh the session token: prepare failed`，
之后纯文字也发不出去，连 agent 当轮的文本回复也一起失败（回复丢失）。
用户再发一条新消息后才恢复，剩下 3 个文件补发成功。

**原因**
微信 iLink 的 `context_token` 随每条入站消息下发，回复时必须原样带上；短时间连续发送多个消息/文件后，接口返回 `ret=-2 / prepare failed`。
cc-connect 在「没有更新的 token」时按设计快速失败（fail fast），不排队也不等待；所以那一轮 agent 的回复文本直接丢了。

**规避**
- 一次不要连发太多文件；拆开分批、等用户回一条消息刷新 token 再继续。
- 发送失败时工单 `run.notified` / `run.notify_error` 会记录原因，管家可用 `show <工单号>` 查。
- 后续可做（cc-connect 侧）：发送遇到 ret=-2 时把待发内容挂起，等下一次入站消息刷新 token 后补发，避免回复丢失。

---

## 结论

- Agent 的上下文只受自己被 Read 的文件影响；磁盘上的中间文件不会自动进入上下文——但 worker 读图会把它自己撑爆，任务书要提前约束。
- 后台 worker 的「超时 / 通知失败 / 发送失败」都不算交付失败：产出文件已落盘时应由管家核验后交付。