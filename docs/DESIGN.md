---
version: alpha
name: Tabitha Poster
description: Landing page identity for the Tabitha browser extension. A 1950s advertising plate derived from assets/github-banner.png. Scope is sites/index.html only — the extension UI has its own token set in uno.config.ts.
colors:
  pine: "#2c7a6b"
  pine-deep: "#0e5d51"
  pine-dark: "#0a3f37"
  cream: "#f6e3be"
  cream-dim: "#dcc79f"
  paper: "#fbf6e9"
  paper-alt: "#f0ead7"
  tomato: "#cf4630"
  ink: "#101a17"
  ink-soft: "#4a5b55"
  ink-faint: "#7f8d87"
  mint: "#60cdb5"
  mint-light: "#8fe3d0"
  ochre: "#b8801e"
typography:
  wordmark:
    fontFamily: Lobster Two
    fontSize: clamp(62px, 12.5vw, 132px)
    fontWeight: "700"
    fontStyle: italic
    lineHeight: "0.92"
    letterSpacing: 0.005em
  display-xl:
    fontFamily: Oswald
    fontSize: clamp(28px, 4.4vw, 42px)
    fontWeight: "600"
    lineHeight: "1.06"
    letterSpacing: 0.005em
    textTransform: uppercase
  display-md:
    fontFamily: Oswald
    fontSize: 19px
    fontWeight: "500"
    letterSpacing: 0.05em
    textTransform: uppercase
  tagchip:
    fontFamily: Oswald
    fontSize: clamp(15px, 2.6vw, 24px)
    fontWeight: "600"
    letterSpacing: 0.13em
  eyebrow:
    fontFamily: Oswald
    fontSize: 13px
    fontWeight: "500"
    lineHeight: "1"
    letterSpacing: 0.22em
    textTransform: uppercase
  button:
    fontFamily: Oswald
    fontSize: 15px
    fontWeight: "500"
    letterSpacing: 0.09em
    textTransform: uppercase
  body-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: "400"
    lineHeight: "1.55"
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: "400"
    lineHeight: "1.6"
  micro-label:
    fontFamily: ui-monospace
    fontSize: 10px
    fontWeight: "400"
    letterSpacing: 0.13em
    textTransform: uppercase
  code:
    fontFamily: ui-monospace
    fontSize: 13px
    fontWeight: "400"
    lineHeight: "1.7"
rounded:
  xs: 3px
  sm: 5px
  DEFAULT: 9px
  md: 10px
  lg: 12px
  xl: 14px
  full: 999px
spacing:
  unit: 4px
  container-max: 1120px
  gutter: 20px
  plate-padding-y: 44px
  plate-padding-x: 38px
  plate-gap: 78px
components:
  plate:
    backgroundColor: transparent
    borderWidth: 2.5px
    borderColor: "{colors.ink}"
    rounded: "{rounded.xl}"
    boxShadow: 0 0 0 3px {colors.cream}, 0 0 0 5.5px {colors.ink}
    padding: "{spacing.plate-padding-y} {spacing.plate-padding-x}"
  plate-paper:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  plate-deep:
    backgroundColor: "{colors.pine-deep}"
  wordmark:
    textColor: "{colors.paper}"
    typography: "{typography.wordmark}"
    textShadow: 3px 3px 0 {colors.ink}, 4px 4px 0 {colors.ink}, 7px 7px 0 rgba(207, 70, 48, 0.5)
  tagchip:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    typography: "{typography.tagchip}"
    borderWidth: 2.5px
    borderColor: "{colors.ink}"
    rounded: "{rounded.DEFAULT}"
    boxShadow: 4px 4px 0 rgba(10, 26, 23, 0.45)
    padding: 7px 20px 6px
  button:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    borderWidth: 2.5px
    borderColor: "{colors.ink}"
    rounded: "{rounded.DEFAULT}"
    boxShadow: 4px 4px 0 {colors.ink}
    padding: 12px 22px
  button-hover:
    transform: translate(2px, 2px)
    boxShadow: 2px 2px 0 {colors.ink}
  button-solid:
    backgroundColor: "{colors.tomato}"
    textColor: "{colors.paper}"
  button-disabled:
    backgroundColor: rgba(246, 227, 190, 0.14)
    textColor: "{colors.cream-dim}"
    borderColor: rgba(16, 26, 23, 0.55)
    cursor: not-allowed
  eyebrow:
    textColor: "{colors.paper}"
    typography: "{typography.eyebrow}"
  eyebrow-on-deep:
    textColor: "{colors.mint-light}"
  eyebrow-on-paper:
    textColor: "{colors.tomato}"
  device:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    borderWidth: 2.5px
    borderColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    boxShadow: 10px 10px 0 rgba(10, 26, 23, 0.4), 0 0 0 3px {colors.cream}
  session-row:
    borderColor: "{colors.paper-alt}"
    padding: 10px 0
  session-row-hover:
    backgroundColor: "{colors.paper-alt}"
  session-row-selected:
    backgroundColor: "#dfeae4"
  session-band:
    width: 5px
    rounded: 0 {rounded.xs} {rounded.xs} 0
  badge-disc:
    backgroundColor: "{colors.pine-deep}"
    textColor: "{colors.cream}"
    borderWidth: 3px
    borderColor: "{colors.cream}"
    rounded: "{rounded.full}"
    width: 92px
    height: 92px
  keycap:
    backgroundColor: "{colors.cream}"
    textColor: "{colors.ink}"
    typography: "{typography.micro-label}"
    rounded: "{rounded.sm}"
    borderBottom: 2px solid rgba(10, 26, 23, 0.5)
    padding: 6px 7px
  code-block:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream}"
    typography: "{typography.code}"
    rounded: 8px
    padding: 14px 16px
  step-number:
    backgroundColor: "{colors.tomato}"
    textColor: "{colors.paper}"
    rounded: "{rounded.full}"
    width: 34px
    height: 34px
