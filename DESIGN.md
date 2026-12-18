---
version: 5
name: mrityunjaykumar911-site
description: A personal page read in thirty seconds by people who build AI infrastructure. One narrow column, read top to bottom like a letter. The name, one claim, then dated lists of work, writing and eras under small grey labels. Near-white paper, one typeface, no rules, no buttons on the homepage, no pictures in the hero.

colors:
  paper: "#fbfbfa"        # the page and the sticky bar. Near-white and neutral, deliberately not cream
  surface: "#ffffff"
  stone: "#f3f4f2"        # the announcement strip, the only tinted surface on the homepage
  ink: "#1d2326"          # the name, row titles, text links
  ink-body: "#3d4448"     # running text (9.6:1 on paper)
  ink-soft: "#646b6f"     # labels and secondary text (5.2:1 on paper)
  line: "#e3e5e2"         # hairlines on other pages; the homepage has none. line-strong underlines its text links
  accent: "#2f5672"       # inline links, row-title hover and focus only
  night: "#1b1e1a"        # older pages' dark bands only; not used on the homepage

typography:
  families: ["'Inter Variable'"]  # one face on the homepage; JetBrains Mono only for code on other pages
  # Homepage (v5). The detailed résumé (/latest.html) keeps the v4 hero and centred sections.
  name: { size: 28px, weight: 500, lineHeight: 1.2 }
  claim: { size: 18px, weight: 400, color: ink }
  lead: { size: 16px, weight: 400, lineHeight: 1.6, color: ink-soft }
  section-label: { size: 14px, weight: 500, color: ink-soft, case: sentence }  # "Trajectory", "Next", "Contact"
  row-title: { size: 16px, weight: 500, lineHeight: 1.4 }
  row-text: { size: 14px, weight: 400, lineHeight: 1.6, color: ink-soft }  # dates, org lines, one-sentence summaries
  label: { size: 14px, weight: 400, color: ink-soft, case: sentence }  # never uppercase, never monospace
  weights: [400, 500]

rounded:
  everything: 0           # square corners

elevation:
  flat: "no shadow anywhere and no rules on the homepage; space separates sections and rows"
  bar: "solid paper layer, full-bleed, no rule under it; sticky"
  hover: "a row title or text link turns accent blue"

motion:
  load: "CSS only, ends by 1.3s: the kicker, the claim, the lead and the actions rise in, in reading order; the evidence fades in"
  navigate: "cross-document View Transitions: the header is shared; the new page opens in a circle from the tapped point"
  scroll: "section heads rise (16px, never fade); rows and eras rise and fade once, staggered by 80ms. Targets are listed once in src/lib/reveal.ts"
---

## Overview

The homepage is a personal page in one column, 640px wide and centred, with every line set from
its left edge. The bar, every section and the footer share that edge. It reads top to bottom like
a letter, built around one thread: what is still true after a failure.

The bar carries the name and the navigation. The hero opens on the name, the visible h1, then a grey
kicker, the claim ("I build systems that stay correct when parts fail.", `profile.headline`), the
lead naming the three systems, and three underlined text links (Selected work, Papers and writing,
Full résumé). One grey line closes it, with where I am now and next (`profile.status`) and the
pronunciation.

There is no picture in the hero: no film, no portrait, and never a stock or generated photo.

Each section after the hero opens with a small grey label, never a headline. "Selected engineering
work", "Research & writing" and "Trajectory" are dated lists: a title on the left, its years on the
right of the same line, then a grey org or venue line and one grey sentence. They run newest first,
and space alone separates the rows. "Next" is a label, one line and one sentence. Contact is a
label and a row of underlined text links, Email first. The years are shown as `2022–2026` and read
aloud as "2022 to 2026".

The detailed résumé (`/latest.html`) keeps the v4 layout: centred sections, ruled lists, the
evidence row (`profile.facts`: Agents, Storage, Replication) and one outlined action.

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
- The homepage has no rules: space separates sections and rows. No section borders, no bar
  border, no vertical spines, no tinted panels. On `/latest.html`, rules separate list rows only.
- The homepage has no buttons; every action is an underlined text link. `/latest.html` keeps one
  outlined action, Selected work in its hero.
- The company I am joining is never named. `profile.next` and `profile.status` say "an AI
  inference company"; `tests/e2e/site.spec.ts` fails if the name appears.
- Every figure on the page must already appear on the published résumé.
- The email address is never printed on the page; the Email action builds its `mailto:` in
  script, and the disclosure policy (`formal/policy`) checks the built bytes.
- Layout holds on the TV floor (Chromium 79, `formal/engines`): no `inset`, no `aspect-ratio`
  without a fallback, flex `gap` only where the shim covers it, grids for the dated rows and the
  evidence.
- Content is never held back without a way out: without JavaScript, with reduced motion, or in
  print, every section is simply there.

## Sources

- v5 (Dec 17 2026) takes its shape from a personal site the owner shared: one narrow column, the
  name first, dated lists under small labels, text links instead of buttons. It stays light, and
  keeps v4's type, colour and test rules.
- v4 (Dec 15 2026) took its calm from the principles of a research-lab site the owner shared,
  not from its look: space instead of rules, centered section heads, sentence-case grey labels,
  light headings, outlined buttons. That site's serif headings and warm cream paper are left out
  on purpose; the slop gate rejects both.
- v3 was the editorial design delivered on Dec 14 2026.
- Interface details (focus, motion, typography, touch) are reviewed against
  [Vercel's Web Interface Guidelines](https://vercel.com/design/guidelines); run
  `/web-interface-guidelines src/components` in Claude Code (command in `.claude/commands/`).
