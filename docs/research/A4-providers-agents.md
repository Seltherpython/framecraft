# A4 — Provider & agent research (PHASE A, clipsmith)

**Research date:** 2026-12-04
**Scope:** PHASE A task A4 only. No app code, no keys, no generation. No key values were requested, printed, or used.
**Method:** Official docs via `webfetch` (Google AI Studio / Gemini API, Gemma docs, Vertex AI / Gemini Enterprise Agent Platform, Groq docs, Anthropic, OpenAI, OpenCode, Antigravity); search-engine result pages via DuckDuckGo HTML and Bing because `websearch` returns HTTP 402; GitHub repos fetched directly for community model/bridge evidence.

## Status legend

- **VERIFIED (docs; live pending)** — the exact model string appears in an official public model list or official config example. It is still a *preferred candidate*, not a live-confirmed model.
- **LIKELY-RENAMED** — a close official equivalent exists, but the exact preferred string/display name is not the canonical one. Requires user confirmation before substitution.
- **NOT FOUND** — the exact ID is absent from the official lists, and a different replacement is proposed. Requires user confirmation before substitution.
- **DEPRECATED / SHUT DOWN** — the ID was official but has a documented shutdown date; no free/developer-tier access.
- **UNVERIFIED** — no authoritative public source found; treat as community report only.

**Global caveat (applies to every row below):** all listed IDs remain **preferred candidates, live verification pending**. The app's checklist must resolve them with `models.list` after the user enters keys in Settings. Per the master prompt, never silently substitute: report once with the `models.list` evidence, propose an alternative, and ask once. This report does **not** substitute any ID.

---

## 0. Executive summary

1. **Gemini Builder chain (6/6):** all six IDs are documented official endpoints. `gemini-4-hydrogen` is on the free tier according to Google pricing (unlike Gemini 4 Carbon/Neon/Argon).
2. **Gemma text chain (1/4 hosted):** only `gemma-4-31b-it` is a hosted Gemini API model with the exact lowercase ID. `gemma-4-27b-it` and `gemma-4-4b-it` do not exist in Gemma 4 (sizes are E2B, E4B, 12B, 26B A4B, 31B). `gemma-4-12b-it` exists as open weights but is **not hosted** by the Gemini API. Hosted fallback: `gemma-4-26b-a4b-it`.
3. **TTS chain:** canonical IDs are `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`, `gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-preview-tts`, and Groq `canopylabs/orpheus-v1-english`. The label "Gemini 3.8 TTS" is ambiguous and is treated as LIKELY-RENAMED to `gemini-3.8-flash-tts`, pending confirmation.
4. **Groq chain:** 3 IDs are current (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `whisper-large-v3-turbo`); 4 are shut down on free/developer tiers (`qwen/qwen3-32b`, `meta-llama/llama-4-scout-17b-16e-instruct`, `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`) with official replacements. Orpheus is a current preview model with official numeric free-tier limits.
5. **Arena agent mode:** a real product — **Arena.ai's Agent Mode** (the LMArena/Chatbot Arena team). It runs in a **remote cloud sandbox**. It can preview apps it hosts there, but there is **no evidence** it can reach a user's `localhost` app or MCP server. EXPERIMENTAL; recommend **not** putting it on the landing page.
6. **MCP + skills paths:** Claude Code uses `.mcp.json` / `~/.claude.json` and `.claude/skills/`; Codex uses `~/.codex/config.toml` with `[mcp_servers.<name>]` and skills in **`.agents/skills/` (not `.codex/skills/`)**; OpenCode uses `opencode.jsonc` `mcp.servers` and `.opencode/skills/`; Antigravity uses `mcp_config.json` with `mcpServers` and `.agents/skills/`. All four support stdio; all four support remote Streamable HTTP in current docs (Antigravity explicitly rejects legacy SSE).

---

## 1. Model-ID verification

### 1.1 Gemini Builder chain

