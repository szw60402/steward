# 研究笔记

这个目录是 Steward 的草稿本，本来就打算是临时的。

用来放：

- 我们觉得自己想要的需求；
- 实际碰到的痛点；
- 值得试试的小点子；
- 已有项目和灵感；
- 还没想明白的问题和已经做出的决定。

## 生命周期

```text
inbox → candidate → exploring → promoted → removed
```

- **inbox（收件箱）：** 随手记，不用整理格式。
- **candidate（候选）：** 值得讨论，还没被接受。
- **exploring（探索中）：** 正在调研或做原型。
- **promoted（已提炼）：** 已经搬进 `docs/`、issue 或代码。
- **removed（已移除）：** 做完了或者放弃了，直接删掉这一条。

某个条目真正落地之后，把长期有用的部分搬进 `docs/` 或代码，然后从这里删掉。这个目录应该越用越小，它不是第二个文档站。

## 文件

| 文件 | 用途 |
|---|---|
| [inbox.md](inbox.md) | 快速记录，想到什么先丢这里。 |
| [requirements.md](requirements.md) | 正在考虑的需求和用户故事。 |
| [pain-points.md](pain-points.md) | 让人难受的地方、临时办法、可能的修复。 |
| [ideas.md](ideas.md) | 小功能和小产品点子。 |
| [prior-art.md](prior-art.md) | 同类项目、亮点和教训。 |
| [sources.md](sources.md) | 链接和参考资料。 |
| [decisions.md](decisions.md) | 已做的决定和理由。 |

## 规则

- 新条目要写日期。
- 引用某个能力或数字时，附上来源链接。
- 标明状态：`seed`、`exploring`、`accepted`、`shipped`、`dropped`。
- 永远不要往这里放 token、私人聊天记录、客户数据或凭据。
- 一个点子尽量只写一行。需要写成一篇文档的，就不算小点子了。

## 清理

发版前过一遍这个目录：

1. 凡是描述已发布行为的，提炼进正式文档。
2. 关掉或丢掉过时的条目。
3. 已经解决的直接删掉。
4. 保持目录小到能一口气读完。