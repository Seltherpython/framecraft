# A5 — user answers and applied decisions

Date: 2026-12-04. These are the user's literal answers to the 20-question batch, followed by the interpretations applied to `docs/PLAN.md`. Nothing here starts Phase B.

## Literal answers

1. `framecraft`
2. `default`
3. The app is powered by the agent, not by the user's API key. The app requires an agent to work. The revised app requires **no API key at all**; it only requires an agent. The agent suggests a TTS if it does not have one inside it, and the whole app is completely local with nothing in the cloud.
4. Voiceover changed: the user can add their own key for TTS; if the AI agent provides TTS it gives the voices. The user has no API key now.
5. No keys for the user; everything is controlled by the user's AI agent.
6. `default` plus support for WebM and other formats.
7. Uploads allowed in both Edit and Create: optional in Create, compulsory in Edit, and compulsory for product demos.
8. `default`
9. Work with all types of AI agents including Arena and the others mentioned; all operating systems supported.
10. `default`
11. `no api`
12. `no api`
13. When quota runs out, an error message pops up.
14. `default`
15. `i dont undersand this`
16. `do i need privacy policy as this is opensource for a hackathon`
17. `default`
18. `no api key`
19. `no api key`
20. `no api key`

Follow-up decision: publish as `@framecraft/cli` on npm (the unscoped `framecraft` package is taken at v0.0.5); display name stays framecraft.

## Interpretations applied

- **Q3/5/11/12/18–20** replace prompt sections 9, 12 and 15. There is no key store, no model chain, no provider routing, no Groq fallback and no in-app LLM. `config/models.ts` does not exist in this design. Effort becomes a hint to the agent about review passes and per-scene generation. Model-ID research in `A4-providers-agents.md` is retained as background only.
- **Q4** means TTS belongs to the agent. An agent with TTS calls `add_voiceover` with audio and a plain-text voice label. The user may configure TTS inside their own agent if they want; framecraft never reads that configuration. An agent without TTS tells the user and suggests one. If nothing supplies voice, the result is silent with captions and a visible notice.
- **Q6** adds WebM, MOV, GIF and PNG sequence to the default MP4, with the prompt's aspect ratios and 90-second/1080p limits unchanged.
- **Q7** makes source upload a blocking requirement in Edit mode and for product demos, while Create mode accepts uploads optionally.
- **Q9** keeps Arena in scope with a plain caveat: its cloud sandbox cannot reach a loopback MCP endpoint without a tunnel. All major operating systems are supported; the checklist reports missing Chrome/ffmpeg per OS.
- **Q13** replaces the fallback machinery with a visible quota/provider error carrying the agent's reset information.
- **Q15 explained in plain words:** the setup checklist is a pre-flight list. "Blocking" items must pass before work can start — here, local runtime items such as Node, Chrome, ffmpeg, disk space, writable data directory, free port and one tiny real render. "Warning" items can wait — for example, no agent connected yet. "Live tests" means actually generating a video; those stay opt-in so opening the app never burns quota. The default was applied.
- **Q16 answered:** a short plain-language privacy note is still worth having even for an open-source hackathon. It should say the app has no accounts, no telemetry, no keys and no cloud uploads; user media stays on the machine; the agent's own provider terms belong to the user's agent setup. It is a note on the landing page and Legal page, not a legal contract.
- **Q1** renames the product to framecraft and the npm package to `@framecraft/cli`. The install command becomes `npx @framecraft/cli start`.
