/**
 * In-memory per-session tracker: latest user prompt, latest assistant reply,
 * snippet titles accumulated since the last compaction digest.
 *
 * The plugin has no persistent store of its own beyond the llmwiki pages it
 * writes. This tracker only lives for the lifetime of the plugin setup.
 */

export interface SessionSnapshot {
  readonly sessionID: string;
  lastPrompt: string | null;
  lastPromptAt: number | null;
  lastAssistant: string | null;
  lastAssistantAt: number | null;
  /** Snippet titles captured since the last compaction digest page. */
  snippetTitles: string[];
}

export class SessionTracker {
  private readonly sessions = new Map<string, SessionSnapshot>();

  ensure(sessionID: string): SessionSnapshot {
    const existing = this.sessions.get(sessionID);
    if (existing) return existing;
    const created: SessionSnapshot = {
      sessionID,
      lastPrompt: null,
      lastPromptAt: null,
      lastAssistant: null,
      lastAssistantAt: null,
      snippetTitles: [],
    };
    this.sessions.set(sessionID, created);
    return created;
  }

  get(sessionID: string): SessionSnapshot | undefined {
    return this.sessions.get(sessionID);
  }

  setPrompt(sessionID: string, text: string): void {
    const snap = this.ensure(sessionID);
    snap.lastPrompt = text;
    snap.lastPromptAt = Date.now();
  }

  setAssistant(sessionID: string, text: string): void {
    const snap = this.ensure(sessionID);
    snap.lastAssistant = text;
    snap.lastAssistantAt = Date.now();
  }

  recordSnippet(sessionID: string, title: string): void {
    const snap = this.ensure(sessionID);
    snap.snippetTitles.push(title);
  }

  consumeSnippetTitles(sessionID: string): string[] {
    const snap = this.sessions.get(sessionID);
    if (!snap) return [];
    const copy = [...snap.snippetTitles];
    snap.snippetTitles = [];
    return copy;
  }

  drop(sessionID: string): void {
    this.sessions.delete(sessionID);
  }

  clear(): void {
    this.sessions.clear();
  }

  entries(): IterableIterator<[string, SessionSnapshot]> {
    return this.sessions.entries();
  }
}

/** Collapse a free-form string into a short one-line title. */
export function synthesizeTitle(input: string, maxLength = 80): string {
  const firstLine = input.split("\n").find((line) => line.trim().length > 0) ?? "";
  const collapsed = firstLine.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed || "(no title)";
  return `${collapsed.slice(0, maxLength - 1).trimEnd()}…`;
}

export function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  return `${input.slice(0, max)}\n\n…[truncated at ${max} chars]`;
}
