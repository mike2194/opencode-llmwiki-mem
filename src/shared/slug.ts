/**
 * Workspace slug helpers.
 *
 * A workspace slug is a stable 16-char tag of the form `ws-<sha16>` where
 * `<sha16>` is the first 16 hex characters of a SHA-256 of a seed string.
 * When a git remote is known it feeds the hash, otherwise the normalized
 * absolute directory path does.
 */

import { createHash } from "node:crypto";
import { basename, resolve } from "node:path";

function sha16(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 16);
}

export function slugFromSeed(seed: string): string {
  return `ws-${sha16(seed)}`;
}

export function slugForWorkspace(options: {
  readonly directory: string;
  readonly gitRemote: string | null;
}): string {
  const seed = options.gitRemote?.trim() || resolve(options.directory);
  return slugFromSeed(seed);
}

export function workspaceBasename(directory: string): string {
  const name = basename(resolve(directory));
  return name || "workspace";
}

/**
 * Convert a free-form string into a short filename-safe slug (lowercase, dashes).
 * Falls back to "note" when the result is empty.
 */
export function kebabSlug(input: string, maxLength = 32): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const trimmed = cleaned.slice(0, maxLength).replace(/-+$/g, "");
  return trimmed.length > 0 ? trimmed : "note";
}
