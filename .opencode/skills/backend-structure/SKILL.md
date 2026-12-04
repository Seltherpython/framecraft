---
name: backend-structure
description: Use whenever adding or reorganizing framecraft server code — the config store, SQLite model, command bus, SSE fan-out, REST/Range endpoints, CLI commands, MCP transport, agent capability handshake, agent-supplied voice, or the single runtime engine adapter. Apply it before creating a new module so files land in the established place and the no-keys, single-config-file, command-bus-only-mutation rules are preserved. Invoke it for any server-side change, not just new folders.
---

# Backend Structure (framecraft)

The backend is a Next.js app that serves a browser UI and an MCP endpoint from one process. The organising idea is that there is exactly one way to change state: the command bus. Everything else is a reader, a transport, or a renderer. The user's agent is the only intelligence; this server holds no keys and calls no model.

## Layout

```
src/
  app/                 Next.js routes and the static landing site under /landing
  components/          UI only; no business rules, no direct DB writes
  lib/
    config/            local config store, 0600, zod-validated; non-secret preferences only
    db/                SQLite schema, migrations, typed queries
    commands/          command bus, handlers, undo/redo, project model mutations
    events/            SSE event types, fan-out, actor registry
    agent/             capability handshake, agent identity, error/quota surfacing
    voice/             agent-supplied audio, WAV duration, silence split, content-hash cache
    jobs/              jobId lifecycle, progress events, wait_for_job
    styles/            style library loader and prompt fragments handed to the agent
    auth/              Host/Origin validation, per-install bearer token
  mcp/                 tool registry (zod schemas), stdio shim, Streamable HTTP transport
  engine/              THE adapter to the render engine; nothing else imports upstream code
third_party/           only upstream files that must be patched; original headers kept
skill/                 SKILL.md shipped in the package and served at /skill.md
scripts/               check-slop.sh, smoke tests, install helpers
config/styles/         style definitions, one schema
config/playbooks/      video-type playbooks
```

There is deliberately no `models/`, `llm/` or key store. If a new concern does not fit, put the smallest version in `lib/` and say why in `docs/PLAN.md` before growing a new top-level directory.

## Invariants

- **No keys anywhere.** The config file holds preferences and tour state only. No key env vars, no key file, no key value in a tool result or log. If a feature seems to need a key, the agent owns it; framecraft does not.
- **One config file.** `framecraft config set` edits non-secret settings and is run by the user. There is no parallel env-var config system.
- **One mutation path.** CLI, MCP tools, and UI buttons all enqueue commands. Handlers apply them, emit SSE, and record undo/redo. Never write project state directly from a route, tool, or component.
- **The agent is the intelligence.** `lib/agent/` records what the connected agent can do and surfaces its errors. It never substitutes a local model or invents a capability.
- **One engine boundary.** Only `src/engine/` may import the render engine. Everything upstream-visible is translated here.
- **Typed contracts.** Define zod schemas once for tools, SSE events, project model, and command payloads. Generate the tool reference in SKILL.md from those schemas.

## Data model sketch

A project holds: id, mode (create|edit), aspect ratio, fps, duration target, source clips, references, brand settings, styles, scenes with timing and overlays, versions (v1, v2...), voice chunks with audio file, duration and a plain voice label supplied by the agent, and job events. Timeline edits address scenes and overlays by stable IDs so agent commands and manual drags refer to the same object.

## When adding a feature

1. Decide which layer owns it. If it changes project state, it is a command + handler + SSE event.
2. Add the zod contract first, then the handler, then the transport/tool, then the UI.
3. If it needs intelligence, expose a tool the agent calls; never add a model client.
4. If it needs rendering, go through `src/engine/`; do not import upstream modules elsewhere.
5. If it introduces a user-visible string, check it against the neutral-wording allowlist in `engine-adapter`.

Keep it this boring. The interesting behaviour belongs in commands and jobs, not in new plumbing.
