# Steward 设计迭代日志（三轮）

**时间：** 2026-12-16
**起点：** 父工单 T-20261216-231649-d2cd 交付的 `docs/steward-product-design-v2.md`、`README.md`、`docs/新手部署教程.md`、`steward/README.md`、`steward/config/workers.example.json`
**方法：** 每轮换一个视角挖痛点 → 对照仓库真实文件核实 → 最小改动落地 → 记录改了什么、为什么、验证结果
**约束：** 中文优先；只留插件扩展位，不大改运行代码；不动工作区外路径

---

## 第 1 轮：新手首次部署视角（含文档可读性）

### 痛点清单（逐条对照实际文件核实）

1. **引导语让 agent 依赖不存在的 `bootstrap` 命令**。教程第 1 步第 7 条要求按设计文档第 4 节生成 worker 表并"等我确认"，第 3 步第 4 条写"写入 `steward/data/workers.json`"；但 `steward/steward.mjs` 的 `main()` 里没有 `bootstrap` 命令，新手 agent 照做会卡住或自行编造文件。
2. **仓库地址写死且未核实**。引导语写死 `https://github.com/szw60402/steward`，换电脑或别人拿到的是别的链接/本地路径时会直接 404。
3. **冒烟测试会假阳性**。教程让 agent"在 sandbox 创建 hello.txt，内容写 ok"并"确认 sandbox 下出现 hello.txt，内容为 ok"。实际仓库里 `steward/sandbox/hello.txt` 本来就有（内容 `hello steward`），只看"文件存在"必过。
4. **教程对 `status` 能力的描述与代码不符**。教程 2.2 写"`agents.json` 里配置的路径不对，`status` 会提示"。实际 `lib/registry.mjs` 的 `registryIssues()` 只检查 `agent.command` 非空，不检查可执行文件是否存在；路径写错要到执行工单时才报 `spawn … ENOENT`。
5. **缺少报错对照表**。新手最常撞上的 7 类报错（`agents.json` 解析失败、工作区锁占用、账本锁超时、找不到会话、工作区路径不存在、没有匹配到工作区、`spawn ENOENT`）都能在代码里找到确切提示文案，但教程一条都没对应解释。
6. **前置清单 10 项 vs 引导语 9 条不对齐**，清单第 5、9、10 项描述与新版引导语不一致。

### 本轮改动（文件 + 改了什么 + 为什么）

| 文件 | 改动 | 为什么 |
| --- | --- | --- |
| `docs/新手部署教程.md` | 重写第 1 步可复制引导语：仓库地址改成占位提示；明确"以下命令都在仓库根目录执行"；第 3 条明确 `status` 不校验 command 路径需自己确认；第 7 条改为"只发对话候选表、不写文件，当前没有 bootstrap 命令"；第 8 条冒烟测试改为验证 `hello.txt` 内容确实变成 `ok` 且说明原内容 | 消除新手照做即卡住/误判通过的摩擦 |
| `docs/新手部署教程.md` | 更新前置步骤清单第 5、9、10 项与引导语对齐 | 消除两份清单自相矛盾 |
| `docs/新手部署教程.md` | 修正 2.2 节对 `status` 校验能力的错误描述 | 文档与 `registry.mjs` 实际行为一致 |
| `docs/新手部署教程.md` | 第 4 步预期输出改为新任务描述，并强调回读文件内容；新增「常见报错对照表」9 行 | 新手遇到报错可直接按提示词查原因与处理办法 |
| `docs/新手部署教程.md` | 第 3 步第 4 条改为"仅对话确认，不影响先用起来"；新增 Q6（链接打不开），调整 Q5/Q7 编号 | 删除对未实现命令的依赖 |

### 验证

- `Select-String` 检查教程中不再出现写死的 `szw60402` 链接与"写入 workers.json"表述。
- 报错对照表里每条中文报错文案均来自 `steward.mjs` / `tickets.mjs` / `run-ticket.mjs` / `registry.mjs` 实际字符串。

### 本轮未解决（留待后续轮次或代码实施）

- `registryIssues()` 仍不检查 `agent.command` 文件是否存在（本轮只把文档改成实话，未改代码）。
- `package.json` 的 `version` 是 `0.1.0` 而 `steward.mjs` 是 `0.2.0`，且 `description` 有乱码（非新手路径阻塞，暂不动）。
- `bootstrap`、`workers.mjs` 仍未实现（父工单设计文档第 9 节已列实施顺序）。

