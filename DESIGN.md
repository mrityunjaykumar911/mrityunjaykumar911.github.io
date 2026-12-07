---
version: 2
name: mrityunjaykumar911-site
description: An engineering portfolio read in thirty seconds by people who build AI infrastructure, laid out like a product page. The name is the product and leads the page; the claim is its one-line tagline. Full-bleed bands (black, parchment, white) separate the chapters, cards share one radius, and blue marks what you can click.

colors:
  paper: "#f5f5f7"        # parchment band (work, contact) and cards on the white band
  surface: "#ffffff"      # white band (writing) and cards on parchment
  night: "#000000"        # black bands: the hero and Background
  night-ink: "#f5f5f7"    # headings on black
  night-soft: "#a1a1a6"   # body text on black (8.4:1)
  night-bar: "#161617"    # the sticky bar, solid
  ink: "#1d1d1f"          # headings and body text on light bands
  ink-soft: "#6e6e73"     # secondary text (4.6:1 on paper)
  ink-meta: "#424245"     # card body text
  line: "#d2d2d7"
  accent: "#0066cc"       # links and focus on light bands
  accent-focus: "#0071e3" # filled action pills
  accent-on-dark: "#2997ff" # links and focus on black
  tagline: "#2997ff -> #5ac8fa"  # the one gradient: the hero claim, end to end

typography:
  family: "-apple-system, BlinkMacSystemFont, 'Inter Variable', system-ui, sans-serif"  # SF Pro on Apple devices, Inter elsewhere
  name: { size: "clamp(48px, 7.4vw, 96px)", weight: 600, lineHeight: 1.02, letterSpacing: -0.045em }
  tagline: { size: "clamp(28px, 3.6vw, 48px)", weight: 600, lineHeight: 1.1, letterSpacing: -0.035em }
  section: { size: "clamp(36px, 5vw, 56px)", weight: 600, lineHeight: 1.07, letterSpacing: -0.035em }
  lead-card-title: { size: "clamp(30px, 3.8vw, 48px)", weight: 600, lineHeight: 1.08 }
  card-title: { size: 26px, weight: 600, lineHeight: 1.15, letterSpacing: -0.025em }
  lead: { size: 21px, weight: 400, lineHeight: 1.45 }
  body: { size: 17px, weight: 400, lineHeight: 1.5, letterSpacing: -0.011em }
  caption: { size: 15px, weight: 400 }
  weights: [400, 600]  # 500 is deliberately absent

rounded:
  card: 28px              # every card and tile; never mix radii
  pill: 980px             # filled actions only (résumé, email)

elevation:
  flat: "no resting shadow anywhere; cards separate from their band by surface colour alone"
  opaque: "{colors.night-bar} solid + backdrop-filter: saturate(180%) blur(20px); sticky bar only"
  hover: "a card lifts 4px while its link is hovered; no shadow"

motion:
  load: "every landing that is not a page transition, CSS, ends by 1.3s: the bar slides in, the portrait opens in a circle, the name rises one word after another (no clipping masks, so no frame shows half a word), then the claim, intro and actions fade up (cubic-bezier(0.16, 1, 0.3, 1))"
  navigate: "cross-document View Transitions: header and portrait are shared and morph; the new page opens in a circle from the tapped point (600ms, ease-in-out); no hero entrance on arrival"
  press: "links and pills scale to 0.97 on :active"
  scroll: "sections and cards rise in once (fade, 32px, slight scale) the first time any part is on screen; items that arrive together stagger by 80ms; anything scrolled past unseen is shown at once. A 2px blue bar under the sticky bar tracks reading progress (scroll-driven, CSS only). Targets are listed once in src/lib/reveal.ts"
---

## Overview

The homepage reads like a product page. The name is the product, so it leads: portrait, name,
then the claim as a one-line tagline, one sentence of intro, one primary action (the résumé) and
one text link (the research). On the homepage a one-line strip above the bar points at the newest
published item (`research.latest` in `resume.yaml`).
Each chapter after that sits on its own full-bleed band: what I have built (parchment, bento of
white cards), what I write (white, bento of parchment cards), the background (black, centred),
and contact (parchment). There is no figures card: claims are made in words, and proof is one
click away in the résumé and the papers.

## Bands and depth

Depth comes from these, and nothing else:

1. **Bands.** Each section paints a full-bleed colour with `border-image` (`.band` in
   `global.css`), so the section keeps the content width and its structure, and the reveal
   selectors in `src/lib/reveal.ts` still match. Black bands open and close the story.
2. **Surface change inside a band.** White cards on parchment, parchment cards on white.
3. **The opaque sticky bar.** Near-black and solid, so no page text shows through it. Anchors
   land below it (`scroll-padding-top: 96px`), so it never covers a heading or a focused element.

No card casts a shadow at rest. A lead card is marked by size (it spans the row), never by colour.

## Rules

- Blue marks something you can click. The hero claim is the one exception: it carries the
  tagline gradient as a whole line, with no word set apart from the rest.
- No highlighted words inside a headline. No all-caps labels. No middle-dot label chains.
- Filled pills are for actions only: the résumé (in the bar and the hero) and email (in Contact).
  Every other link is plain blue text.
- Two type weights in practice: 400 for reading, 600 for headings.
- Headings use `text-wrap: balance`. Curly quotes and apostrophes in copy (`’`, `“ ”`).
- A whole card is one target: its link stretches over it. A link inside card text sits above it.
- Motion happens on landing, on scroll (a one-time rise-in per section and card, plus the reading
  bar) and on page change. Nothing loops and nothing moves once it has arrived; reduced motion
  disables all of it (`tests/e2e/hero-motion.spec.ts`).
- Content is never held back without a way out: without JavaScript, with reduced motion, or in
  print, every section is simply there, and a jump past unseen content shows it at once. In print,
  bands drop away to ink on white.
- Motion is opt-in: the static state is the default, and animations and movement transitions are
  declared inside `@media (prefers-reduced-motion: no-preference)`. No global 0.01ms override;
  color transitions stay on for everyone.
- Only elements that look the same on both pages are shared in a page transition. The headline differs
  between pages, so it is not shared; a portrait scrolled off screen is unshared before leaving.
- Every figure on the page must already appear on the published résumé.
- The email address is never printed on the page; the Email action builds its `mailto:` in script.
- The e2e suite enforces these rules (`tests/e2e/site.spec.ts`, `tests/e2e/slop.spec.ts`): one
  family, the sticky opaque bar, the bands, no resting shadows, one radius, the bento layout.

## Sources

- Surfaces, type ladder and product-page structure follow the Apple analysis in
  [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md/tree/main/design-md/apple) (MIT).
- Interface details (focus, motion, typography, touch) are reviewed against
  [Vercel's Web Interface Guidelines](https://vercel.com/design/guidelines); run
  `/web-interface-guidelines src/components` in Claude Code (command in `.claude/commands/`).
- Anti-template rules (quiet hover and press) come from
  [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) (MIT). It is about 40 MB with its
  scripts, so it is not vendored here. Install it per machine:
  `npx skills add https://github.com/Leonxlnx/taste-skill --skill "design-taste-frontend"`.
