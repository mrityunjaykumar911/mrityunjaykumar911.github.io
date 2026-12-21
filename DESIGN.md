---
version: 6
name: mrityunjaykumar911-site
description: A personal page read in thirty seconds by people who build AI infrastructure. One 440px column with no bar. The name, two sentences and four icons, then two-line dated lists of work, writing and eras under small grey labels. Light paper by default, black on request. One typeface, no rules, no buttons on the homepage, no pictures.

colors:
  paper: "#fbfbfa"        # the page and the sticky bar. Near-white and neutral, deliberately not cream
  surface: "#ffffff"
  stone: "#f3f4f2"        # tinted panels on other pages; none on the homepage
  ink: "#1d2326"          # the name, row titles, text links
  ink-body: "#3d4448"     # running text (9.6:1 on paper)
  ink-soft: "#646b6f"     # labels and secondary text (5.2:1 on paper)
  line: "#e3e5e2"         # hairlines on other pages; the homepage has none. line-strong underlines its text links
  accent: "#2f5672"       # inline links, row-title hover and focus only
  night: "#1b1e1a"        # older pages' dark bands only; not used on the homepage

dark:                     # :root[data-theme='dark'], chosen with the theme switch (ResumePage pages)
  paper: "#000000"
  ink: "#f2f2f2"
  ink-body: "#c9c9c9"
  ink-soft: "#8e8e8e"     # 6.7:1 on black
  accent: "#9dbcd6"       # links only, lifted for black

typography:
  families: ["'Inter Variable'"]  # one face on the homepage; JetBrains Mono only for code on other pages
  # Homepage (v6). The detailed résumé (/latest.html) keeps the v4 hero and centred sections.
  name: { size: 28px, weight: 500, lineHeight: 1.2 }  # 28px is the VQA floor for an h1
  pronunciation: { size: 14px, weight: 400, color: ink-soft }
  bio: { size: 16px, weight: 400, lineHeight: 1.6, color: ink-body }  # the claim (ink) then the status
  section-label: { size: 14px, weight: 500, color: ink-soft, case: sentence }
  row-title: { size: 16px, weight: 500, lineHeight: 1.4 }
  row-text: { size: 14px, weight: 400, lineHeight: 1.6, color: ink-soft }  # dates and the one sentence; its org in ink-body
  label: { size: 14px, weight: 400, color: ink-soft, case: sentence }  # never uppercase, never monospace
  weights: [400, 500]

rounded:
  everything: 0           # square corners

elevation:
  flat: "no shadow anywhere and no rules on the homepage; space separates sections and rows"
  bar: "detailed résumé only: solid paper layer, full-bleed, no rule under it; sticky"
  hover: "a row title or text link turns accent blue; an icon turns ink"

motion:
  load: "CSS only, ends by 1.3s. Homepage: the name stays put; the bio and the icons rise in. Résumé: the kicker, claim, lead and actions rise in, then the evidence fades in"
  navigate: "cross-document View Transitions: the new page opens in a circle from the tapped point; first render waits for all of <main>"
  scroll: "section heads rise (16px, never fade); rows and eras rise and fade once, staggered by 80ms. Targets are listed once in src/lib/reveal.ts"
---

## Overview

The homepage is a personal page in one column, 440px wide and centred, with every line set from
its left edge. There is no bar and no strip: the page opens on the name. The sections and the
footer share the column's edge.

The hero is the name (the visible h1) with the theme switch at the right of its line, the
pronunciation under it, then two sentences: the claim ("I build systems that stay correct when
parts fail.", `profile.headline`, in ink) and where I am now and next (`profile.status`). Four
icons follow: LinkedIn, GitHub, Email and the full résumé, each named for screen readers.

There is no picture in the hero: no film, no portrait, and never a stock or generated photo.

Each section after the hero opens with a small grey label, never a headline. "Selected
engineering work", "Research & writing" and "Trajectory" are dated lists of two-line rows: a title
on the left and its years on the right, then one grey sentence that opens with the organisation or
venue and a colon ("VMware vSAN: ..."). They run newest first, and space alone separates the rows.
Research shows its first four rows; "Show 2 more" reveals the rest (with no JavaScript, all show).
The newest item leads that list; there is no announcement strip. The years are shown as
`2022–2026` and read aloud as "2022 to 2026".

The theme switch flips between the light paper and black. The choice is stored as `mk-theme` and
applied by a head script before the body is parsed, so a dark page never flashes light. Only the
two pages built from ResumePage (the homepage and `/latest.html`) take part; the other pages keep
the light paper and carry no switch.

The detailed résumé (`/latest.html`) keeps the v4 layout: the bar with the switch at its end,
centred sections, ruled lists, the evidence row (`profile.facts`: Agents, Storage, Replication),
one outlined action and the Contact section.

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
- One seasonal exception, and only while `profile.teaser` is in season: Trajectory becomes an
  edge-to-edge holiday-red panel with cream type (4.5:1 or better) and a green ribbon in its
  gutter. Every seasonal style needs `html[data-season]`, which the visitor's own clock sets
  through `profile.teaser.until`, so the homepage returns to these rules the next day without a
  rebuild (`tests/e2e/teaser.spec.ts`).
- The homepage has no buttons. Its ways out are borderless 44px icons and the theme switch;
  `/latest.html` keeps one outlined action, Selected work in its hero.
- Dark text keeps 4.5:1 on black, links included (`tests/e2e/theme.spec.ts`).
- The company I am joining is never named. `profile.next` and `profile.status` say "an AI
  inference company"; `tests/e2e/site.spec.ts` fails if the name appears.
- Every figure on the page must already appear on the published résumé.
- The email address is never printed on the page; the Email action builds its `mailto:` in
  script, and the disclosure policy (`formal/policy`) checks the built bytes.
- Layout holds on the TV floor (Chromium 79, `formal/engines`): no `inset`, no `aspect-ratio`
  without a fallback, flex `gap` only where the shim covers it, grids for the dated rows and the
  evidence.
- Page scripts on the résumé pages stay inline. An imported, shared script becomes an external
  module file; the browser renders while it loads, `pagereveal` fires before DOMContentLoaded, and
  on-screen rows are painted hidden (`formal/page/PageLoad.tla`, H2).
- Content is never held back without a way out: without JavaScript, with reduced motion, or in
  print, every section is simply there.

## Sources

- v6 (Dec 18 2026) goes further toward that site: 440px, no bar or strip, name and two sentences,
  icons, two-line rows, a short list with "Show N more", and a switch to its black paper.
- v5 (Dec 17 2026) took its shape from a personal site the owner shared: one narrow column, the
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
