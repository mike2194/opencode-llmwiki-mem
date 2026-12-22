# opencode-llmwiki-mem

An OpenCode v2 plugin that captures session memory into an llmwiki knowledge base through its local HTTP API.

![status](https://img.shields.io/badge/status-fork-informational) ![upstream](https://img.shields.io/badge/fork_of-tickernelz%2Fopencode--mem-lightgrey) ![backend](https://img.shields.io/badge/backend-llmwiki-blue)

This repository is a fork of [tickernelz/opencode-mem](https://github.com/tickernelz/opencode-mem). The upstream plugin stores memory in a Turso vector database. This fork replaces that backend with the [llmwiki](https://github.com/nashsu/llm_wiki) desktop app and its local HTTP API.

## Install with your agent

Copy the fenced prompt below into an OpenCode session. Hand it to your agent as a single instruction. The agent completes the install for you.

```text
Install the opencode-llmwiki-mem plugin from the fork at
github:mike2194/opencode-llmwiki-mem#refactor/llmwiki-1. Do the
following steps in order. Stop and ask me if any step fails.

1. Open ~/.config/opencode/opencode.jsonc. Add the following entry
   to the plugins array. Keep valid JSONC syntax and preserve the
   other entries in the file:

       "opencode-llmwiki-mem@github:mike2194/opencode-llmwiki-mem#refactor/llmwiki-1"

2. Confirm the llmwiki desktop app is running on this machine. The
   plugin talks to http://127.0.0.1:19828. If llmwiki is not
   running, ask me to start it before you continue.

3. Confirm a project named "opencode-memory" exists in llmwiki. If
   it does not exist, ask me to create it in the llmwiki UI with
   that exact name. Do not try to create the project yourself.

4. Confirm LLM_WIKI_API_TOKEN is set in the shell environment, or
   confirm that llmwiki apiConfig.allowUnauthenticated is enabled.
   If neither is true, ask me to pick one and set it up.

5. Create ~/.config/opencode/opencode-llmwiki-mem.jsonc from the
   example file in the plugin repository. Keep the defaults for
   llmwiki.baseUrl and pathPrefix. Set projectName to
   "opencode-memory" and set dreaming.intervalMinutes to the value
   I prefer, or leave the default 1440.

6. Verify the install. Start a new OpenCode session in this
   workspace and run the OpenCode command /skill llmwiki-memory.
   Then ask the model: "remember that this is the install smoke
   test". Confirm the plugin wrote a snippet page under the
   workspace subfolder of the opencode-memory project.

Do not run any install command under sudo. Do not write any file
into the llmwiki app bundle. If a step needs elevated access or a
write into the llmwiki app, stop and ask me.
```

## What this fork changes vs upstream

| Topic | Upstream `opencode-mem` | This fork `opencode-llmwiki-mem` |
|---|---|---|
| Storage backend | Turso vector database | llmwiki local HTTP API |
| Embeddings | Owned by the plugin, local or remote | Owned by llmwiki, not by the plugin |
| Web UI | Bundled Svelte explorer | None. Use the llmwiki desktop app |
| Config knobs | More than 100 options | One small file, one section per feature |
| Scope | One global memory store | One llmwiki project, one subtree per workspace |
| Skill content | Fixed | Shipped default, user edits in place |

## Architecture

```
OpenCode session ──(prompt / context / idle / compaction)──► plugin
                                           │
                                           ▼
                                llmwiki local HTTP API
                                http://127.0.0.1:19828
                                           │
                                           ▼
                         llmwiki project "opencode-memory"
                           └── wiki/opencode-memory/<ws>/
                                 ├── sessions/
                                 ├── snippets/
                                 ├── digests/
                                 └── dreams/
```

The plugin subscribes to OpenCode session hooks. On a trigger it writes a short markdown page to the llmwiki project through the HTTP API. llmwiki indexes the page and serves search. The plugin itself owns no database and no model.

## Installation (manual)

Open `~/.config/opencode/opencode.jsonc`. Add one entry to the plugins array:

```jsonc
{
  "plugins": [
    "opencode-llmwiki-mem@github:mike2194/opencode-llmwiki-mem#refactor/llmwiki-1"
  ]
}
```

OpenCode v2 picks up the plugin on the next session start. The plugin registers its tool and seeds the skill the first time. No restart is required.

## Configuration

The plugin reads `~/.config/opencode/opencode-llmwiki-mem.jsonc`. The example file ships in the repo:

```jsonc
// opencode-llmwiki-mem configuration.
// Save as ~/.config/opencode/opencode-llmwiki-mem.jsonc
{
  "llmwiki": {
    "baseUrl": "http://127.0.0.1:19828",
    "projectName": "opencode-memory",
    "token": null,
    "timeoutMs": 15000
  },
  "pathPrefix": "opencode-memory",
  "capture": {
    "enabled": true,
    "idleDelayMs": 30000,
    "maxPromptChars": 2000,
    "maxAssistantChars": 4000
  },
  "compaction": {
    "enabled": true
  },
  "skill": {
    "path": "~/.config/opencode/skills/llmwiki-memory/SKILL.md",
    "seedIfMissing": true,
    "autoinvoke": false,
    "name": "llmwiki-memory",
    "description": "Capture and recall OpenCode session memory in llmwiki."
  },
  "dreaming": {
    "enabled": true,
    "intervalMinutes": 1440,
    "lookbackHours": 168,
    "maxSnippets": 50
  },
  "logLevel": "info"
}
```

See `docs/configuration.md` for every option, its type, its default, and when to change it.

## The customizable skill

The plugin seeds `~/.config/opencode/skills/llmwiki-memory/SKILL.md` on first run when the file is missing. Edit the "What to save" section in that file to match your own taste. The plugin rereads the file at the start of every session, so your edits take effect right away.

Keep the frontmatter block intact. OpenCode uses the `name` and `description` fields to route the skill.

## Multiple workspaces

Every OpenCode location is scoped to its own `ws-<sha16>` subtree. The slug is derived from the git remote when present, otherwise from the absolute path of the workspace root. One llmwiki project holds them all, so cross-workspace search in the llmwiki app still works.

Set `pathPrefix` in the config file to a value other than `opencode-memory` if you want one llmwiki project to hold more than opencode memory. The plugin writes under `wiki/<pathPrefix>/<ws-slug>/`.

## Dreaming

On the configured interval the plugin searches recent snippets in the current workspace and writes a `dreams/<timestamp>.md` page. The page lists the snippets and includes short review questions for the user. This is a scheduled digest, not an LLM reflection. The plugin owns no model. The user, or a scheduled OpenCode agent, is expected to read the dream page and act on it.

Set `dreaming.enabled` to `false` or `dreaming.intervalMinutes` to `0` to turn the task off.

## Session tracking

Each session owns one page at `sessions/<YYYY-MM-DD>/<sessionID>.md`. The plugin updates the page across the session lifetime. The page records the turn count, the active model, the workspace slug, and a compaction marker when a compaction event fires.

## Compaction

On the OpenCode `session.compaction.ended` event, the plugin writes a page under `digests/<YYYY-MM-DD>/<HHmmss>-compaction-<sessionShort>.md`. The page lists the snippet titles captured since the last digest and the latest turn count for the session.

## Development

```sh
bun install
bun run check
bun run build
```

The initial cut ships without a test suite. Add tests next to the source files in a later change.

## License

MIT. See `LICENSE`. Kept from the upstream project.

## Credits

Forked from [tickernelz/opencode-mem](https://github.com/tickernelz/opencode-mem). The llmwiki backend is [nashsu/llm_wiki](https://github.com/nashsu/llm_wiki).
