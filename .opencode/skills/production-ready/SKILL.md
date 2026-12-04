---
name: production-ready
description: Use when finishing, reviewing, or hardening any framecraft milestone or before calling a hackathon build done. Enforces the project's definition of done: real verification evidence, no mocks or fake data, no fake progress or fake audio, empty and error states, security checks, clean slop check, and a production audit. Invoke it whenever you are about to say a feature works, before committing, and before Phase B milestones M1 through M7 are marked complete.
---

# Production Ready (framecraft)

Claiming "done" without evidence is the failure mode this skill exists to prevent. Run the checks, keep the output, then make the claim. Pair it with `verification-before-completion`; this skill supplies the framecraft-specific checklist that skill's general rule needs.

## Definition of done for a milestone

All of these must be true. Each one is a command or an artifact you can point at — not a feeling.

1. **Build and boot:** the app starts with zero config (`npx framecraft start`) and answers on the loopback port. Record the command and its output.
2. **Types and lint:** the project's `typecheck` and `lint` scripts pass with no new suppressions.
3. **Tests:** unit and integration tests pass. The scripted MCP smoke test passes when it exists for that milestone.
4. **Real path exercised:** at least one real render or real API-shaped flow ran. No hand-written fixture was substituted for a pipeline result in a shipped path.
5. **Slop check:** `bash scripts/check-slop.sh` passes, including the forbidden-name rule and built-output/pack-list checks.
6. **Contracts frozen (from M2 onward):** zod tool schemas, SSE event types, project/model types, and command-bus payloads have not drifted. If they changed, the SKILL.md drift test and the dependent skills were updated in the same change.
7. **Empty and error states:** every new surface has a defined state for empty data, no agent connected, no voice supplied, quota exhaustion, viewer disconnected, and job failure. A missing Edit upload or missing local runtime is a failing checklist item, never a crash and never an invented project.
8. **Security:** loopback bind by default, Host/Origin validation, MCP bearer token scoped per install. The app holds no keys, so no tool result or log can contain one.
9. **Attribution intact:** upstream-derived files keep their original headers, modification headers, and `docs/UPSTREAM.md` entries.

## Rules that are easy to break

- **No mocks, fake data, fake progress, or fake audio.** A progress bar must track a real job event. Silent-with-captions is a real fallback; a generated silent audio track passed off as voiceover is not.
- **No new env var to make something work.** Keys live in the local config file (mode 0600) or as an explicit `framecraft_` override. If a feature needs a new setting, add it to the config store and Settings UI.
- **No keys in the app, ever.** If an agent needs a key, that belongs in the agent's own environment. framecraft never reads, stores or displays it.
- **Never silently invent intelligence.** If no agent is connected, say so. If an agent reports a quota error, show it with its reset information; do not switch provider or fabricate output.
- **No upstream product name in user-facing surfaces.** See the `engine-adapter` skill for the exact allowlist.
- **Keep scope tight.** When a choice is ambiguous, take the simplest option that works and note it in `docs/PLAN.md`.

## Audit procedure

1. Read the milestone scope in `docs/PLAN.md` and list what actually changed.
2. Run every applicable check above; save output under `docs/verification/` for the final audit.
3. Walk each changed user-facing screen once with a browser at desktop and mobile widths. Check console errors and the network tab for unexpected outbound calls.
4. Review the diff for leaked secrets, TODOs that shipped, and placeholders that became user-visible strings.
5. Only then write the completion statement, with the commands and their results attached.

If a check cannot run in this environment, say so explicitly and record why. A skipped check is reported as skipped, never as passed.
