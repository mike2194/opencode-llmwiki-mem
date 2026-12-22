/**
 * Idle-capture writer: builds the markdown for a snippet page and the
 * session page, and pushes them to llmwiki. All writes go through
 * `MemoryWriter`, which handles the "project unresolved" case uniformly.
 */

import type { LlmwikiClient } from "./llmwiki/client.js";
import type { ProjectState } from "./llmwiki/project.js";
import { buildWikiPath, shortSessionID, utcDateFolder, utcTimeStamp } from "./paths.js";
import { debug, info, warn } from "./shared/logger.js";
import { kebabSlug } from "./shared/slug.js";
import { synthesizeTitle, truncate } from "./session-tracker.js";
import type {
  CaptureConfigSection,
  FrontmatterInput,
  LlmwikiMemConfig,
  LlmwikiWriteResponse,
  WorkspaceInfo,
} from "./types.js";

function yamlEscape(value: string): string {
  if (value === "") return '""';
  if (/[:#\n\r"'\\{}\[\],&*!|>%@`?]/.test(value) || /^\s|\s$/.test(value)) {
    return JSON.stringify(value);
  }
  return value;
}

export function renderFrontmatter(front: FrontmatterInput): string {
  const lines: string[] = ["---"];
  lines.push(`type: ${front.type}`);
  if (front.title !== undefined) lines.push(`title: ${yamlEscape(front.title)}`);
  if (front.sessionID !== undefined) {
    lines.push(`sessionID: ${front.sessionID === null ? "null" : yamlEscape(front.sessionID)}`);
  }
  lines.push(`workspace: ${yamlEscape(front.workspace)}`);
  lines.push(`workspaceSlug: ${yamlEscape(front.workspaceSlug)}`);
  lines.push(`gitRemote: ${front.gitRemote === null ? "null" : yamlEscape(front.gitRemote)}`);
  lines.push(`createdAt: ${yamlEscape(front.createdAt)}`);
  lines.push(`updatedAt: ${yamlEscape(front.updatedAt)}`);
  const tagList = front.tags.map((tag) => yamlEscape(tag)).join(", ");
  lines.push(`tags: [${tagList}]`);
  lines.push("---");
  lines.push("");
  return lines.join("\n");
}

export type WriteOutcome =
  | { readonly kind: "written"; readonly path: string; readonly response: LlmwikiWriteResponse }
  | { readonly kind: "noop"; readonly reason: string };

export class MemoryWriter {
  constructor(
    private readonly client: LlmwikiClient,
    private readonly projectState: { current: ProjectState },
    private readonly config: LlmwikiMemConfig,
    private readonly workspace: WorkspaceInfo
  ) {}

  updateProjectState(next: ProjectState): void {
    this.projectState.current = next;
  }

  getProjectState(): ProjectState {
    return this.projectState.current;
  }

  async writePage(args: {
    readonly relativePath: string;
    readonly content: string;
    readonly allowOverwrite: boolean;
  }): Promise<WriteOutcome> {
    const state = this.projectState.current;
    if (state.kind !== "resolved") {
      return { kind: "noop", reason: state.reason };
    }
    try {
      const response = await this.client.writePage(state.project.id, {
        path: args.relativePath,
        content: args.content,
        allowOverwrite: args.allowOverwrite,
      });
      return { kind: "written", path: args.relativePath, response };
    } catch (err) {
      // HTTP 409 on a seed write (allowOverwrite:false) means the page
      // already exists; callers treat that as success at a higher level.
      warn("llmwiki write failed", {
        path: args.relativePath,
        error: String(err),
      });
      return { kind: "noop", reason: `writeFailed:${String(err)}` };
    }
  }
}

/** Build the standard tag list for a page. */
export function buildTags(
  workspace: WorkspaceInfo,
  extra: readonly string[] = []
): string[] {
  const base = ["opencode-memory", workspace.slug];
  for (const tag of extra) {
    if (tag && !base.includes(tag)) base.push(tag);
  }
  return base;
}

export function clampSnippetContent(
  capture: CaptureConfigSection,
  prompt: string | null,
  assistant: string | null
): { prompt: string; assistant: string } {
  return {
    prompt: truncate(prompt ?? "(no prompt captured)", capture.maxPromptChars),
    assistant: truncate(assistant ?? "(no assistant reply captured)", capture.maxAssistantChars),
  };
}

/** Write a one-off snippet page capturing the latest prompt + assistant reply. */
export async function writeSnippet(args: {
  readonly writer: MemoryWriter;
  readonly workspace: WorkspaceInfo;
  readonly config: LlmwikiMemConfig;
  readonly sessionID: string | null;
  readonly prompt: string | null;
  readonly assistant: string | null;
  readonly title?: string;
  readonly tags?: readonly string[];
  readonly bodyOverride?: string;
}): Promise<WriteOutcome & { readonly title: string; readonly relativePath: string }> {
  const now = new Date();
  const clamped = clampSnippetContent(args.config.capture, args.prompt, args.assistant);
  const title =
    args.title ??
    synthesizeTitle(args.prompt ?? args.assistant ?? "snippet");
  const slug = kebabSlug(title);
  const sessionShort = args.sessionID ? shortSessionID(args.sessionID) : "adhoc";
  const filename = `${sessionShort}-${utcTimeStamp(now)}-${slug}.md`;
  const relativePath = buildWikiPath({
    pathPrefix: args.config.pathPrefix,
    workspaceSlug: args.workspace.slug,
    kind: "snippet",
    dateFolder: utcDateFolder(now),
    filename,
  });
  const nowIso = now.toISOString();
  const frontmatter = renderFrontmatter({
    type: "snippet",
    sessionID: args.sessionID ?? null,
    workspace: args.workspace.directory,
    workspaceSlug: args.workspace.slug,
    gitRemote: args.workspace.gitRemote,
    createdAt: nowIso,
    updatedAt: nowIso,
    tags: buildTags(args.workspace, args.tags ?? []),
    title,
  });
  const bodyLines: string[] = [
    `# ${title}`,
    "",
    `_Workspace: ${args.workspace.basename} (\`${args.workspace.directory}\`)_`,
  ];
  if (args.sessionID) bodyLines.push(`_Session: \`${args.sessionID}\`_`);
  bodyLines.push(
    "",
    "## User prompt",
    "",
    "```",
    clamped.prompt,
    "```",
    "",
    "## Assistant reply",
    "",
    "```",
    clamped.assistant,
    "```",
    ""
  );
  const body = args.bodyOverride ?? bodyLines.join("\n");
  const content = `${frontmatter}${body}`;
  const outcome = await args.writer.writePage({
    relativePath,
    content,
    allowOverwrite: true,
  });
  if (outcome.kind === "written") {
    info("Captured snippet", { path: relativePath, title });
  } else {
    debug("Snippet write skipped", { path: relativePath, reason: outcome.reason });
  }
  return { ...outcome, title, relativePath };
}

/** Write (or update) the per-session page. */
export async function writeSessionPage(args: {
  readonly writer: MemoryWriter;
  readonly workspace: WorkspaceInfo;
  readonly config: LlmwikiMemConfig;
  readonly sessionID: string;
  readonly prompt: string | null;
  readonly assistant: string | null;
  readonly snippetTitles: readonly string[];
}): Promise<WriteOutcome & { readonly relativePath: string }> {
  const now = new Date();
  const clamped = clampSnippetContent(args.config.capture, args.prompt, args.assistant);
  const relativePath = buildWikiPath({
    pathPrefix: args.config.pathPrefix,
    workspaceSlug: args.workspace.slug,
    kind: "session",
    dateFolder: utcDateFolder(now),
    filename: `${args.sessionID}.md`,
  });
  const nowIso = now.toISOString();
  const frontmatter = renderFrontmatter({
    type: "session",
    sessionID: args.sessionID,
    workspace: args.workspace.directory,
    workspaceSlug: args.workspace.slug,
    gitRemote: args.workspace.gitRemote,
    createdAt: nowIso,
    updatedAt: nowIso,
    tags: buildTags(args.workspace),
    title: `Session ${args.sessionID}`,
  });
  const lines: string[] = [
    `# Session ${args.sessionID}`,
    "",
    `_Workspace: ${args.workspace.basename} (\`${args.workspace.directory}\`)_`,
    `_Updated at: ${nowIso}_`,
    "",
    "## Captured snippets",
    "",
  ];
  if (args.snippetTitles.length === 0) {
    lines.push("_No snippets captured yet._");
  } else {
    for (const title of args.snippetTitles) {
      lines.push(`- ${title}`);
    }
  }
  lines.push(
    "",
    "## Latest user prompt",
    "",
    "```",
    clamped.prompt,
    "```",
    "",
    "## Latest assistant reply",
    "",
    "```",
    clamped.assistant,
    "```",
    ""
  );
  const content = `${frontmatter}${lines.join("\n")}`;
  const outcome = await args.writer.writePage({
    relativePath,
    content,
    allowOverwrite: true,
  });
  return { ...outcome, relativePath };
}

/**
 * One-time workspace README page. Uses allowOverwrite:false so repeated
 * startups do not clobber user edits; a 409 from llmwiki is treated as
 * success (noop).
 */
export async function writeWorkspaceReadme(args: {
  readonly writer: MemoryWriter;
  readonly workspace: WorkspaceInfo;
  readonly config: LlmwikiMemConfig;
}): Promise<WriteOutcome> {
  const now = new Date().toISOString();
  const relativePath = buildWikiPath({
    pathPrefix: args.config.pathPrefix,
    workspaceSlug: args.workspace.slug,
    kind: "readme",
  });
  const frontmatter = renderFrontmatter({
    type: "readme",
    workspace: args.workspace.directory,
    workspaceSlug: args.workspace.slug,
    gitRemote: args.workspace.gitRemote,
    createdAt: now,
    updatedAt: now,
    tags: buildTags(args.workspace),
    title: `Workspace ${args.workspace.basename}`,
  });
  const body = [
    `# Workspace ${args.workspace.basename}`,
    "",
    `- **Directory**: \`${args.workspace.directory}\``,
    `- **Project directory**: \`${args.workspace.projectDirectory}\``,
    `- **Git remote**: ${args.workspace.gitRemote ?? "_none_"}`,
    `- **Workspace slug**: \`${args.workspace.slug}\``,
    "",
    "This folder stores OpenCode session memory for this workspace. Pages are written automatically by the `opencode-llmwiki-mem` plugin and by the `memory` tool.",
    "",
    "- `sessions/` — one page per OpenCode session, updated across its lifetime.",
    "- `snippets/` — short captures of individual turns.",
    "- `digests/` — compaction digests written when a session compacts.",
    "- `dreams/` — scheduled recall summaries.",
    "",
  ].join("\n");
  return args.writer.writePage({
    relativePath,
    content: `${frontmatter}${body}`,
    allowOverwrite: false,
  });
}
