/**
 * Minimal typed HTTP client for the llmwiki local API.
 *
 * All endpoints live under `${baseUrl}/api/v1`. Authentication passes the
 * token as `Authorization: Bearer <token>` when available; without a token
 * the request still goes through (llmwiki can be set to allow
 * unauthenticated local access, otherwise a 401 bubbles up verbatim).
 */

import type {
  LlmwikiContentResponse,
  LlmwikiListResponse,
  LlmwikiProjectsResponse,
  LlmwikiSearchResponse,
  LlmwikiWriteResponse,
} from "../types.js";

export interface LlmwikiClientOptions {
  readonly baseUrl: string;
  readonly token: string | null;
  readonly timeoutMs: number;
}

export class LlmwikiHttpError extends Error {
  public readonly status: number;
  public readonly body: string;
  constructor(status: number, body: string, message: string) {
    super(message);
    this.name = "LlmwikiHttpError";
    this.status = status;
    this.body = body;
  }
}

export class LlmwikiClient {
  private readonly baseUrl: string;
  private readonly token: string | null;
  private readonly timeoutMs: number;

  constructor(options: LlmwikiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.timeoutMs = options.timeoutMs;
  }

  private authHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (this.token !== null && this.token.length > 0) {
      headers["Authorization"] = `Bearer ${this.token}`;
    }
    return headers;
  }

  private async request<T>(
    method: "GET" | "POST",
    pathWithQuery: string,
    body?: unknown,
    options?: { readonly includeAuth?: boolean }
  ): Promise<T> {
    const url = `${this.baseUrl}${pathWithQuery}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const headers: Record<string, string> = options?.includeAuth === false
        ? { Accept: "application/json" }
        : this.authHeaders();
      if (body !== undefined) headers["Content-Type"] = "application/json";
      const response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        throw new LlmwikiHttpError(
          response.status,
          text,
          `llmwiki ${method} ${pathWithQuery} failed with HTTP ${response.status}`
        );
      }
      if (text.length === 0) return {} as T;
      try {
        return JSON.parse(text) as T;
      } catch (err) {
        throw new LlmwikiHttpError(
          response.status,
          text,
          `llmwiki ${method} ${pathWithQuery} returned non-JSON body: ${String(err)}`
        );
      }
    } catch (err) {
      if (err instanceof LlmwikiHttpError) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        throw new LlmwikiHttpError(
          0,
          "",
          `llmwiki ${method} ${pathWithQuery} timed out after ${this.timeoutMs}ms`
        );
      }
      throw new LlmwikiHttpError(
        0,
        "",
        `llmwiki ${method} ${pathWithQuery} network error: ${String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async health(): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>("GET", "/api/v1/health", undefined, {
      includeAuth: false,
    });
  }

  async listProjects(): Promise<LlmwikiProjectsResponse> {
    return this.request<LlmwikiProjectsResponse>("GET", "/api/v1/projects");
  }

  async writePage(
    projectId: string,
    body: {
      readonly path: string;
      readonly content: string;
      readonly allowOverwrite: boolean;
    }
  ): Promise<LlmwikiWriteResponse> {
    return this.request<LlmwikiWriteResponse>(
      "POST",
      `/api/v1/projects/${encodeURIComponent(projectId)}/pages/write`,
      body
    );
  }

  async search(
    projectId: string,
    body: {
      readonly query: string;
      readonly topK?: number;
      readonly includeContent?: boolean;
    }
  ): Promise<LlmwikiSearchResponse> {
    return this.request<LlmwikiSearchResponse>(
      "POST",
      `/api/v1/projects/${encodeURIComponent(projectId)}/search`,
      body
    );
  }

  async listFiles(
    projectId: string,
    options?: { readonly root?: string; readonly recursive?: boolean; readonly maxFiles?: number }
  ): Promise<LlmwikiListResponse> {
    const params = new URLSearchParams();
    params.set("root", options?.root ?? "wiki");
    params.set("recursive", String(options?.recursive ?? true));
    params.set("maxFiles", String(options?.maxFiles ?? 200));
    return this.request<LlmwikiListResponse>(
      "GET",
      `/api/v1/projects/${encodeURIComponent(projectId)}/files?${params.toString()}`
    );
  }

  async readFile(projectId: string, path: string): Promise<LlmwikiContentResponse> {
    const params = new URLSearchParams();
    params.set("path", path);
    return this.request<LlmwikiContentResponse>(
      "GET",
      `/api/v1/projects/${encodeURIComponent(projectId)}/files/content?${params.toString()}`
    );
  }
}

/** Convenience: build the standard workspace-scoped query string. */
export function workspaceScopedQuery(workspaceSlug: string, query: string): string {
  const trimmed = query.trim();
  if (trimmed.length === 0) return workspaceSlug;
  return `${workspaceSlug} ${trimmed}`;
}
