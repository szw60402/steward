// 后台 worker 完成后主动推一条微信消息，管家不用轮询。
// 走 cc-connect send（stdin 方式，避免引号/换行转义问题）；失败不影响工单落账。

import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { CONFIG_DIR } from "./registry.mjs";

function loadNotifyConfig() {
  const path = join(CONFIG_DIR, "notify.json");
  let cfg = {};
  try {
    if (existsSync(path)) {
      cfg = JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, ""));
    }
  } catch {
    // 配置损坏就用默认值
  }
  return {
    enabled: cfg.enabled !== false,
    run_js: cfg.run_js || join(process.env.APPDATA || "", "npm", "node_modules", "cc-connect", "run.js"),
    max_chars: Number(cfg.max_chars) || 700,
  };
}

// 失败通知分类：只有用户能采取行动的错误才推微信，其余只进管家收件箱
// 例：需要用户补充、配置/路径缺失、会话或命令不存在、权限被拒
const ACTIONABLE_PATTERNS = [
  /需要用户|待补充|needs_input/i,
  /ENOENT|EACCES|EPERM|permission denied|access denied/i,
  /权限.{0,4}(拒|不足|缺少)/,
  /工作区.{0,20}(不存在|找不到)|找不到工作区|找不到会话|会话.{0,20}(不存在|找不到)/,
  /命令不存在|command not found|agent command/i,
  /(路径|文件|目录)不存在/,
];

export function classifyFailure(ticket) {
  const text = [ticket?.run?.error, ticket?.run?.result_text, ticket?.run?.output_tail]
    .filter(Boolean)
    .join("\n");
  if (ACTIONABLE_PATTERNS.some((re) => re.test(text))) {
    return { push: true, reason: null };
  }
  const reason = ticket?.run?.failure_kind
    || (ticket?.run?.timed_out ? "timeout" : null)
    || (text.trim() ? "worker_error" : "no_output");
  return { push: false, reason };
}

export function notifyUser(message) {
  // 测试开关：冒烟测试必须带 STEWARD_NO_NOTIFY=1，严禁给用户微信发测试消息
  if (process.env.STEWARD_NO_NOTIFY === "1") {
    return { sent: false, reason: "disabled-by-env" };
  }
  const cfg = loadNotifyConfig();
  if (!cfg.enabled) return { sent: false, reason: "推送已关闭" };
  if (!existsSync(cfg.run_js)) return { sent: false, reason: `cc-connect run.js 不存在：${cfg.run_js}` };
  const text = String(message || "").slice(0, cfg.max_chars);
  const result = spawnSync(process.execPath, [cfg.run_js, "send", "--stdin"], {
    input: text,
    encoding: "utf8",
    timeout: 20000,
    windowsHide: true,
    env: process.env,
  });
  return {
    sent: result.status === 0,
    reason: result.status === 0 ? "" : String(result.stderr || result.error?.message || "").slice(0, 200),
  };
}