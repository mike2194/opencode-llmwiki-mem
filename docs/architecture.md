# Architecture

This page explains how the plugin fits into OpenCode v2 and how a memory event becomes a page in llmwiki.

## OpenCode v2 hooks

The plugin subscribes to three hook families from the `@opencode/plugin` runtime:

- **Session prompt hook** (`session.hook` for prompt) — the plugin reads the incoming user prompt and the active session metadata. It updates the per-session page under `sessions/<YYYY-MM-DD>/<sessionID>.md` with the new turn count.
- **Session context hook** (`session.hook` for context) — the plugin reads the current context and buffers the latest assistant reply for a possible snippet.
- **Event subscription** (`event.subscribe`) — the plugin listens for `session.idle` and `session.compaction.ended`. The idle event triggers a snippet write. The compaction event triggers a digest write.

The plugin registers one tool named `memory` that the agent calls through the `llmwiki-memory` skill. The tool supports four modes: `add`, `search`, `list-sessions`, and `status`.

## From snippet to wiki page

A snippet write runs in four steps:

1. The plugin builds a short markdown body. The body starts with a bold summary line, then two sections for the prompt and the reply. The prompt and reply are truncated to `capture.maxPromptChars` and `capture.maxAssistantChars`.
2. The plugin picks a target path under the workspace subtree: `wiki/<pathPrefix>/<workspace-slug>/snippets/<YYYY-MM-DD>/<sessionShort>-<HHmmss>-<slug>.md`.
3. The plugin sends a `POST /api/v1/projects/{id}/pages/write` request to llmwiki with the project id, the wiki-relative path, and the markdown body.
4. llmwiki writes the file on disk and indexes it. The plugin returns the full path to the agent for citation.

A session page and a digest page follow the same pattern. Only the target path and the body differ.

## How recall works

Recall is a search call, not a database lookup. The plugin posts to `POST /api/v1/projects/{id}/search` with:

- The user query from the `memory({ mode: "search", query })` call.
- The project name from `llmwiki.projectName`.
- A path filter for the current workspace slug, so results stay scoped to the same OpenCode location.

llmwiki returns the matching pages with a short excerpt for each. The plugin forwards the results to the agent, which cites the page paths in its reply.

The user can still search across every workspace from the llmwiki desktop app, because every workspace subtree lives in the same project.

## Why the plugin owns no embeddings

llmwiki owns its own embedding pipeline. It indexes any markdown file written into a project. The plugin writes markdown pages and lets llmwiki handle the index.

This choice removes four responsibilities from the plugin:

- No local model loader.
- No remote embedding provider config.
- No vector database schema or migrations.
- No per-shard index maintenance.

A new llmwiki release that improves the index improves recall for every existing page, without a plugin change.

## The dream task

The dream task is a scheduled digest, not an LLM reflection. On the configured interval the plugin:

1. Searches the current workspace subtree for snippets written in the last `dreaming.lookbackHours`.
2. Builds a markdown page that lists up to `dreaming.maxSnippets` of those snippets with short review questions.
3. Writes the page at `wiki/<pathPrefix>/<workspace-slug>/dreams/<YYYY-MM-DD>/<HHmmss>.md`.

The plugin holds no model and calls no model on its own. The user, or a scheduled OpenCode agent that reads the dream page, decides what to act on. This keeps the plugin cheap to run and keeps every model call under the user's own OpenCode session, where tokens and privacy are already controlled.
