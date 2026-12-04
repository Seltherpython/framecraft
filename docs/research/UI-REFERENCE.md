# UI reference notes — Phase A

Source: the two attached reference screenshots (home screen, project screen), visually inspected. Rule from the master prompt: copy the **layout and mood**, not the branding. framecraft gets its own name and logo; the reference product's name must never appear in a user-facing surface.

## Shared look

- Warm charcoal canvas and panels, not pure black. Panel surfaces are a shade lighter than the page, with a very subtle border.
- One mint accent used for active states, badges, buttons, focus and the playhead. Mostly white and muted-grey type.
- Panels are generously rounded. Spacing is wide and calm; there is no dense dashboard chrome.
- Type is a clean sans stack with confident weight on headings. No gradients, glows, emoji labels or decorative blobs.

## Home screen structure

- **Top bar:** original framecraft logo at left. Right side holds a few product-area links with small icons (our equivalents: agent setup skills / effects library / remix).
- **Three columns:** a narrow icon rail; a project sidebar; a chat column; plus a wide discovery column.
- **Sidebar:** workspace switcher, Home with a pending badge, a Brand entry, a Projects group with a search control, a recent project with a relative time, and All projects. Pinned bottom: Settings (and Setup Checklist chip). *Omitted in framecraft:* Team space, Free/paid plan badge, and user avatar/account menu (no accounts, no hosted mode).
- **Chat column:** panel header with the agent name and a mint-outlined "Needs you (1)" chip, a "Show earlier messages" link, the welcome bubble, and a composer with an "Ask … or @ a video…" placeholder, a `+ Add` button, an `Effort` dropdown (replacing `Budget` — signals depth to the connected agent), and a `Send ->` button. Footer line: "We'll create a project when you're ready."
- **Discovery column:** a wide hero card with a short punchy headline, one-line subtext and one primary CTA, with carousel position dots. Below it, a section heading, one descriptive sentence, a "Try now" link, and a horizontal carousel of vertical video thumbnails with previous/next arrows.
- framecraft mapping: the composer is the Edit/Create entry point; the gallery is recent real projects, never sample cards; the hero is a real demo artifact produced by the app in Phase B M5.

## Project screen structure

- **Top bar:** logo, `< Home / <Project Title>` breadcrumb, agent-status / setup-checklist chip, overflow menu, notifications, and a prominent white pill `Export` button at top-right. *Omitted in framecraft:* "Talk to the team", "Only invited people", and "Share" (local-only, no accounts/cloud).
- **Left column:** icon rail, then an agent/comment tab pair. The feed shows streamed agent messages, a divider marking "cut ready for review", and a "Ready to export? / Ask for changes" action pair. Bottom is a message box for talking to the agent.
- **Center:** Plan / Cut tabs, a version label with duration, aspect-ratio toggle (16:9 and 9:16), the player canvas, and a control strip with a "Note for the agent" chip (with a keyboard shortcut), play, time readout, volume and fullscreen.
- **Bottom:** a full-width Timeline panel with a hint about drawing across a stretch to talk about it, a dotted background, and a panel toggle.
- framecraft mapping: Plan is the storyboard the user approves; Cut holds versions v1, v2… on a dotted version canvas with a generating card; the timeline holds real scene blocks, thumbnails and a real waveform. The status chip is the setup checklist; the feed is the live agent view with actor legend, Pause and Take over always visible.

## Decisions to carry into the build

1. Keep the three-column-plus-rail geometry on desktop; collapse the sidebar into the rail on narrow widths.
2. The agent feed and the note box stay visible in every project view — this is the core agent-first affordance. The agent's live cursor must look visually distinct from the default OS/user cursor (e.g., mint-accented pointer with a compact agent badge/label).
3. Export and the checklist chip stay top-right; the agent status chip and actor legend sit near the top bar.
4. Version canvas uses a dotted background; a generating card appears only while a real job is running.
5. No invented thumbnails, fake waveforms, fabricated captions or placeholder media at any point. Empty states are explicit and quiet.
6. Apply `frontend-design` and `impeccable` when shaping the first real UI, then `unslop-ui` to remove generated-looking tells. Match the reference's restraint rather than its branding.