---

## 第 2 轮：微信交互体验 + 老用户日常使用视角

### 痛点清单（对照 `worker-runner.mjs` / `notify.mjs` / `steward.mjs` / `steward/README.md` 核实）

1. **推送正文被压成一整行**：`worker-runner.mjs` 旧 `clip()` 把 `\s+`（含换行）替换成空格，worker 汇报里的列表、分段、代码块全糊成一堵字墙，手机上极难读。
2. **推送首行偏工程口吻**：`【worker 完成】T-…` 中英混排；失败时写作 `【worker 失败】` 且没有「下一步怎么办」。
3. **失败推送可能推空**：旧逻辑 `result_text || error || output_tail`，失败时若 `result_text` 存在（比如模型说了一堆但退出码非 0），真正的错误原因 `run.error` 反而被挤掉。
4. **推送失败完全静默**：`steward.mjs` 的 `startDetached` 用 `stdio: "ignore"`，`worker-runner` 里 `notify failed:` 只写 stderr，等于丢掉；用户只会觉得「怎么没收到推送」，`show` 里也查不到原因。
5. **文档说能 `cancel`，CLI 没有这个命令**：`steward/README.md` 生命周期图写 `→ cancel → cancelled`，但 `steward.mjs` 的 `switch` 里没有 `cancel` 分支，只有 HTTP API `POST /tickets/<id>/cancel`。老用户照文档敲命令会得到 `未知命令：cancel`。
6. **推送文案没有规范**：`notify.json` 只有 `max_chars: 700`，`worker-runner` 却硬编码 500/300，且设计文档没规定模板，后续接飞书/邮件插件时无从对齐。

### 本轮改动

| 文件 | 改动 | 为什么 |
| --- | --- | --- |
| `steward/lib/worker-runner.mjs` | 用 `formatForWechat()` 替代 `clip()`：保留换行、最多压连续空行；超长截断时附「已截断，完整结果看工单详情」；首行改为 `【已完成】/【失败】+ 工单号`；失败时优先推 `run.error`；失败 footer 增加 `重试：node steward/steward.mjs run <id> --detach`；推送后把 `run.notified` / `run.notify_error` 写回工单 | 手机一屏可读、失败可自助处理、推送故障可查 |
| `steward/steward.mjs` | `formatTicket()` 在 `run.notified === false` 时多打一行 `推送：失败（原因）` | 让 `show` 能解释「为什么没收到微信」 |
| `docs/steward-product-design-v2.md` | 第 8 节新增 **8.1 微信推送文案规范**：完成/失败两种模板、字数预算（正文 480/300，整体 ≤700）、纯文本不用 Markdown 表格、`run.notified` 回写、与管家秒回文案对齐、合并/免打扰归 notifier 插件扩展位 | 把本轮落地的文案变成可执行规范，插件对接有准绳 |
| `steward/README.md` | 生命周期里注明「取消目前只有 HTTP 接口，CLI 暂无 `cancel`」；新增「微信推送」小节（模板示例、show 查推送失败、max_chars 限制、合并推送为插件扩展位） | 修正文档与 CLI 不一致，让老用户知道去哪看推送状态 |

### 验证

- `node --check steward/lib/worker-runner.mjs` 与 `node --check steward/steward.mjs` 均通过。
- `node steward/steward.mjs show T-20261214-224939-750a` 正常输出（原有工单无 `notified` 字段时不显示推送行，向后兼容）。
- 字数预算核算：完成消息 ≈ 24（首行）+ 480 + 20（截断提示）+ 90（footer）≈ 614 < 700；失败 ≈ 24 + 300 + 20 + 115 ≈ 459 < 700。

### 本轮未解决

- CLI 仍无 `cancel` 子命令（本轮只在文档写清现状，未加代码）。
- 多条工单同时完成的合并推送、免打扰时段未实现（设计已划到 notifier 插件扩展位）。
- 推送正文里未附工单短号，用户仍需带完整工单号（微信里由前台管家代为调用 `show`，无需用户手敲）。

---

## 第 3 轮：上下文复用与 token 成本 + 边界与故障视角

