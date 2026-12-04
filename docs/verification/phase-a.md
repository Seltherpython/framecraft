# Phase A verification evidence

Recorded 2026-12-04. These are the checks run in this session, with their observed results. No claim here depends on an agent report alone.

## Skill installs

`git ls-remote` returned a HEAD commit for every listed repo; the clones were checked with `git rev-parse HEAD` and matched. All 12 requested skills and 6 custom skills have a `SKILL.md` on disk under `.opencode/skills/<id>/`. Counts by directory were captured during install. `next-best-practices` and a Gemini API skill were unavailable and reported, not substituted. See `docs/SKILL-INVENTORY.md`.

## No Phase B artifacts

A recursive search of the project found no `.tsx`, `.jsx`, `.mp4`, `.webm` or `package.json` files. Only research, docs, rules, skills and `scripts/check-slop.sh` exist. `docs/STATE.md` reads `phase: A_WAITING_APPROVAL`.

## check-slop

- Clean run: `bash scripts/check-slop.sh` → `check-slop: clean (source scope, fake-progress, forbidden name, built output, pack list).`, exit 0.
- Negative control in an isolated temp directory with a file containing `hyperframes` and `lorem ipsum` under `src/app`: two FAIL lines and exit 1. The rule is not vacuous.

## Docs present

`AGENTS.md`, `docs/PLAN.md`, `docs/STATE.md`, `docs/SKILL-INVENTORY.md`, `docs/research/A1-hyperframes-skill.md`, `docs/research/A3-render-engine.md`, `docs/research/A4-providers-agents.md`, `docs/research/A5-questions.md`, `docs/research/UI-REFERENCE.md` all exist. The A3 report was written from a local clone verified at the pinned commit `f1d035389c0073a30467fc56a2d94a91407c19ed`; no render was executed. All nine published render-engine skills were copied verbatim and their file counts match the pinned source exactly.

A final `bash scripts/check-slop.sh` run after all docs were written returned clean with exit 0.
