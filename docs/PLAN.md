# framecraft — build plan (Phase A, revised)

Date: 2026-12-04. This plan supersedes the earlier clipsmith-named plan after the user's A5 answers. The phase gate lives in `docs/STATE.md`; Phase B starts only when the user writes the literal word `APPROVED` in a session and that file says `phase: B_APPROVED`.

## 1. The product in plain words

framecraft is a local, open-source 2D video app. It has a browser UI and an MCP endpoint. The user's own coding agent connects to that endpoint and does the thinking: it plans the video, writes copy, chooses styles, supplies voiceover, and drives the UI while the user watches. framecraft itself has **no LLM, no API keys, no account system and no cloud calls**. It owns the project model, the timeline, the render pipeline and the browser. It runs with `npx @framecraft/cli start` on `127.0.0.1`.

The npm name `framecraft` is taken, so the published package is `@framecraft/cli`; the product name stays framecraft. GitHub `framecraft/framecraft` is free; `framecraft.com` is taken and listed for sale.

## 2. What the user changed (and what it replaces)

Sections 9, 12 and 15 of the master prompt described a key-based app with Gemini/Gemma/Groq chains, quotas and model routing. The user replaced that model and added engineering requirements for universal agent ergonomics:

1. **No keys anywhere in the app.** No key entry in Settings, no `CLIPSMITH_*`-style key overrides, no key file. Configuration holds only non-secret preferences and project state.
2. **The agent is the only intelligence.** If the user's agent has no video/planning capability, framecraft tells the user it needs an agent; it does not fall back to an in-app model.
3. **Voice comes from the agent.** An agent with TTS supplies audio and voices through a tool. An agent without TTS tells the user and suggests one. The user may configure TTS in their own agent; framecraft never sees a key. If nothing supplies voice, the video is silent with captions and a visible notice.
4. **Quota exhaustion is an error state, not a fallback.** When a quota error reaches framecraft (from the agent or from a tool call), a visible error appears with the reset information the agent provides. No silent provider switching, no degraded path.
5. **Effort is a hint to the agent**, not a model tier: Low/Medium/High/Max map to how many review passes and whether generation is per-scene. The app does not choose models.
6. **Names and formats:** framecraft, package `@framecraft/cli`; MP4 plus WebM, MOV, GIF and PNG sequence; 9:16, 16:9 and 1:1; clips up to about 90 seconds; export up to 1080p.
7. **Uploads:** optional in Create, required in Edit, required for product demos.
8. **Agents and OS:** support all agents that speak MCP, including Arena; all major operating systems. Arena runs in a remote cloud sandbox and cannot reach a loopback endpoint without a tunnel, so its setup note must say that plainly.
9. **Privacy:** a short plain-language note on the landing page and Legal page, not a legal contract. No accounts, no telemetry, no app-side uploads; the agent's own provider terms are the user's business.
10. **Low quota, low compute, universal model quality:** Compact MCP tool schemas, batch scene operations (`upsert_scenes`), piggybacked `pendingNotes` on every tool response (zero polling calls), zero-compute live HTML/CSS/SVG preview in the browser (headless Chrome + FFmpeg run only on Export), and curated 2D motion presets so any model produces high-craft output in minimal tokens.
11. **Dual-UI thinking & coding stream:** Agents emit `stream_activity` (or attach `thought`/`codeSnippet` to any mutation tool) so their reasoning and generated scene code appear live in the browser UI alongside their own chat/CLI output.
12. **Effortless agent connectivity:** Top-bar "Connect Agent" drawer with live connection status, one-click copyable MCP snippets for all major agents, and `npx @framecraft/cli install-skill`.

`docs/research/A5-answers.md` records the user's literal answers and these interpretations.

## 3. Architecture

```
User's coding agent ──MCP──> tools ──┐
Browser UI ─────────────────commands─┼──> command bus ─> handlers ─> SQLite ─> SSE ─> browser
CLI ─────────────────────────────────┘        │
                                              └──> src/engine ─> composition ─> local render ─> MP4/WebM/...
```

