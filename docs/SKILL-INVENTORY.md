# Skill inventory — Phase A1

All commits were verified with `git ls-remote` and the clones were checked with `git rev-parse HEAD` on 2026-12-04. Skills were copied verbatim into `.opencode/skills/<id>/` (the active harness path). No lookalike was substituted for a missing skill.

## Installed from the prompt's fixed list

| id | Source | Pinned commit | Source path in repo | One-line intent |
|---|---|---|---|---|
| frontend-design | https://github.com/anthropics/skills | `6e83444ffacecd38b93d1be8381967de84a427f6` | `skills/frontend-design` | Distinctive, intentional UI design across palette, typography and layout. |
| mcp-builder | https://github.com/anthropics/skills | `6e83444ffacecd38b93d1be8381967de84a427f6` | `skills/mcp-builder` | Design MCP servers with well-shaped tools in TS or Python. |
| webapp-testing | https://github.com/anthropics/skills | `6e83444ffacecd38b93d1be8381967de84a427f6` | `skills/webapp-testing` | Playwright testing and debugging of local web apps. |
| skill-creator | https://github.com/anthropics/skills | `6e83444ffacecd38b93d1be8381967de84a427f6` | `skills/skill-creator` | Create, improve and evaluate skills. |
| react-best-practices | https://github.com/vercel-labs/agent-skills | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | `skills/react-best-practices` | 70 prioritized React/Next.js performance rules. Its frontmatter name is `vercel-react-best-practices`; the directory id follows the prompt. |
| web-design-guidelines | https://github.com/vercel-labs/agent-skills | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | `skills/web-design-guidelines` | Audit UI code against Web Interface Guidelines. |
| impeccable | https://github.com/pbakaus/impeccable | `837f3a633eb52df8d0443b8b2cc67e06e8792a4d` | `.opencode/skills/impeccable` | Shape, audit, polish and harden frontend interfaces; capture design systems. |
| verification-before-completion | https://github.com/obra/superpowers | `22f0b463e7a5e579904dd6211a520321035526f7` | `skills/verification-before-completion` | Require verification evidence before claiming completion. |
| test-driven-development | https://github.com/obra/superpowers | `22f0b463e7a5e579904dd6211a520321035526f7` | `skills/test-driven-development` | Failing test first, minimal implementation to green. |
| systematic-debugging | https://github.com/obra/superpowers | `22f0b463e7a5e579904dd6211a520321035526f7` | `skills/systematic-debugging` | Root cause before proposing a fix. |

## User-requested supplements ("unslop skills", outside the fixed list)

Both keep the upstream frontmatter name `unslop`; the harness addresses them by their distinct directory ids. Content is verbatim.

**Caveat found after install:** `unslop-writing`'s SKILL.md routes to `presets/` and `references/commands/*.md`, but those directories do not exist in the pinned repo (only `scripts/`, `evals/`, `assets/` and docs do). The main principles in SKILL.md are usable; the detailed command contracts are not. Keep the skill, apply its top-level rules by hand, and record the gap here rather than substituting another skill.

| id | Source | Pinned commit | One-line intent |
|---|---|---|---|
| unslop-ui | https://github.com/heydamir/unslop | `620163eedb3529d9cd23a3994ed8d287d06f760d` | Remove AI-looking UI tells and give the interface intentional character. |
| unslop-writing | https://github.com/theclaymethod/unslop | `0f4a07f5ca8bb400b4d4450b00d67c6e4a30b85a` | Remove AI writing tells and humanize prose. |

## Custom skills authored in A2

`production-ready`, `backend-structure`, `agent-ui-control`, `style-library`, `agent-docs`, `engine-adapter`. Authored with the skill-creator authoring guidance (intent captured, pushy descriptions, progressive disclosure, imperative why-based instructions). The full eval/benchmark loop was deliberately skipped for the hackathon time budget; these are project-specific dev skills with no subjective output to grade at this stage. Each lives at `.opencode/skills/<id>/SKILL.md`.

## Blocked / skipped — reported, not substituted

- **next-best-practices** (vercel-labs/next-skills, `c522619e45aa3492fd2bfc916b308b275eff7798`): the repo at this commit contains only README/AGENTS.md/CLAUDE.md. Its README states the skill was removed; the knowledge now ships as Next.js 16.3+ bundled docs and auto-generated `AGENTS.md`/`CLAUDE.md`, and workflow skills moved to `vercel/next.js`. Per A1, reported and skipped; no lookalike installed.
- **Google Gemini API skill**: none of the listed repos contains one. `anthropics/skills` has `claude-api` only, which is a different provider and was not substituted. Reported and skipped.

## Render-engine skills (Role 1)

All nine published skills were installed verbatim from `heygen-com/hyperframes` at `f1d035389c0073a30467fc56a2d94a91407c19ed`, pinned by `git rev-parse HEAD`, into `.opencode/skills/`: core set `hyperframes` (render contract, read first), `hyperframes-cli`, `hyperframes-registry`, `media-use`, `reverse-any-video`, `style-sampling`; on-demand `figma`, `slideshow`, `remotion-to-hyperframes`. File counts were verified equal to the pinned source for every skill. The six repo-internal `.claude`/`.agents` skills are excluded per the README. These are dev-time knowledge only; no video was generated with them. Install record: `docs/research/A1-hyperframes-skill.md`; full analysis: `docs/research/A3-render-engine.md`.
