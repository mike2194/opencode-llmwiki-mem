/**
 * The `memory` tool exposed to OpenCode.
 *
 * Modes:
 *   - `add` — write a snippet page with the given content.
 *   - `search` — llmwiki search scoped to this workspace.
 *   - `list-sessions` — list files under `sessions/` for this workspace.
 *   - `status` — show health, project resolution, and a config snapshot.
 *   - `help` — short usage string.
 *
 * All outputs are returned as `{ content: [{ type: "text", text }] }`.
 */

import type { LlmwikiClient } from "./llmwiki/client.js";
import { workspaceScopedQuery } from "./llmwiki/client.js";
import type { ProjectState } from "./llmwiki/project.js";
import { renderFrontmatter, buildTags, type MemoryWriter, type WriteOutcome } from "./capture.js";
import { buildWikiPath, shortSessionID, utcDateFolder, utcTimeStamp } from "./paths.js";
import { kebabSlug } from "./shared/slug.js";
import { synthesizeTitle } from "./session-tracker.js";
import { warn } from "./shared/logger.js";
import type { LlmwikiMemConfig, WorkspaceInfo } from "./types.js";

export const MEMORY_TOOL_INPUT_SCHEMA = {
  type: "object",
  properties: {
    mode: {
      type: "string",
      enum: ["add", "search", "list-sessions", "status", "help"],
    },
    content: { type: "string" },
    query: { type: "string" },
    sessionID: { type: "string" },
    topK: { type: "number" },
    tags: { type: "array", items: { type: "string" } },
  },
  required: ["mode"],
  additionalProperties: false,
} as const;

export const MEMORY_TOOL_DESCRIPTION =
  "Capture and recall OpenCode session memory in an llmwiki project. Modes: add (save a snippet), search (recall), list-sessions, status, help. See the llmwiki-memory skill for when to call each.";

interface MemoryToolInput {
  readonly mode: "add" | "search" | "list-sessions" | "status" | "help";
  readonly content?: string;
  readonly query?: string;
  readonly sessionID?: string;
  readonly topK?: number;
  readonly tags?: readonly string[];
}

function asText(text: string): { content: [{ type: "text"; text: string }] } {
  return { content: [{ type: "text", text }] };
}

export interface MemoryToolDeps {
  readonly client: LlmwikiClient;
  readonly writer: MemoryWriter;
  readonly workspace: WorkspaceInfo;
  readonly config: LlmwikiMemConfig;
  readonly tokenPresent: boolean;
}

export function isMemoryToolInput(value: unknown): value is MemoryToolInput {
  if (typeof value !== "object" || value === null) return false;
  const mode = (value as { mode?: unknown }).mode;
  return (
    mode === "add" ||
    mode === "search" ||
    mode === "list-sessions" ||
    mode === "status" ||
    mode === "help"
  );
}

export async function executeMemoryTool(
  input: unknown,
  deps: MemoryToolDeps,
  callerSessionID: string | undefined
): Promise<{ content: [{ type: "text"; text: string }] }> {
  if (!isMemoryToolInput(input)) {
    return asText('memory: invalid input. Pass { mode: "help" } to see usage.');
  }
  try {
    switch (input.mode) {
      case "help":
        return asText(renderHelpText());
      case "status":
        return asText(await renderStatusText(deps));
      case "add":
        return asText(await handleAdd(input, deps, callerSessionID));
      case "search":
        return asText(await handleSearch(input, deps));
      case "list-sessions":
        return asText(await handleListSessions(deps));
    }
  } catch (err) {
    warn("memory tool failed", { mode: input.mode, error: String(err) });
    return asText(`memory: internal error running mode=${input.mode}: ${String(err)}`);
  }
}

function renderHelpText(): string {
  return [
    "memory tool modes:",
    "- add     — { mode: 'add', content: '<text>' }     save a snippet in this workspace",
    "- search  — { mode: 'search', query: '<q>' }       recall workspace memory",
    "- list-sessions — { mode: 'list-sessions' }         list session pages for this workspace",
    "- status  — { mode: 'status' }                     show llmwiki health + project + config",
    "- help    — this text",
  ].join("\n");
}

async function renderStatusText(deps: MemoryToolDeps): Promise<string> {
  let healthLine = "llmwiki: unknown";
  try {
    const h = await deps.client.health();
    healthLine = `llmwiki health: ok=${h.ok}`;
  } catch (err) {
    healthLine = `llmwiki health: unreachable (${String(err)})`;
  }
  const projectState = deps.writer.getProjectState();
  const projectLine =
    projectState.kind === "resolved"
      ? `project: resolved — id=${projectState.project.id} name=${projectState.project.name} path=${projectState.project.path}`
      : `project: unresolved — reason=${projectState.reason}`;
  const configLines = [
    `baseUrl: ${deps.config.llmwiki.baseUrl}`,
    `projectName: ${deps.config.llmwiki.projectName}`,
    `token: ${deps.tokenPresent ? "present" : "none"}`,
    `pathPrefix: ${deps.config.pathPrefix}`,
    `workspace: ${deps.workspace.directory}`,
    `workspaceSlug: ${deps.workspace.slug}`,
    `gitRemote: ${deps.workspace.gitRemote ?? "null"}`,
    `capture.enabled: ${deps.config.capture.enabled}`,
    `compaction.enabled: ${deps.config.compaction.enabled}`,
    `dreaming.enabled: ${deps.config.dreaming.enabled}`,
    `logLevel: ${deps.config.logLevel}`,
  ];
  return [healthLine, projectLine, "", "config:", ...configLines].join("\n");
}

