# Frame Craft — Workflow Audit, Gap Analysis & Execution Plan

This document breaks down the exact 6-step user workflow, audits the current codebase against every step, tracks all planned changes one by one, and defines the verification checklist to run once implementation is complete.

---

## 1. Target 6-Step User Workflow

1. **Connect Agent**: User connects their AI coding agent (Claude Code, OpenAI Codex, OpenCode, Cursor, Antigravity, or Arena) to Frame Craft.
2. **Open New Project in Studio**: User creates/opens a new project in the Studio.
3. **Explain Desired Video (Zero Demo Artifacts)**: User describes the exact type of video they want (prompt/brief + aspect ratio). All demo toggles, starter-scene seeders, and demo placeholders are removed.
4. **Connect Local Folders (Optional)**: User optionally connects one or more local folders from their machine to the project (e.g., footage, logos, screenshots, brand assets, docs).
5. **Agent Browses Folders + Creates HyperFrames Motion Graphics**: The connected agent browses connected local folders (if any), reads the user's video brief/prompt, and authors HyperFrames motion graphics in the requested aspect ratio (`16:9`, `9:16`, or `1:1`).
6. **Render MP4 to Local Videos Folder (Accounted For)**: The MP4 renders deterministically via HyperFrames and saves directly to the user's dedicated local output folder (default `~/FrameCraft/Videos`, customizable per project), with every created video tracked and visible in the Studio.

---

## 2. Current App Audit vs. Exact Workflow

### ✅ Aligned (Following the Exact Workflow)
- [x] **Step 1 — Native Agent Connection (`AgentConnectModal.tsx`, `ProviderAuthService.ts`)**: Real T3 Code provider authentication (ChatGPT PKCE OAuth, CLI probing for Claude Code/Codex/OpenCode/Cursor/Antigravity) and one-click HyperFrames MCP wiring.
- [x] **Step 2 — Studio Projects Hub (`App.tsx`, `http.ts`, `db.ts`)**: Local SQLite persistence for projects (`POST /api/projects`, `GET /api/projects/:id`), aspect ratio selection (`16:9`, `9:16`, `1:1`), and Dark Roast NLE editor workspace.
- [x] **Step 5 (Partial) — HyperFrames Scene Authoring & Live Preview (`mcp.ts`, `engine/index.ts`, `StudioWorkspace.tsx`)**: MCP `upsert_scenes` writes deterministic HyperFrames HTML/CSS/SVG scenes and streams live to the 60fps cinema stage and `V1 / T1 / A1` timeline.

### ✅ Gaps Resolved (All Misalignments Fixed)
- [x] **Step 3 — Demo Features Removed & Video Prompt Added**:
  - Removed `isProductDemo` from `ProjectSchema` (`src/shared/contracts.ts`), `http.ts`, `mcp.ts`, `App.tsx`, and tests.
  - Deleted `POST /api/projects/:id/seed-demo` (`404 Not Found` verified).
  - Removed `"Load 3-Scene HyperFrames Starter"` (`handleSeedStarter` / `seeding`) from `StudioWorkspace.tsx`.
  - Added prominent **"What type of video do you want?"** prompt textarea to the New Project form and editable Video Brief inside Studio.
- [x] **Step 4 — Optional Local Folder Connection Added**:
  - Added `connectedFolders: string[]` and `outputDir?: string` to `ProjectSchema`.
  - Created `src/server/localFolders.ts` and `GET /api/fs/browse`, `POST/DELETE /api/projects/:id/folders`, `GET /api/projects/:id/local-asset` with strict `realpathSync` path confinement.
  - Built `FolderPickerModal.tsx` with quick shortcuts and manual path entry, integrated into both the New Project composer and Studio workspace.
- [x] **Step 5 — Agent Local Folder Browsing & Rich Prompt Context Wired**:
  - Added MCP tools: `list_connected_folders`, `browse_connected_folder`, and `read_local_file` (returning text content or `assetUrl` for media).
  - Updated `get_ui_state`, `SKILL.md`, and `agentRuntime.ts` to inject `project.prompt`, `aspectRatio` + pixel dimensions (`1920×1080`, `1080×1920`, `1080×1080`), connected folder summaries, and `outputDir`.
  - Added direct **"Generate Video with Agent"** button on empty Studio stage.
- [x] **Step 6 — Real HyperFrames MP4 Render & Local Videos Folder Accounting Fixed**:
  - Fixed `src/engine/index.ts` to call `@hyperframes/producer`'s real `createRenderJob({ fps, quality: 'standard', format })` + `executeRenderJob(job, compDir, outputPath, progressSink)`, stage connected local folder assets, use true scene duration, and output cleanly named MP4s directly into `outputDir` (default `~/FrameCraft/Videos`).
  - Added `GET /api/projects/:id/videos` and `GET /api/videos/:jobId/file` plus full **Render & Created Videos** UI with local path, file size, disk verification, and open/download links.
- [x] **UI Simplicity & User-Friendliness**:
  - Replaced confusing Create/Edit & Product Demo toggles with a clean, guided New Project card (**Project Name → Aspect Ratio → Describe Your Video → Optional Local Folders → Save Rendered MP4s To**) and unified **Folders & Videos** Studio drawer.

---

## 3. Step-by-Step Implementation Plan (Completed One by One)

- [x] **P1 — Clean Schema & Config (`src/shared/contracts.ts`, `src/server/config.ts`)**
  - Removed `isProductDemo` from `ProjectSchema`.
  - Added `connectedFolders: z.array(z.string()).default([])`, `outputDir: z.string().optional()`, `CreatedVideoSchema`, and `getDefaultVideosDir()` (`~/FrameCraft/Videos`).
