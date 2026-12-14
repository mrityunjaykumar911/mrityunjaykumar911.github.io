---
version: 3
name: mrityunjaykumar911-site
description: An engineering portfolio read in thirty seconds by people who build AI infrastructure, laid out like an editorial spec sheet. The hero is one claim beside a column of spec rows; every section after it is a label column, a title column and hairline rows. One neutral paper, ink type, monospace metadata, square corners, no pictures in the hero.

colors:
  paper: "#f2f3f1"        # the page and the sticky bar. Neutral grey-green, deliberately not cream
  surface: "#fafaf8"      # the study panel in "What I write"
  stone: "#e9ece8"        # quiet fills
  ink: "#171916"          # headings, body on light, filled actions
  ink-body: "#3e423b"     # running text in rows and the hero lead
  ink-soft: "#5d6159"     # metadata and secondary text (5.7:1 on paper, so 12px mono stays legible)
  line: "#d4d6d0"         # every hairline rule
  night: "#1b1e1a"        # the one dark surface: the proposal panel (and the older pages' night bands)
  night-ink: "#f1f0ea"
  night-soft: "#a9aea2"
  accent: "#33506b"       # inline links and focus only. Actions are ink, not blue
  next-panel: "linear-gradient(135deg, #dce4ec, #e2e8e1)"  # the one tinted surface, the Next panel

typography:
  families: ["'Inter Variable'", "'JetBrains Mono Variable'"]  # two faces; no serif anywhere
  hero-title: { size: "clamp(48px, 6.6vw, 92px)", weight: 500, lineHeight: 0.98, letterSpacing: -0.05em }
  section-title: { size: "clamp(30px, 3.8vw, 48px)", weight: 500, lineHeight: 1.06, letterSpacing: -0.04em }
  row-title: { size: 21px, weight: 500, lineHeight: 1.25, letterSpacing: -0.03em }
  lead: { size: 18px, weight: 400, lineHeight: 1.58 }
  body: { size: 15px, weight: 400, lineHeight: 1.62 }
  meta: { family: mono, size: 12px, letterSpacing: 0.06em, transform: uppercase }  # labels only, never sentences
  weights: [400, 500, 600]  # 500 for headings, 600 only for the wordmark and the bar's Résumé

rounded:
  everything: 0           # square corners: panels, rows, actions

elevation:
  flat: "no shadow anywhere; depth is a hairline rule, a surface change or the one charcoal panel"
  bar: "solid paper layer, full-bleed, one hairline under it; sticky"
  hover: "a row tints by 3% ink and its title underlines; no lift, no shadow"

motion:
  load: "CSS only, ends by 1.3s: the kicker, the claim, the lead and the actions rise in, in reading order; the spec rows fade in"
  navigate: "cross-document View Transitions: the header is shared; the new page opens in a circle from the tapped point"
  scroll: "section heads rise (16px, never fade); rows, panels and eras rise and fade once, staggered by 80ms. Targets are listed once in src/lib/reveal.ts"
---

## Overview

The homepage reads like a spec sheet built around one thread: what is still true after a failure.
The bar carries the name, the navigation and the résumé PDF. The hero states the thread in one
sentence ("I build systems that stay correct when parts fail.", `profile.headline`) and the lead
names the three systems in plain words. On the right, behind a vertical hairline, three spec rows
give the evidence (`profile.facts`: Agents, Storage, Replication), then one line with where I am
now and next (`profile.status`) and the pronunciation. The name stays the page's h1, visually
hidden, for search and screen readers.

There is no picture in the hero: no film, no portrait, and never a stock or generated photo.

Every section after the hero shares one spine: a monospace label in the left third, the title and
a short lede in the right two thirds, then hairline rows. "What I've built" is three rows in the
hero's order (layer, system and organisation, one sentence with its evidence). "What I write" is a
publication index: one ruled list, newest first, each row a type, a title, a venue and year, and
one line; no promotional cards. "Trajectory" is four eras in a ruled row. "Next" is one tinted
panel. Contact closes with the question on the left and the ways to reach me on the right.

Claims stay specific. A headline names the thread or the system, never a category ("frontier AI",
"at scale"); the rows under it carry the proof.

## Rules

- The paper is never cream, the background has no radial washes or dot grids, and no headline
  sets one word apart (italic, another face, another colour). `tests/e2e/slop.spec.ts` rejects all
  three, along with serif display type, middle-dot label chains, numbered section labels, labels
  stacked over headings and arrows on links that stay on the site.
- Arrows (↗, ↓ icons) appear only on links that leave the site, open mail or download a file.
- Monospace uppercase is for labels: section labels, row indices and organisations, the hero
  kicker, era dates, panel footers. Anything that reads as a sentence is Inter at 14px or larger
  (`tests/vqa/preflight.spec.ts`). Metadata never drops below 12px.
- On one column (820px and below) the section label is hidden: the title and the bar already name
  the section, and a label stacked over the title would be an eyebrow.
- One filled action per screen: Selected work in the hero, Email in Contact. Both are ink
  rectangles. Every other action is a text link.
- The company I am joining is never named. `profile.next` and the Next fact say "an AI inference
  company"; `tests/e2e/site.spec.ts` fails if the name appears.
- Every figure on the page must already appear on the published résumé.
- The email address is never printed on the page; the Email action builds its `mailto:` in
  script, and the disclosure policy (`formal/policy`) checks the built bytes.
- Layout holds on the TV floor (Chromium 79, `formal/engines`): no `inset`, no `aspect-ratio`
  without a fallback, flex `gap` only where the shim covers it, grids for the strip and eras.
- Content is never held back without a way out: without JavaScript, with reduced motion, or in
  print, every section is simply there.

## Sources

- The layout follows the editorial design delivered on Dec 14 2026, adapted to pass this repo's
  slop gate (`tests/e2e/slop/detectors.ts`): neutral paper instead of cream, no serif display,
  no italic accent word, no middle dots, no section numbers.
- Interface details (focus, motion, typography, touch) are reviewed against
  [Vercel's Web Interface Guidelines](https://vercel.com/design/guidelines); run
  `/web-interface-guidelines src/components` in Claude Code (command in `.claude/commands/`).
