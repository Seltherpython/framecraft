# framecraft — Phase A handoff

This file is a detailed handoff for another agent continuing work in `D:\for-hyperframes`. It summarizes the session, the decisions made, what changed on disk, what was verified, and what remains blocked.

## 1. Phase gate and safety

- **Current phase:** `A_WAITING_APPROVAL` (`docs/STATE.md`).
- **Phase B is blocked.** Do not scaffold, write app code, or generate any video until the user writes the literal word `APPROVED` in the current session **and** `docs/STATE.md` is updated to `phase: B_APPROVED`.
- On any new session, read `docs/STATE.md` and `AGENTS.md` first.
- No app artifacts exist. The only `.tsx/.jsx/.mp4/.webm/package.json` files in the workspace are test fixtures inside `.opencode/skills/remotion-to-hyperframes/assets/...` and `.opencode/skills/remotion-to-hyperframes/scripts/tests/fixtures/...` (installed dev skill content, not app scaffolding).

## 2. What the user asked for

The user asked to open `D:\for-hyperframes\MASTER_PROMPT-clipsmith.md`, read it thoroughly, use the skills referenced in the prompt and the unslop skills, and complete as many Phase A steps as possible. Two reference screenshots were attached in the conversation; this model cannot read image input, so the UI was planned from the prompt's textual description plus the user-provided reference intent. No screenshot files were saved into the workspace.

After Phase A work was completed and the A5 question batch was presented, the user answered all 20 questions and made a major architecture pivot. They then asked for this detailed handoff file.

## 3. Major architecture pivot (supersedes prompt sections 9, 12, 15)

The original master prompt described a key-based app with Gemini/Gemma/Groq chains, model routing, quota meters, and provider fallbacks. The user replaced that design:

| Area | Original prompt | Revised decision |
|---|---|---|
| Intelligence | In-app model pipeline with Builder/Text/Voice roles | **No in-app LLM.** The user's connected coding agent supplies all planning, copy, style judgment, and UI driving. |
| API keys | Gemini A/B/C + optional Groq in local config | **No keys anywhere in the app.** No key settings, no key env vars, no key file, no key in tool results/logs. |
| Voice/TTS | Gemini TTS chain + Groq Orpheus fallback + silent-with-captions | **Agent supplies voice.** Agent with TTS calls `add_voiceover` with audio and a plain voice label. Agent without TTS tells the user and suggests one. User may configure TTS in their own agent; framecraft never reads it. If nothing supplies voice: silent with captions + visible notice. No fake audio. |
| Quota exhaustion | Cooldowns, fallback keys/models/providers, quota meter | **Visible error state.** Agent reports quota/provider error via `report_error`; UI shows error and reset information supplied by the agent. No provider switching, no silent fallback, no degraded path. |
| Effort | Maps to FLASH/PRO model chains and review loops | **Hint to agent.** Low/Medium/High/Max signal review depth and per-scene generation; framecraft does not choose models. |
| Name | clipsmith | **framecraft** (display name). npm unscoped `framecraft` is taken (v0.0.5); publish as **`@framecraft/cli`**. GitHub `framecraft/framecraft` is free. `framecraft.com` is listed for sale ($6,666 one-time). |
| Formats | MP4/1080p implied | MP4 default + **WebM, MOV, GIF, PNG sequence**; 9:16, 16:9, 1:1; ~90s clips; up to 1080p. |
| Uploads | Edit uploads clip; Create optional | **Uploads allowed in both.** Optional in Create, **compulsory in Edit**, compulsory for product demos. |
| Agents/OS | Claude Code, Codex, OpenCode, Antigravity demo; Windows primary | **All MCP-capable agents including Arena**; all major OSes (Windows/macOS/Linux). Arena caveat: cloud sandbox cannot reach loopback MCP without a tunnel. |
| Privacy | Privacy notice before uploads naming Google/Groq | **Short plain-language privacy note** on landing/Legal page. No accounts, no telemetry, no keys, no cloud uploads; user media stays local; agent/provider terms belong to user's agent setup. Not a legal contract. |
| Checklist Q15 | Blocking vs warning, live tests | Explained to user: blocking = must pass before work starts (Node/Chrome/ffmpeg/disk/writable dir/free port/tiny real render). Warning = can continue with limitation (no agent connected yet). Live generation tests opt-in. |

