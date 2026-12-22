/**
 * Tiny leveled logger that writes to stderr with a fixed prefix.
 *
 * Level is set once at setup from config. Callers use `info` or `debug`;
 * `warn` and `error` always print.
 */

import type { LogLevel } from "../types.js";

const PREFIX = "[opencode-llmwiki-mem]";

let currentLevel: LogLevel = "info";
const loggedOnce = new Set<string>();

export function setLogLevel(level: LogLevel): void {
  currentLevel = level;
}

function shouldLog(level: Exclude<LogLevel, "silent">): boolean {
  if (currentLevel === "silent") return level === "warn" || level === "error";
  if (currentLevel === "info") return level !== "debug";
  return true;
}

function format(level: string, message: string, data?: unknown): string {
  if (data === undefined) return `${PREFIX} [${level}] ${message}`;
  let payload: string;
  try {
    payload = typeof data === "string" ? data : JSON.stringify(data);
  } catch {
    payload = String(data);
  }
  return `${PREFIX} [${level}] ${message}: ${payload}`;
}

function writeLine(line: string): void {
  try {
    process.stderr.write(`${line}\n`);
  } catch {
    // ignore logging failures — the caller's work is more important
  }
}

export function debug(message: string, data?: unknown): void {
  if (!shouldLog("debug")) return;
  writeLine(format("debug", message, data));
}

export function info(message: string, data?: unknown): void {
  if (!shouldLog("info")) return;
  writeLine(format("info", message, data));
}

export function warn(message: string, data?: unknown): void {
  writeLine(format("warn", message, data));
}

export function error(message: string, data?: unknown): void {
  writeLine(format("error", message, data));
}

/** Emit a warn-level line at most once per process for a given key. */
export function warnOnce(key: string, message: string, data?: unknown): void {
  if (loggedOnce.has(key)) return;
  loggedOnce.add(key);
  warn(message, data);
}
