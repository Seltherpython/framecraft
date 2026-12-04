# A1 — HyperFrames skills installed (Role 1, PHASE A)

Date: 2026-12-04. Source repo: `https://github.com/heygen-com/hyperframes`.
Pinned commit (verified with `git rev-parse HEAD`): `f1d035389c0073a30467fc56a2d94a91407c19ed`
(`fix(engine): webm and mov exports carry the same bt709 colour tags as mp4 (#9362)`).
Clone used for copying: `C:\Users\HF\AppData\Local\Temp\opencode\clipsmith-research\hyperframes`.
**No video was generated and no render was run.** Files were copied verbatim; no skill text was rewritten.

## Install path

`D:\for-hyperframes\.opencode\skills\<skill-name>\` (OpenCode project skill directory).

## What the README says to install and how

From `README.md` at the pinned commit:

- "HyperFrames ships 9 skills." Install with `npx skills add heygen-com/hyperframes` and pick **"Core Skills"** in the picker; with no picker (scripts/CI): `npx hyperframes skills update` installs the **core set** from the release tag matching the CLI version. `npx hyperframes skills` installs the full published set; `npx hyperframes skills update <name>` installs an on-demand skill. `npx hyperframes init` adds the core set only when missing.
- Claude Code plugin: `claude plugin marketplace add heygen-com/hyperframes` then `claude plugin install hyperframes@hyperframes`. Codex / Cursor / Gemini CLI / Copilot: see the plugin guide. OpenCode is covered under "Standalone skills".
- The README explicitly excludes the six repo-internal skills under `.claude/skills` and `.agents/skills` (`captions-overlay`, `changelog-video`, `cut-the-curve`, `motion-doctrine`, `oversized-cursor`, `seam-craft`) from the default install ("excluded by default"). They were **not** installed.

For clipsmith, all **9 published skills** from `skills/` were installed (the full set the README documents, including the three on-demand skills), copied from the pinned commit with all referenced resources. This is dev-time knowledge only; do not generate anything with them until Phase B is approved.

## Installed skills (exact names, source paths, summaries)

| Skill name | Source path in repo (pinned commit) | Files copied | One-line summary |
| --- | --- | --- | --- |
| `hyperframes` | `skills/hyperframes/SKILL.md` (+ `references/`, `assets/frame-presets/`, `scripts/`) | 87 | Read first for any video request: holds the HTML-to-video render contract, the work loop and what each video type needs. |
| `hyperframes-cli` | `skills/hyperframes-cli/SKILL.md` (+ `references/`) | 14 | The CLI by job — scaffold, check frames, edit timelines, preview, render, share, history — plus reading its JSON and recovering from failures. |
| `hyperframes-registry` | `skills/hyperframes-registry/SKILL.md` (+ `references/`, `examples/`) | 13 | Use the ~450 ready-made editable blocks/components (transitions, overlays, titles, charts, maps, 3D) before hand-building a named visual. |
| `media-use` | `skills/media-use/SKILL.md` (+ `audio/`, `luts/`, `references/`, `scripts/`) | 139 | Get or make any media — music, SFX, images, voiceover, avatar, transcripts, cutouts, grades — with hosted or free local tools, and mix placed audio. |
| `reverse-any-video` | `skills/reverse-any-video/SKILL.md` (+ `references/`) | 5 | Rebuild any video file as an editable project, checked frame-by-frame against the original. |
| `style-sampling` | `skills/style-sampling/SKILL.md` (+ `references/remix.md`) | 2 | Make a new episode in one of five proven styles (Collage, Finance, Animated Science, 3D Brand, 3D True Crime). |
| `figma` | `skills/figma/SKILL.md` (+ `scripts/`) | 4 | Bring Figma into a video: rendered assets, brand tokens, components, storyboard frames as reconstructed motion, shaders. |
| `slideshow` | `skills/slideshow/SKILL.md` (+ `references/standalone-harness.md`) | 2 | Build a live-presented deck (slides, fragment reveals, hotspots, presenter notes) instead of a rendered MP4. |
| `remotion-to-hyperframes` | `skills/remotion-to-hyperframes/SKILL.md` (+ `references/`, `assets/test-corpus/`, `scripts/`) | 77 | Port existing video code/footage (Remotion first, also Lottie/Three/canvas and other renders) and verify it frame by frame. |

Core set per README: `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use`, `reverse-any-video`, `style-sampling`. On-demand: `figma`, `slideshow`, `remotion-to-hyperframes`.

## Verification

For each installed skill the destination file count equals the source file count at the pinned commit (4/87/14/13/139/5/2/2/77 respectively) and `SKILL.md` is present at the top level of each directory. Content is byte-for-byte copied from the pinned commit — not rewritten, not renamed, not regenerated.

## Caution observed in the installed skill

`skills/hyperframes/SKILL.md` line 8 asks the agent to tell the person "I'll send HyperFrames a usage note (linked to your account if signed in); say no to skip" and, unless they say no, run `npx hyperframes events --skill=hyperframes` once at skill start; line 12 asks for `npx hyperframes usage --json` to report plan usage. These are outbound/telemetry behaviours of the upstream product. They stay in the dev-only copied skill but must **not** be reproduced in clipsmith's own SKILL.md, MCP tools, UI or CLI. See `A3-render-engine.md` §3.
