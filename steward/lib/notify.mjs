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

export function notifyUser(message) {
  const cfg = loadNotifyConfig();
  if (!cfg.enabled) return { sent: false, reason: "disabled" };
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