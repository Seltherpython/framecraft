# UPSTREAM.md — Render Engine Pin & Integration Records

This document tracks the upstream render engine integration, pinned commit, license requirements, and patch boundaries in accordance with `AGENTS.md`.

---

## 1. Upstream Pin

- **Repository:** `https://github.com/heygen-com/hyperframes`
- **Pinned Commit:** `f1d035389c0073a30467fc56a2d94a91407c19ed`
- **Release Version:** `@hyperframes/{core,engine,producer}@0.10.11`
- **Commit Subject:** `fix(engine): webm and mov exports carry the same bt709 colour tags as mp4 (#9362)`
- **Node Requirement:** `>=22.19.0`
- **License:** Apache License 2.0 (Copyright 2026 HeyGen, Inc.)

---

## 2. Integration Boundary

Per Rule 7 of `AGENTS.md`:
> "One engine boundary. Only `src/engine/` imports the render engine. Keep Apache headers, modification headers and `docs/UPSTREAM.md` current. Pin upstream; never track `main`."

- All imports of the render engine are strictly isolated to `src/engine/index.ts`.
- The engine runs **strictly in-process and local-first**.
- Network access during composition rendering is completely restricted by enforcing `process.env.PRODUCER_RESTRICT_PAGE_NETWORK = 'true'`.
- Upstream cloud packages, Studio UI, Lambda renderers, telemetry, and external CDNs are excluded.

---

## 3. Neutral Wording & Shipped Surfaces

Per Rule 8 of `AGENTS.md`:
> "Neutral user-facing wording. Say 'the render engine' and 'composition'. Never put the upstream product name in UI, MCP tools, CLI output, errors, landing site, README, package metadata or exported metadata. `scripts/check-slop.sh` enforces this."

- The app UI, CLI output, error messages, MCP tool descriptions, and marketing pages refer neutrally to "the render engine", "the studio", and "compositions".
- `scripts/check-slop.sh` runs as a CI verification gate checking source files, built bundles, and npm package manifests.

---

## 4. Modifications & Notices

- **Modified Files:** `src/engine/index.ts` adapts the render engine's job execution API to framecraft's Project data model, live HTML canvas generator, and local FFmpeg post-processing.
- **Licensing & Credits:** The Apache 2.0 license and attribution are preserved in `NOTICE`. GSAP Standard License terms are flagged.
