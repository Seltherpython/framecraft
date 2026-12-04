---
name: style-library
description: Use when adding, editing, or selecting a visual style or video-type playbook, when generating a custom style from a user description or reference images, or when changing how style definitions are injected into model prompts. Invoke it for anything under config/styles or config/playbooks. The library is 2D only, and these files are prompt knowledge rather than application state.
---

# Style Library (framecraft)

Styles are structured prompt knowledge, not code and not project state. One schema for every style keeps injection predictable and lets a custom style be generated from a description or reference images without special cases.

## One schema

```
id, name, summary, palette, typography, layout rules, motion language,
transition set, asset rules, do, don't, build hints, sample prompt fragment
```

Keep every field present, even when the value is short. An empty `do` or `don't` is a bug in the definition, not a stylistic choice.

## Starter styles (2D only — no 3D)

professional/corporate, minimal clean, dark tech/glass (flat), 16-bit pixel, paper cut-out, whiteboard/doodle, neo-brutalist, retro VHS, kinetic typography, flat vector illustration.

Video-type playbooks live separately in `config/playbooks/`: product demo, YouTube video, explainer/infographic, social short, ad/promo, motion graphics, tutorial, other. A playbook answers "what scenes does this kind of video need"; a style answers "how does it look and move".

## Custom styles

Ask the connected agent to generate a schema-shaped definition from the user's text or reference images. framecraft owns no model, so all generation happens in the agent. Validate the result against the zod schema; allow one repair retry by the agent, then ask the user. Show the generated style as a choice card before it is used. Never invent a style silently when a reference was provided but could not be read — say what was unclear.

## Injection

The library is injected into the connected agent's prompt context when it calls planning tools. Keep the injected block byte-stable so the agent's own context caching works. Use the `sample prompt fragment` as the canonical example of the style's voice. Context budget matters: a playbook plus one style should fit without crowding out storyboard content.

## Rules

- Two-dimensional only. Reject 3D requests by explaining the 2D equivalent rather than pretending.
- No image generation. Assets are user-supplied or drawn in code by the render engine.
- No music generation. Music is user-uploaded only.
- Style changes are versioned with the project version so a revision can be reproduced.
- Never name the render engine in a style name, summary, or user-visible prompt fragment.
