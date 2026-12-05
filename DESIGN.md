---
version: 1
name: mrityunjaykumar911-site
description: An engineering portfolio read in thirty seconds by people who build AI infrastructure. Apple-derived surfaces and type, one blue accent for links, and depth from surface change, an opaque sticky bar, and a single shadow under the one featured object. The claim is the largest thing on the page; published figures sit beside it.

colors:
  paper: "#f5f5f7"        # page canvas (parchment)
  surface: "#ffffff"      # cards and tiles
  ink: "#1d1d1f"          # all headings and body text
  ink-soft: "#6e6e73"     # secondary text (4.6:1 on paper)
  line: "#d2d2d7"
  hairline: "rgba(0, 0, 0, 0.08)"
  accent: "#0066cc"       # links and focus only; no second accent exists
  accent-focus: "#0071e3"
  accent-on-dark: "#2997ff"
  frost: "#f5f5f7"             # solid; the sticky bar is opaque so page text never shows through

typography:
  family: "-apple-system, BlinkMacSystemFont, 'Inter Variable', system-ui, sans-serif"  # SF Pro on Apple devices, Inter elsewhere
  hero: { size: 64px, weight: 600, lineHeight: 1.07, letterSpacing: -0.028em }
  card-figure: { size: 40px, weight: 600, lineHeight: 1.1, letterSpacing: -0.022em }
  section: { size: 30px, weight: 600, lineHeight: 1.2, letterSpacing: -0.03em }
  card-title: { size: 26px, weight: 600, lineHeight: 1.15, letterSpacing: -0.025em }
  lead: { size: 19px, weight: 400, lineHeight: 1.44 }
  body: { size: 17px, weight: 400, lineHeight: 1.47, letterSpacing: -0.011em }
  caption: { size: 15px, weight: 400 }
  weights: [400, 600, 700]  # 500 is deliberately absent

rounded:
  inline-image: 8px
  card: 18px              # every card and tile; never mix radii

elevation:
  flat: "no shadow; sections, text, tiles"
  hairline: "1px solid {colors.hairline}; work tiles"
  opaque: "{colors.frost} solid + backdrop-filter: saturate(180%) blur(20px); sticky bar only"
  object: "3px 5px 30px rgba(0, 0, 0, 0.22); the hero highlights card only"

motion:
  load: "every landing that is not a page transition, CSS, ends by 1.3s: the bar slides in, the claim fades up one word after another (no clipping masks, so no frame shows half a line), the portrait opens in a circle, details fade up, the card lifts in with its figures starting alongside it (never an empty card) (cubic-bezier(0.16, 1, 0.3, 1))"
  navigate: "cross-document View Transitions: header and portrait are shared and morph; the new page opens in a circle from the tapped point (600ms, ease-in-out); no hero entrance on arrival"
  press: "links scale to 0.97 on :active"
  scroll: "sections and cards rise in once (fade, 32px, slight scale) the first time any part is on screen; items that arrive together stagger by 80ms; anything scrolled past unseen is shown at once. A 2px ink bar under the sticky bar tracks reading progress (scroll-driven, CSS only). Targets are listed once in src/lib/reveal.ts"
---

## Overview

The page has one job: make the headline claim believable before the reader scrolls. The claim is the
largest element. Beside it, the one featured object (a white card with three figures that are already
published on the résumé) rests on the page with the system's only shadow. Everything else is quiet.

## Depth

Depth comes from three things, in this order, and nothing else:

1. **Surface change.** Parchment page, white cards. The colour change is the separation; no gradients.
2. **The opaque sticky bar.** Content scrolls underneath it, but the bar is solid — no page
   text shows through it. Anchors land below it
   (`scroll-padding-top: 96px`), so it never covers a heading or a focused element.
3. **One shadow,** under the hero card, lit from the upper left. Tiles get a hairline, never a shadow.

## Rules

- One accent. Blue marks something you can click; nothing decorative is blue.
- No highlighted words inside a headline. No all-caps labels. No middle-dot label chains in new UI.
- Two type weights in practice: 400 for reading, 600 for headings and figures.
- Figures use `font-variant-numeric: tabular-nums`. Headings use `text-wrap: balance`.
- Curly quotes and apostrophes in copy (`’`, `“ ”`), `…` not `...`.
- Motion happens on landing, on scroll (a one-time rise-in per section and card, plus the reading
  bar) and on page change. Nothing loops and nothing moves once it has arrived; reduced motion
  disables all of it (`tests/e2e/hero-motion.spec.ts`).
- Content is never held back without a way out: without JavaScript, with reduced motion, or in
  print, every section is simply there, and a jump past unseen content shows it at once.
- Motion is opt-in: the static state is the default, and animations and movement transitions are
  declared inside `@media (prefers-reduced-motion: no-preference)`. No global 0.01ms override;
  color transitions stay on for everyone.
- Only elements that look the same on both pages are shared in a page transition. The headline differs
  between pages, so it is not shared; a portrait scrolled off screen is unshared before leaving.
- Every figure on the page must already appear on the published résumé.
- The e2e suite enforces these rules (`tests/e2e/site.spec.ts`): one family, sticky opaque bar,
  one shadow, one radius, the hero claim's size and family.

## Sources

- Surfaces, type ladder, radius and the single-shadow rule follow the Apple analysis in
  [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md/tree/main/design-md/apple) (MIT).
- Interface details (focus, motion, typography, touch) are reviewed against
  [Vercel's Web Interface Guidelines](https://vercel.com/design/guidelines); run
  `/web-interface-guidelines src/components` in Claude Code (command in `.claude/commands/`).
- Anti-template rules (quiet hover and press) come from
  [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) (MIT). It is about 40 MB with its
  scripts, so it is not vendored here. Install it per machine:
  `npx skills add https://github.com/Leonxlnx/taste-skill --skill "design-taste-frontend"`.
