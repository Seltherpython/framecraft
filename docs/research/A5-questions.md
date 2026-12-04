# A5 — questions for the user (single batch)

Reply `defaults` to accept every recommended default. For any question where you pick something else, that pick overrides the default. Questions 18–20 are BLOCKING because the specified IDs do not resolve.

1. **Name and license.** npm name is free; `framecraft/framecraft` on GitHub does not exist, though other repos use the word; `framecraft.com` is taken and listed for sale ($6,666 one-time). Default: keep framecraft; MIT for app code; upstream NOTICE plus all of `CREDITS.md` in `NOTICE/THIRD_PARTY_LICENSES`, shipped in the npm package; Apache-2.0 kept for upstream-derived files; GSAP Standard License flagged for legal review. If you want a more distinct name, alternatives are `clipforge`, `framecraft`, `motionanvil`.
2. **Distribution.** Local `npx` app plus static landing site, agent-first. Default: confirm.
3. **Effort mapping.** Low and Medium = FLASH, High and Max = PRO, Gemma = TEXT only. Default: confirm.
4. **TTS chain.** Default: confirm the role chain; use the canonical IDs in Q19; voiceover ON in Create; silent-with-captions as last resort.
5. **Keys and narration role.** Default: A/B/C + Groq layout, collapse automatically with fewer keys, Groq optional, narration script on TEXT. No account identities or secrets in chat.
6. **Formats.** Default: 9:16, 16:9 and 1:1; clips up to about 90s; export up to 1080p.
7. **Product demos.** Default: uploads only, no URL capture.
8. **Starter styles.** Default: the 10 2D styles in section 5 of the prompt.
9. **Agents, Arena, OS, ffmpeg.** Default: demo Claude Code, Codex, OpenCode, Antigravity; Arena experimental and report-only, off the landing page; primary dev OS Windows with macOS/Linux support; system ffmpeg first with bundled fallback where feasible.
10. **Time budget.** Default: must-have = Create mode, MCP, live cursor, checklist, SKILL.md; second = landing site; third = Edit timeline. Hackathon-tight.
11. **Groq IDs.** Default: use only IDs that resolve; see BLOCKING Q20.
12. **Voice fallback order.** Default: confirm the order in section 12 of the prompt.
13. **Edit-mode clip analysis without Gemini video quota.** Default: message only; degraded ffmpeg/Whisper/vision path stays off.
14. **Builder strategy.** Default: A, backend pipeline via create_video.
15. **Checklist severity and live tests.** Default: core presence and resolution checks blocking where appropriate, fallbacks warn, live checks use `models.list` only, generation/TTS tests opt-in.
16. **Legal.** Default: Legal page, privacy policy and `NOTICE/THIRD_PARTY_LICENSES`; neutral wording, no endorsement.
17. **Engine strategy.** Default: hybrid — pinned dependency plus `third_party/` patches, with `docs/UPSTREAM.md`, as the A3 reshape plan supports.
18. **BLOCKING — Gemma TEXT chain.** Only `gemma-4-31b-it` is hosted as written. Default: replace `gemma-4-27b-it`, `gemma-4-12b-it` and `gemma-4-4b-it` with `gemma-4-26b-a4b-it` as the hosted fallback, keeping 31B first. No change without this answer.
19. **BLOCKING — TTS IDs.** Default: "Gemini 3.8 TTS" = `gemini-3.8-flash-tts`, then `gemini-3.8-flash-lite-tts`, `gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-preview-tts`, then Groq Orpheus, then silent-with-captions.
20. **BLOCKING — Groq fallback IDs.** Default: keep `openai/gpt-oss-120b`, `openai/gpt-oss-20b` and `whisper-large-v3-turbo`; replace the deprecated `qwen/qwen3-32b`, `meta-llama/llama-4-scout-17b-16e-instruct` and the two Llama IDs with `qwen/qwen3.8-27b` and the two OSS models. `models.list` is the final arbiter after keys are entered.

Evidence and source URLs for 18–20 are in `docs/research/A4-providers-agents.md`.
