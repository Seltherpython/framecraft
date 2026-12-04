---
name: engine-adapter
description: Use for any change involving the render engine boundary — src/engine/, third_party/, pinned upstream dependency versions, Apache-2.0 attribution, docs/UPSTREAM.md, modification headers, neutral wording of user-visible strings, telemetry review, or the scripts/check-slop.sh forbidden-name rule. Invoke it before touching upstream-derived code or adding a dependency on the engine, and whenever a user-facing string might have come from upstream.
---

# Engine Adapter (framecraft)

The render engine does two jobs for us: dev-time knowledge (its skill teaches composition authoring) and runtime code (we reshape it into one adapter). These are separate. Never let upstream code or its product name leak into user-facing surfaces.

## The boundary

- `src/engine/` is the only module that imports the render engine. It compiles a framecraft project and timeline into a composition, calls render/preview, and maps results back.
- Default strategy is **hybrid**: a pinned exact npm version or commit as a dependency, plus vendored patches in `third_party/` only for files that must change. The exact split is confirmed by the user in Q17 and recorded in `docs/PLAN.md`.
- Strip or replace upstream branding, templates, CLI banners, and anything user-visible. Replace it with framecraft's own wording and identity.
- Review and report telemetry or outbound network calls. Disable anything not needed. Never leave an updater, analytics ping, or CDN call running silently.

## Attribution and headers

- Ship the Apache-2.0 license text; keep upstream NOTICE content in `NOTICE/THIRD_PARTY_LICENSES` and include it in the npm package.
- Keep original copyright and license headers in every upstream-derived file.
- Add a second header to every file we modify: `Modified by framecraft contributors, <date>: <summary>`.
- Keep `docs/UPSTREAM.md` current: pinned version/commit, every modification, and why.
- App code is MIT. Files in `third_party/` and vendored upstream source remain Apache-2.0 and are excluded from the MIT grant.
- Never use the owner's names or logos as framecraft branding and never imply endorsement.
- Pin upstream. Never track `main`.

## Neutral wording

Say "the render engine" and "composition". Never put the upstream product name in the UI, MCP tool names or descriptions, CLI output, error messages, the landing site, README, package name/description/keywords, skill/SKILL.md, `install.md`, or `llms.txt`.

Allowed exceptions: package.json dependency and imports; LICENSE and `NOTICE/THIRD_PARTY_LICENSES`; the in-app Legal/open-source notices page; the privacy policy's third-party section; `third_party/`; `docs/UPSTREAM.md`; and dev-only files (`AGENTS.md`, `CLAUDE.md`, `docs/`, `.opencode/`, `.claude/`).

Any user-visible string originating upstream — logs, errors, CLI output, HTML titles, metadata, watermarks — must be patched to neutral wording, and that patch recorded in `docs/UPSTREAM.md`. `scripts/check-slop.sh` enforces the rule over user-facing directories plus built output and the npm pack list.

## Before you finish an engine change

1. Confirm the dependency is pinned to an exact version/commit.
2. Confirm every modified upstream file has both headers and a `docs/UPSTREAM.md` entry.
3. Grep the diff for the forbidden name and check each hit against the allowlist above.
4. Check for outbound network calls introduced by the change; justify or remove each one.
5. Run `bash scripts/check-slop.sh` and keep the output.

If the upstream API cannot do what framecraft needs, patch the smallest possible file in `third_party/` and explain the reason in `UPSTREAM.md`. Do not fork the whole project.
