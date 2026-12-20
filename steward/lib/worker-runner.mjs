#!/usr/bin/env node
// 后台 worker 入口：由 steward.mjs run --detach / dispatch --run --detach 以 detached 方式拉起。
// 负责执行工单、写回账本、完成后用 cc-connect send 推一条结果给用户。
// 推送文案按 docs/steward-product-design-v2.md 8.1 节：保留换行、一屏看完、失败给重试命令。

import { executeTicket } from "./run-ticket.mjs";
import { getTicket, updateTicket } from "./tickets.mjs";
import { notifyUser } from "./notify.mjs";

// 微信消息不是 Markdown 渲染器：保留换行和列表让手机上好读，只压掉多余空行
function formatForWechat(text, max) {
  const value = String(text || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (value.length <= max) return value;
  return `${value.slice(0, max).trimEnd()}…\n（已截断，完整结果看工单详情）`;
}

const id = process.argv[2];
if (!id) {
  console.error("用法：node worker-runner.mjs <ticket-id>");
  process.exit(2);
}

let ticket = null;
try {
  ticket = await executeTicket(id, {
    parallel: process.env.STEWARD_PARALLEL === "1",
    timeoutMins: process.env.STEWARD_TIMEOUT_MINS || undefined,
  });
} catch (error) {
  try {
    ticket = updateTicket(id, {
      status: "failed",
      run: { ended_at: new Date().toISOString(), error: error.message },
    });
  } catch {
    ticket = getTicket(id);
  }
}

const ok = ticket?.status === "completed";
// 失败时优先推错误原因，避免只看到空结果正文
const raw = ok
  ? ticket?.run?.result_text || ticket?.run?.output_tail
  : ticket?.run?.error || ticket?.run?.result_text || ticket?.run?.output_tail;
const body = formatForWechat(raw || "(无输出)", ok ? 480 : 300);
const footer = ok
  ? `详情：node steward/steward.mjs show ${id}`
  : `重试：node steward/steward.mjs run ${id} --detach\n详情：node steward/steward.mjs show ${id}`;
const message = [`【${ok ? "已完成" : "失败"}】${id}`, body, "", footer].join("\n");

const notified = notifyUser(message);
if (!notified.sent) console.error(`notify failed: ${notified.reason}`);
// 推送失败不再只留在 stderr（后台进程 stderr 不可见）：写回工单，show 能看到原因
try {
  updateTicket(id, {
    run: { notified: notified.sent, notify_error: notified.sent ? null : notified.reason },
  });
} catch {
  // 工单写回失败不影响退出码
}
process.exit(ok ? 0 : 1);