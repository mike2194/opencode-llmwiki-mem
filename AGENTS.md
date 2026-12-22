# AGENTS.md

OpenCode v2 plugin that captures session memory into an llmwiki knowledge base through its local HTTP API. Fork of `tickernelz/opencode-mem` with the Turso vector store replaced by llmwiki.

## Stack

| Piece    | Details                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------ |
| Runtime  | **Bun** only (`bun` / `bunx`, not npm / npx)                                                     |
| Language | TypeScript, strict, ESM. Imports between source files use `.js` extensions (bundler resolution)  |
| Backend  | llmwiki local HTTP API at `http://127.0.0.1:19828/api/v1` (see `docs/llmwiki-setup.md`)          |
| Plugin   | Entry `src/plugin.ts`; typed against `@opencode/plugin/promise/plugin`                           |
| Skill    | Default shipped at `skills/llmwiki-memory/SKILL.md`; seeded into the user config on first run    |
| Config   | `~/.config/opencode/opencode-llmwiki-mem.jsonc`; schema in `docs/configuration.md`                |

The plugin does not own embeddings, a database, or a web UI. llmwiki owns storage and search.

## Commands

```bash
bun install
bun run typecheck
bun run check            # format + lint + typecheck
bun run build            # emits dist/
bun run format           # rewrite formatting
```

There are no tests in this initial cut. Add `bun test` when a test suite lands.

## Definition of done (local)

Before you call a code change done:

1. `bun run check` passes.
2. `bun run build` passes when `src/` or `tsconfig.json` changed.
3. New behavior must be reflected in `README.md`, `docs/configuration.md`, or `docs/architecture.md` as needed.

Do not claim CI is green from local alone.

## Git — Conventional Commits required

Use [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) for every commit and (with squash-merge) the PR title.

```
<type>[optional scope]: <description>
```

Allowed types: `feat` `fix` `docs` `style` `refactor` `perf` `test` `build` `ci` `chore` `revert`
Imperative, no trailing period; scope optional (`fix(client):`); breaking via `!` or `BREAKING CHANGE:` footer.

Example: `feat(dreaming): add scheduled digest page`

## Pull requests

- Base: `main` · PR title = landing commit on `main` (Conventional Commit subject; repo squash-merges)
- Fill the Summary, Test plan, and Checklist sections of the PR template.
- Run `bun run check` before opening the PR.
- Update README and `docs/` when behavior or process changes.

## Habits

- Match local patterns; no drive-by refactors; keep diffs focused.
- No new runtime dependencies without a reason noted in the PR description.
- Never commit secrets, `data/`, or `node_modules`.
- Only commit when explicitly asked; ask before destructive git (`push --force`, hard reset, history rewrite).
- Prefer a small PR over a mixed large one.

## Writing style for docs and comments

Apply ASD-STE100 Simplified Technical English in all prose: short sentences, one meaning per word, no "should" (use "must" or drop it), no "leverage"/"utilize"/"simply", American spelling. Code blocks and identifiers are not counted and must not be reworded.
