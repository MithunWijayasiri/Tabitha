---
paths:
  - "extension/src/**/*.svelte"
  - "extension/src/**/*.css"
  - "extension/uno.config.ts"
---

# Styling

UnoCSS. Theme colors = HSL triplets in `src/core/styles/global.css`, mapped 1:1 in `uno.config.ts`.

Semantic tokens, not a numeric scale — never reintroduce `surface-1..6`:

- Surfaces: `page` / `panel` / `panel-alt` / `line` / `keyline` / `field`
- Text: `ink` / `ink-muted` / `ink-faint`
- Accent: `accent` / `accent-focus` / `accent-soft` / `accent-content`
- Tags: `--tag-bg` / `--tag-ink` / `--tag-band` hold saturation + lightness per theme, not in `uno.config.ts`; `settings.tags` stores only a hue, picked by `tagHue()` from `tagHues`. No user-chosen tag colours. `sites/` popup demo copies these values.
- Other: `ochre` / `success` / `danger` / `danger-focus` / `danger-content` / `link` / `link-focus` / `tooltip` / `tooltip-content`

Themes: `system` (default), `light` (warm cream), and `dark` (neutral near-black charcoal) via `settings.theme`, plus optional `#rrggbb` `settings.accentColor`. `bindTheme()` (`src/core/utils/theme.ts`) sets `data-theme="light" | "dark"` and custom `--accent*` overrides on `<html>`; dark defaults live under `:root[data-theme="dark"]` in `src/core/styles/global.css`.

Fonts: `font-sans` Inter, `font-display` Oswald (`h1`/`h2`), `font-mono` system stack for `.label` micro-labels and counts.

Settings page scale: 16px titles, 14px hints, 40px controls. Every setting sits in a `Row` inside a `Section`.

Shared classes: `.label`, `.tag-color` → `global.css`. `.btn`/`.field` → `options.css`, imported only by options. `.facts`/`.rule`/`.tool` → `popup.css`, imported only by popup — anything both need goes in `global.css`.
