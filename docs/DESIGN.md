---
name: Tabitha poster
description: Landing page design. Scope is sites/ only; the extension UI has its own tokens in extension/src/core/styles/global.css.
colors:
  marigold: "#f4b52e"
  marigold-lit: "#f9c85c"
  cream: "#fbebcb"
  tomato: "#c23822"
  sky: "#93c8de"
  steel: "#24557a"
  ink: "#17120e"
typography:
  sign: Sofia Sans Extra Condensed 800-900, uppercase
  script: Yellowtail
  body: Sofia Sans
---

## Idea

1950s printed advertising: enamel shop signs, posters, magazine coupons. README banner (`.github/assets/github-banner.png`) uses the same look: 1680x760 PNG shown at 840 wide (GitHub README column), transparent outside the frame → must work on light and dark GitHub.

- Old outside, modern inside: page = advertisement, popup demo = real current extension UI. Never make the popup look old.
- "Retro" means print and signage. Nothing from old computers: no OS windows, pixel fonts, bevels, title bars.
- No green ground. Pine green appears only inside the popup demo, as the extension's own accent.

## Plates

Page = stack of `Plate.astro` signs on an ink wall. Frame: cream border, ink keyline, rounded corners, four screws, faint speckle, glare band tied to scroll.

| Plate | Ground | Main piece |
| --- | --- | --- |
| Hero | marigold sunburst | mascot, wordmark, tabs flying into her folder |
| Inside | sky sunburst | working popup, typewriter keys |
| Features | polka-dot cloth, cream card | four banner medallions |
| Restore | tomato sunburst | bulb sign, one bulb per tab |
| Privacy | ink | three hanging signs |
| Install | marigold sunburst | cut-out coupon |

Neighbouring plates never share a ground.

## Lettering

- `Headline.astro` for every section title: script line on top, block letters with an ink drop side below, tilted -3deg. Block line stays under about four words.
- `--letters` sets block colour, `--drop` the side colour.
- Wordmark = `Wordmark.astro`, vector traced from the original green banner. Never retype it in a font.
- Sentences use the body font, never script or caps.
- Inter and Oswald only inside the popup demo.

## Art

`src/assets/` comes from the original green banner (`git show 8de49f8:assets/github-banner.png`): mascot cut out of the ground, medallions cropped. Teal parts recoloured to blue. Mascot is stacked twice in the hero; the top copy is clipped to the front folder so tabs drop in behind it → replacing the image requires new `clip-path` points.

Keylines 3-4px ink. Shadows hard, no blur. Exception: glow on lit bulbs.

## Popup demo

- `Popup.astro` + `scripts/popup-view.ts` mirror `extension/src/core/components/popup/`. UI change there → update here.
- Icons load from `extension/public/icons/`, shortcuts from `extension/src/core/constants/keymap.ts`.
- Shortcuts act only while the plate crosses the middle of the viewport.

## Motion

- Motion answers an action or shows how the product works. Ambient motion: hero sunburst, sparkles, scissors only.
- `prefers-reduced-motion` → states change instantly, nothing loops.
- Scroll-linked effects are enhancements; page is complete without `animation-timeline`.

## Copy

- Plain words, short sentences. Every claim must match the code: permissions → `extension/tools/constants.ts`.
- Tabitha doesn't close tabs on save → hero keeps save and close as separate steps.
- No invented users, reviews or numbers. Example sessions live in `src/data/sessions.ts`.
- Never print a version number. `src/data/product.ts` reads the newest release's download links at build time.