The revised plan is in `docs/PLAN.md`. The user's literal answers and interpretations are in `docs/research/A5-answers.md`.

## 4. Environment / harness notes

- Workspace: `D:\for-hyperframes` (not a git repo).
- Platform: Windows (`win32`), Node v24.13.0, npm 11.17.0, git 2.52.0.windows.1, Python 3.12.10.
- Shell scripts run via Git Bash: `C:\Program Files\Git\bin\bash.exe`.
- OpenCode harness substitutions recorded in AGENTS/PLAN: project skills at `.opencode/skills/<id>/SKILL.md`, project rules in `AGENTS.md`, parallel work through `subagent` tool. No Claude-specific step silently skipped.
- `CLAUDE.md` was not created; Claude Code remains a distribution target through `install-skill --agent claude`.

## 5. Files created / modified

### Created

| Path | Purpose |
|---|---|
| `AGENTS.md` | Dev-time rulebook for framecraft: phase gate, no-keys/agent-only/local rules, engine boundary, neutral wording, skill usage, harness substitutions. |
| `docs/PLAN.md` | Revised Phase A plan: architecture, data model, command bus/tools, agent-driven voice/error handling, no-key checklist, UI/uploads/formats, engine reshape, milestones M1–M7, risks, decisions. |
| `docs/STATE.md` | Phase gate file; currently `phase: A_WAITING_APPROVAL`. |
| `docs/SKILL-INVENTORY.md` | A1 skill inventory: installed skills, pinned commits, source paths, one-line intent, blocked/skipped items, custom skills, render-engine skill install record. |
| `docs/research/A1-hyperframes-skill.md` | Render-engine skill install record written by research subagent; verifies 9 published skills copied verbatim with matching file counts. |
| `docs/research/A3-render-engine.md` | Detailed render-engine research (43 KB) from pinned `heygen-com/hyperframes` commit `f1d035389c0073a30467fc56a2d94a91407c19ed`: Apache-2.0/NOTICE obligations, architecture, reshape/vendor candidates, telemetry/outbound map, composition mapping, user-visible strings to neutralize, name check. |
| `docs/research/A4-providers-agents.md` | Provider/agent research. Model-ID verification is background-only after the pivot; MCP config/skill-path/transport findings remain useful for M3. Arena identified as remote cloud sandbox, cannot reach localhost without tunnel. |
| `docs/research/A5-answers.md` | User's literal A5 answers and applied interpretations, including npm package decision `@framecraft/cli`. |
| `docs/research/A5-questions.md` | Original A5 question batch (kept for record; Q1 name details updated during reconciliation). |
| `docs/research/UI-REFERENCE.md` | UI notes derived from prompt's reference description: layout, mood, home/project screens, decisions to carry into build. |
| `docs/verification/phase-a.md` | Verification evidence: skill installs, no Phase B artifacts, check-slop clean + negative control, docs present, A3 report from pinned clone. |
| `docs/HANDOFF.md` | This handoff file. |
| `scripts/check-slop.sh` | Slop/forbidden-name guard. Scopes fake-data/placeholder checks to shipped dirs; enforces forbidden upstream product name in user-facing surfaces; checks built output and npm pack list; detects fake-progress timer patterns. BOM was stripped after a verification warning. |
| `.opencode/skills/production-ready/SKILL.md` | Custom skill: milestone definition of done, no-mocks/no-keys/no-fake-audio rules, audit procedure. Updated for no-keys/agent-error model. |
| `.opencode/skills/backend-structure/SKILL.md` | Custom skill: layout, invariants, no `models/llm/key store`, agent capability/voice ownership, command-bus-only mutation. |
| `.opencode/skills/agent-ui-control/SKILL.md` | Custom skill: command bus, SSE event shape, tool tiers, Pause/Take over, viewerConnected, security. |
| `.opencode/skills/style-library/SKILL.md` | Custom skill: 2D-only style schema, starter styles, custom style generation by connected agent (not in-app model), prompt injection. |
| `.opencode/skills/agent-docs/SKILL.md` | Custom skill: generated tool reference/drift test, agent-readable surfaces, setup report, tour, privacy note; no key-entry flow. |
| `.opencode/skills/engine-adapter/SKILL.md` | Custom skill: single engine boundary, Apache-2.0 attribution/mod headers/UPSTREAM.md, neutral wording allowlist, telemetry/outbound review. |