- [x] **P2 — Local Folder & Asset Service (`src/server/localFolders.ts`)**
  - Implemented local directory browser, `realpathSync`-confined connected folder browsing/reading, MIME detection, and folder summary inventory.
- [x] **P3 — Fix HyperFrames MP4 Render Engine (`src/engine/index.ts`)**
  - Fixed `renderProjectLocal()` to stage local connected-folder assets, call real `createRenderJob` + `executeRenderJob`, honor true scene duration, and write cleanly named MP4s directly into `outputDir`.
- [x] **P4 — Upgrade HTTP API & Remove All Demo Endpoints (`src/server/http.ts`)**
  - Removed `POST /api/projects/:id/seed-demo` and `isProductDemo`.
  - Added `PATCH /api/projects/:id`, `DELETE /api/projects/:id`, `GET /api/fs/browse`, `GET/POST/DELETE /api/projects/:id/folders`, `GET /api/projects/:id/local-asset`, `GET /api/projects/:id/videos`, `GET /api/videos/:jobId/file`, and `outputDir`-targeted exports.
- [x] **P5 — Upgrade MCP Tools, SKILL.md & Agent Runtime (`src/server/mcp.ts`, `src/server/agentRuntime.ts`)**
  - Removed `isProductDemo`; added `list_connected_folders`, `browse_connected_folder`, `read_local_file`; enriched `get_ui_state`, `export_video`, `SKILL.md`, and `agentRuntime.ts`.
- [x] **P6 — Clean & Simplify Studio Hub + New Project Flow (`src/web/App.tsx`, `src/web/components/FolderPickerModal.tsx`)**
  - Built `FolderPickerModal.tsx`, redesigned `/studio` New Project card with zero demo controls, and upgraded Export modal into **Render & Created Videos**.
- [x] **P7 — Clean & Simplify Studio Workspace (`src/web/components/StudioWorkspace.tsx`)**
  - Removed starter/demo seeding completely; added brief-driven empty stage + **"Generate Video with Agent"** CTA + **Folders, Brief & Videos** drawer.
- [x] **P8 — Clean Any Demo Leftovers in Existing Tests & Docs (`src/server/*.test.ts`, `src/web/components/MarketingPages.tsx`)**
  - Updated `sceneReorder.test.ts` and `MarketingPages.tsx`, and added `src/server/localWorkflow.test.ts` testing local folder security, MCP tools, and asset staging.
- [x] **P9 — Rebuild, Run Full Test Suite & Real End-to-End Verification**
  - Completed typecheck, production build, zero-demo grep, 11/11 tests, real `ffprobe`-verified MP4 render to local folder, and multi-viewport Playwright audit.

---

## 4. Verification & Test Checklist (All Passed)

- [x] **T1 — Typecheck & Production Build**: `tsc -p tsconfig.server.json --noEmit`, `tsc -p tsconfig.web.json --noEmit`, and `npm run build` passed with `0` errors.
- [x] **T2 — Zero Demo Artifacts**: `grep -rnE "isProductDemo|seed-demo|Product Demo|Load 3-Scene|Load 3 Starter" src` returned 0 matches; live `POST /api/projects/:id/seed-demo` returned `404`.
- [x] **T3 — Local Folder Connection & Security Test**: `list_connected_folders`, `browse_connected_folder`, `read_local_file` read real local assets; `/etc/passwd` and `../` traversal blocked with `HTTP 403` and explicit error throws.
- [x] **T4 — Aspect Ratio & Agent Context Test**: Verified `16:9` (`1920×1080`), `9:16` (`1080×1920`), and `1:1` (`1080×1080`) projects propagate prompt, dimensions, connected folders, and `outputDir` to MCP `get_ui_state` and `agentRuntime`.
- [x] **T5 — Real HyperFrames MP4 Render to Local Output Folder**: Rendered real H.264 MP4 (`workflow-e2e-cut_16x9_*.mp4`, `1920×1080`, `30fps`, `h264`, verified via `ffprobe`) straight into chosen local folder in 7.6s, accounted in `GET /api/projects/:id/videos` (`existsOnDisk: true`) and served via `GET /api/videos/:jobId/file` (`200 video/mp4`).
- [x] **T6 — Unit Test Suite**: All `11/11` Node server, T3 Auth, MCP, and Local Workflow tests passed (`0` failures).
- [x] **T7 — Playwright UI & Responsive Audit**: Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) verified across `/`, `/info`, `/how-to-use`, `/styles`, and `/studio` with `0px` horizontal overflow, `0` console/page errors, working `FolderPickerModal`, clean `9:16` framing, and zero demo UI elements.
- [x] **T8 — Clean Local SQLite & Live Server**: Restarted `Framecraft Studio` on `0.0.0.0:4321`, cleaned test projects, and committed all changes cleanly to `main`.
- [x] **T9 — T3 Code Agent Connectivity Settings & Multi-Hop Diagnostics**: Extracted directly from `pingdotgg/t3code` (`ProviderSettingsForm`, `CustomModelEditor`, `ConnectionDiagnosisDetails`, `packages/provider-*/src/settings.ts`) and wired end-to-end across `ProviderSettingsStore` (`~/.framecraft/t3-connectivity-settings.json`), `providerProbes.ts`, `ProviderAuthService.ts`, `agentRuntime.ts`, HTTP routes (`/api/agents/settings`, `/api/agents/:id/settings`, `/reset`, `/diagnose`, `/rewire-mcp`), and `AgentConnectModal.tsx` (`Connect & Auth` | `Connectivity Settings` | `Diagnostics & MCP`). Verified with `12/12` unit tests and Desktop + Mobile Playwright checks (`0px` overflow, `0` errors).
