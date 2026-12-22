/**
 * Derive workspace information (abs path, slug, git remote) from an OpenCode
 * location. All git discovery is best-effort and absorbs every error.
 */

import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { slugForWorkspace, workspaceBasename } from "./shared/slug.js";
import type { WorkspaceInfo } from "./types.js";

function tryGitRemote(directory: string): string | null {
  try {
    const result = execFileSync("git", ["-C", directory, "config", "--get", "remote.origin.url"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 2000,
    });
    const trimmed = result.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function deriveWorkspace(options: {
  readonly directory: string;
  readonly projectDirectory: string;
}): WorkspaceInfo {
  const directory = resolve(options.directory);
  const projectDirectory = resolve(options.projectDirectory);
  const gitRemote = tryGitRemote(projectDirectory) ?? tryGitRemote(directory);
  const slug = slugForWorkspace({ directory: projectDirectory, gitRemote });
  return {
    directory,
    projectDirectory,
    basename: workspaceBasename(projectDirectory),
    slug,
    gitRemote,
  };
}
