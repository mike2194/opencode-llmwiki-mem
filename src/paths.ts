/**
 * Path helpers for the plugin.
 *
 * `expandHome` turns a leading `~/` into an absolute path under the user's
 * home directory. `buildWikiPath` composes the standard layout documented
 * in README.md: pageKind → folder under `<pathPrefix>/<workspaceSlug>/`.
 */

import { homedir } from "node:os";
import { resolve } from "node:path";

export function expandHome(input: string): string {
  if (input.startsWith("~/")) {
    return resolve(homedir(), input.slice(2));
  }
  if (input === "~") return homedir();
  return input;
}

export type PageKind = "readme" | "session" | "snippet" | "digest" | "dream";

export interface BuildWikiPathOptions {
  readonly pathPrefix: string;
  readonly workspaceSlug: string;
  readonly kind: PageKind;
  /** Date subfolder name, formatted `YYYY-MM-DD`. Omit for `readme`. */
  readonly dateFolder?: string;
  /** Basename for the markdown file. Omit for `readme`. */
  readonly filename?: string;
}

/**
 * Build a wiki-relative path (never starts with `/`) for a page.
 * Does not include the `wiki/` root — llmwiki's write endpoint expects the
 * path relative to the project's `wiki/` directory already.
 */
export function buildWikiPath(options: BuildWikiPathOptions): string {
  const base = `${options.pathPrefix}/${options.workspaceSlug}`;
  if (options.kind === "readme") {
    return `${base}/README.md`;
  }
  const folder =
    options.kind === "session"
      ? "sessions"
      : options.kind === "snippet"
        ? "snippets"
        : options.kind === "digest"
          ? "digests"
          : "dreams";
  const dateFolder = options.dateFolder ?? "undated";
  const filename = options.filename ?? "note.md";
  return `${base}/${folder}/${dateFolder}/${filename}`;
}

/** Format a Date as `YYYY-MM-DD` in UTC. */
export function utcDateFolder(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Format a Date as `HHmmss` in UTC. */
export function utcTimeStamp(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
}

/** First 8 characters of a session ID, used in filenames. */
export function shortSessionID(sessionID: string): string {
  const cleaned = sessionID.replace(/^ses[_-]?/i, "");
  return cleaned.slice(0, 8) || "session";
}
