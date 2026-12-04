# framecraft — Complete Project Guide

## 1. What framecraft Is

**framecraft** (`@framecraft/cli`) is a **100% local, open-source, agent-first 2D video and motion design studio**.

Instead of embedding an LLM or asking you for API keys, framecraft connects directly to your existing coding agent account (**Antigravity (AG)**, **Claude Code**, **Codex CLI**, **OpenCode**, **Cursor**, or **Arena** via tunnel). Your agent supplies all planning, copywriting, motion design, and optional voiceover — while framecraft owns the local project database, deterministic command bus, live 60fps browser preview, timeline, and local render engine.

---

## 2. Core Principles

1. **Zero API Keys in the App:** No key entry in Settings, no key files, no key environment variables. You connect through your existing coding agent account (just like T3 Code).
2. **Low Quota & Ultra-High Quality:**
   - **Batch MCP tools** (`upsert_scenes`) let agents write all scenes in a single tool call instead of dozens of round trips.
   - **Piggybacked User Notes:** Any note you drop in the UI (`[C]`) is automatically returned in the agent's next tool response (`pendingNotes`) — zero wasted polling calls.
   - **Curated 2D Style Presets:** Built-in typography, palettes, and easing curves (`editorial-dark`, `paper-ink`, `product-crisp`, `kinetic-amber`) let even small/fast models produce studio-grade motion graphics.
3. **Zero-Compute Live Preview:** Compositions render live in a scaled 60fps HTML/CSS/SVG iframe in your browser with zero headless Chrome/FFmpeg CPU during editing. Heavy rendering only runs when you click **Export**.
4. **Dual-UI Thinking & Coding Stream:** Agents mirror their reasoning and generated HTML/CSS live inside the browser's **Agent Stream** panel while simultaneously printing in their own chat/CLI output.
5. **Honest Voice & Error States:** If your agent has TTS, it attaches audio via `add_voiceover`. Otherwise framecraft produces crisp captions with a visible notice. Quota exhaustion surfaces transparently via `report_error` with reset info — no silent fallbacks.
6. **100% Local & Private:** No accounts, no telemetry, no cloud uploads. Your projects, media uploads, and exports stay on your local disk.

---

## 3. Architecture & Directory Layout

```text
D:\for-hyperframes\
├── src/
│   ├── cli.ts                          # CLI: start | checklist | config | install-skill | mcp-stdio
│   ├── shared/contracts.ts             # Frozen Zod schemas (projects, scenes, notes, SSE, checklist)
│   ├── styles/index.ts                 # Curated 2D motion style presets
│   ├── engine/index.ts                 # Isolated render engine boundary & HTML composition compiler
│   ├── server/
│   │   ├── config.ts                   # Non-secret local config (~/.framecraft/config.json, 0600)
│   │   ├── db.ts                       # Built-in node:sqlite persistence (zero native build step)
│   │   ├── commandBus.ts               # Single mutation path, undo/redo, SSE, note piggybacking
│   │   ├── providers.ts                # T3-Code-style local agent CLI detection & model catalog
│   │   ├── checklist.ts                # Local environment checks (Node, Chrome, FFmpeg, storage)
│   │   ├── mcp.ts                      # Streamable HTTP MCP handler & /skill.md generator
│   │   └── http.ts                     # HTTP/SSE/Upload/Preview/MCP server
│   └── web/
│       ├── App.tsx                     # Studio Workspace, routing, live preview, timeline, modals
│       ├── styles.css                  # Tailwind v4 + Fontshare (Satoshi & Cabinet Grotesk)
│       ├── lib/cn.ts                   # clsx + tailwind-merge utility
│       └── components/
│           ├── SmoothScroll.tsx        # Lenis inertial smooth scrolling
│           ├── Primitives.tsx          # AuroraBackground, BentoGrid, BorderBeam, BlurIn (motion springs)
│           ├── MarketingPages.tsx      # Landing (/landing), Info (/info), How to Use (/how-to-use)
│           ├── AgentConnectModal.tsx   # Account-native Agent Provider & Model Picker modal
│           └── AgentCursorOverlay.tsx  # Live animated virtual agent cursor
├── scripts/check-slop.sh               # Automated guard against forbidden names & fake placeholders
└── docs/                               # Plan, research, handoff, and this guide
```

---

## 4. UI Stack & Antigravity Skill

- **Installed Antigravity Skill:** `C:\Users\HF\.gemini\antigravity\skills\zero-slop-ui-engine\SKILL.md`
- **Libraries:** `motion` (spring physics: `damping: 20, stiffness: 100, mass: 0.8`), `lenis` (inertial smooth scroll), `tailwindcss` v4 + `@tailwindcss/vite`, `clsx`, `tailwind-merge`, `lucide-react`, and Fontshare (`Satoshi` + `Cabinet Grotesk`).
- **Pages Included:**
  - **Studio (`/`):** Project launcher (Create & Edit modes, optional vs mandatory uploads), Live 60fps Preview, Timeline, Dual-UI Agent Stream (All / Thinking / Code / Notes), `[C]` Note input, Setup Checklist, and Export (MP4, WebM, MOV, GIF, PNG sequence).
  - **Landing (`/landing`):** Aurora hero, BlurIn headline, BorderBeam badge, BentoGrid architecture showcase, and plain-language privacy note.
  - **Info (`/info`):** Architecture overview, format specs, and privacy/licensing summary.
  - **How to Use (`/how-to-use`):** 5-step interactive quickstart guide.
  - **Styles (`/styles`):** Visual gallery of the curated 2D motion presets.

---

## 5. How to Run & Connect Your Agent

1. Start the local studio:
   ```bash
   cd D:\for-hyperframes
   npm start
   ```
2. Open `http://127.0.0.1:4321` in your browser.
3. Click **Connect Agent** in the top bar to pick your installed agent (Antigravity, Claude Code, Codex, OpenCode, Cursor, or Arena via tunnel) and select your preferred model.
4. Install the low-quota skill for your agent if needed:
   ```bash
   npx @framecraft/cli install-skill --agent antigravity
   ```
5. Create or open a project, watch your agent think and code live, press **`C`** anytime to drop a note, and click **Export** when ready to render locally.
