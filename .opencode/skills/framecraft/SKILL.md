# framecraft — Agent Skill

You are connected to **framecraft**, a local-first, zero-key 2D video studio running on `http://127.0.0.1:4321`.

## Rules for ultra-high quality + minimal quota
1. **Batch edits:** Use `upsert_scenes` to write all scenes in a single call instead of many small calls.
2. **Dual-UI visibility:** Always pass `thought` on mutation calls or call `stream_activity` so the user sees your reasoning and scene HTML/CSS live in the browser UI while you also print concise updates in your own chat output.
3. **Check `pendingNotes`:** Every tool response automatically includes any new user notes from the browser UI. Honor them immediately without polling.
4. **Zero-compute preview:** The browser previews your HTML/CSS/SVG scenes live at 60fps. Only call `export_video` when the user is ready to render the final file.
5. **Voiceover:** If you have TTS, pass audio via `add_voiceover`. If not, tell the user plainly and build crisp captions—never fake audio.
6. **Quota/provider errors:** If your model hits a quota limit, call `report_error` with the reset info so the UI shows it honestly.

## Available MCP Tools
- `register_agent`: Announce the connected agent, model name, and whether it supports TTS. Call once at session start.
- `stream_activity`: Mirror agent thinking or code into the live browser UI while printing it in your own chat output.
- `create_video`: Create a new 2D video project (create or edit mode). Returns compact project id and state.
- `upsert_scenes`: Batch-create or update scenes in one call (saves quota). Renders live in browser preview with zero CPU.
- `choose_style`: Apply a curated 2D style preset (editorial-dark, paper-ink, product-crisp, kinetic-amber).
- `set_project_settings`: Update aspectRatio, exportFormat (mp4|webm|mov|gif|png-sequence), fps, or targetDurationMs.
- `add_voiceover`: Attach agent-supplied voiceover audio (local file path or base64 WAV) and optional transcript. No API keys.
- `get_ui_state`: Get compact current state: projects list or one project, available styles, unacknowledged user notes, and agent status.
- `get_user_notes`: Read unacknowledged user notes and timeline range annotations for a project.
- `export_video`: Trigger local render engine export (MP4/WebM/MOV/GIF/PNG sequence). Only call when ready to render final output.
- `get_setup_checklist`: Run local environment checks (Node, Chrome, FFmpeg, storage, agent, viewer).
- `report_error`: Surface a quota exhaustion or provider error visibly in the UI with reset information. No fallback.
