# AGENTS.md — framecraft (OpenCode)

Read this before doing anything in this repository. It is the dev-time rulebook. `docs/STATE.md` is the phase gate, and `docs/PLAN.md` is the current plan.

## Phase gate

- **Phase A** is research, setup and planning only. No app scaffolding, no app code, no video generation.
- **Phase B** starts only in a session where the user has written the literal word `APPROVED` and `docs/STATE.md` says `phase: B_APPROVED`.
- On any new session read `docs/STATE.md` first. Never advance on inference or paraphrase.

## What we are building

framecraft is a local-first, open-source, agent-first 2D video app. `npx @framecraft/cli start` serves a browser UI and an MCP endpoint on `127.0.0.1`. The user's own coding agent supplies all planning, copy, style judgement and voiceover; framecraft owns the project model, timeline, command bus, render pipeline and browser view. There is no in-app LLM, no hosted mode and no account system. Distribution is a local CLI and a static landing site at `/landing`.

## Non-negotiable rules

1. **No keys in the app.** No key entry in Settings, no key env vars, no key file, no key value in any tool result or log. The user's agent may use keys in the agent's own environment; framecraft never reads them.
2. **The agent is the intelligence.** If no agent is connected, framecraft is a viewer with an honest empty state. It never invents a plan, script or voice.
3. **Voice comes from the agent.** An agent with TTS supplies audio and voices through `add_voiceover`. An agent without TTS tells the user and suggests one. If nothing supplies voice: silent video with captions and a visible notice. No fake audio.
4. **Quota exhaustion is an error state.** Surface the agent's error and reset information visibly. No provider switching, no silent fallback, no degraded path.
5. **No mocks, fake data, fake progress or placeholder media.** Progress tracks real job events. Empty states are explicit and quiet.
6. **One mutation path.** The command bus is the only way project state changes. Agent tools and manual UI actions enqueue commands, emit SSE and are undoable.
7. **One engine boundary.** Only `src/engine/` imports the render engine. Keep Apache headers, modification headers and `docs/UPSTREAM.md` current. Pin upstream; never track `main`.
8. **Neutral user-facing wording.** Say "the render engine" and "composition". Never put the upstream product name in UI, MCP tools, CLI output, errors, landing site, README, package metadata or exported metadata. `scripts/check-slop.sh` enforces this.
9. **2D only.** No 3D styles, no image generation, no music generation. Music is user-uploaded only. Cap clips at about 90 seconds.
10. **All agents, all OS.** Support MCP-capable agents including Arena, with a documented caveat that Arena's cloud sandbox needs a tunnel to reach loopback. Support Windows, macOS and Linux.
11. **Keep scope tight.** Simplest option that works; note the decision in `docs/PLAN.md`.

## Layout and skills

See `backend-structure` for the layout. Project skills live in `.opencode/skills/`. Use the matching skill before work in its area: `production-ready`, `backend-structure`, `agent-ui-control`, `style-library`, `agent-docs`, `engine-adapter`, `frontend-design`, `impeccable`, `unslop-ui`, `unslop-writing`, `mcp-builder`, `webapp-testing`, `web-design-guidelines`, `react-best-practices`, `verification-before-completion`, `test-driven-development`, `systematic-debugging`. Dev-only render-engine skills are also installed; never generate with them before Phase B approval and never copy their wording into framecraft's own docs.

## Working style

- Research before implementing; primary sources and URLs in `docs/research/`.
- Write the zod contract (tool, SSE event, command payload) before the implementation.
- Freeze contracts at M2, then parallelize independent milestones with subagents.
- Every milestone ends with evidence: build, typecheck, lint, tests, `scripts/check-slop.sh`, one real exercised path. Use `production-ready` and `verification-before-completion`.
- Debug with `systematic-debugging`: root cause before fix.
- Shape UI with `frontend-design` and `impeccable`, then `unslop-ui`. Write user-facing prose with `unslop-writing` and `agent-docs`.

## Harness substitutions

Skills at `.opencode/skills/<id>/SKILL.md`, project rules here, parallel work via the `subagent` tool. No Claude-specific step is silently skipped.
