export function buildBrief({ request, workspace, agent, route }) {
  return `# Steward Task Brief

## 原始需求
${request}

## 执行环境
- 工作区：${workspace.name}（${workspace.id}）
- 路径：${workspace.path}
- 执行 Agent：${agent.name}（${agent.id}）
- 路由理由：${route.reason}

## 工作要求
1. 只做完成原始需求所必需的最小改动，不要顺手重构无关文件。
2. 先检查当前状态再动手；如果发现实际情况与需求描述不符，停下来并在结果里说明。
3. 不要修改工作区之外的路径；不要删除用户文件；除非原始需求明确要求，否则不要 git commit。
4. 完成后用中文汇报：做了哪些改动、如何验证、还有什么风险或待确认。
5. 控制上下文体积：不要直接用 Read 读大 PDF 或大图片（会以 base64 塞进上下文，容易超过 16MB 请求体上限被 API 拒掉）；需要看 PDF 就提取文本或渲染缩小后的缩略图，需要看图就缩小后再读。

## 验收
- 原始需求被满足
- 改动范围可解释
- 验证结果有实际输出，不写“应该可以”
`;
}