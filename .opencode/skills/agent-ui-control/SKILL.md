---
name: agent-ui-control
description: Use when implementing or debugging the live agent view — the command bus, SSE actor events, virtual cursor, semantic tools and UI primitives, observation and setup tools, long-running jobs, Pause/Take over, the actor legend, or viewerConnected handling. Invoke it for any change to tools, MCP transport, cursor animation, or manual control, because every mutation must still flow through the command bus and remain undoable.
---

# Agent UI Control (framecraft)

The browser is a shared workspace. An external coding agent acts through MCP tools; the user acts through the same UI. Both produce the same kind of event, so the user can always see what happened and take over.

## The one path

Every mutation — agent or human — enqueues a command on the bus. The handler applies it, records an undo entry, and emits an SSE event. The browser animates the action first, then shows the resulting state. Never mutate project state from a tool handler or a React handler directly.

```
tool / UI action -> command -> handler -> project state + undo entry -> SSE event -> cursor + render
```

## SSE event shape

```ts
{ actor, agentId, action: 'move'|'click'|'drag'|'scroll'|'hover'|'type'|'switchTab',
  target, payload }
```

`target` is the element's `data-agent-id`. Each actor gets a stable colour and a label; the legend is always visible. The browser animates the matching effect — ripple for click, trail for drag, smooth scroll for scroll, character reveal for type — then applies the state change.

## Tool tiers

- **Semantic tools:** `create_video`, `choose_style`, `add_overlay`, `trim_clip`, and the other domain operations. Prefer these; they express intent and produce meaningful undo entries.
- **UI primitives:** `ui_click`, `ui_drag`, `ui_scroll`, `ui_type`, `ui_hover`. Use them when no semantic tool exists or when the agent needs to operate a specific control. They still go through the command bus.
- **Observation tools:** `get_ui_state`, `list_controls`, `get_screenshot`, `get_user_notes`. Read-only; an observation tool must never mutate.
- **Setup tools:** `get_setup_checklist`, `run_check`, `get_setup_report`.
- **Long jobs:** `create_video` returns a `jobId` immediately; `wait_for_job` plus progress notifications carry it to completion. Never block a tool call on a full render.

Every tool result includes `viewerConnected`. When it is false, the agent calls `open_preview` or tells the user the local URL. Do not silently assume the user sees anything.

## Pause / Take over

Pause queues incoming agent commands instead of dropping them. Queued commands do not animate and do not apply. Manual takeover actions go through the bus and are undoable. On resume, show the queued commands for approval or discard — never auto-apply them after a takeover.

## Security

Bind 127.0.0.1 by default; `--host` is explicit. Validate Host and Origin on every request. The CLI writes a per-install bearer token into generated agent config. MCP is Streamable HTTP with a stdio shim for agents that prefer local processes. No tool returns a secret.

## Verification

A smoke test spawns the CLI, connects a scripted MCP client, runs checklist, start, create_video and wait_for_job, then asserts that cursor events reached a connected viewer and that a real MP4 exists. If you change an event type or a tool schema, update that test and the generated tool reference in the same change.
