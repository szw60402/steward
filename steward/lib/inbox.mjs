// 管家收件箱：记录「不推用户微信」的静默失败，管家用 `steward.mjs inbox` 查看。
// 一行一个 JSON，追加写，清空即清文件。

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "./registry.mjs";

export const INBOX_PATH = join(DATA_DIR, "inbox.jsonl");

export function appendInbox(event) {
  mkdirSync(DATA_DIR, { recursive: true });
  appendFileSync(INBOX_PATH, `${JSON.stringify(event)}\n`, "utf8");
}

export function readInbox() {
  if (!existsSync(INBOX_PATH)) return [];
  return readFileSync(INBOX_PATH, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null; // 坏行跳过，不影响其余记录
      }
    })
    .filter(Boolean);
}

export function clearInbox() {
  const count = readInbox().length;
  if (existsSync(INBOX_PATH)) writeFileSync(INBOX_PATH, "", "utf8");
  return count;
}
