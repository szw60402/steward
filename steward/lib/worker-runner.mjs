#!/usr/bin/env node
// 后台 worker 入口：由 steward.mjs run --detach / dispatch --run --detach 以 detached 方式拉起。
// 负责执行工单、写回账本、完成后用 cc-connect send 推一条结果给用户。
// 推送文案按 docs/steward-product-design-v2.md 8.1 节：保留换行、一屏看完、失败给重试命令。

import { detectFailureKind, executeTicket } from "./run-ticket.mjs";
import { getTicket, updateTicket } from "./tickets.mjs";
import { classifyFailure, notifyUser } from "./notify.mjs";
import { appendInbox } from "./inbox.mjs";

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
// 本次派发的 attempt（startDetached 写入工单并透传），用于识别已被别的 run 接管的过期 worker
const expectedAttempt = process.env.STEWARD_ATTEMPT || null;

let ticket = null;
try {
  const current = getTicket(id);
  if (current && current.status === "cancelled") {
    ticket = current;
  } else if (
    expectedAttempt &&
    (!current || current.status !== "queued" || current.run?.attempt_id !== expectedAttempt)
  ) {
    // 工单已被别的 run 跑完/接管/取消：直接退出，不重复执行也不重复推送
    process.exit(0);
  } else {
    ticket = await executeTicket(id, {
      parallel: process.env.STEWARD_PARALLEL === "1",
      timeoutMins: process.env.STEWARD_TIMEOUT_MINS || undefined,
      // 工作区锁被占用时保持 queued 轮询等待，而不是立刻失败
      waitForLock: true,
      attemptId: expectedAttempt || undefined,
    });
  }
} catch (error) {
  try {
    const latest = getTicket(id);
    if (latest && latest.status === "cancelled") {
      ticket = latest;
    } else if (expectedAttempt && latest && latest.run?.attempt_id !== expectedAttempt) {
      process.exit(0);
    } else {
      ticket = updateTicket(id, {
        status: "failed",
        run: {
          ended_at: new Date().toISOString(),
          error: error.message,
          failure_kind: detectFailureKind(error.message),
        },
      });
    }
  } catch {
    ticket = getTicket(id);
  }
}

// 拿锁后复核发现工单已归别的 run：不覆盖、不推送
if (expectedAttempt && ticket && ticket.status !== "cancelled" && ticket.run?.attempt_id !== expectedAttempt) {
  process.exit(0);
}

const cancelled = ticket?.status === "cancelled";
const ok = ticket?.status === "completed";
// 失败时优先推错误原因，避免只看到空结果正文
const raw = ok
  ? ticket?.run?.result_text || ticket?.run?.output_tail
  : ticket?.run?.error || ticket?.run?.result_text || ticket?.run?.output_tail;
const body = cancelled
  ? "工单已取消。"
  : formatForWechat(raw || "(无输出)", ok ? 480 : 300);
const artifacts = Array.isArray(ticket?.run?.artifacts) ? ticket.run.artifacts : [];
const artifactsLine = artifacts.length
  ? `已产出文件：${artifacts.slice(0, 10).join("、")}${artifacts.length > 10 ? ` 等 ${artifacts.length} 个` : ""}`
  : "";

// 失败先分类：用户不可行动的失败不推微信，只记工单 + 管家收件箱
if (!ok && !cancelled) {
  const verdict = classifyFailure(ticket);
  if (!verdict.push) {
    const errorSummary = String(
      ticket?.run?.error || ticket?.run?.result_text || ticket?.run?.output_tail || "无输出"
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
    appendInbox({
      time: new Date().toISOString(),
      ticket_id: id,
      status: ticket?.status || "failed",
      error: errorSummary,
      ...(artifacts.length ? { artifacts } : {}),
      notify_suppressed: verdict.reason,
    });
    try {
      updateTicket(id, {
        run: { notified: false, notify_suppressed: verdict.reason, notify_error: null },
      });
    } catch {
      // 工单写回失败不影响退出码
    }
    process.exit(1);
  }
}

const footer = ok
  ? `详情：node steward/steward.mjs show ${id}`
  : cancelled
    ? `详情：node steward/steward.mjs show ${id}`
    : `重试：node steward/steward.mjs run ${id} --detach\n详情：node steward/steward.mjs show ${id}`;
const header = cancelled ? `【已取消】${id}` : ok ? `【已完成】${id}` : `【失败】${id}`;
const message = [header, body, ...(artifactsLine ? [artifactsLine] : []), "", footer].join("\n");

const notified = notifyUser(message);
if (!notified.sent) console.error(`推送失败：${notified.reason}`);
// 推送失败不再只留在 stderr（后台进程 stderr 不可见）：写回工单，show 能看到原因
try {
  updateTicket(id, {
    run: { notified: notified.sent, notify_error: notified.sent ? null : notified.reason },
  });
} catch {
  // 工单写回失败不影响退出码
}
process.exit(ok || cancelled ? 0 : 1);