- **Next.js** serves the UI, API routes, MCP endpoint and `/landing` in one process.
- **Config store**: one local file with mode `0600` containing non-secret preferences, tour state and recent projects. No keys, no env-var key overrides.
- **SQLite** holds projects, scenes, overlays, versions, voice chunks, jobs and job events.
- **Command bus** is the only mutation path. Agent tools and manual UI actions both enqueue commands, record undo/redo and emit SSE.
- **SSE events** are `{actor, agentId, action, target, payload}`. The browser animates a labelled cursor to the `data-agent-id` element, then shows the applied state.
- **MCP** is Streamable HTTP plus a stdio shim. Bind `127.0.0.1` by default; `--host` is explicit. Validate Host and Origin. The CLI writes a per-install bearer token into each agent's config. No tool returns the token.
- **Engine boundary**: only `src/engine/` imports the render engine. It compiles a project to a composition directory, calls the local render API, maps progress to job events and normalizes errors. Nothing in the cloud.

Dev-time research and constraints: `docs/research/A3-render-engine.md`, `docs/research/A4-providers-agents.md` (model-ID research is retained as background only; the app does not use those IDs), `docs/research/UI-REFERENCE.md`, `docs/research/A1-hyperframes-skill.md`.

## 4. Data model

```
Project
  id, mode: create|edit, title, aspectRatio, fps, targetDuration, createdAt, updatedAt
  sourceClips[], references[], brand { colors, logo }
  styleId, customStyle?, playbookId, effortHint
  scenes[]: { id, order, startMs, endMs, kind, content, overlays[] }
  versions[]: { id, label: v1|v2…, compositionSnapshot, createdAt }
  voiceChunks[]: { id, text?, audioFile, durationMs, voiceLabel?, suppliedBy }
  jobs[] / jobEvents[]
```

Stable IDs let an agent command and a manual drag address the same scene or overlay. Versions store an immutable composition snapshot so a re-render reproduces the same frames. Voice chunks store the audio an agent supplied and a plain-text voice label, never a credential.

## 5. Tools (contracts frozen at M2)

Semantic: `create_video`, `choose_style`, `add_overlay`, `trim_clip`, `split_clip`, `move_scene`, `set_timing`, `set_aspect_ratio`, `set_export_format`, `add_reference`, `request_revision`, `export_video`.
Voice: `add_voiceover` (agent passes WAV bytes or a local file path), `list_voice_chunks`, `clear_voiceover`.
UI primitives: `ui_click`, `ui_drag`, `ui_scroll`, `ui_type`, `ui_hover`.
Observation: `get_ui_state`, `list_controls`, `get_screenshot`, `get_user_notes`.
Setup: `get_setup_checklist`, `run_check`, `get_setup_report`, `get_agent_capabilities`.
Lifecycle: `open_preview`, `wait_for_job`, `pause`, `resume`, `take_over`, `report_error`.

`report_error` is how an agent surfaces quota exhaustion or a provider failure; the UI shows it as a visible error with the agent's reset information. The SKILL.md tool reference is generated from these zod schemas; a drift test fails on mismatch.

## 6. Agent-driven voice and error handling

- An agent with TTS calls `add_voiceover` with audio. framecraft measures duration from PCM/WAV length, splits into scenes by silence detection (else by word count when text is supplied), keeps timing adjustable, and caches by a hash of the audio bytes.
- An agent without TTS tells the user and suggests one. framecraft shows a quiet notice and offers silent-with-captions. No fake audio, ever.
- No provider chains, no provider switching, no quota meter that predicts limits. If a quota error arrives, `report_error` surfaces it in the feed and an error popup with whatever reset time the agent supplies.
- Captions are a separate host in the composition; music is user-uploaded only.

## 7. Setup checklist (no key groups)

Item shape: `{id, group, label, status, blocking, autoFixable, fixCommand?, userAction?, helpUrl?, detail}`. Exposed as CLI `--json`, MCP tool and UI chip.

Groups: **RENDER** — Node version, Chrome, ffmpeg (system first, bundled fallback where feasible), disk space, data-dir write permission, free port, one tiny real test render. **AGENT** — MCP connected, SKILL.md installed, tool handshake succeeded. **VIEWER** — browser tab connected. **STORAGE** — project directory readable and writable.

"Blocking" means work cannot start until the item passes, e.g. no Chrome. "Warning" means work can continue with a limitation, e.g. no agent connected yet. Live generation tests are opt-in; model resolution does not exist in this app. Things the agent cannot do (install Chrome/ffmpeg, open a browser headlessly) go into a setup report with a user action and help link.

## 8. UI, uploads and formats

Follow the geometry and mood in `docs/research/UI-REFERENCE.md`: warm charcoal, one mint accent, rounded panels, icon rail plus columns, agent feed and note box always visible, Plan/Cut tabs, version canvas on dots, timeline with real blocks and waveform. Shape real screens with `frontend-design` and `impeccable`, then `unslop-ui`. No invented thumbnails, waveforms, captions or progress.

