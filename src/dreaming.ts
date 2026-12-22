/**
 * Dreaming: a scheduled recall pass.
 *
 * The plugin has no LLM, so a "dream" is not a model-generated reflection.
 * It is a scheduled digest: search llmwiki for the most recent snippets
 * tagged with this workspace, list their titles and snippets, and write a
 * `dreams/` page with literal "review these and decide:" bullets. The
 * trade-off is documented here so a future version with an LLM hook can
 * replace the body generator without changing the schedule.
 */

import type { LlmwikiClient } from "./llmwiki/client.js";
import { workspaceScopedQuery } from "./llmwiki/client.js";
import { buildTags, renderFrontmatter, type MemoryWriter, type WriteOutcome } from "./capture.js";
import { buildWikiPath, utcDateFolder, utcTimeStamp } from "./paths.js";
import { info, warn } from "./shared/logger.js";
import type { LlmwikiMemConfig, WorkspaceInfo } from "./types.js";

export async function writeDream(args: {
  readonly writer: MemoryWriter;
  readonly client: LlmwikiClient;
  readonly workspace: WorkspaceInfo;
  readonly config: LlmwikiMemConfig;
}): Promise<WriteOutcome & { readonly relativePath: string }> {
  const now = new Date();
  const projectState = args.writer.getProjectState();
  const results = await (async () => {
    if (projectState.kind !== "resolved") return [] as Awaited<ReturnType<LlmwikiClient["search"]>>["results"];
    try {
      const response = await args.client.search(projectState.project.id, {
        query: workspaceScopedQuery(args.workspace.slug, ""),
        topK: Math.max(1, args.config.dreaming.maxSnippets),
        includeContent: false,
      });
      return response.results;
    } catch (err) {
      warn("Dreaming search failed", { error: String(err) });
      return [];
    }
  })();

  const relativePath = buildWikiPath({
    pathPrefix: args.config.pathPrefix,
    workspaceSlug: args.workspace.slug,
    kind: "dream",
    dateFolder: utcDateFolder(now),
    filename: `${utcTimeStamp(now)}.md`,
  });
  const nowIso = now.toISOString();
  const frontmatter = renderFrontmatter({
    type: "dream",
    workspace: args.workspace.directory,
    workspaceSlug: args.workspace.slug,
    gitRemote: args.workspace.gitRemote,
    createdAt: nowIso,
    updatedAt: nowIso,
    tags: buildTags(args.workspace, ["dream"]),
    title: `Dream for ${args.workspace.basename} @ ${nowIso}`,
  });

  const lines: string[] = [
    `# Dream for \`${args.workspace.basename}\``,
    "",
    `_Written at: ${nowIso}_`,
    `_Lookback hint: ${args.config.dreaming.lookbackHours} hours; top ${args.config.dreaming.maxSnippets} items._`,
    "",
    "> Note: this plugin has no LLM. A dream is a scheduled recall digest, not a generated reflection.",
    "",
    "## Recent memory for this workspace",
    "",
  ];
  if (results.length === 0) {
    lines.push("_No recent memory found for this workspace. The plugin either has no snippets yet, or the llmwiki project is not resolved._");
  } else {
    for (const result of results) {
      const title = result.title ?? result.path;
      lines.push(`- **${title}** — \`${result.path}\``);
      const snippet = (result.snippet ?? "").trim();
      if (snippet.length > 0) {
        lines.push(`  > ${snippet.replace(/\n+/g, " ")}`);
      }
    }
  }
  lines.push(
    "",
    "## Review these and decide:",
    "",
    "- Which of the items above is still correct?",
    "- Which one became a durable decision worth promoting to a session page?",
    "- Which one became obsolete and should be forgotten?",
    ""
  );

  const content = `${frontmatter}${lines.join("\n")}`;
  const outcome = await args.writer.writePage({
    relativePath,
    content,
    allowOverwrite: true,
  });
  if (outcome.kind === "written") {
    info("Wrote dream digest", { path: relativePath, items: results.length });
  }
  return { ...outcome, relativePath };
}