### Modified by install/copy

- `.opencode/skills/*` — 27 skill directories total. Includes 12 requested/supplement skills, 9 render-engine skills, and 6 custom framecraft skills.
- `docs/PLAN.md`, `AGENTS.md`, `docs/STATE.md`, `docs/SKILL-INVENTORY.md`, `docs/research/A5-questions.md`, `docs/verification/phase-a.md`, custom skills, and `scripts/check-slop.sh` were revised after the user's A5 answers/pivot.

### Intentionally not modified

- `MASTER_PROMPT-clipsmith.md` — left untouched as the original prompt artifact.

## 6. Skill inventory (A1/A2)

### Installed from prompt's fixed list

| Skill | Source | Pinned commit | Notes |
|---|---|---|---|
| `frontend-design` | `anthropics/skills` | `6e83444ffacecd38b93d1be8381967de84a427f6` | Verbatim copy. |
| `mcp-builder` | `anthropics/skills` | `6e83444ffacecd38b93d1be8381967de84a427f6` | Verbatim copy. |
| `webapp-testing` | `anthropics/skills` | `6e83444ffacecd38b93d1be8381967de84a427f6` | Verbatim copy. |
| `skill-creator` | `anthropics/skills` | `6e83444ffacecd38b93d1be8381967de84a427f6` | Verbatim copy. |
| `react-best-practices` | `vercel-labs/agent-skills` | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | Directory id follows prompt; frontmatter name is `vercel-react-best-practices`. |
| `web-design-guidelines` | `vercel-labs/agent-skills` | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | Verbatim copy. |
| `impeccable` | `pbakaus/impeccable` | `837f3a633eb52df8d0443b8b2cc67e06e8792a4d` | Verbatim copy. |
| `verification-before-completion` | `obra/superpowers` | `22f0b463e7a5e579904dd6211a520321035526f7` | Verbatim copy. |
| `test-driven-development` | `obra/superpowers` | `22f0b463e7a5e579904dd6211a520321035526f7` | Verbatim copy. |
| `systematic-debugging` | `obra/superpowers` | `22f0b463e7a5e579904dd6211a520321035526f7` | Verbatim copy. |

### User-requested supplements

| Skill | Source | Pinned commit | Caveat |
|---|---|---|---|
| `unslop-ui` | `heydamir/unslop` | `620163eedb3529d9cd23a3994ed8d287d06f760d` | Verbatim. Useful for UI pass. |
| `unslop-writing` | `theclaymethod/unslop` | `0f4a07f5ca8bb400b4d4450b00d67c6e4a30b85a` | Verbatim. **Caveat:** its SKILL.md references `presets/` and `references/commands/*` that are not present in the pinned repo. Apply its top-level rules by hand; do not assume detailed command contracts exist. |

### Render-engine skills (Role 1, dev-only)

Installed verbatim from `heygen-com/hyperframes` commit `f1d035389c0073a30467fc56a2d94a91407c19ed`. File counts match source exactly. No video was generated.

| Skill | Files | Role |
|---|---:|---|
| `hyperframes` | 87 | Core render contract/read-first. Contains upstream usage-beacon/plan-usage instructions — **never reproduce in framecraft's own surfaces**. |
| `hyperframes-cli` | 14 | CLI reference. |
| `hyperframes-registry` | 13 | Registry/blocks reference. |
| `media-use` | 139 | Media pipeline reference. |
| `reverse-any-video` | 5 | Edit/reconstruction reference. |
| `style-sampling` | 2 | Style sampling reference. |
| `figma` | 4 | On-demand. |
| `slideshow` | 2 | On-demand. |
| `remotion-to-hyperframes` | 77 | On-demand. |