---

## Brand & Style

1950s magazine ad derived from `assets/github-banner.png` — the banner is source of truth: pine-teal ground, halftone dots, cream paper, tomato accent, heavy black keylines, brush-script wordmark, four-point sparkles, circular badge icons.

**The poster is the ad, the paper is the product.** Teal surfaces = marketing; cream paper surfaces = the software. Mirrors the extension's `--page` ground vs `--panel` popup, so page and product read as one thing.

Audience: developers and heavy-tab users arriving from GitHub. One job: explain Tabitha, get them to build it. Extension is `0.1.0` `ALPHA` with no store listing — the page stays honest about that.

## Colors

Sampled from the banner, reconciled with the extension's tokens. Hex values in front matter.

- **Pine** — page ground (banner teal).
- **Pine-deep** — plate fills, badge discs. Is the extension's `--accent`, tying page to product.
- **Pine-dark** — footer band, halftone dots.
- **Cream** — poster ink: keylines, chips, buttons, text on deep plates and footer.
- **Paper** — product surfaces (cream panel = "this is the software"). Also text on plain pine, where cream falls under 4.5:1.
- **Tomato** — banner's polka-dot red. The one accent, sparingly: primary CTA, eyebrows on paper, step numbers, footer heart.
- **Ink** — every keyline and hard offset shadow. Near-black, never pure black.
- **Mint** — from `assets/logo-glyph.svg`. Focus rings, checkmarks, code comments.
- **Mint-light** — eyebrows on pine-deep plates (5.2:1).
- **Ochre** — ALPHA warning badge and one tag band. The only warning colour.

## Typography

One job per family:

