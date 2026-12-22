# llmwiki setup

The plugin needs a running llmwiki desktop app with a project ready to hold OpenCode memory. Follow these steps in order.

## 1. Install llmwiki

Download the latest release for your platform from <https://github.com/nashsu/llm_wiki/releases>. Install the app with the standard installer for your operating system. Do not install under `sudo`.

## 2. Create the project

Open the llmwiki app. Create a new project with the exact name `opencode-memory`. Keep the default project location unless you have a reason to change it.

The plugin does not create projects. The project must exist before the first session uses the plugin.

## 3. Enable the local API

In the llmwiki app, open **Settings → API + MCP**. Do the following:

1. Enable the local API server. Confirm the port is `19828`, which matches the plugin default.
2. Generate an API token. Copy the token to the clipboard.
3. Decide whether to allow unauthenticated local access. Leave it off for a shared machine. Turn it on for a single-user laptop where you prefer not to manage a token.

## 4. Export the token

On a machine with a token, add the token to your shell startup file. For zsh:

```sh
echo 'export LLM_WIKI_API_TOKEN=paste-your-token-here' >> ~/.zshrc
```

Open a new terminal so the variable is set in the current shell. The plugin reads the variable when `llmwiki.token` is `null` in the config file.

## 5. Verify from the shell

Run the following command. Replace `$LLM_WIKI_API_TOKEN` with your token when the variable is not set.

```sh
curl -H "Authorization: Bearer $LLM_WIKI_API_TOKEN" http://127.0.0.1:19828/api/v1/projects | head
```

The output must list your projects as JSON. A `401` response means the token is wrong or unauthenticated access is off. A connection error means llmwiki is not running or the port is wrong.

## 6. Install the plugin

Follow the "Install with your agent" section in the repository README. The agent handles the OpenCode config entry, the plugin config file, and the first smoke test.
