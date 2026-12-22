/**
 * Project resolver for the configured llmwiki project name.
 *
 * We never auto-create projects; llmwiki only creates them through its UI.
 * Resolution errors keep the plugin alive: an unresolved project turns
 * every write into a noop with a `projectNotResolved` reason, which the
 * tool and capture layers surface to the agent.
 */

import { warn, info, warnOnce } from "../shared/logger.js";
import type { LlmwikiClient } from "./client.js";
import type { LlmwikiProject } from "../types.js";

export type ProjectState =
  | { readonly kind: "resolved"; readonly project: LlmwikiProject }
  | { readonly kind: "unresolved"; readonly reason: string };

export async function resolveProject(
  client: LlmwikiClient,
  projectName: string
): Promise<ProjectState> {
  try {
    const response = await client.listProjects();
    if (!response.ok) {
      const reason = `projectsEndpointNotOk`;
      warnOnce(`project:${projectName}:notok`, "llmwiki /projects returned ok=false", {
        projectName,
      });
      return { kind: "unresolved", reason };
    }
    const match = response.projects.find((p) => p.name === projectName);
    if (!match) {
      const reason = `projectNotFound:${projectName}`;
      warnOnce(
        `project:${projectName}:missing`,
        "llmwiki project not found; create it in the llmwiki UI to enable writes",
        { projectName, available: response.projects.map((p) => p.name) }
      );
      return { kind: "unresolved", reason };
    }
    info("Resolved llmwiki project", { id: match.id, name: match.name, path: match.path });
    return { kind: "resolved", project: match };
  } catch (err) {
    warn("Failed to list llmwiki projects", { error: String(err) });
    return { kind: "unresolved", reason: `listProjectsFailed:${String(err)}` };
  }
}
