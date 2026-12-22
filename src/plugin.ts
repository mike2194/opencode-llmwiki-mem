/**
 * OpenCode plugin entry for opencode-llmwiki-mem.
 *
 * Mirrors the "one plugin per location, light entry" pattern from the
 * previous opencode-mem implementation: module scope stays cheap, every
 * heavy module loads inside `setup`, and a failure there logs and returns
 * so the rest of the location's plugins keep working.
 */

import type { Plugin, Context } from "@opencode/plugin/promise/plugin";

const llmwikiMemPlugin: Plugin = {
  id: "opencode-llmwiki-mem",
  async setup(ctx: Context) {
    try {
      const [
        { loadConfig, resolveToken },
        { setLogLevel, info, warn, debug },
        { deriveWorkspace },
        { LlmwikiClient },
        { resolveProject },
        { MemoryWriter, writeWorkspaceReadme, writeSnippet, writeSessionPage },
        { writeCompactionDigest },
        { writeDream },
        { ensureSkillFile },
        { SessionTracker },
        {
          executeMemoryTool,
          MEMORY_TOOL_INPUT_SCHEMA,
          MEMORY_TOOL_DESCRIPTION,
        },
      ] = await Promise.all([
        import("./config.js"),
        import("./shared/logger.js"),
        import("./workspace.js"),
        import("./llmwiki/client.js"),
        import("./llmwiki/project.js"),
        import("./capture.js"),
        import("./compaction.js"),
        import("./dreaming.js"),
        import("./skill.js"),
        import("./session-tracker.js"),
        import("./tool.js"),
      ]);

      const config = loadConfig();
      setLogLevel(config.logLevel);

      const workspace = deriveWorkspace({
        directory: ctx.location.directory,
        projectDirectory: ctx.location.project.directory,
      });
      info("Plugin starting", {
        directory: workspace.directory,
        slug: workspace.slug,
        projectDirectory: workspace.projectDirectory,
      });

      const token = resolveToken(config);
      const client = new LlmwikiClient({
        baseUrl: config.llmwiki.baseUrl,
        token,
        timeoutMs: config.llmwiki.timeoutMs,
      });

      const projectState = { current: await resolveProject(client, config.llmwiki.projectName) };
      const writer = new MemoryWriter(client, projectState, config, workspace);

      // Fire-and-forget seed write; swallow 409 (page already there) upstream.
      void writeWorkspaceReadme({ writer, workspace, config }).catch((err) => {
        warn("Workspace README seed failed", { error: String(err) });
      });

      const tracker = new SessionTracker();

      // --- register `memory` tool -------------------------------------------
      let toolRegistration: { dispose: () => Promise<void> } | undefined;
      if (ctx.tool?.transform) {
        try {
          toolRegistration = await ctx.tool.transform((editor) =>
            editor.add({
              name: "memory",
              description: MEMORY_TOOL_DESCRIPTION,
              // JSON Schema is one of the accepted input shapes; the `any`
              // cast is the explicit host-API boundary the project rules allow.
              input: MEMORY_TOOL_INPUT_SCHEMA as any,
              execute: async (rawInput: any, toolCtx: any) => {
                const result = await executeMemoryTool(
                  rawInput,
                  {
                    client,
                    writer,
                    workspace,
                    config,
                    tokenPresent: token !== null && token.length > 0,
                  },
                  toolCtx.sessionID
                );
                return result as any;
              },
            } as any)
          );
        } catch (err) {
          warn("Could not register memory tool", { error: String(err) });
        }
      }

      // --- register `llmwiki-memory` skill ----------------------------------
      let skillRegistration: { dispose: () => Promise<void> } | undefined;
      if (ctx.skill?.transform) {
        try {
          const ensured = ensureSkillFile(config);
          skillRegistration = await ctx.skill.transform((editor) => {
            const payload: any = {
              id: config.skill.name,
              name: config.skill.name,
              description: config.skill.description,
              autoinvoke: config.skill.autoinvoke,
              path: ensured.path,
              content: ensured.content,
            };
            if (editor.get(config.skill.name)) {
              editor.update(config.skill.name, (entry: any) => {
                entry.name = payload.name;
                entry.description = payload.description;
                entry.autoinvoke = payload.autoinvoke;
                entry.path = payload.path;
                entry.content = payload.content;
              });
            } else {
              editor.add(payload);
            }
          });
        } catch (err) {
          warn("Could not register llmwiki-memory skill", { error: String(err) });
        }
      }

      // --- prompt hook: remember latest user prompt per session -------------
      let promptHook: { dispose: () => Promise<void> } | undefined;
      try {
        promptHook = await ctx.session.hook("prompt", async (event) => {
          try {
            const text =
              typeof (event.prompt as { text?: unknown }).text === "string"
                ? ((event.prompt as { text: string }).text)
                : "";
            if (text.length > 0) tracker.setPrompt(event.sessionID, text);
          } catch (err) {
            warn("prompt hook failed", { error: String(err) });
          }
        });
      } catch (err) {
        warn("Could not register session.prompt hook", { error: String(err) });
      }

      // --- context hook: inject recalled memory as a system part ------------
      let contextHook: { dispose: () => Promise<void> } | undefined;
      try {
        contextHook = await ctx.session.hook("context", async (event) => {
          try {
            const state = writer.getProjectState();
            if (state.kind !== "resolved") return;
            const latest = tracker.get(event.sessionID)?.lastPrompt ?? "";
            if (latest.trim().length === 0) return;
            const response = await client.search(state.project.id, {
              query: `${workspace.slug} ${latest}`,
              topK: 5,
              includeContent: false,
            });
            if (!response.ok || response.results.length === 0) return;
            const lines = ["## Recalled memory", ""];
            for (const result of response.results) {
              const title = result.title ?? result.path;
              lines.push(`- **${title}** — \`${result.path}\``);
              if (result.snippet) {
                lines.push(`  > ${result.snippet.replace(/\n+/g, " ")}`);
              }
            }
            event.system.push({ type: "text", text: lines.join("\n") });
          } catch (err) {
            warn("context hook failed", { error: String(err) });
          }
        });
      } catch (err) {
        warn("Could not register session.context hook", { error: String(err) });
      }

      // --- event subscription ------------------------------------------------
      const eventController = new AbortController();
      const idleTimers = new Map<string, ReturnType<typeof setTimeout>>();

      function clearIdleTimer(sessionID: string): void {
        const timer = idleTimers.get(sessionID);
        if (timer) {
          clearTimeout(timer);
          idleTimers.delete(sessionID);
        }
      }

      async function doIdleCapture(sessionID: string): Promise<void> {
        if (!config.capture.enabled) return;
        const snap = tracker.get(sessionID);
        if (!snap) return;
        if (!snap.lastPrompt && !snap.lastAssistant) return;
        try {
          const result = await writeSnippet({
            writer,
            workspace,
            config,
            sessionID,
            prompt: snap.lastPrompt,
            assistant: snap.lastAssistant,
          });
          if (result.kind === "written") {
            tracker.recordSnippet(sessionID, result.title);
            await writeSessionPage({
              writer,
              workspace,
              config,
              sessionID,
              prompt: snap.lastPrompt,
              assistant: snap.lastAssistant,
              snippetTitles: tracker.get(sessionID)?.snippetTitles ?? [],
            });
          }
        } catch (err) {
          warn("Idle capture failed", { sessionID, error: String(err) });
        }
      }

      function scheduleIdleCapture(sessionID: string): void {
        clearIdleTimer(sessionID);
        const timer = setTimeout(() => {
          idleTimers.delete(sessionID);
          void doIdleCapture(sessionID);
        }, config.capture.idleDelayMs);
        idleTimers.set(sessionID, timer);
      }

      function extractMessageText(payload: unknown): { role: string | null; text: string } {
        // message.updated payloads are schema-versioned; we only need a
        // best-effort role + concatenated text for capture.
        if (typeof payload !== "object" || payload === null) return { role: null, text: "" };
        const data = (payload as { properties?: unknown }).properties ?? payload;
        if (typeof data !== "object" || data === null) return { role: null, text: "" };
        const info = (data as { info?: unknown }).info;
        const role =
          typeof info === "object" && info !== null && typeof (info as { role?: unknown }).role === "string"
            ? ((info as { role: string }).role)
            : null;
        const parts = (data as { parts?: unknown }).parts;
        if (!Array.isArray(parts)) return { role, text: "" };
        const texts: string[] = [];
        for (const part of parts) {
          if (typeof part !== "object" || part === null) continue;
          const type = (part as { type?: unknown }).type;
          const text = (part as { text?: unknown }).text;
          if (type === "text" && typeof text === "string") texts.push(text);
        }
        return { role, text: texts.join("\n") };
      }

      const eventLoop = (async () => {
        if (!ctx.event?.subscribe) return;
        try {
          for await (const raw of ctx.event.subscribe({ signal: eventController.signal })) {
            try {
              const type = (raw as { type?: unknown }).type;
              if (type === "session.compaction.ended") {
                if (!config.compaction.enabled) continue;
                const sessionID =
                  (raw as { properties?: { sessionID?: string } }).properties?.sessionID ??
                  (raw as { data?: { sessionID?: string } }).data?.sessionID;
                if (!sessionID) continue;
                const snap = tracker.get(sessionID);
                const titles = tracker.consumeSnippetTitles(sessionID);
                await writeCompactionDigest({
                  writer,
                  workspace,
                  config,
                  sessionID,
                  prompt: snap?.lastPrompt ?? null,
                  assistant: snap?.lastAssistant ?? null,
                  snippetTitles: titles,
                });
              } else if (type === "session.idle" || type === "session.status") {
                // session.idle (if emitted) and session.status with status.type === "idle"
                // both trigger idle capture.
                const sessionID =
                  (raw as { properties?: { sessionID?: string } }).properties?.sessionID ??
                  (raw as { data?: { sessionID?: string } }).data?.sessionID;
                if (!sessionID) continue;
                const status = (raw as { data?: { status?: { type?: string } } }).data?.status?.type;
                if (type === "session.status" && status !== "idle") continue;
                clearIdleTimer(sessionID);
                void doIdleCapture(sessionID);
              } else if (type === "message.updated") {
                if (!config.capture.enabled) continue;
                const sessionID =
                  (raw as { properties?: { sessionID?: string } }).properties?.sessionID ??
                  (raw as { data?: { sessionID?: string } }).data?.sessionID;
                if (!sessionID) continue;
                const data =
                  (raw as { properties?: unknown }).properties ?? (raw as { data?: unknown }).data;
                const { role, text } = extractMessageText({ properties: data });
                if (text.length > 0 && (role === "assistant" || role === null)) {
                  if (role === "assistant") tracker.setAssistant(sessionID, text);
                }
                scheduleIdleCapture(sessionID);
              } else if (type === "session.deleted") {
                const sessionID =
                  (raw as { properties?: { sessionID?: string } }).properties?.sessionID ??
                  (raw as { data?: { sessionID?: string } }).data?.sessionID;
                if (sessionID) {
                  clearIdleTimer(sessionID);
                  tracker.drop(sessionID);
                }
              }
            } catch (err) {
              debug("event handling failed", { error: String(err) });
            }
          }
        } catch (err) {
          if (!eventController.signal.aborted) {
            warn("event subscription loop ended with error", { error: String(err) });
          }
        }
      })();

      // --- dream interval ----------------------------------------------------
      let dreamInterval: ReturnType<typeof setInterval> | undefined;
      if (config.dreaming.enabled) {
        const periodMs = Math.max(60_000, config.dreaming.intervalMinutes * 60_000);
        dreamInterval = setInterval(() => {
          void writeDream({ writer, client, workspace, config }).catch((err) => {
            warn("dream run failed", { error: String(err) });
          });
        }, periodMs);
        // Node and Bun both support unref(); it keeps the host from staying
        // alive for the interval alone.
        const maybeUnref = (dreamInterval as unknown as { unref?: () => void }).unref;
        if (typeof maybeUnref === "function") maybeUnref.call(dreamInterval);
      }

      info("Plugin setup complete", {
        projectResolved: projectState.current.kind === "resolved",
        toolRegistered: Boolean(toolRegistration),
        skillRegistered: Boolean(skillRegistration),
        promptHookRegistered: Boolean(promptHook),
        contextHookRegistered: Boolean(contextHook),
      });

      return async () => {
        eventController.abort();
        for (const timer of idleTimers.values()) clearTimeout(timer);
        idleTimers.clear();
        if (dreamInterval !== undefined) clearInterval(dreamInterval);
        tracker.clear();
        try {
          await eventLoop;
        } catch {
          // ignore shutdown-time event errors
        }
        try {
          await promptHook?.dispose();
        } catch {
          // ignore
        }
        try {
          await contextHook?.dispose();
        } catch {
          // ignore
        }
        try {
          await toolRegistration?.dispose();
        } catch {
          // ignore
        }
        try {
          await skillRegistration?.dispose();
        } catch {
          // ignore
        }
      };
    } catch (err) {
      try {
        process.stderr.write(
          `[opencode-llmwiki-mem] setup skipped for this location: ${String(err)}\n`
        );
      } catch {
        // ignore — we did our best to warn
      }
      return;
    }
  },
};

export default llmwikiMemPlugin;