- **Lobster Two** bold italic — wordmark only (the banner's sign-painter script). Stacked offset shadow — two ink layers, then translucent tomato — reproduces the letterpress feel.
- **Oswald** — condensed poster gothic: every headline, eyebrow, section label, button, badge title. Always uppercase; positive letter-spacing widens as type shrinks, `0.005em` at display up to `0.22em` on eyebrows.
- **Inter** — all body copy; the face the extension ships.
- System mono `ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas`, no font file — every micro-label, count, keycap, domain, code block. Mirrors the extension's fontless `.facts` / `.label` classes.

## Layout & Spacing

- Single column, `1120px` max, `20px` gutters.
- Every section is a **plate**: bordered card on the teal ground, `78px` apart. No multi-column page grid; two-column layouts live inside a plate and collapse to one below `900px`.
- Loose 4px unit, not mechanically scaled. Plate padding `44px / 38px` desktop, `34px / 22px` below 900px, `26px / 16px` below 520px.
- Section order is the reading path — don't reshuffle: hero → four badges → lazy restore → shortcuts → privacy → install → footer band.
- Plates alternate ground (transparent teal, deep teal, cream paper); no two adjacent plates share a surface.

## Elevation & Depth

Printed, not atmospheric: no blurs, gradients-as-shadows or glassmorphism. Every shadow has `0` blur.

1. **Ground** — pine fill + fixed halftone dot field (`radial-gradient` dots, `9px` pitch, masked to fade from top-left) + fixed SVG `feTurbulence` grain at `0.16` opacity. Both `position: fixed`, `pointer-events: none`, behind everything.
2. **Plates** — the banner frame: `2.5px` ink border, then `3px` cream ring and `5.5px` ink ring via stacked `box-shadow`. Most identifying element — reproduce exactly.
3. **Objects on a plate** — hard offset shadows: `4px 4px 0` buttons and chips, `10px 10px 0 rgba(10,26,23,.4)` popup replica. Buttons translate `2px 2px` on hover and shrink their shadow to match (pressed look).

## Shapes

Modest mid-century sign rounding, not pill-shaped modern UI: plates `14px`, popup replica `12px`, buttons and chips `9px`, small controls `5px`, session tag rail `3px`. Fully round: four badge discs, install step numbers, pills, footer band.

Four-point sparkle — the recurring mark, from the banner; scatter sparingly, hero only: `M12 0c.9 6.2 4.9 10.2 11.1 11.1C16.9 12 12.9 16 12 22.2 11.1 16 7.1 12 .9 11.1 7.1 10.2 11.1 6.2 12 0Z`.

Icons: hand-authored inline SVG, `24 24` viewBox, `fill: none`, `stroke: currentColor`, `stroke-width: 1.6–1.9`, round caps and joins — matches `public/icons/*.svg`. No icon font, no icon CDN.

## Components

### Hero popup replica

Signature element: hand-built HTML/CSS replica of the real popup, never a screenshot. Stays faithful to `src/core/components/popup/`:

- 5px tag rail left of every session row (`Session.svelte`).
- Mono `.facts` row: `4 windows · 118 tabs · 2 hours ago · WORK`, `·` separators at 50% opacity.
- Search matches highlighted via `<mark>` on the accent fill.
- Selected row tinted; others tinted only on hover.
- Four action icons — restore, rename, tag, delete — at `opacity: 0`, revealed on row hover (reproduces `group-hover:flex`).

Sample data plausible and consistent: header counts = sum of rows; autosave row titled and tagged `Autosave` (what `src/background/background.ts` writes).

### Plates and eyebrows

Every plate opens with an eyebrow — short uppercase Oswald line: paper on pine, mint-light on pine-deep, tomato on paper — then an uppercase Oswald `h2`. Eyebrows state something true about the content, not decoration.

### Buttons

Cream fill, ink keyline, hard offset shadow, uppercase Oswald, inline 18px SVG. Primary CTA tomato-filled. Store-listing buttons are **disabled placeholders** — `Soon` pill, `cursor: not-allowed`, no link until listings exist.

### Motion

- One hero load: session rows deal in left-to-right, 90ms stagger, then the tab column fades in.
- Plates lift `16px` on scroll via `IntersectionObserver`, once each.
- Sparkles twinkle on a slow loop. Row hover reveals action icons.
- All motion inside `@media (prefers-reduced-motion: no-preference)`. JS off or `IntersectionObserver` missing → full page visible (script adds `.in` to all targets immediately).

## Do's and Don'ts

**Do**

- One self-contained `sites/index.html`; inline all CSS and JS.
- Network loads: Google Fonts only (Inter, Lobster Two, Oswald).
- Verify every factual claim against source: shortcut counts → `README.md`, palette commands → `CommandPalette.svelte`, permissions → `tools/constants.ts`, session naming → `src/background/background.ts`.
- Keep the ALPHA / export-before-update warning visible in the hero.
- Wide content (code blocks, popup replica) in its own `overflow-x: auto` container — body never scrolls sideways.
- Keep `:focus-visible` outlines, semantic landmarks, `aria-label` on figure-like code blocks.

**Don't**

- Gradients as decoration, glassmorphism, blurred shadows, gradient text.
- Emoji as icons, or decorative emoji anywhere.
- A fourth webfont or a fifth palette hue — new colours dilute the banner match.
- Replace the popup replica with a screenshot or stock browser mockup.
- `01 / 02 / 03` markers on anything not a real sequence. Install steps are the only numbered list.
- Invented statistics, testimonials, user counts or changelog — pre-1.0, no users.
- Links to store listings, a roadmap, or docs pages not committed to the repo.
- An icon library, CSS framework or JS CDN.