### 痛点清单（对照设计文档、`sessions.mjs`、`workers.example.json` 核实）

1. **文档与代码不符：宣称读头部 200KB，实际整文件读进内存**。设计文档 4.2 写「标题（首条用户消息，读头部 ≤200KB）」，但 `sessions.mjs` 的 `readClaudeTranscriptHead()` 用 `readFileSync(path, "utf8")` 读完整个 jsonl 才 `slice(0, 200_000)`。本机已有 23.66MB / 25.3MB / 33.13MB 会话，全量扫描时内存和耗时都会被放大。
2. **worker 表无法表达锚点会话的“健康状态”**：只有一个 worker 级 `status: stale`，无法区分「会话还在但太大」「会话文件已从磁盘消失」「还没检查过」；执行前也没规定要重新 `stat`，只信表里旧 `size_mb` 会做出错误复用决策。
3. **没有成本维度**：`stats` 只有工单计数，没有累计/最近一次花费，无法回答「这个 worker 是不是越用越贵」；`context` 也没有 token 粗估，无法排序比较锚点大小。
4. **摘要没有模板和脱敏清单**：只写「3~5 句摘要、脱敏 token/密码/cookie」，不同 agent 生成的摘要结构不一，`new-with-digest` 注入质量不稳定；脱敏清单也没覆盖手机号/身份证/私钥。
5. **故障兜底只有零散条目，没有决策表**：会话丢失、过大、过期、cc-connect 来源体积为 `null`、路径失效、`allow_write=false` 权限边界各自散在 4.3/5/6 节，实施时容易漏分支。
6. **示例 JSON 的占位 UUID 缺少警告**：`workers.example.json` 里是 `00000000-0000-...`，照抄后 `--session` 会拿着假 UUID 去 resume，报错信息不直观。
7. **fork 永远锚定老会话**：设计回写 `latest_session_id` 却没说什么时候用它；如果只分叉初始锚点，老锚点越大每次越贵，`latest_session_id` 白存。

### 本轮改动

| 文件 | 改动 | 为什么 |
| --- | --- | --- |
| `steward/lib/sessions.mjs` | `readClaudeTranscriptHead()` 改用 `openSync` + `readSync` 只读文件头 200KB（释放 fd），截断在多字节字符/半行 JSON 上由现有按行 `try/catch` 兜底 | 让实现与「只读头部 ≤200KB」一致，扫描大会话不再整文件进内存 |
| `docs/steward-product-design-v2.md` 第 2.3/2.4 节 | worker 实例 `context` 新增 `health`（`ok\|unverified\|missing\|too_large\|stale`）、`checked_at`、`token_estimate`；`stats` 新增 `cost_usd_total`、`last_cost_usd`，并补字段来源 | 健康状态、成本可观测，执行前先验锚点 |
| `docs/steward-product-design-v2.md` 第 3 节 | 新增第 6 条：fork 目标先选 `latest_session_id`（≤8MB、≤14 天内），否则退回锚点，否则 `new-with-digest`；执行前必须 `stat` 并回写 health | 减少对大锚点的重复付费、防止用旧体积做决策 |
| `docs/steward-product-design-v2.md` 第 4.3 节 | 新增「合并补全」规则：cc-connect 来源 `size_mb` 为 `null` 时用对应 jsonl 实测值覆盖；无对应 jsonl 的标 `health: missing` 不可 resume | 修掉去重合并时体积缺失的漏洞 |
| `docs/steward-product-design-v2.md` 第 5 节 | 新增 **5.1 摘要模板**（固定 5 段 ≤1000 字 + 脱敏清单）、**5.2 token 成本估算与省钱规则**（三模式成本表、`token_estimate` 公式 = `size_mb × 100000`、花费回写与降级建议）、**5.3 锚点健康检查与故障降级表**（含路径失效、`allow_write=false` 权限边界） | 把上下文复用的成本与故障处理从零散描述变成可执行规则 |
| `docs/steward-product-design-v2.md` 第 6 节 | 风险表新增「扫描大目录吃内存」「成本失控」两行及对策 | 与第 3/5 节改动呼应 |
| `steward/config/workers.example.json` | `_note` 加占位 UUID 警告；两个示例 worker 补 `health: "unverified"`、`checked_at: null`、`token_estimate`（11000 / 2366000，按公式与 `size_mb` 一致）、`stats.cost_usd_total`、`stats.last_cost_usd` | 示例结构与设计文档字段保持一致，防止照抄假 UUID |
| `README.md` | 文档导航新增《Steward 设计迭代日志》链接 | 让三轮迭代记录可被发现 |

