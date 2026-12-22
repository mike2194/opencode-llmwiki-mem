/**
 * Compaction digest writer.
 *
 * The plugin has no LLM of its own; a digest page bundles the recent
 * snippet titles accumulated since the last digest, plus the latest user
 * prompt and assistant reply (truncated by the capture config limits).
 * A real summary pass would need an external model call, which this
 * plugin deliberately avoids to stay lightweight.
 */

import { renderFrontmatter, type MemoryWriter, type WriteOutcome, clampSnippetContent, buildTags } from "./capture.js";
import { buildWikiPath, shortSessionID, utcDateFolder, utcTimeStamp } from "./paths.js";
import { info } from "./shared/logger.js";
import type { LlmwikiMemConfig, WorkspaceInfo } from "./types.js";

export async function writeCompactionDigest(args: {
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
  const sessionShort = shortSessionID(args.sessionID);
  const filename = `${utcTimeStamp(now)}-compaction-${sessionShort}.md`;
  const relativePath = buildWikiPath({
    pathPrefix: args.config.pathPrefix,
    workspaceSlug: args.workspace.slug,
    kind: "digest",
    dateFolder: utcDateFolder(now),
    filename,
  });
  const nowIso = now.toISOString();
  const frontmatter = renderFrontmatter({
    type: "digest",
    sessionID: args.sessionID,
    workspace: args.workspace.directory,
    workspaceSlug: args.workspace.slug,
    gitRemote: args.workspace.gitRemote,
    createdAt: nowIso,
    updatedAt: nowIso,
    tags: buildTags(args.workspace, ["compaction"]),
    title: `Compaction digest ${sessionShort} @ ${nowIso}`,
  });
  const lines: string[] = [
    `# Compaction digest for session \`${args.sessionID}\``,
    "",
    `_Workspace: ${args.workspace.basename} (\`${args.workspace.directory}\`)_`,
    `_Written at: ${nowIso}_`,
    "",
    "## Snippets since last digest",
    "",
  ];
  if (args.snippetTitles.length === 0) {
    lines.push("_No snippets were captured between the previous digest and this one._");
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
    "",
    "_This digest is a structural capture, not a model-generated summary. Review the linked snippets for detail._",
    ""
  );
  const content = `${frontmatter}${lines.join("\n")}`;
  const outcome = await args.writer.writePage({
    relativePath,
    content,
    allowOverwrite: true,
  });
  if (outcome.kind === "written") {
    info("Wrote compaction digest", { path: relativePath, sessionID: args.sessionID });
  }
  return { ...outcome, relativePath };
}
