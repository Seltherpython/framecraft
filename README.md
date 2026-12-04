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
# Start local studio and MCP server
npx @framecraft/cli start [--port 4321] [--host 127.0.0.1]

# Verify system readiness (Chrome, FFmpeg, Node, disk space)
npx @framecraft/cli checklist [--json]

# Install framecraft MCP skill for a specific agent
npx @framecraft/cli install-skill --agent <claude|codex|opencode|antigravity|cursor>
```

---

## Architecture & Principles

- **The agent is the intelligence:** If no agent is connected, framecraft acts as an honest editor and viewer.
- **One mutation path:** All user actions and agent tool calls enqueue commands onto the project command bus, record reversible actions, and broadcast changes via Server-Sent Events (SSE).
- **Zero fake data or progress:** Progress indicators track genuine background job events; timecodes reflect exact media durations.
- **Pure 2D Motion:** Clean typography, kinetic text, vector accents, badge callouts, and smooth easing curves.

---

## License

MIT © framecraft contributors. See [NOTICE](./NOTICE) for third-party acknowledgments.