async function handleAdd(
  input: MemoryToolInput,
  deps: MemoryToolDeps,
  callerSessionID: string | undefined
): Promise<string> {
  const content = (input.content ?? "").trim();
  if (content.length === 0) {
    return "memory add: no content provided. Call with { mode: 'add', content: '<text>' }.";
  }
  const sessionID = input.sessionID ?? callerSessionID ?? null;
  const now = new Date();
  const title = synthesizeTitle(content);
  const slug = kebabSlug(title);
  const sessionShort = sessionID ? shortSessionID(sessionID) : "adhoc";
  const filename = `${sessionShort}-${utcTimeStamp(now)}-${slug}.md`;
  const relativePath = buildWikiPath({
    pathPrefix: deps.config.pathPrefix,
    workspaceSlug: deps.workspace.slug,
    kind: "snippet",
    dateFolder: utcDateFolder(now),
    filename,
  });
  const nowIso = now.toISOString();
  const tags = buildTags(deps.workspace, input.tags ?? []);
  const frontmatter = renderFrontmatter({
    type: "snippet",
    sessionID,
    workspace: deps.workspace.directory,
    workspaceSlug: deps.workspace.slug,
    gitRemote: deps.workspace.gitRemote,
    createdAt: nowIso,
    updatedAt: nowIso,
    tags,
    title,
  });
  const bodyLines: string[] = [
    `# ${title}`,
    "",
    `_Workspace: ${deps.workspace.basename} (\`${deps.workspace.directory}\`)_`,
  ];
  if (sessionID) bodyLines.push(`_Session: \`${sessionID}\`_`);
  bodyLines.push("", content, "");
  const body = bodyLines.join("\n");
  const outcome: WriteOutcome = await deps.writer.writePage({
    relativePath,
    content: `${frontmatter}${body}`,
    allowOverwrite: true,
  });
  if (outcome.kind === "written") {
    return `memory add: wrote ${relativePath}`;
  }
  return `memory add: noop (${outcome.reason})`;
}

async function handleSearch(
  input: MemoryToolInput,
  deps: MemoryToolDeps
): Promise<string> {
  const query = (input.query ?? "").trim();
  if (query.length === 0) {
    return "memory search: no query provided. Call with { mode: 'search', query: '<q>' }.";
  }
  const projectState: ProjectState = deps.writer.getProjectState();
  if (projectState.kind !== "resolved") {
    return `memory search: project unresolved (${projectState.reason})`;
  }
  const topK = typeof input.topK === "number" && Number.isFinite(input.topK) ? input.topK : 5;
  const response = await deps.client.search(projectState.project.id, {
    query: workspaceScopedQuery(deps.workspace.slug, query),
    topK,
    includeContent: false,
  });
  if (!response.ok) {
    return `memory search: llmwiki returned ok=false`;
  }
  if (response.results.length === 0) {
    return `memory search: no matches for "${query}"`;
  }
  const lines: string[] = [
    `memory search: ${response.results.length} match(es) for "${query}"`,
    "",
  ];
  for (const result of response.results) {
    const title = result.title ?? result.path;
    const score = typeof result.score === "number" ? ` (score=${result.score.toFixed(3)})` : "";
    lines.push(`- ${title} — \`${result.path}\`${score}`);
    if (result.snippet) {
      lines.push(`  > ${result.snippet.replace(/\n+/g, " ")}`);
    }
  }
  return lines.join("\n");
}

async function handleListSessions(deps: MemoryToolDeps): Promise<string> {
  const projectState = deps.writer.getProjectState();
  if (projectState.kind !== "resolved") {
    return `memory list-sessions: project unresolved (${projectState.reason})`;
  }
  const response = await deps.client.listFiles(projectState.project.id, {
    root: "wiki",
    recursive: true,
    maxFiles: 200,
  });
  if (!response.ok) {
    return "memory list-sessions: llmwiki returned ok=false";
  }
  const prefix = `${deps.config.pathPrefix}/${deps.workspace.slug}/sessions/`;
  const matches = response.files.filter((file) => file.path.startsWith(`wiki/${prefix}`) || file.path.startsWith(prefix));
  if (matches.length === 0) {
    return `memory list-sessions: no session pages under ${prefix}`;
  }
  const lines: string[] = [
    `memory list-sessions: ${matches.length} session page(s) under ${prefix}`,
    "",
  ];
  for (const file of matches) {
    lines.push(`- ${file.path}${file.updatedAt ? ` (updated ${file.updatedAt})` : ""}`);
  }
  return lines.join("\n");
}
