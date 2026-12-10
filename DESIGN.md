---
version: 2
name: mrityunjaykumar911-site
description: An engineering portfolio read in thirty seconds by people who build AI infrastructure, laid out like a product page. The hero is one lead line and the résumé beside a proof video; the name lives in the bar. Full-bleed bands (black, parchment, white) separate the chapters, cards share one radius, and blue marks what you can click.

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
  accent-on-dark: "#2997ff" # links and focus on black; also the proof video's accent

typography:
  family: "-apple-system, BlinkMacSystemFont, 'Inter Variable', system-ui, sans-serif"  # SF Pro on Apple devices, Inter elsewhere
  hero-lead: { size: "clamp(26px, 2.4vw, 34px)", weight: 600, lineHeight: 1.2, letterSpacing: -0.02em }  # 22-28px on phones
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
  load: "every landing that is not a page transition, CSS, ends by 1.3s: the bar slides in, the video fades in, then the lead line, the actions and the metadata rise in, in reading order (cubic-bezier(0.16, 1, 0.3, 1))"
  video: "the hero's proof video (one real change: its browser tests, then its TLA+ check; results only, no code) plays for about 9 s, muted and inline, holds its last frame (the verdict) for 3 s, then loops; it waits while off screen; a Pause / Play button sits on its corner (icon only on phones); with reduced motion or without JavaScript only the poster (that last frame) shows. Every label in it is at least #8e8e93 at full strength"
  navigate: "cross-document View Transitions: the header is shared and morphs; the new page opens in a circle from the tapped point (600ms, ease-in-out); no hero entrance on arrival"
  press: "links and pills scale to 0.97 on :active"
  scroll: "cards rise in once (fade, 32px, slight scale) the first time any part is on screen; headings and running text only rise (16px) and never fade, so text is never washed-out grey; items that arrive together stagger by 80ms; anything scrolled past unseen is shown at once, and an anchor jump (a #hash, an in-page link) shows everything before it scrolls. A 2px blue bar under the sticky bar tracks reading progress (scroll-driven, CSS only). Targets are listed once in src/lib/reveal.ts"
---

## Overview

The homepage reads like a product page. The name is already in the bar, so the hero does not
repeat it (it stays the page's h1, visually hidden, for search and screen readers). On desktop the
hero is the words on the left and the proof video on the right, bleeding to the screen edge and
fading into the black band; on phones the video sits on top and the words follow. The words are
one lead line, one primary action (the résumé), one text link (the research) and the role. The
desktop hero takes about 88% of the screen, so the next band shows below it as a cue to scroll.
On the homepage a one-line strip above the bar points at the newest published item
(`research.latest` in `resume.yaml`); the whole strip is the link.
Each chapter after that sits on its own full-bleed band: what I have built (parchment, bento of
white cards), what I write (white, bento of parchment cards), the background (black, centred),
and contact (parchment; the Email button links to the address, which is never printed). In both bentos the
lead card spans the row and splits in two above 900px (title left, summary and action right),
and every card ends in a blue action line. There is no figures card: claims are made in words, and proof is one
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

- Blue marks something you can click. The proof video is the one exception: its charts use the
  accent blue, and it is not a link.
- No highlighted words inside a headline. No all-caps labels. No middle-dot label chains.
- Filled pills are for actions only: the résumé (in the hero) and email (in Contact). One per
  screen: the bar's Résumé is a blue text link, so it never competes with the hero's pill.
  Every other link is plain blue text.
- Two type weights in practice: 400 for reading, 600 for headings.
- Headings use `text-wrap: balance`. Curly quotes and apostrophes in copy (`’`, `“ ”`).
- A whole card is one target: its link stretches over it. A link inside card text sits above it.
- Motion happens on landing, on scroll (a one-time rise-in per section and card, plus the reading
  bar) and on page change. Nothing loops and nothing moves once it has arrived; reduced motion
  disables all of it (`tests/e2e/hero-motion.spec.ts`). The one exception is the hero video: it
  is evidence, not decoration. It loops so a visitor who reads the words first still sees it run,
  holding its verdict for 3 s between runs; its button stops it at any time (WCAG 2.2.2).
- Words never sit on the video's content. Over every frame, the content stays inside 22-92% across
  and 12-87% down the frame: on desktop the words end left of 22%, on phones they start below 87%
  (`tests/e2e/site.spec.ts`, 320px to 1920px). A new cut of the video must keep those margins,
  or the test fails.
- Content is never held back without a way out: without JavaScript, with reduced motion, or in
  print, every section is simply there, and a jump past unseen content shows it at once. In print,
  bands drop away to ink on white.
- Motion is opt-in: the static state is the default, and animations and movement transitions are
  declared inside `@media (prefers-reduced-motion: no-preference)`. No global 0.01ms override;
  color transitions stay on for everyone.
- Only elements that look the same on both pages are shared in a page transition. The lead line
  can differ between pages, so it is not shared; nor is the hero video, which would morph mid-frame.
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