### 验证

- `node --check steward/lib/sessions.mjs` 通过；`node steward/steward.mjs sessions --limit 6` 输出与改动前一致（s17/s16/s15/s14 与 claude-code 会话标题、体积均正常），`listSessions({limit:100})` 返回 75 条且 `id` 全部非空。
- `node -e "JSON.parse(...)"` 校验 `workers.example.json` 通过，`token_estimate === size_mb * 100000` 对两个示例均成立。

### 本轮未解决

- `bootstrap` / `lib/workers.mjs` / `dispatch --worker` 仍未实现，`health`、`checked_at`、`token_estimate`、`cost_usd_*` 目前只有设计和示例，等待实施时写入运行逻辑。
- `allow_write: false` 时改写任务书为只读要求需要改 `brief.mjs`，本轮只在设计文档定义规则，未改代码。
- `sessions.mjs` 的 `token_estimate` 是 `size_mb` 粗算（1MB≈10 万 token），不是精确 tokenizer；需要用真实调用数据校准。
- 第 1 轮发现的 `registryIssues()` 不校验 `agent.command` 文件存在、`package.json` 版本/描述乱码、CLI 缺 `cancel` 子命令，三轮均未改代码，留待后续。

---

## 三轮总结

| 轮次 | 视角 | 主要落地文件 |
| --- | --- | --- |
| 1 | 新手首次部署 + 文档可读性 | `docs/新手部署教程.md` |
| 2 | 微信交互体验 + 老用户日常使用 | `steward/lib/worker-runner.mjs`、`steward/steward.mjs`、`docs/steward-product-design-v2.md`（8.1）、`steward/README.md` |
| 3 | 上下文复用与 token 成本 + 边界与故障 | `steward/lib/sessions.mjs`、`docs/steward-product-design-v2.md`（2.3/2.4/3/4.3/5.1-5.3/6）、`steward/config/workers.example.json`、`README.md` |

**尚未解决清单（跨轮汇总）：**

1. 代码侧未实现：`bootstrap`、`lib/workers.mjs`、`dispatch --worker`、摘要注入、`health` 回写、`allow_write=false` 只读任务书。
2. `registryIssues()` 不检查 `agent.command` 指向的可执行文件是否存在（文档已改成实话）。
3. CLI 没有 `cancel` 子命令（仅 HTTP API）；工单执行中暂不能取消。
4. 多条工单同时完成的合并推送、免打扰时段未实现（归 notifier 插件扩展位）。
5. 推送里无工单短号，需前台管家代查完整工单号。
6. `token_estimate` 为粗略估算，需用实际 `cost_usd` 校准。
7. `package.json` 版本号（0.1.0）与 CLI `VERSION`（0.2.0）不一致，`description` 存在乱码。
8. 仓库非 git 仓库，未做任何 commit；所有改动均在 `C:\Users\19237\wechat-bridge` 内。

---

## 第 4 轮：调研报告 R1~R3 落地（自动化机制完善）

依据 `docs/steward-执行效率与同类调研-20261223.md` 的 R1~R3 建议，改公开仓库 `steward/` 子目录代码。

### 本轮改动

