# Configuration reference

The plugin reads `~/.config/opencode/opencode-llmwiki-mem.jsonc`. If the file is missing, the plugin applies the defaults listed here. Every value is optional. Omit a key to keep its default.

A copy-paste starter file ships at the repo root as `opencode-llmwiki-mem.example.jsonc`.

## `llmwiki`

Settings for the llmwiki HTTP client.

### `llmwiki.baseUrl`

- Type: `string`
- Default: `"http://127.0.0.1:19828"`
- Description: The base URL for the llmwiki local API. The default matches a stock llmwiki desktop install.
- When to tune: Change this value if llmwiki runs on a different port or a remote machine. The URL must end without a trailing slash.

### `llmwiki.projectName`

- Type: `string`
- Default: `"opencode-memory"`
- Description: The llmwiki project that holds memory pages. The project must exist in llmwiki before the plugin starts.
- When to tune: Change the name to share one project with other content, or to split memory across more than one project.

### `llmwiki.token`

- Type: `string | null`
- Default: `null`
- Description: Bearer token for the llmwiki API. When `null`, the plugin reads `LLM_WIKI_API_TOKEN` from the environment. When unset in both places, the plugin calls the API without a token and relies on llmwiki `apiConfig.allowUnauthenticated`.
- When to tune: Set the value here when you cannot export an environment variable for the OpenCode process. Prefer the environment variable for shared machines.

### `llmwiki.timeoutMs`

- Type: `integer`
- Default: `15000`
- Description: HTTP timeout per request in milliseconds. Applies to every call to the llmwiki API.
- When to tune: Raise the value on a slow machine or a large project. Lower the value to fail fast on a flaky local server.

## `pathPrefix`

- Type: `string`
- Default: `"opencode-memory"`
- Description: The top-level folder inside `wiki/` that holds every workspace subtree. The plugin writes pages under `wiki/<pathPrefix>/<workspace-slug>/`.
- When to tune: Change the value when you want to share one llmwiki project between OpenCode memory and other content. Keep the default when the project is dedicated to OpenCode memory.

## `capture`

Settings for automatic snippet capture.

### `capture.enabled`

- Type: `boolean`
- Default: `true`
- Description: When `true`, the plugin writes a snippet page when the session goes idle. When `false`, the plugin captures only after an explicit `memory({ mode: "add" })` call.
- When to tune: Turn off to keep the wiki free of automatic content and rely on explicit asks.

### `capture.idleDelayMs`

- Type: `integer`
- Default: `30000`
- Description: Milliseconds the plugin waits after the last session activity before it writes an idle snippet.
- When to tune: Raise the value for long-form sessions with slow think time. Lower the value for a session with many short turns.

### `capture.maxPromptChars`

- Type: `integer`
- Default: `2000`
- Description: Maximum characters of the user prompt stored in a snippet. The plugin truncates longer prompts.
- When to tune: Raise the value when prompts carry context the model needs later. Lower the value to keep snippets small.

### `capture.maxAssistantChars`

- Type: `integer`
- Default: `4000`
- Description: Maximum characters of the assistant reply stored in a snippet. The plugin truncates longer replies.
- When to tune: Raise the value to keep full code blocks. Lower the value to focus on the summary line.

## `compaction`

Settings for compaction digest pages.

### `compaction.enabled`

- Type: `boolean`
- Default: `true`
- Description: When `true`, the plugin writes a digest page on `session.compaction.ended`. The page lists the snippet titles captured since the last digest and the latest turn count.
- When to tune: Turn off when compaction fires often in a session and the digests add noise.

## `skill`

Settings for the user-editable skill that drives the memory tool.

### `skill.path`

- Type: `string`
- Default: `"~/.config/opencode/skills/llmwiki-memory/SKILL.md"`
- Description: Absolute path for the user-editable skill file. The plugin reads this file at the start of every session.
- When to tune: Change the path when you store skills in a non-default folder.

### `skill.seedIfMissing`

- Type: `boolean`
- Default: `true`
- Description: When `true`, the plugin creates a default skill file at `skill.path` the first time the file is missing.
- When to tune: Set to `false` when you manage skills from version control and do not want the plugin to write files.

### `skill.autoinvoke`

- Type: `boolean`
- Default: `false`
- Description: When `true`, the agent may invoke the skill without an explicit user cue. When `false`, the agent waits for a cue such as "remember" or "what did we decide".
- When to tune: Turn on when you want the agent to save snippets as a default behavior. Keep off to stay out of the way.

### `skill.name`

- Type: `string`
- Default: `"llmwiki-memory"`
- Description: The skill id used by OpenCode. Must match the folder name under `skills/`.
- When to tune: Change only when you ship a fork with a different skill id.

### `skill.description`

- Type: `string`
- Default: `"Capture and recall OpenCode session memory in llmwiki."`
- Description: The skill description used by OpenCode for routing.
- When to tune: Change to match a custom skill body.

## `dreaming`

Settings for the scheduled review task.

### `dreaming.enabled`

- Type: `boolean`
- Default: `true`
- Description: When `true`, the plugin runs the review task on the interval below. The task lists recent snippets and writes a page under `dreams/`. The task is a scheduled digest, not an LLM reflection.
- When to tune: Turn off when you do not want scheduled pages, or when you review memory in the llmwiki UI by hand.

### `dreaming.intervalMinutes`

- Type: `integer`
- Default: `1440`
- Description: Minutes between review runs. The default is one day. Set to `0` to disable the task.
- When to tune: Lower the value for a short feedback loop. Raise the value for a long-running workspace.

### `dreaming.lookbackHours`

- Type: `integer`
- Default: `168`
- Description: Hours of snippet history the review task considers. The default is seven days.
- When to tune: Raise the value for a wider review. Lower the value to focus on the recent past.

### `dreaming.maxSnippets`

- Type: `integer`
- Default: `50`
- Description: Maximum snippets the review task lists in one page.
- When to tune: Raise the value for a broad digest. Lower the value to keep the page short.

## `logLevel`

- Type: `"silent" | "info" | "debug"`
- Default: `"info"`
- Description: Log verbosity for the plugin. `silent` prints nothing. `info` prints one line per write. `debug` prints every HTTP request.
- When to tune: Use `debug` while you diagnose a problem. Return to `info` or `silent` for normal use.

## Environment variables

### `LLM_WIKI_API_TOKEN`

- Type: `string`
- Default: unset
- Description: Bearer token for the llmwiki API. The plugin reads this variable when `llmwiki.token` is `null`. The plugin sends the token as `Authorization: Bearer <value>`.
- When to set: Set the variable in your shell startup file (for example `~/.zshrc` or `~/.bashrc`) so every OpenCode session picks it up.
