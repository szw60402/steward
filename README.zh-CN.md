# Steward — 把一句话交给对的智能体

> 你只管说一句人话，Steward 负责找到合适的项目和执行器，建一张可追踪的工单，把重活交给后台 worker，做完再把结果推回给你。

Steward 是一套跑在自己电脑上的「智能体管家」：它把微信 / 飞书 / 终端里的一句模糊请求，翻译成结构化的任务书，路由到对应项目和执行器（当前支持本机 Claude Code），用独立的后台 worker 去执行，并把全过程记在工单账本里。聊天记录会丢，工单不会。

**中文优先**：界面文案、命令提示、文档均以中文为主；命令名与 JSON 字段保留英文标识符，保证脚本和跨平台兼容。

---

## 它解决什么问题

- **不想每次重新交代背景**：worker 表记住每个领域的工作属性、职责范围和上下文窗口，同类任务直接复用。
- **不想等**：轻的事前台秒回；重活派给后台 worker，完成后主动推送摘要。
- **不想弄丢上下文**：换新电脑 clone 项目后，能从本机已有的对话记录（cc-connect 会话 / Claude Code 原始会话）初始化出一批 worker 实例。
- **不想黑盒**：每一张工单都记录原话、路由理由、会话、日志、退出码和花费，随时可查。

---

## 核心概念

| 概念 | 说明 | 落地位置 |
| --- | --- | --- |
| 工作区（Workspace） | 一个项目目录 + 关键词 + 能力标签 | `steward/config/workspaces.json` |
| 执行器（Agent） | 真正干活的 CLI，如本机 Claude Code | `steward/config/agents.json` |
| 工单（Ticket） | 一次派活的完整记录：原话、任务书、状态、结果 | `steward/data/tickets.json` |
| worker 表（Worker） | 按领域组织的长期岗位 + 可复用上下文入口 | 设计见 [docs/steward-product-design-v2.md](docs/steward-product-design-v2.md)，草案见 `steward/config/workers.example.json` |
| 会话（Session） | 某一次真实的对话记录（cc-connect 的 `s14` 或 Claude Code 的 UUID） | `~/.cc-connect/sessions/*.json`、`~/.claude/projects/*/*.jsonl` |

一句话流程：

```text
用户原话 → 路由（项目/执行器）→ 建工单 → 后台 worker 执行 → 推送结果
                                         ↑
                                     worker 表：领域 + 职责 + 上下文窗口
```

---

## 快速开始

### 已有环境，30 秒体验

```powershell
cd C:\Users\19237\wechat-bridge

node steward/steward.mjs status          # 看管家状态
node steward/steward.mjs workspaces      # 看项目注册表
node steward/steward.mjs sessions        # 看可复用的历史对话窗口

# 只出计划，不执行（默认，不花钱不动文件）
node steward/steward.mjs dispatch "修一下微信桥的启动脚本"

# 后台派活，秒回，完成后推送结果
node steward/steward.mjs dispatch "整理目录并汇报" --workspace sandbox --detach --json
```

### 新电脑首次部署

把仓库链接发给你的 AI agent，让它自动做前置检查，再按提示完成几步人工操作即可。完整步骤与可复制的引导语见：

👉 **[docs/新手部署教程.md](docs/新手部署教程.md)**

---

## 文档导航

- [Steward 产品设计 v2](docs/steward-product-design-v2.md) — worker 表数据结构、worker 与 session 关系、自动初始化流程、上下文复用、风险与插件扩展点
- [新手部署教程](docs/新手部署教程.md) — 面向国内用户：发给 agent 的引导语、agent 前置清单、人工步骤、常见问题
- [Steward 命令行与接口说明](steward/README.md) — CLI 命令、工单生命周期、会话复用、HTTP API
- [Steward 设计迭代日志](docs/steward-迭代日志.md) — 三轮「挖痛点 → 改进」记录：新手首次部署、微信交互体验、上下文复用与故障边界
- [worker 表草案](steward/config/workers.example.json) — 注册表 JSON 示例

---

## 工作区结构

```text
wechat-bridge/
├─ README.md                     ← 本文件：产品介绍
├─ docs/
│  ├─ steward-product-design-v2.md
│  └─ 新手部署教程.md
├─ steward/
│  ├─ steward.mjs                ← CLI 入口（status / dispatch / run / sessions / serve…）
│  ├─ README.md                  ← 命令行与接口说明
│  ├─ config/                    ← agents / workspaces / notify / workers.example.json
│  ├─ data/                      ← tickets.json、runs/ 日志、locks/ 工作区锁
│  └─ lib/                       ← 路由、会话扫描、执行器、工单账本、推送
├─ package.json
└─ CLAUDE.md                     ← 管家工作约定
```

---

## 安全边界

- `dispatch` 默认只建「待批准」工单，不执行、不花钱；`--detach` 才是明确要求执行。
- 每个工单固定工作目录，不允许跨工作区。
- 同一工作区默认串行（文件锁），确认文件不冲突才加 `--parallel`。
- 超时只按 PID 定向结束进程树，不做无差别杀进程。
- 推送失败不影响结果落账，`show <工单号>` 永远能查到。
- 历史会话只读扫描；worker 表只存在本机 `steward/data/`，不随仓库提交。

---

## 路线图

- [x] v0.1 工作区/执行器注册表、确定性路由、工单账本
- [x] v0.2 前台管家 + 后台 worker、会话复用（--session / --fork）、结果推送
- [ ] v2 worker 表：领域岗位、职责范围、上下文复用策略（设计文档已完成）
- [ ] 首次部署引导：从已有会话半自动生成 worker 实例
- [ ] 插件系统：会话来源、推送通道、领域分类器可插拔（文档已留扩展位）