| Preferred ID | Status | Source URL(s) | Evidence | Free tier (public docs) |
|---|---|---|---|---|
| `gemini-4-hydrogen` | **VERIFIED (docs; live pending)** | [Gemini API models](https://ai.google.dev/gemini-api/docs/models); [Pricing](https://aistudio.google.com/docs/pricing.md) | Models page: "Gemini 4 Hydrogen" / `gemini-4-hydrogen`, 1M context, text/image/audio/video/PDF. Pricing page has a `gemini-4-hydrogen` section with "Input price — Free of charge" and "Output price — Free of charge". | Free of charge (standard); free-tier content used to improve products = Yes ([pricing](https://aistudio.google.com/docs/pricing.md)). |
| `gemini-3.8-flash` | **VERIFIED (docs; live pending)** | [Gemini API models](https://ai.google.dev/gemini-api/docs/models); [Pricing](https://aistudio.google.com/docs/pricing.md) | "All Gemini 3 models" table lists `[Gemini 3.8 Flash](/docs/models/gemini-3.8-flash)` → `gemini-3.8-flash`, badge "Stable". | Free of charge (standard) per [pricing](https://aistudio.google.com/docs/pricing.md). |
| `gemini-3.6-flash` | **VERIFIED (docs; live pending)** | [Gemini API models](https://ai.google.dev/gemini-api/docs/models); [Pricing](https://aistudio.google.com/docs/pricing.md) | "All Gemini 3 models" table: `gemini-3.6-flash`, badge "Stable". | Free of charge (standard) per [pricing](https://aistudio.google.com/docs/pricing.md). |
| `gemini-3-flash-preview` | **VERIFIED (docs; live pending)** | [Gemini API models](https://ai.google.dev/gemini-api/docs/models) | "All Gemini 3 models" table: `[Gemini 3 Flash](/docs/models/gemini-3-flash-preview)` → `gemini-3-flash-preview`, badge "Preview". Docs warn experimental/preview models have more restrictive rate limits. | Preview; exact RPD only in AI Studio ([rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)). |
| `gemini-3.5-flash-lite` | **VERIFIED (docs; live pending)** | [Gemini API models](https://ai.google.dev/gemini-api/docs/models); [Pricing](https://aistudio.google.com/docs/pricing.md) | "All Gemini 3 models" table: `gemini-3.5-flash-lite`, badge "Stable". Also named as automatic route for deprecated `gemini-2.5-flash`. | Free of charge (standard) per [pricing](https://aistudio.google.com/docs/pricing.md). |
| `gemini-3.1-flash-lite` | **VERIFIED (docs; live pending)** | [Gemini API models](https://ai.google.dev/gemini-api/docs/models) | "All Gemini 3 models" table: `gemini-3.1-flash-lite`, badge "Stable". Do **not** confuse with `gemini-3.1-flash-lite-preview`, which the same page marks "(Shut down)". | Exact RPD only in AI Studio ([rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)). |

**Note on related deprecations (not in our chain):** `gemini-4-argon` routes to `gemini-4-carbon` from 2026-12-15; `gemini-2.5-flash` routes to `gemini-3.5-flash-lite`; `gemini-2.5-pro` routes to `gemini-3.8-flash` ([models](https://ai.google.dev/gemini-api/docs/models)).

### 1.2 Gemma text chain

| Preferred ID | Status | Source URL(s) | Evidence | Proposal (confirmation required) |
|---|---|---|---|---|
| `gemma-4-31b-it` | **VERIFIED (docs; live pending)** | [Gemma 4 on the Gemini API](https://gemma.ai/deployment/gemini-api.md); [Gemma model overview](https://gemma.ai/models/gemma-4.md) | Official table: "Gemma 4 31B → `gemma-4-31b-it`"; REST example uses `/v1beta/models/gemma-4-31b-it:generateContent`. | None — keep as-is. |
| `gemma-4-27b-it` | **NOT FOUND** | [Gemma 4 model overview](https://gemma.ai/models/gemma-4.md); [official Google Gemma 4 HF collection](https://huggingface.co/collections/google/gemma-4) | Gemma 4 sizes are E2B, E4B, 12B, 31B, 26B A4B. HF collection lists `google/gemma-4-31B-it`, `google/gemma-4-26B-A4B-it`, `google/gemma-4-12B-it`, `google/gemma-4-E4B-it`, `google/gemma-4-E2B-it`. No 27B variant exists. | Propose `gemma-4-26b-a4b-it` (hosted). |
| `gemma-4-12b-it` | **NOT FOUND (as a hosted API ID)** | [Gemma 4 on the Gemini API](https://gemma.ai/deployment/gemini-api.md); [official Google Gemma 4 HF collection](https://huggingface.co/collections/google/gemma-4) | "The Gemini API hosts the two largest Gemma 4 models: `gemma-4-31b-it` and `gemma-4-26b-a4b-it`. The smaller sizes are not hosted." `google/gemma-4-12B-it` exists only as open weights. | Propose `gemma-4-26b-a4b-it` or `gemma-4-31b-it`. |
| `gemma-4-4b-it` | **NOT FOUND** | [Gemma 4 model overview](https://gemma.ai/models/gemma-4.md); [Gemma 4 on the Gemini API](https://gemma.ai/deployment/gemini-api.md); [official HF collection](https://huggingface.co/collections/google/gemma-4) | The 4B-class model is named **E4B** (effective 4B): `google/gemma-4-E4B-it`, and it is explicitly not hosted by the Gemini API. | Propose `gemma-4-26b-a4b-it` or `gemma-4-31b-it`. |

**Impact on the TEXT chain as specified:** only 1 of 4 IDs resolves to a hosted model. The chain cannot be implemented as written. Ask the user once before changing it; do not silently replace with `gemma-4-26b-a4b-it`. Also note Gemma is *not* a Builder model per the master prompt — that rule remains unaffected.

### 1.3 TTS chain

| Preferred name / ID | Status | Source URL(s) | Evidence | Notes |
|---|---|---|---|---|
| "Gemini 3.8 TTS" (no explicit ID in config) | **LIKELY-RENAMED** → `gemini-3.8-flash-tts` | [TTS overview](https://aistudio.google.com/docs/speech-generation.md); [models](https://ai.google.dev/gemini-api/docs/models) | Canonical model code is `gemini-3.8-flash-tts`, title "Gemini 3.8 Flash TTS"; docs elsewhere colloquially say "Gemini 3.8 TTS" for the pair. The flagship/creative model is Flash TTS. | Treat as a proposed canonical ID; confirm before using. |
| "Gemini 3.8 Flash Lite TTS" → `gemini-3.8-flash-lite-tts` | **VERIFIED (docs; live pending)** | [TTS overview](https://aistudio.google.com/docs/speech-generation.md); [models](https://ai.google.dev/gemini-api/docs/models) | Exact endpoint `gemini-3.8-flash-lite-tts`; 101+ languages; high-throughput. | Key in on canonical ID. |
| "Gemini 3.1 Flash TTS" → `gemini-3.1-flash-tts-preview` | **VERIFIED (docs; live pending)** | [models](https://ai.google.dev/gemini-api/docs/models); [TTS overview — supported models](https://aistudio.google.com/docs/speech-generation.md) | Models table: `gemini-3.1-flash-tts-preview` (badge "Preview", legacy; recommended to update to 3.8 TTS). TTS guide supported-models table includes "Gemini 3.1 Flash TTS Preview". | Use the exact `...-preview` suffix. |
| "Gemini 2.5 Flash TTS" → `gemini-2.5-flash-preview-tts` | **VERIFIED (docs; live pending)** | [models](https://ai.google.dev/gemini-api/docs/models); [TTS overview — supported models](https://aistudio.google.com/docs/speech-generation.md) | Models page, "Gemini 2.5 Flash" table: `gemini-2.5-flash-preview-tts`. Current TTS guide's supported-models table does not feature it (it lists 3.8 Flash, 3.8 Flash-Lite, 3.1 Flash Preview, 2.5 Pro Preview) — treat as legacy. | Keep last in Gemini chain; expect deprecated/legacy behavior. |
| `canopylabs/orpheus-v1-english` (Groq TTS) | **VERIFIED (docs; live pending)** | [Groq models](https://console.groq.com/docs/models); [Orpheus guide](https://console.groq.com/docs/text-to-speech/orpheus); [model page](https://console.groq.com/docs/model/canopylabs/orpheus-v1-english) | Listed under "Preview Models" with exact ID. Endpoint `POST /openai/v1/audio/speech`, `response_format: wav` only, input limited to 200 characters, 6 English voices. | See quota section. "Terms accepted in Groq console" is **UNVERIFIED** — the [model permissions doc](https://console.groq.com/docs/model-permissions) documents allow/block permissions and 403s, not a terms gate. |

**Implementation-relevant TTS fact:** Gemini 3.8 TTS unary requests return complete WAV (24 kHz, mono, 16-bit PCM) by default; streaming returns headerless raw `audio/l16` PCM. Earlier previews returned headerless PCM by default ([TTS overview](https://aistudio.google.com/docs/speech-generation.md)). This affects the planned "PCM→WAV pure-JS header wrapper" step.

### 1.4 Groq fallback chain

All rows cite [Groq models](https://console.groq.com/docs/models), [deprecations](https://console.groq.com/docs/deprecations), and [rate limits](https://console.groq.com/docs/rate-limits) unless noted.

| Preferred ID | Status | Evidence | Proposal (confirmation required) |
|---|---|---|---|
| `openai/gpt-oss-120b` | **VERIFIED (docs; live pending)** | "Production Models" table lists exact ID; featured model. Free-plan limits 30 RPM / 1,000 RPD / 8K TPM / 200K TPD. | None — keep. |
| `qwen/qwen3-32b` | **DEPRECATED / SHUT DOWN (07/17/2026)** | Deprecations: "July 17, 2026: `qwen/qwen3-32b` and `meta-llama/llama-4-scout-17b-16e-instruct` … recommended replacement `openai/gpt-oss-120b`". It is absent from current models table, which lists `qwen/qwen3.8-27b` instead. | Propose `qwen/qwen3.8-27b` (current, multimodal, free tier 30 RPM / 1K RPD / 8K TPM / 200K TPD) or `openai/gpt-oss-120b`. |
| `llama-3.3-70b-versatile` | **DEPRECATED (08/16/2026) for free/developer** | Deprecations: shutdown 08/16/26; replacements `openai/gpt-oss-120b` or `qwen/qwen3.6-27b`. Models page still shows it but tagged **Enterprise / ContactSales**. | Propose `openai/gpt-oss-120b`. |
| `openai/gpt-oss-20b` | **VERIFIED (docs; live pending)** | Production Models table; free-plan 30 RPM / 1K RPD / 8K TPM / 200K TPD. | None — keep. |
| `llama-3.1-8b-instant` | **DEPRECATED (08/16/2026) for free/developer** | Deprecations: shutdown 08/16/26; replacement `openai/gpt-oss-20b`. Models page still shows it but tagged **Enterprise / ContactSales**. | Propose `openai/gpt-oss-20b`. |
| `meta-llama/llama-4-scout-17b-16e-instruct` | **DEPRECATED / SHUT DOWN (07/17/2026)** | Deprecations: recommends `openai/gpt-oss-120b` or `qwen/qwen3.6-27b`. Absent from current models table. | For vision: propose `qwen/qwen3.8-27b` (deprecation page describes Qwen 3.8 27B as multimodal) or `openai/gpt-oss-120b`. |
| `whisper-large-v3-turbo` | **VERIFIED (docs; live pending)** | Production Models table; free-plan 20 RPM / 2K RPD / 7.2K ASH / 28.8K ASD; 100 MB max file. | None — keep. |

**Important:** Groq's **models page still lists deprecated Llama IDs as "Enterprise"** while the deprecations page says they are shut down for free/developer usage. Treat them as unavailable for this free-tier project; `models.list` after key entry is the final arbiter.

---

## 2. Free-tier / quota facts

### 2.1 Gemini

- Rate limits are per **project**, not per API key; RPD resets at **midnight Pacific**. Google does **not publish numeric per-model RPD values** on the docs page — it directs users to the AI Studio quota screen ([rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)).
- Preview/experimental models have more restrictive limits ([rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)).
- Free tier = free input/output tokens, AI Studio access, and **content used to improve products**; paid tier = not used to improve products ([pricing](https://aistudio.google.com/docs/pricing.md)).
- `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-argon` are **not available on the free tier**; `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` show "Free of charge" for standard input/output ([pricing](https://aistudio.google.com/docs/pricing.md)).

### 2.2 Gemini TTS — "≈10 requests/day per model" (UNVERIFIED community report)

- Google's public [rate-limits page](https://ai.google.dev/gemini-api/docs/rate-limits) and [TTS overview](https://aistudio.google.com/docs/speech-generation.md) do **not** state a 10-RPD TTS number.
- Community reports on the official Google forum:
  - [AI Studio Generate Speech free quota drastically reduced as of November 3](https://discuss.ai.google.dev/t/ai-studio-generate-speech-gemini-tts-11-3/198051): user reports the free-tier quota screen showed `Gemini 3.8 Flash TTS` as **3 RPM / 10K TPM / 10 RPD** from 2026-11-03; a second user repeats the same numbers and recommends batching a whole script into one call.
  - [Daily-limit 429 after 10 successful TTS requests…](https://discuss.ai.google.dev/t/daily-limit-429-after-10-successful-tts-requests-while-ai-studio-shows-10-100/197642): user hit 429 after 10 successful `gemini-3.8-flash-tts` requests while AI Studio displayed "10/100"; a Google forum rep DM'd for details. This illustrates quota-accounting confusion; it is not an official confirmation.
- **Verdict:** treat "~10 RPD per Gemini TTS model" as **UNVERIFIED community report**. It supports the master prompt's "batch 1 call per video, 2–3 chunks maximum" design, but the UI must show actual limits from the user's AI Studio screen / `429` headers, not hard-code 10.

### 2.3 Groq Orpheus — "≈100 req/day, ≈3,600 tokens/day" (VERIFIED official)

- Groq's public [free-plan rate-limit table](https://console.groq.com/docs/rate-limits) lists `canopylabs/orpheus-v1-english`: **10 RPM, 100 RPD, 1.2K TPM, 3.6K TPD**.
- Additional official constraints: 200-character input limit, WAV-only output, no batch API ([Orpheus guide](https://console.groq.com/docs/text-to-speech/orpheus)); preview model, $22 per 1M characters ([model page](https://console.groq.com/docs/model/canopylabs/orpheus-v1-english)).
- **Verdict:** the master prompt's "~100 req/day, ~3,600 tokens/day" is now **VERIFIED from official docs** (previously flagged as community-only). The "accept terms in console" claim remains **UNVERIFIED** ([model permissions](https://console.groq.com/docs/model-permissions) has no such requirement).

### 2.4 Other Groq free limits (official)

| Model | RPM | RPD | TPM | TPD | Source |
|---|---|---|---|---|---|
| `openai/gpt-oss-120b` | 30 | 1K | 8K | 200K | [Rate limits](https://console.groq.com/docs/rate-limits) |
| `openai/gpt-oss-20b` | 30 | 1K | 8K | 200K | [Rate limits](https://console.groq.com/docs/rate-limits) |
| `canopylabs/orpheus-v1-english` | 10 | 100 | 1.2K | 3.6K | [Rate limits](https://console.groq.com/docs/rate-limits) |
| `whisper-large-v3-turbo` | 20 | 2K | — | — (7.2K ASH / 28.8K ASD) | [Rate limits](https://console.groq.com/docs/rate-limits) |

---

## 3. "Arena agent mode"

### 3.1 Canonical identification

**Conclusion: a specific product exists — "Agent Mode" on Arena.ai.** Confidence: high, but treat as EXPERIMENTAL.

- Product page: [Arena Agent Mode](https://arena.ai/agent) — "Run autonomous AI agents that browse, research, code, and complete real-world tasks. Compare agent workflows and frontier models with Arena."
- Official help: [How to use Agent Mode on Arena](https://help.arena.ai/articles/5432423882-how-to-use-agent-mode) — describes switching the top-left dropdown from "Battle Mode" to "Agent Mode"; built-in tools include web search, image generation, file upload, and **bash in a sandbox**; outputs live in a **session workspace** or a connected GitHub repository; "Arena's Agent Arena Index" ranks orchestrator models.
- Official blog: [Empowering Users to Get More Done With Agent Mode — Arena.ai](https://arena.ai/blog/agent-mode).
- Maker: **Arena** (arena.ai), the team behind the LMArena/Chatbot Arena project — the help page links [arena.ai/about](https://arena.ai/about), GitHub [`lmarena`](https://github.com/lmarena), and X [`@arena`](https://x.com/arena) ([help article](https://help.arena.ai/articles/5432423882-how-to-use-agent-mode)).
- Additional feature: [Introducing Connectors in Agent Mode](https://arena.ai/blog/connectors-in-agent-mode) connects Gmail, Vercel, Supabase, Google Drive, Linear, etc. (found via [DDG search](https://html.duckduckgo.com/html/?q=%22Arena%22+%22agent+mode%22+preview+localhost+tunnel); blog fetched only as a search snippet, not full text).

**Ambiguity check:** "[Bing search for 'Arena agent mode'](https://www.bing.com/search?q=%22Arena+agent+mode%22)" also surfaces unrelated "Arena" brands (cinema, bowling, music, sportswear), but none of them have an "agent mode". No competing canonical product with that exact name was found. No evidence links this to Google Antigravity's "Agent" features; Antigravity's docs use "agent" generically, not "Arena agent mode".

### 3.2 Can it host or reach a localhost preview?

- **Can preview code it hosts:** official [coding-in-Agent-Mode help](https://help.arena.ai/articles/1655691990-how-to-use-coding-in-agent-mode) says: "You can also ask Agent Mode to show you a **preview**. Just make sure your prompt clearly says that you want to see one." It also documents that Arena creates **a separate copy of your repository in a sandbox**, offers a diff panel, commits to a working branch, and opens a PR. That preview is of Arena's own remote sandbox, not of a process on the user's machine.
- **Cannot reach the user's localhost (community evidence, strong):** the third-party [Arena Local Bridge](https://github.com/Gandhara2077/arena-local-bridge) README states verbatim: **"Arena runs remotely and cannot reach a loopback URL."** It adds that an explicitly enabled tunnel (using a user-supplied `cloudflared` binary) is required to let Arena reach local MCP tools, and labels itself "early-stage OSS … depends on Arena's web application and undocumented runtime behaviour".
- **Official docs are silent on localhost/tunnels:** neither the [Agent Mode help](https://help.arena.ai/articles/5432423882-how-to-use-agent-mode) nor the [coding help](https://help.arena.ai/articles/1655691990-how-to-use-coding-in-agent-mode) mentions localhost, MCP, or tunnels. Absence of documentation + explicit community statement = **no support for localhost preview / localhost MCP**.
- **Implication for clipsmith:** the app binds `127.0.0.1` by default. Arena cannot connect to its MCP endpoint or see the live virtual cursor unless the user publishes a public tunnel, which conflicts with the local-only design. A remote repo/PR workflow could at best review generated composition files, not drive the running local app.

### 3.3 Safety verdict for the landing page

**EXPERIMENTAL — do not put Arena on the landing page as a supported agent.**

Reasons: no official MCP configuration documented; remote sandbox cannot reach localhost; the only local-reach workaround is an early-stage community bridge that automates Arena's web UI and depends on undocumented behavior ([Arena Local Bridge](https://github.com/Gandhara2077/arena-local-bridge)); the master prompt explicitly says "Do not put it on the landing page unless it works".

Recommended wording for internal docs only: "Arena Agent Mode investigated (EXPERIMENTAL); cloud sandbox, no localhost access; not a supported MCP host for clipsmith." Demo only Claude Code, Codex, OpenCode, Antigravity until an Arena integration is actually tested.

---

## 4. Agent MCP config formats, paths, and skill directories

### 4.1 Claude Code

- **MCP config format:** JSON with an `mcpServers` wrapper. Remote HTTP: `claude mcp add --transport http <name> <url> [--header "Authorization: Bearer …"]`. In JSON, `"type": "http"` (alias `streamable-http`) with `url` + `headers`; **a `url` without `type` is a config error and the server is skipped**. Local stdio uses `command` + `args` (+ optional `env`). WebSocket uses `"type":"ws"`. SSE is deprecated. ([MCP docs](https://docs.claude.com/en/docs/claude-code/mcp))
- **Config file paths:**
  - Project (shared): `<project>/.mcp.json` ([MCP docs](https://docs.claude.com/en/docs/claude-code/mcp)).
  - User (all projects): `~/.claude.json`; local scope (current project, current user) is also stored there ([MCP docs](https://docs.claude.com/en/docs/claude-code/mcp)).
  - CLI helper: `claude mcp add-json <name> '<json>' --scope project|user|local`.
  - Notes: project `.mcp.json` servers require workspace trust/approval in a cloned repo; server names must use only letters, numbers, hyphens, underscores ([MCP docs](https://docs.claude.com/en/docs/claude-code/mcp)).
- **Project skills:** `<project>/.claude/skills/<skill-name>/SKILL.md`; personal: `~/.claude/skills/<skill-name>/SKILL.md`; nested/subdir and plugin sources also supported ([Skills docs](https://docs.claude.com/en/docs/claude-code/skills)).
- **Transports:** stdio + Streamable HTTP (`http` / `streamable-http`) + `ws`; SSE legacy ([MCP docs](https://docs.claude.com/en/docs/claude-code/mcp)).

### 4.2 OpenAI Codex (CLI)

- **MCP config format:** TOML, `[mcp_servers.<name>]` tables. Stdio: `command`, `args`, `env`, `env_vars`, `cwd`. Remote: `url` (Streamable HTTP), `bearer_token_env_var`, `http_headers`, `env_http_headers`, `http_headers_helper`, optional OAuth (`auth = "oauth" | "chatgpt"`). Example from docs: `[mcp_servers.figma] url = "https://mcp.figma.com/mcp"; bearer_token_env_var = "FIGMA_OAUTH_TOKEN"`. ([Codex MCP docs](https://developers.openai.com/codex/mcp/))
- **Config file paths:**
  - User/global: `~/.codex/config.toml` (i.e. `$CODEX_HOME/config.toml`) ([MCP docs](https://developers.openai.com/codex/mcp/), [config reference](https://developers.openai.com/codex/config-file/config-reference/)).
  - Project override: `<project>/.codex/config.toml`, **loaded only for trusted projects** ([MCP docs](https://developers.openai.com/codex/mcp/), [config reference](https://developers.openai.com/codex/config-file/config-reference/)).
  - CLI: `codex mcp add <name> --url …`, `codex mcp login <name>`.
- **Project skills:** **`<repo-root>/.agents/skills/<skill-name>/SKILL.md`** (also `$CWD/.agents/skills`, ancestor dirs up to repo root). User: `$HOME/.agents/skills`; admin: `/etc/codex/skills`; bundled system skills are built in. **There is no documented `.codex/skills/` directory** ([Codex skills docs](https://developers.openai.com/codex/skills/)). This is the easiest install-target mistake to make.
- **Transports:** stdio and Streamable HTTP with bearer token / OAuth (CIMD, DCR) explicitly supported ([Codex MCP docs](https://developers.openai.com/codex/mcp/)).

### 4.3 OpenCode

- **MCP config format:** JSON/JSONC under `mcp.servers` (V2); V2 does **not** place server names directly under `mcp`. Local = `{ "type": "local", "command": ["npx","-y","…"], "environment": { … } }` (stdio). Remote = `{ "type": "remote", "url": "https://…/mcp", "headers": { "Authorization": "Bearer {env:MCP_API_KEY}" }, "oauth": false }`. `{env:NAME}` substitution is supported (**not** `$NAME`). CLI: `opencode mcp add <name> --url …` or `opencode mcp add <name> -- <command>`. ([MCP servers guide](https://opencode.ai/docs/mcp-servers/), [config](https://opencode.ai/docs/config/))
- **Config file paths:**
  - Project: `<project>/opencode.json(c)` or `<project>/.opencode/opencode.json(c)` ([config](https://opencode.ai/docs/config/)).
  - Global: `~/.config/opencode/opencode.json(c)` ([config](https://opencode.ai/docs/config/)).
  - System (Windows): `%ProgramData%\opencode`; macOS `/Library/Application Support/opencode`; Linux `/etc/opencode` ([config](https://opencode.ai/docs/config/)).
  - Note: the previously common URL `https://opencode.ai/docs/mcp/` returned HTTP 404 during this research; the current canonical guide is [MCP servers](https://opencode.ai/docs/mcp-servers/).
- **Project skills:** `.opencode/skills/<skill-id>/SKILL.md` (or flat `.opencode/skills/<id>.md`). Global: `~/.config/opencode/skills`. Compatibility sources also scanned: `.claude/skills` and `.agents/skills` (project + global). Extra sources via the `skills` array in any `opencode.json(c)` ([skills guide](https://opencode.ai/docs/skills/)).
- **Transports:** `type: local` = stdio; `type: remote` = **Streamable HTTP** (absolute URL). OAuth is enabled by default for remote; set `oauth: false` when using a static bearer-token header — directly relevant to clipsmith's per-install MCP token ([MCP servers guide](https://opencode.ai/docs/mcp-servers/)).

### 4.4 Google Antigravity (agentic IDE / app / CLI)

- **MCP config format:** JSON file `mcp_config.json` with root `mcpServers` map. Stdio entry: `"command": "node", "args": [...], "env": {...}`. Remote entry: `"serverUrl": "https://…/mcp"` (`url` also accepted) plus `"headers": { "Authorization": "Bearer …" }`. Optional `oauth.clientId`/`clientSecret`, `authProviderType: "google_credentials"`, `enabledTools`, `disabledTools`, `tools.<name>.eager`, `timeoutSeconds`. ([MCP docs](https://antigravity.google/docs/mcp.md))
- **Config file paths:**
  - Global (App, CLI, IDE): `~/.gemini/config/mcp_config.json` ([MCP docs](https://antigravity.google/docs/mcp.md)).
  - Workspace/project: `<workspace>/.agents/mcp_config.json` ([MCP docs](https://antigravity.google/docs/mcp.md)).
  - In the App UI: Customizations → MCP Servers → **Copy Config File Path** ([MCP docs](https://antigravity.google/docs/mcp.md)).
  - SDK auto-discovers the workspace `.agents/mcp_config.json`; cached tool schemas live under `~/.gemini/antigravity/mcp/<server>/` (App/IDE) or `~/.gemini/antigravity-cli/mcp/<server>/` (CLI); OAuth tokens at `~/.gemini/antigravity/mcp_oauth_tokens.json` ([MCP docs](https://antigravity.google/docs/mcp.md)).
- **Project skills:** `<workspace-root>/.agents/skills/<skill-folder>/SKILL.md` (also reads `.agents/skills/` in parent folders up to repo root; backward compatible with `.agent/skills`). Global: `~/.gemini/config/skills/`; CLI also loads `~/.gemini/antigravity-cli/skills/` and `~/.gemini/skills/`; IDE accepts legacy `~/.gemini/antigravity/skills/`. ([Skills docs](https://antigravity.google/docs/skills.md))
  - Skill size limits worth knowing when shipping a generated tool reference: 800 lines / 45 KiB per on-demand read; 24 KB preloaded body limit; 20,000-token aggregate customization budget ([skills docs](https://antigravity.google/docs/skills.md)).
- **Transports:** local `stdio` via `command`; remote **Streamable HTTP only** via `serverUrl`/`url`. Docs explicitly say: "The legacy HTTP+SSE transport and the `httpUrl` field aren't supported." ([MCP docs](https://antigravity.google/docs/mcp.md)) The Python SDK additionally supports programmatic stdio/SSE/HTTP connections ([MCP docs](https://antigravity.google/docs/mcp.md)).

### 4.5 Cross-agent install-target summary

| Agent | MCP config file(s) | MCP format key | Stdio | Streamable HTTP | Project skill directory |
|---|---|---|---|---|---|
| Claude Code | `.mcp.json`, `~/.claude.json` | `mcpServers` + `type: http`/`streamable-http` / `command` | Yes | Yes (`http`, alias `streamable-http`; `ws` also) | `.claude/skills/<name>/SKILL.md` |
| Codex CLI | `~/.codex/config.toml`, `.codex/config.toml` (trusted) | TOML `[mcp_servers.<name>]` with `url` or `command` | Yes | Yes (`url`, bearer/OAuth) | `.agents/skills/<name>/SKILL.md` |
| OpenCode | `opencode.json(c)`, `.opencode/opencode.json(c)`, `~/.config/opencode/opencode.json(c)`, `%ProgramData%\opencode` | `mcp.servers.<name>` with `type: local|remote` | Yes (`local`) | Yes (`remote`) | `.opencode/skills/<name>/SKILL.md` |
| Antigravity | `~/.gemini/config/mcp_config.json`, `<workspace>/.agents/mcp_config.json` | `mcpServers` with `command` or `serverUrl`/`url` | Yes | Yes (Streamable HTTP only; no legacy SSE) | `.agents/skills/<name>/SKILL.md` |

Sources for the summary row above: [Claude MCP](https://docs.claude.com/en/docs/claude-code/mcp), [Claude skills](https://docs.claude.com/en/docs/claude-code/skills), [Codex MCP](https://developers.openai.com/codex/mcp/), [Codex skills](https://developers.openai.com/codex/skills/), [OpenCode MCP](https://opencode.ai/docs/mcp-servers/), [OpenCode config](https://opencode.ai/docs/config/), [OpenCode skills](https://opencode.ai/docs/skills/), [Antigravity MCP](https://antigravity.google/docs/mcp.md), [Antigravity skills](https://antigravity.google/docs/skills.md).

**For `clipsmith install-skill --agent …`:** the four target paths are `.claude/skills/<name>/SKILL.md`, `.agents/skills/<name>/SKILL.md` (Codex), `.opencode/skills/<name>/SKILL.md`, `.agents/skills/<name>/SKILL.md` (Antigravity). Codex and Antigravity share the `.agents/skills` convention, but their **MCP config files are completely different**, so the MCP installer needs separate branches. OpenCode also reads `.agents/skills`, but its own `.opencode/skills` is recommended here because the master prompt targets it.

**For the MCP bearer token:** all four accept a header-based token: Claude `--header "Authorization: Bearer …"` / JSON `headers`, Codex `bearer_token_env_var` or `http_headers`, OpenCode `headers` with `{env:…}` and `oauth: false`, Antigravity `headers.Authorization`. The token should be written by the CLI into the generated agent config, never returned by a tool or printed.

---

## 5. Decisions required from the user (ask once, with defaults)

1. **Gemma TEXT chain:** 3 of 4 IDs are not hosted. Confirm replacing `gemma-4-27b-it`, `gemma-4-12b-it`, `gemma-4-4b-it` with a hosted chain such as `gemma-4-31b-it → gemma-4-26b-a4b-it` (proposal only — no silent change).
2. **TTS display names:** confirm that "Gemini 3.8 TTS" means `gemini-3.8-flash-tts`, and that "Gemini 3.1 Flash TTS" / "Gemini 2.5 Flash TTS" keep their exact `...preview...` IDs.
3. **Groq fallbacks:** confirm using `openai/gpt-oss-120b` / `openai/gpt-oss-20b` / `qwen/qwen3.8-27b` in place of the four deprecated IDs; confirm `qwen/qwen3.8-27b` (multimodal) as the degraded vision replacement for Llama 4 Scout.
4. **Arena:** confirm EXPERIMENTAL/report-only and exclude from the landing page (recommended default).
5. **Quota UX:** confirm the checklist shows actual project limits/429 headers rather than hard-coded "~10 RPD" for Gemini TTS; the Groq 100 RPD / 3.6K TPD values are official and can be shown as published free-plan limits.

---

## 6. Source index (all URLs used)

**Google / Gemini**
- https://ai.google.dev/gemini-api/docs/models
- https://ai.google.dev/gemini-api/docs/rate-limits
- https://aistudio.google.com/llms.txt
- https://aistudio.google.com/docs/pricing.md
- https://aistudio.google.com/docs/speech-generation.md
- https://cloud.google.com/vertex-ai/generative-ai/docs/models
- https://discuss.ai.google.dev/t/ai-studio-generate-speech-gemini-tts-11-3/198051 (community)
- https://discuss.ai.google.dev/t/daily-limit-429-after-10-successful-tts-requests-while-ai-studio-shows-10-100/197642 (community)

**Gemma**
- https://gemma.ai/llms.txt
- https://gemma.ai/models/gemma-4.md
- https://gemma.ai/deployment/gemini-api.md
- https://huggingface.co/collections/google/gemma-4 (official Google collection)

**Groq**
- https://console.groq.com/docs/models
- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/deprecations
- https://console.groq.com/docs/text-to-speech/orpheus
- https://console.groq.com/docs/model/canopylabs/orpheus-v1-english
- https://console.groq.com/docs/model-permissions

**Arena**
- https://arena.ai/agent
- https://arena.ai/blog/agent-mode
- https://arena.ai/blog/connectors-in-agent-mode (snippet only)
- https://help.arena.ai/articles/5432423882-how-to-use-agent-mode
- https://help.arena.ai/articles/1655691990-how-to-use-coding-in-agent-mode
- https://github.com/Gandhara2077/arena-local-bridge (third-party, community)
- https://html.duckduckgo.com/html/?q=%22Arena%22+%22agent+mode%22 (discovery search)
- https://www.bing.com/search?q=%22Arena+agent+mode%22 (ambiguity check)

**Agents**
- https://docs.claude.com/en/docs/claude-code/mcp
- https://docs.claude.com/en/docs/claude-code/skills
- https://developers.openai.com/codex/mcp/
- https://developers.openai.com/codex/config-file/config-reference/
- https://developers.openai.com/codex/skills/
- https://opencode.ai/docs/mcp-servers/
- https://opencode.ai/docs/config/
- https://opencode.ai/docs/skills/
- https://opencode.ai/llms.txt
- https://antigravity.google/docs/mcp.md
- https://antigravity.google/docs/skills.md
