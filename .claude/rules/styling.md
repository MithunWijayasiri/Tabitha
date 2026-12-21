---
paths:
  - "src/**/*.svelte"
  - "src/**/*.css"
  - "uno.config.ts"
---

# Styling

UnoCSS. Theme colors = HSL triplets in `src/core/styles/global.css`, mapped 1:1 in `uno.config.ts`.

Semantic tokens, not a numeric scale — never reintroduce `surface-1..6`:

- Surfaces: `page` / `panel` / `panel-alt` / `line`
- Text: `ink` / `ink-muted` / `ink-faint`
- Accent: `accent` / `accent-focus` / `accent-soft` / `accent-content`
- Other: `ochre` / `success` / `danger` / `link` / `tooltip`

Light only — no dark palette, `.dark` or `darkMode` setting (removed deliberately).

Fonts: `font-sans` Inter, `font-display` Oswald (`h1`/`h2`), `font-mono` system stack for `.label` micro-labels and counts.

Shared classes: `.label` → `global.css`. `.facts`/`.rule`/`.tool` → `popup.css`, imported only by popup — anything options needs goes in `global.css`.
