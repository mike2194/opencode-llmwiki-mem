---
name: llmwiki-memory
description: Capture and recall OpenCode session memory in an llmwiki project. Use whenever the user asks what was decided before, what the previous session concluded, or to remember/record a decision for later.
---

# llmwiki-memory

This skill drives the `memory` tool provided by the opencode-llmwiki-mem plugin. Memory lives in an llmwiki project named `opencode-memory` (configurable) under `wiki/<pathPrefix>/<workspace-slug>/`.

## When to use the memory tool

- The user says "remember ...", "note that ...", "save this ...", or "for next time ...".
  → `memory({ mode: "add", content: "<verbatim note>" })`
- The user asks "what did we decide about X", "last time we ...", "do we have notes on ...".
  → `memory({ mode: "search", query: "X" })`, read the top results, cite the wiki path.
- The user asks about session history in this workspace.
  → `memory({ mode: "list-sessions" })`.
- Something fails and the user wants a status check for the memory layer.
  → `memory({ mode: "status" })`.

## What to save (user customizable — edit this section)

Save content that is **durable** and **workspace-relevant**:
- Decisions and the reason behind them.
- Non-obvious facts about the codebase or environment.
- Preferences the user stated this session.
- Commands that worked after trial and error.

Do NOT save: full transcripts, routine command output, secrets, or temporary scratch work.

## Format of a saved snippet

A snippet is one short markdown block. Prefer three to eight sentences. Start with a bold summary line. Example:

```
**Use `opencode-llmwiki-mem@refactor/llmwiki-1` from the fork.** The upstream
`opencode-mem` stores to Turso; this fork stores to llmwiki instead. Install
with the prompt in the fork's README.
```

## Workspace scoping

Each OpenCode location (git repo or marker-rooted workspace) maps to its own
subfolder in the wiki. You do not need to pass the workspace slug — the plugin
derives it from the session's working directory.