| 文件 | 改动 | 为什么 |
| --- | --- | --- |
| `steward/lib/run-ticket.mjs` | detached 写回 `run.pid`；执行中每 30s 刷新 `run.heartbeat_at`；锁冲突支持 `waitForLock`（保持 queued 每 5s 轮询直到超时/取消）；结束后扫描工作区新增/修改文件写 `run.artifacts`（≤20 个）；识别 `Exceeded limit on max bytes to request body` 写 `run.failure_kind=context_overflow`；结束写回前检查是否已取消，不覆盖 cancelled | R1/R2/R3 核心逻辑落地 |
| `steward/steward.mjs` | 新增 `cancel <ticket-id>` 子命令与共用 `cancelTicket()`：planned/queued 直接取消，running 核对锁文件 pid 归属后定向结束进程树（Windows `taskkill /PID /T /F`），写 `cancelled_at`/`ended_at`/`cancelled_by`；HTTP cancel 对 running 生效（去掉 409）；`show` 增加进程、心跳、入队、取消、失败类型、产物；`dispatch`/`startDetached` 调 `validateRunnable`；detached 启动写 `run.pid` | R1/R3 |
| `steward/lib/worker-runner.mjs` | 使用 `waitForLock`；结束写回前检查 cancelled；失败识别 failure_kind；失败/完成推送追加「已产出文件：…」；取消工单推送 `【已取消】` | R1/R2/R3 |
| `steward/lib/registry.mjs` | 新增 `commandExists()`（文件或 PATH）与 `validateRunnable()`；`registryIssues()` 补 `agent.command` 存在性检查 | R3 前置校验 |
| `steward/lib/brief.mjs` | 任务书第 5 条强化上下文硬约束（不直接 Read 大图/整本 PDF/大 jsonl，先提取/缩图/分段），新增第 6 条「边写边落盘」 | R2 上下文预算护栏 |
| `steward/lib/executor.mjs` | agents.json 配了 `max_budget_usd` 时给 claude 传 `--max-budget-usd <amount>`（已用 `claude --help` 确认参数名） | R2 预算上限 |
| `docs/steward-执行效率与同类调研-20261223.md` | 从 `wechat-bridge/docs` 复制调研报告进仓库 | 需求要求一起提交 |
| `steward/README.md` | 补 `cancel` 用法、心跳/pid/产物/失败类型字段、running 取消规则、锁排队行为、前置校验与 `max_budget_usd` 说明 | 文档与代码对齐 |

### 验证

- 全部 `.mjs` 通过 `node --check`。
- 在 `steward/sandbox` 用假 agent 做冒烟测试（28 项全过，测试后清理临时文件）：前置校验中文报错且不建工单；detached 写 `run.pid`/心跳；失败识别 `context_overflow` 且产物入账；`cancel` 对 planned 与 running 生效（进程树消失、写 `cancelled_at`/`ended_at`、未被覆盖为 failed）；运行中心跳 30s 递增；锁冲突时第二单保持 queued、等第一单结束后自动完成；`--max-budget-usd 1.5` 确实传给 agent。

### 本轮未解决 / 待确认

- 沿用整目录锁，未做 worktree 隔离（R5）。
- 预算统计聚合、context_overflow 自动重试、最小验收信息（R4）未做。
- cancel 依赖锁文件/`run.pid` 核验，`--parallel` 并行任务无锁时退回用 `run.pid` 定向结束。
---

## 第 5 轮：失败通知分类 + 测试禁推（`STEWARD_NO_NOTIFY`）

背景：冒烟测试工单 T-20261224-223414-a49b 失败后按原流程给用户微信推了【失败】(无输出)；用户要求这类失败只给管家看。工作区在 `C:\Users\19237\steward`（main dbf9812 之上）。

### 本轮改动

| 文件 | 改动 | 为什么 |
| --- | --- | --- |
| `steward/lib/worker-runner.mjs` | 失败先 `classifyFailure()` 分类：用户可行动（需要用户/待补充/needs_input、ENOENT/找不到工作区或会话/命令不存在、权限被拒）照旧推微信；其余（context_overflow、API 400/5xx、超时、无输出、worker 内部错误）不推送，写 `run.notified=false`、`run.notify_suppressed=<原因>` 并追加 `steward/data/inbox.jsonl` | 失败通知默认只进管家账本 |
| `steward/lib/inbox.mjs` | 新增：`appendInbox` / `readInbox` / `clearInbox`，`DATA_DIR/inbox.jsonl` 一行一个 JSON | 管家收件箱 |
| `steward/lib/notify.mjs` | `STEWARD_NO_NOTIFY=1` 时直接返回 `{sent:false, reason:"disabled-by-env"}`，不调用 cc-connect | 测试禁推，避免再次误发用户微信 |
| `steward/steward.mjs` | 新增 `inbox [--clear] [--json]` 子命令；`show` 对静默工单显示「推送：已静默（原因）」；help 补 `inbox` | 管家查看/清空静默失败 |
| `steward/README.md` | 「微信推送」一节写清失败分类规则、inbox.jsonl 字段、`inbox` 命令、`STEWARD_NO_NOTIFY=1` | 文档与代码对齐 |
| `docs/steward-迭代日志.md` | 追加本轮记录 | 迭代留痕 |