### Custom framecraft skills (A2, updated after pivot)

`production-ready`, `backend-structure`, `agent-ui-control`, `style-library`, `agent-docs`, `engine-adapter`. Authored with skill-creator guidance; full eval/benchmark loop intentionally skipped (hackathon scope). Updated to remove key/model/provider assumptions and encode agent-only/no-keys/local rules.

### Blocked / skipped

- `next-best-practices` (`vercel-labs/next-skills`, `c522619e45aa3492fd2bfc916b308b275eff7798`) — skill no longer present; README says knowledge moved into Next.js docs. Not substituted.
- Google Gemini API skill — none found in listed repos; `anthropics/skills` has `claude-api` only. Not substituted.

## 7. Key research findings

### A3 — render engine (`docs/research/A3-render-engine.md`)

- Upstream: `heygen-com/hyperframes`, pinned `f1d035389c0073a30467fc56a2d94a91407c19ed` (Apache-2.0, `Copyright 2026 HeyGen, Inc.`). No root NOTICE file; `CREDITS.md` is the practical attribution source and must be preserved in framecraft's `NOTICE/THIRD_PARTY_LICENSES`.
- MIT-compatible with care: keep Apache license/text/headers, add modification headers, preserve third-party notices, no upstream branding. GSAP Standard License in `CREDITS.md` is **not OSI** — flag for legal review before vendoring GSAP.
- Architecture: HTML compositions (`index.html` + `compositions/*.html` in `<template>` + `assets/`), `data-composition-id/start/duration/width/height`, `class="clip"`, `data-track-index` lane-only, paused timelines in `window.__timelines`, deterministic frame-by-frame render via headless Chrome/Puppeteer + FFmpeg. Node >=22.19.
- Reuse as pinned deps: `@hyperframes/{core,engine,producer}@0.10.11`. Call `createRenderJob`/`executeRenderJob` in-process; do not expose upstream CLI/Studio/share/cloud/Lambda/3D as user-facing surfaces.
- Vendor/patch candidates: `engine/src/utils/renderProvenance.ts` (metadata tags name upstream), `engine/src/config.ts` and `utils/alphaPlaneProbe.ts` (`[hyperframes]` log prefixes), `lint/src/rules/{adapters,gsap}.ts` (jsDelivr hints), `core/src/gsapCdn.ts` (local runtime). Exact list to be re-verified in M2 against installed packages.
- Telemetry/outbound: PostHog in CLI/Studio telemetry (`us.i.posthog.com`, write key in source), skill usage beacon (`npx hyperframes events --skill=hyperframes`) and plan usage (`npx hyperframes usage --json`), update/auto-update checks, hosted auth/cloud/share endpoints, CDN/font fetches. **framecraft policy:** no PostHog, no update/auto-update, no skill beacon, no hosted APIs, no CDN in shipped compositions; set `PRODUCER_RESTRICT_PAGE_NETWORK=true`.
- Name check: npm `framecraft` taken (v0.0.5); GitHub `framecraft/framecraft` free; `framecraft.com` listed for sale. Chosen package name: `@framecraft/cli`.

### A4 — providers/agents (`docs/research/A4-providers-agents.md`)

- **Background only after pivot:** model-ID verification found several preferred Gemini/Gemma/TTS/Groq IDs unavailable or renamed. This no longer drives app behavior because framecraft has no in-app model/provider chain.
- **Still relevant for M3:** MCP config formats, skill install paths, and transport support for Claude Code, Codex, OpenCode, Antigravity. Install-skill should cover these plus Arena as user requested.
- **Arena:** real product (Arena.ai Agent Mode) in remote cloud sandbox; can preview code it hosts, but cannot reach a user's localhost MCP endpoint without a tunnel. Keep as supported MCP target with explicit caveat; do not claim remote localhost preview works.

