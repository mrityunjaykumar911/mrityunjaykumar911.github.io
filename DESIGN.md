---
version: 4
name: mrityunjaykumar911-site
description: An engineering portfolio read in thirty seconds by people who build AI infrastructure. Quiet and spacious. One centered claim, its evidence in a row, then a few centered sections whose lists are the only ruled things on the page. Near-white paper, one typeface, regular-weight headings, sentence-case grey labels, outlined buttons, no pictures in the hero.

colors:
  paper: "#fbfbfa"        # the page and the sticky bar. Near-white and neutral, deliberately not cream
  surface: "#ffffff"
  stone: "#f3f4f2"        # the announcement strip, the only tinted surface on the homepage
  ink: "#1d2326"          # headings, titles, button outlines
  ink-body: "#3d4448"     # running text (9.6:1 on paper)
  ink-soft: "#646b6f"     # labels and secondary text (5.2:1 on paper)
  line: "#e3e5e2"         # rules between list rows, and one rule above the hero evidence
  accent: "#2f5672"       # inline links, row-title hover and focus only
  night: "#1b1e1a"        # older pages' dark bands only; not used on the homepage

typography:
  families: ["'Inter Variable'"]  # one face on the homepage; JetBrains Mono only for code on other pages
  hero-title: { size: "clamp(38px, 4.8vw, 64px)", weight: 400, lineHeight: 1.1, letterSpacing: -0.035em }
  section-title: { size: "clamp(28px, 3.1vw, 40px)", weight: 400, lineHeight: 1.18, letterSpacing: -0.025em }
  row-title: { size: 18px, weight: 500, lineHeight: 1.35 }
  lead: { size: 18px, weight: 400, lineHeight: 1.6 }
  body: { size: 15px, weight: 400, lineHeight: 1.6 }
  label: { size: 14px, weight: 400, color: ink-soft, case: sentence }  # never uppercase, never monospace
  weights: [400, 500]  # 400 for headings and text, 500 for row titles, the wordmark and the bar's Résumé

rounded:
  everything: 0           # square corners

elevation:
  flat: "no shadow anywhere and no section borders; space separates sections"
  bar: "solid paper layer, full-bleed, no rule under it; sticky"
  hover: "a row title turns accent blue; an outlined button fills with ink"

motion:
  load: "CSS only, ends by 1.3s: the kicker, the claim, the lead and the actions rise in, in reading order; the evidence fades in"
  navigate: "cross-document View Transitions: the header is shared; the new page opens in a circle from the tapped point"
  scroll: "section heads rise (16px, never fade); rows and eras rise and fade once, staggered by 80ms. Targets are listed once in src/lib/reveal.ts"
---

## Overview

The page is quiet: one idea per screen, centered, with space doing the separating. It is built
around one thread, what is still true after a failure.

The bar carries the name, the navigation and the résumé PDF, with no rule under it. The hero is
centered: a grey kicker, the claim ("I build systems that stay correct when parts fail.",
`profile.headline`), the lead naming the three systems, one outlined action (Selected work) and two
text links. Below it, after one rule, the evidence sits in a row of three (`profile.facts`: Agents,
Storage, Replication), then one grey line with where I am now and next (`profile.status`) and the
pronunciation. On phones the hero sets flush left, because centered paragraphs are hard to scan.
The name stays the page's h1, visually hidden, for search and screen readers.

There is no picture in the hero: no film, no portrait, and never a stock or generated photo.

Every section after the hero has a centered heading and a short lede, then its content on a 960px
measure. "Selected engineering work" and "Research & writing" are ruled lists: a grey type label,
a title with a grey venue line, one sentence. The latter is a publication index, newest first, with no
promotional cards. "Trajectory" is four eras under one rule. "Next" is a centered statement.
Contact closes with a centered heading and one centered row of links, Email outlined.

Claims stay specific. A headline names the thread or the system, never a category ("frontier AI",
"at scale"); the rows under it carry the proof.

## Rules

- The paper is never cream, the background has no radial washes or dot grids, and no headline
  sets one word apart (italic, another face, another colour). `tests/e2e/slop.spec.ts` rejects all
  three, along with serif display type, middle-dot label chains, numbered section labels, labels
  stacked over headings and arrows on links that stay on the site.
- Arrows (↗, ↓ icons) appear only on links that leave the site, open mail or download a file.
- Labels are grey Inter in sentence case at 14px. Nothing on the homepage is uppercase or
  monospace (`tests/e2e/site.spec.ts`), and anything that reads as a sentence is 14px or larger
  (`tests/vqa/preflight.spec.ts`).
- Rules separate the rows of a list and nothing else, plus the one rule above the hero evidence.
  No section borders, no bar border, no vertical spines, no tinted panels.
- One outlined action per screen: Selected work in the hero, Email in Contact. Every other action
  is a text link.
- The company I am joining is never named. `profile.next` and `profile.status` say "an AI
  inference company"; `tests/e2e/site.spec.ts` fails if the name appears.
- Every figure on the page must already appear on the published résumé.
- The email address is never printed on the page; the Email action builds its `mailto:` in
  script, and the disclosure policy (`formal/policy`) checks the built bytes.
- Layout holds on the TV floor (Chromium 79, `formal/engines`): no `inset`, no `aspect-ratio`
  without a fallback, flex `gap` only where the shim covers it, grids for the evidence and eras.
- Content is never held back without a way out: without JavaScript, with reduced motion, or in
  print, every section is simply there.

## Sources

- v4 (Dec 15 2026) takes its calm from the principles of a research-lab site the owner shared,
  not from its look: space instead of rules, centered section heads, sentence-case grey labels,
  light headings, outlined buttons. That site's serif headings and warm cream paper are left out
  on purpose; the slop gate rejects both.
- v3 was the editorial design delivered on Dec 14 2026.
- Interface details (focus, motion, typography, touch) are reviewed against
  [Vercel's Web Interface Guidelines](https://vercel.com/design/guidelines); run
  `/web-interface-guidelines src/components` in Claude Code (command in `.claude/commands/`).
