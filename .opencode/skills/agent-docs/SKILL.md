---
name: agent-docs
description: Use when writing or updating anything an external coding agent reads — skill/SKILL.md, the generated tool reference, /install.md, /skill.md, /llms.txt, README, first-run guided tour, setup report, troubleshooting, or agent-specific install instructions. Invoke it whenever a tool zod schema changes, because the tool reference is generated and a drift test must stay green. Applies to Claude Code, Codex, OpenCode and Antigravity targets.
---

# Agent Docs (framecraft)

An agent can only drive this app through what it can read. Documentation is therefore part of the interface, not an afterthought. Keep it generated where it can be, and tested where it cannot.

## First-run guided tour

Dismissible and re-openable from Help, with completion stored locally. It covers: connect the agent; run the checklist and read the "things your agent couldn't do" report; how to read agent actions in the live feed; Pause and Take over; Create versus Edit; how the agent supplies voiceover; and the short privacy note explaining that framecraft holds no keys and sends nothing to the cloud. The tour never asks for a key.

## Generated tool reference

`skill/SKILL.md` contains a full tool reference: name, purpose, parameters, return shape, errors, and an example for every tool. Generate that section from the zod schemas so there is one source of truth. A drift test fails when a registered tool is missing from SKILL.md or when SKILL.md names a tool that does not exist. Update both in the same change as the schema.

The SKILL.md must be rewritten in framecraft terms, never copied from the render engine's skill. Required sections: what the app is and the mental model, setup flow, full tool reference, recipes, rules, troubleshooting.

## Agent-readable surfaces

- `/install.md` — copy-paste install command and the exact "tell your agent" prompt.
- `/skill.md` — the same SKILL.md content, served over HTTP.
- `/llms.txt` — short index for crawlers and agents.
- `framecraft install-skill [--agent claude|codex|opencode|antigravity]` — copies the skill to each agent's documented project path.
- Landing page — demo video, install command (`npx @framecraft/cli start`), copy-paste prompt, docs, short privacy note, Legal/notices. No app, no key entry, no accounts, no rendering.

## Setup report

Anything the agent cannot fix itself — installing Chrome or ffmpeg, granting data-directory permissions, opening a browser in a headless environment, or configuring its own TTS — goes into the setup report with the exact user action and a help link. framecraft has no keys, so the report contains none and never asks the user to paste one into chat. Quota errors from an agent are shown as visible errors with the agent's reset information, not silently worked around.

## Rules for the prose itself

Write plainly. Say what the tool does, what it returns, and how it fails. Avoid fabricated certainty about model IDs: mark preferred candidates as unverified until the app's checklist resolves them. Avoid the render engine's product name everywhere except the allowed legal and developer surfaces. Run `bash scripts/check-slop.sh` after any docs change.