### 验证

- 全部 `.mjs` 通过 `node --check`。
- sandbox 冒烟测试全程带 `STEWARD_NO_NOTIFY=1`：假 agent 输出 "worker boom" 失败 → 未调用推送、`run.notified=false`、`run.notify_suppressed=worker_error`、`inbox.jsonl` 新增一条且 `inbox` 可列出、`show` 显示已静默；`inbox --clear` 后文件清空；`notifyUser()` 直接返回 `sent:false reason=disabled-by-env`。
- 分类逻辑单测：需要用户/ENOENT/权限被拒 → 推；context_overflow/timeout/no_output → 静默。

### 待确认

- 分类基于错误文本正则，若某类错误文案变化可能误判；后续可考虑由 executor 传结构化错误类型。
- 取消工单仍按原行为推送【已取消】，本轮未改。

---

## 第 6 轮：修第二轮审计两个 P0（B1 serve 进程内执行 / B2 同一工单双跑）

依据 `docs/steward-痛点挖掘-第2轮-20261224.md` 的 B1、B2。

### 本轮改动

| 文件 | 改动 | 为什么 |
| --- | --- | --- |
| `steward/steward.mjs` | HTTP `POST /dispatch {run:true}` 与 `POST /tickets/:id/run` 不再在 serve 进程内 `executeTicket`，统一走 `startDetached()` 拉起独立 detached `worker-runner` 并返回 202；`startDetached` 改为账本锁内条件状态迁移（`queued/running/cancelled` 均拒绝），写入 `run.attempt_id` 并透传 `STEWARD_ATTEMPT` | B1：取消按锁里 pid 杀进程树只杀 worker，不再误杀 serve 同进程其它工单；B2：并发 `run/dispatch --detach` 只有一个能置 queued |
| `steward/lib/tickets.mjs` | 抽出 `mergeTicket()`；新增 `updateTicketIf(id, predicate, patch)` 条件更新（同一 `withStoreLock` 内判断） | B2 CAS 基础 |
| `steward/lib/run-ticket.mjs` | `executeTicket` 支持 `attemptId`：等锁循环与拿到锁后都重新读账本，已取消 / 状态非 queued / `attempt_id` 不匹配（已被别的 run 跑完或接管）就释放锁直接返回 | B2：等锁结束后不再重复执行同一工单 |
| `steward/lib/worker-runner.mjs` | 启动时校验 `STEWARD_ATTEMPT` 与工单 `status=queued` + `run.attempt_id`，过期 attempt 直接 exit 0（不执行不推送）；异常兜底与收尾前也复核 attempt | B2 |
| `docs/steward-痛点挖掘-第2轮-20261224.md`、`steward/README.md`、本文件 | 标注 B1/B2 已修复，HTTP API 说明 202 + 后台 worker | 文档状态同步 |

### 验证

- 全部 `.mjs` 通过 `node --check`。
- 临时目录（验证后已清理）复制仓库 + 假 agent 跑端到端脚本，30/30 通过：
  - B1：`serve` 下 `POST /dispatch {run:true}` 188ms 返回 202，执行 pid ≠ serve pid；`POST /tickets/:id/run` 74ms 返回 202 且执行 pid ≠ serve pid；取消 running 工单后 worker 被结束、`/health` 仍 200、另一工作区在跑工单正常 completed；两种入口取消后 serve 进程均存活。
  - B2：同一工单二次 `run --detach` 报「正在排队或执行」，假 agent 只被调用 1 次；并发两次 `--detach` 仅一个成功（codes=0,1）且只跑 1 次；completed 工单上用旧/错 attempt 启 worker 直接 exit 0 不重复执行；等锁 worker 在工单被别的 run 标完成后醒来放弃执行（0 次调用）、原状态不被覆盖、锁文件已释放。

### 待确认

- 直接前台 `run <id>`（非 detached）仍可对 completed/failed 工单重跑（有意保留的重试路径），`attempt_id` 校验只作用于 detached worker。
- `--parallel` 前台并发仍不受工作区锁约束，不在本轮范围。
