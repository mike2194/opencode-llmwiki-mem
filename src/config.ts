/**
 * Config loader for the opencode-llmwiki-mem plugin.
 *
 * Reads `~/.config/opencode/opencode-llmwiki-mem.jsonc`, strips comments with
 * the tiny jsonc helper, and merges onto the compiled-in defaults. Any
 * missing, malformed, or type-mismatched file falls back to defaults and
 * warns once (never throws).
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expandHome } from "./paths.js";
import { stripJsonComments } from "./shared/jsonc.js";
import { warnOnce } from "./shared/logger.js";
import type { LlmwikiMemConfig, LogLevel } from "./types.js";

export const DEFAULT_CONFIG: LlmwikiMemConfig = {
  llmwiki: {
    baseUrl: "http://127.0.0.1:19828",
    projectName: "opencode-memory",
    token: null,
    timeoutMs: 15000,
  },
  pathPrefix: "opencode-memory",
  capture: {
    enabled: true,
    idleDelayMs: 30000,
    maxPromptChars: 2000,
    maxAssistantChars: 4000,
  },
  compaction: {
    enabled: true,
  },
  skill: {
    path: "~/.config/opencode/skills/llmwiki-memory/SKILL.md",
    autoinvoke: false,
    seedIfMissing: true,
    description: "Capture and recall OpenCode session memory in llmwiki.",
    name: "llmwiki-memory",
  },
  dreaming: {
    enabled: true,
    intervalMinutes: 1440,
    lookbackHours: 168,
    maxSnippets: 50,
  },
  logLevel: "info",
};

export const DEFAULT_CONFIG_PATH = "~/.config/opencode/opencode-llmwiki-mem.jsonc";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeString(fallback: string, candidate: unknown): string {
  return typeof candidate === "string" && candidate.length > 0 ? candidate : fallback;
}

function mergeNullableString(fallback: string | null, candidate: unknown): string | null {
  if (candidate === null) return null;
  if (typeof candidate === "string" && candidate.length > 0) return candidate;
  return fallback;
}

function mergeNumber(fallback: number, candidate: unknown): number {
  return typeof candidate === "number" && Number.isFinite(candidate) ? candidate : fallback;
}

function mergeBoolean(fallback: boolean, candidate: unknown): boolean {
  return typeof candidate === "boolean" ? candidate : fallback;
}

function mergeLogLevel(fallback: LogLevel, candidate: unknown): LogLevel {
  if (candidate === "silent" || candidate === "info" || candidate === "debug") return candidate;
  return fallback;
}

function mergeConfig(raw: unknown): LlmwikiMemConfig {
  if (!isObject(raw)) return DEFAULT_CONFIG;

  const llmwikiRaw = isObject(raw.llmwiki) ? raw.llmwiki : {};
  const captureRaw = isObject(raw.capture) ? raw.capture : {};
  const compactionRaw = isObject(raw.compaction) ? raw.compaction : {};
  const skillRaw = isObject(raw.skill) ? raw.skill : {};
  const dreamingRaw = isObject(raw.dreaming) ? raw.dreaming : {};

  return {
    llmwiki: {
      baseUrl: mergeString(DEFAULT_CONFIG.llmwiki.baseUrl, llmwikiRaw.baseUrl),
      projectName: mergeString(DEFAULT_CONFIG.llmwiki.projectName, llmwikiRaw.projectName),
      token: mergeNullableString(DEFAULT_CONFIG.llmwiki.token, llmwikiRaw.token),
      timeoutMs: mergeNumber(DEFAULT_CONFIG.llmwiki.timeoutMs, llmwikiRaw.timeoutMs),
    },
    pathPrefix: mergeString(DEFAULT_CONFIG.pathPrefix, raw.pathPrefix),
    capture: {
      enabled: mergeBoolean(DEFAULT_CONFIG.capture.enabled, captureRaw.enabled),
      idleDelayMs: mergeNumber(DEFAULT_CONFIG.capture.idleDelayMs, captureRaw.idleDelayMs),
      maxPromptChars: mergeNumber(DEFAULT_CONFIG.capture.maxPromptChars, captureRaw.maxPromptChars),
      maxAssistantChars: mergeNumber(
        DEFAULT_CONFIG.capture.maxAssistantChars,
        captureRaw.maxAssistantChars
      ),
    },
    compaction: {
      enabled: mergeBoolean(DEFAULT_CONFIG.compaction.enabled, compactionRaw.enabled),
    },
    skill: {
      path: mergeString(DEFAULT_CONFIG.skill.path, skillRaw.path),
      autoinvoke: mergeBoolean(DEFAULT_CONFIG.skill.autoinvoke, skillRaw.autoinvoke),
      seedIfMissing: mergeBoolean(DEFAULT_CONFIG.skill.seedIfMissing, skillRaw.seedIfMissing),
      description: mergeString(DEFAULT_CONFIG.skill.description, skillRaw.description),
      name: mergeString(DEFAULT_CONFIG.skill.name, skillRaw.name),
    },
    dreaming: {
      enabled: mergeBoolean(DEFAULT_CONFIG.dreaming.enabled, dreamingRaw.enabled),
      intervalMinutes: mergeNumber(
        DEFAULT_CONFIG.dreaming.intervalMinutes,
        dreamingRaw.intervalMinutes
      ),
      lookbackHours: mergeNumber(DEFAULT_CONFIG.dreaming.lookbackHours, dreamingRaw.lookbackHours),
      maxSnippets: mergeNumber(DEFAULT_CONFIG.dreaming.maxSnippets, dreamingRaw.maxSnippets),
    },
    logLevel: mergeLogLevel(DEFAULT_CONFIG.logLevel, raw.logLevel),
  };
}

/** Read and parse the config file, falling back to defaults. */
export function loadConfig(explicitPath?: string): LlmwikiMemConfig {
  const path = resolve(expandHome(explicitPath ?? DEFAULT_CONFIG_PATH));
  if (!existsSync(path)) {
    return DEFAULT_CONFIG;
  }
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (err) {
    warnOnce(`config:read:${path}`, "Could not read config file", {
      path,
      error: String(err),
    });
    return DEFAULT_CONFIG;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonComments(text));
  } catch (err) {
    warnOnce(`config:parse:${path}`, "Could not parse config file", {
      path,
      error: String(err),
    });
    return DEFAULT_CONFIG;
  }
  return mergeConfig(parsed);
}

/**
 * Resolve the effective token: env wins over config.
 */
export function resolveToken(config: LlmwikiMemConfig): string | null {
  const fromEnv = process.env.LLM_WIKI_API_TOKEN;
  if (typeof fromEnv === "string" && fromEnv.length > 0) return fromEnv;
  return config.llmwiki.token;
}
