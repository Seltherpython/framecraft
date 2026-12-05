# framecraft

> Local-first, agent-first 2D video and motion design studio.

framecraft runs on your local machine (`127.0.0.1:4321`) and turns your coding agent into a creative motion designer. There are **no API keys, no account logins, no cloud render queues, and no telemetry**. Your agent plans the video, writes copy, picks styles, and drives the studio directly over the Model Context Protocol (MCP).

---

## Highlights

- **Zero Keys Anywhere:** No API keys are accepted, entered, or stored in the app. Intelligence and voiceover are provided entirely by your connected agent.
- **Agent-First Motion Design:** Connect Claude Code, OpenAI Codex, OpenCode, Antigravity, Cursor, or Arena. The agent designs scenes using curated 2D typography and motion presets.
- **Headless OAuth & Private Sandbox:** Auto-installs agent CLIs into `~/.framecraft/agents/<id>` and intercepts browser sign-in flows without manual key management.
- **Real-Time Studio:**
  - 60fps zero-compute live canvas preview (HTML/CSS/SVG).
  - Multi-track timeline with drag-and-drop scene reordering.
  - Dual-UI thinking and coding stream in the AI Agent Control Room.
  - Multi-aspect ratio switcher (`16:9`, `9:16`, `1:1`).
  - Full Undo / Redo command bus history.
- **Local Render Pipeline:** In-process headless rendering with local FFmpeg transcoding to MP4, WebM, MOV, GIF, or PNG sequence.
- **Complete Privacy:** All project data and render cache stay on your local disk in `~/.framecraft/`.

---

## Quickstart

### 1. Launch the Studio

```bash
npx @framecraft/cli start
```

Open your browser at `http://127.0.0.1:4321`.

### 2. Connect Your Agent

In the top bar, open the **Connect Agent** drawer or connect via the MCP endpoint:

```
http://127.0.0.1:4321/mcp
```

Or install the framecraft skill into your agent's config:

```bash
npx @framecraft/cli install-skill --agent claude
# or --agent codex, --agent opencode, --agent antigravity, --agent cursor
```

### 3. Direct the Studio

In your agent's chat or terminal, ask:

> "Create a 30-second 16:9 product launch video for framecraft showcasing its local-first zero-key design."

Watch the canvas, timeline, and agent feed update live as your agent scripts and arranges each scene.

---

## CLI Reference

```bash
# Install once (no npm publish needed - installs straight from GitHub)
npm install -g github:Seltherpython/framecraft

# Prepare the workspace and report what this machine can do
framecraft init

# Start local studio and MCP server
framecraft start [--port 4321] [--host 127.0.0.1]

# Verify system readiness (Chrome, FFmpeg, Node, disk space)
framecraft checklist [--json]

# Install framecraft MCP skill for a specific agent
framecraft install-skill --agent <claude|codex|opencode|antigravity|cursor>

# Headless agents: list what is installed, then install an adapter
framecraft acp list
framecraft acp install <claude|opencode|cursor|antigravity>
```

### Headless agents (ACP)

FrameCraft can drive agents itself instead of waiting for one to connect to the MCP
server. It speaks the [Agent Client Protocol](https://agentclientprotocol.com) over
stdio: it spawns the adapter, opens a session in your project directory, mounts its
own MCP server into that session, and streams every `session/update` into the studio
activity feed. Claude, OpenCode, Cursor and Antigravity use ACP; Codex uses its native
`codex app-server` transport.

Open **Connect → Headless (ACP)** in the studio to install, connect and prompt an
agent, pick a permission mode (Supervised, Auto-accept edits, Auto, Full access), and
answer approval requests. Agents you have already signed into with their own CLI are
reused — FrameCraft never handles your credentials, and it will say so plainly when an
adapter reports no login instead of hanging on the first prompt.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/acp/providers` | Passive probe of every adapter plus attached sessions |
| `POST /api/acp/install` | Managed install into `~/.framecraft/tools/<agent>` |
| `POST /api/acp/connect` | Open a persistent session for a project |
| `POST /api/acp/prompt` | Start a turn (streams over SSE) |
| `POST /api/acp/cancel` | Cancel the in-flight turn |
| `POST /api/acp/permission` | Answer a supervised approval request |
| `GET /api/acp/session` | Session state, auth status and recent protocol events |

---

## Architecture & Principles

- **The agent is the intelligence:** If no agent is connected, framecraft acts as an honest editor and viewer.
- **One mutation path:** All user actions and agent tool calls enqueue commands onto the project command bus, record reversible actions, and broadcast changes via Server-Sent Events (SSE).
- **Zero fake data or progress:** Progress indicators track genuine background job events; timecodes reflect exact media durations.
- **Pure 2D Motion:** Clean typography, kinetic text, vector accents, badge callouts, and smooth easing curves.

---

## License

MIT © framecraft contributors. See [NOTICE](./NOTICE) for third-party acknowledgments.
