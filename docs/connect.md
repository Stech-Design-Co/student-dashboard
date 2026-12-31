# Connect an agent

An agent is an AI program that can do things for you, whether that's in your terminal, your editor or on a server. If it speaks MCP, you can connect it, and then you can just tell it "put my physics syllabus in", "the quiz moved to Friday" or "plan my Monday". It should take about two minutes.

If you'd rather know what it can and can't do first, that's in [What agents can do](agents.md).

## 1. Make a key

In the dashboard: Settings > Security > Agents > New key. Give each agent a key of its own, named after it, so that History can tell you who did what.

Leave "Can read" off if the agent only needs to put things in. You can change it later. The key is shown once: copy it before you close it.

![Settings, Security, Agents: the form for a new key](images/new-key.png)

## 2. Tell your agent

Everything below needs your dashboard's address (for an agent on the server itself: `http://localhost:8787`) in place of `https://my-server.example.ts.net`, and your key in place of `<key>`. On the docs website this box fills them in for you:

<ConnectBox />

### Claude Code

In a terminal, in the folder of your project:

```
claude mcp add --transport http dashboard https://my-server.example.ts.net/mcp --header "Authorization: Bearer <key>"
```

It then works in that project only. Add `--scope user` to have it in all of them. Don't use `--scope project`: it writes the key into a file of the project, where others may see it.

**A new key:** run `claude mcp remove dashboard`, then the command again.

### Codex

At the end of `~/.codex/config.toml`:

```
[mcp_servers.dashboard]
url = "https://my-server.example.ts.net/mcp"
http_headers = { Authorization = "Bearer <key>" }
```

**A new key:** replace it in that file.

### Cursor

In `~/.cursor/mcp.json`. If the file has `mcpServers` already, add only the `dashboard` part to it:

```
{
  "mcpServers": {
    "dashboard": {
      "url": "https://my-server.example.ts.net/mcp",
      "headers": { "Authorization": "Bearer <key>" }
    }
  }
}
```

**A new key:** replace it in that file.

### VS Code

In `~/.copilot/mcp-config.json`, which Copilot reads in VS Code and in the terminal. If the file has `mcpServers` already, add only the `dashboard` part to it:

```
{
  "mcpServers": {
    "dashboard": {
      "type": "http",
      "url": "https://my-server.example.ts.net/mcp",
      "headers": { "Authorization": "Bearer <key>" },
      "tools": ["*"]
    }
  }
}
```

**A new key:** replace it in that file.

### Gemini CLI

In a terminal:

```
gemini mcp add --scope user --transport http --header "Authorization: Bearer <key>" dashboard https://my-server.example.ts.net/mcp
```

**A new key:** replace it in `~/.gemini/settings.json`.

### OpenCode

In a terminal:

```
opencode mcp add dashboard --global --url https://my-server.example.ts.net/mcp --header "Authorization=Bearer <key>"
```

Don't leave out `--global`: without it the key is written into a file of the project.

**A new key:** replace it in OpenCode's own `opencode.jsonc`.

### Raycast

Run the command "Install MCP Server" in Raycast, and fill in:

```
Name:         dashboard
Transport:    HTTP
URL:          https://my-server.example.ts.net/mcp
HTTP Headers: Authorization = Bearer <key>
```

**A new key:** replace it in the same form.

### Hermes

In `~/.hermes/config.yaml`:

```
mcp_servers:
  dashboard:
    url: "https://my-server.example.ts.net/mcp"
    headers:
      Authorization: "Bearer <key>"
```

**A new key:** replace it in that file.

### Another one

Any program that speaks MCP over HTTP and can send a header works. It needs these three things:

```
Transport: Streamable HTTP
URL:       https://my-server.example.ts.net/mcp
Header:    Authorization: Bearer <key>
```

Claude on the web can't connect: it needs a public address and another way to sign in.

## 3. Try it

Start the agent again so that it sees the dashboard, then say:

> Add a to-do to my dashboard: try this out.

It is on Home within a minute, and in History under the agent's name.

## Keep the key safe

The key is a password for this one agent. If it gets out, remove the agent in Settings > Security > Agents, and the key stops working at once. What the agent did stays.

## If it fails

| You see | Do |
|---|---|
| `unknown key`, 401 | The key was removed, or cut off while copying. Make a new one |
| `this key is not allowed to do that`, 403 | It is a script's key. Make one of the kind "Agent" |
| 400, `Invalid host header` | The address isn't one the dashboard knows: see `ALLOWED_HOSTS` in [Hosting it yourself](self-hosting.md#settings) |
| The agent can't reach it at all | It must be on the same private network as the dashboard, and so must the machine it runs on |
| Times are off | Set your time zone in Settings > Profile |
