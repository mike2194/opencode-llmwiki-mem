/**
 * Shared types for the opencode-llmwiki-mem plugin.
 */

export type LogLevel = "silent" | "info" | "debug";

export interface LlmwikiConfigSection {
  baseUrl: string;
  projectName: string;
  token: string | null;
  timeoutMs: number;
}

export interface CaptureConfigSection {
  enabled: boolean;
  idleDelayMs: number;
  maxPromptChars: number;
  maxAssistantChars: number;
}

export interface CompactionConfigSection {
  enabled: boolean;
}

export interface SkillConfigSection {
  path: string;
  autoinvoke: boolean;
  seedIfMissing: boolean;
  description: string;
  name: string;
}

export interface DreamingConfigSection {
  enabled: boolean;
  intervalMinutes: number;
  lookbackHours: number;
  maxSnippets: number;
}

export interface LlmwikiMemConfig {
  llmwiki: LlmwikiConfigSection;
  pathPrefix: string;
  capture: CaptureConfigSection;
  compaction: CompactionConfigSection;
  skill: SkillConfigSection;
  dreaming: DreamingConfigSection;
  logLevel: LogLevel;
}

export interface WorkspaceInfo {
  /** Absolute path of the OpenCode location directory. */
  directory: string;
  /** Absolute path of the OpenCode location's project directory. */
  projectDirectory: string;
  /** Short readable basename (for display inside page frontmatter). */
  basename: string;
  /** Stable slug of the workspace, format `ws-<sha16>`. */
  slug: string;
  /** Git remote URL for the location when discoverable, otherwise null. */
  gitRemote: string | null;
}

/** llmwiki project descriptor (subset of the server response we use). */
export interface LlmwikiProject {
  id: string;
  name: string;
  path: string;
  current: boolean;
}

export interface LlmwikiSearchResult {
  path: string;
  title?: string;
  score?: number;
  snippet?: string;
  content?: string;
}

export interface LlmwikiSearchResponse {
  ok: boolean;
  results: LlmwikiSearchResult[];
  tokenHits?: number;
  vectorHits?: number;
  graphHits?: number;
  mode?: string;
}

export interface LlmwikiWriteResponse {
  ok: boolean;
  projectId: string;
  result: unknown;
}

export interface LlmwikiFileEntry {
  path: string;
  size?: number;
  updatedAt?: string;
}

export interface LlmwikiListResponse {
  ok: boolean;
  files: LlmwikiFileEntry[];
}

export interface LlmwikiContentResponse {
  ok: boolean;
  content: string;
}

export interface LlmwikiProjectsResponse {
  ok: boolean;
  projects: LlmwikiProject[];
  currentProject: string | null;
}

export interface FrontmatterInput {
  type: "snippet" | "session" | "digest" | "dream" | "readme";
  sessionID?: string | null;
  workspace: string;
  workspaceSlug: string;
  gitRemote: string | null;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  title?: string;
}