### UI reference (`docs/research/UI-REFERENCE.md`)

- Copy layout/mood, not branding. Warm charcoal, one mint accent, rounded panels, icon rail + 3-column shell, agent feed and note box always visible, Plan/Cut tabs, version canvas on dotted background, timeline with real blocks/thumbnails/waveform, setup checklist chip, export top-right.
- No invented thumbnails/waveforms/captions/progress. Empty states explicit and quiet.

## 8. Verification evidence

Fresh checks run before writing this handoff:

- `docs/STATE.md` = `phase: A_WAITING_APPROVAL`.
- `bash scripts/check-slop.sh` => `check-slop: clean (source scope, fake-progress, forbidden name, built output, pack list).` exit `0`.
- Negative control previously recorded in `docs/verification/phase-a.md`: planted `hyperframes` + `lorem ipsum` in an isolated temp `src/app/demo.ts` caused check-slop to fail with 2 violations, exit 1.
- No app scaffolding artifacts: only 25 `.tsx`/`package.json` files exist, all inside `.opencode/skills/remotion-to-hyperframes/...` test corpus/fixtures.
- Render-engine skill file counts match pinned source exactly (`A1-hyperframes-skill.md`).

Small fix made during handoff: stripped a UTF-8 BOM from `scripts/check-slop.sh` that caused a bash shebang warning; script still passed clean after fix.

## 9. Known issues / risks / follow-ups

1. **Phase B blocked** until literal `APPROVED` and `STATE.md` updated.
2. **Arena localhost caveat** must be explicit in install docs/UI: remote cloud sandbox cannot reach `127.0.0.1` without a tunnel.
3. **`unslop-writing` skill is incomplete** in the pinned repo (missing `presets/` and `references/commands/*` referenced by its SKILL.md). Use top-level rules manually; do not rely on missing command contracts.
4. **A3 vendor list is provisional.** M2 must re-verify exact files/strings against installed packages at the pinned commit before copying into `third_party/`.
5. **GSAP Standard License** is not OSI; legal review before vendoring GSAP code. Prefer normal npm dependency with local runtime and no CDN.
6. **Upstream provenance metadata** currently names upstream product by default (`renderProvenance.ts`); patch before any export.
7. **Telemetry adjacency:** do not import `@hyperframes/cli`, `@hyperframes/studio`, `@hyperframes/studio-server` as app surfaces; audit installed dependency tree in M2.
8. **Remote asset fetches / fonts:** disable by default for local-only projects; set `PRODUCER_RESTRICT_PAGE_NETWORK=true`.
9. **UI reference images** have now been visually inspected and `docs/research/UI-REFERENCE.md` updated to omit cloud/account/team chrome (Team space, Free plan, user avatar, Share, Talk to the team) and map `Budget` -> `Effort`.
10. **`docs/research/A5-questions.md`** is historical; the authoritative decisions are in `docs/research/A5-answers.md` and `docs/PLAN.md`.
11. **`MASTER_PROMPT-clipsmith.md`** still contains old name and key-based design; it is intentionally preserved as source artifact. Do not treat it as the current plan.

## 10. Suggested next steps for the receiving agent

1. Read `docs/STATE.md`, `AGENTS.md`, `docs/PLAN.md`, and `docs/research/A5-answers.md`.
2. If the user has not said `APPROVED`, do **not** start Phase B. Only refine plan/docs or answer questions.
3. When `APPROVED` is given in the current session, update `docs/STATE.md` to `phase: B_APPROVED` before M1.
4. Start M1 with the no-keys/agent-only architecture: `@framecraft/cli`, zero-config boot, local non-secret config, SQLite, command bus + SSE, CLI (`start|checklist|config|install-skill`), checklist (RENDER/AGENT/VIEWER/STORAGE), app shell.
5. In M2, freeze contracts before parallelizing M3–M6. Include `add_voiceover`, `report_error`, `get_agent_capabilities` in the tool suite; no model routing code.
6. Keep `scripts/check-slop.sh` green after every milestone and before any completion claim. Use `verification-before-completion` and `production-ready`.