Uploads are accepted in both modes: optional in Create, mandatory in Edit, mandatory for product demos. A missing Edit upload is a blocking checklist item in the UI, not an empty canvas. Export offers MP4 (default), WebM, MOV, GIF and PNG sequence; aspect ratios 9:16, 16:9 and 1:1; up to 1080p.

## 9. Engine reshape

Pin `@hyperframes/{core,engine,producer}@0.10.11` at commit `f1d0353…`, Node ≥22.19, Puppeteer ~25.13, FFmpeg. Call `createRenderJob`/`executeRenderJob` in-process from `src/engine/`. Do not ship the upstream CLI, Studio UI, share/cloud/Lambda packages or 3D blocks. No PostHog, update checks, auto-update, skill beacon, hosted APIs or CDN in shipped compositions; set `PRODUCER_RESTRICT_PAGE_NETWORK=true`.

Vendor only files that must change: `engine/src/utils/renderProvenance.ts` (default metadata names the upstream product), `engine/src/config.ts` and `utils/alphaPlaneProbe.ts` (`[hyperframes]` log prefixes), `lint/src/rules/{adapters,gsap}.ts` (jsDelivr hints), `core/src/gsapCdn.ts` (local runtime). Keep Apache headers, add `Modified by framecraft contributors, <date>: <summary>`, and record every patch in `docs/UPSTREAM.md`. Ship Apache-2.0 plus all of `CREDITS.md` in `NOTICE/THIRD_PARTY_LICENSES`; flag the GSAP Standard License. App code is MIT. Full detail in `docs/research/A3-render-engine.md`.

## 10. Milestones

- **M1** — scaffold `@framecraft/cli`, zero-config boot, local config store, SQLite, command bus + SSE, CLI (`start|checklist|config|install-skill`), revised checklist, app shell.
- **M2** — upload with range serving, `src/engine` adapter and `third_party/` patches per Q17, agent tool suite including `add_voiceover` and `report_error`, style library, first vertical slice. Freeze zod contracts, then use parallel subagents for M3–M6.
- **M3** — MCP Streamable HTTP + stdio shim, tools, virtual cursor, Pause/Take over, generated SKILL.md + drift test, `install.md`/`skill.md`/`llms.txt`, `install-skill` for Claude Code, Codex, OpenCode, Antigravity, Arena setup note, setup report, tour.
- **M4** — Create mode complete with optional uploads.
- **M5** — landing site with a real artifact produced by the app, install command for `@framecraft/cli`, short privacy note, Legal page.
- **M6** — Edit mode with mandatory source upload.
- **M7** — export formats, Settings, NOTICE, empty/error states including quota errors, README, Playwright smoke test, security review, production audit.

After each milestone: build, typecheck, lint, tests, `scripts/check-slop.sh` and a real exercised path. Use `production-ready` and `verification-before-completion` before claiming completion.

Smoke tests: a scripted MCP client spawns the CLI, runs checklist/start/create_video/wait_for_job and asserts cursor events reached a viewer and a real video file exists; a second asserts `check-slop` passes over source, built output and npm pack list.

## 11. Risks

- **Agent dependency is real.** With no agent connected the app is a viewer, not a creator. The tour and empty states must say so without pretending.
- **Agent coverage varies.** MCP config differs per agent; Arena needs a tunnel to reach loopback. Support is best-effort with a documented caveat, not a claim of guaranteed remote preview.
- **Voice gaps.** Silence with captions is the only honest fallback; it must be visible.
- **Engine adjacency.** Telemetry and hosted paths live in packages we do not import; audit the installed tree in M2.
- **Licensing.** GSAP Standard License is not OSI; avoid vendoring it without review. Default render metadata must be patched before any export.
- **Scope.** Must-haves: Create, MCP, live cursor, checklist, SKILL.md. Landing second, Edit third. Cut features rather than fake them.

## 12. Harness substitutions and decisions

Skills at `.opencode/skills/<id>/SKILL.md`, project rules in `AGENTS.md`, parallel work through OpenCode's `subagent` tool. `CLAUDE.md` is not written yet; Claude Code is a distribution target via `install-skill --agent claude`. `next-best-practices` and a Gemini API skill were unavailable and not replaced. Two unslop skills were added as user-requested supplements. The full skill-creator eval loop was skipped for the six project skills. `unslop-writing` ships without the `presets/` and `references/commands/` files its SKILL.md links to; its top-level rules are applied by hand. Ambiguities are resolved with the simplest option that works and recorded here.
