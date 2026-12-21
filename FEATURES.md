# Feature map

Read this before opening source files. It maps every feature of the site to the files that
implement it, the data that feeds it and the tests that guard it, so a change request can go
straight to the right three or four files. The repository holds about 2 MB of text; this map is
about 3,000 tokens.

Every path in backticks below is checked by `npm run check:map` (CI and the pre-push hook), so
the map cannot silently rot. If you move or rename a file, update this map in the same commit.

The visual rules (palette, type scale, weights, what is banned) live in `DESIGN.md`. Read its
Rules section before any visual change.

## Routes

| Route | Page file | Data | Built from |
|---|---|---|---|
| `/` | `src/pages/index.astro` | `src/data/resume.yaml` | `src/components/ResumePage.astro` (publication home) |
| `/latest.html`, `/?preview`, `/?flags=latest` | `src/pages/latest/index.astro` | `src/data/resume.latest.yaml` | `src/components/ResumePage.astro` (detailed résumé) |
| `/method.html` | `src/pages/method.astro` | inline | `src/components/MethodCaseStudies.astro` |
| `/studies/run-broke-not-model.html` | `src/pages/studies/run-broke-not-model.astro` | `src/data/papers/run-broke-not-model.html` | built from `paper/run-broke-not-model.tex` by `paper/build-run-broke.mjs` |
| `/studies/eval-pipeline.html` | `src/pages/studies/eval-pipeline.astro` | `src/data/studies/eval-pipeline.md`, `src/data/studies/eval-alignment.json` | self-contained page, own styles, KaTeX via `src/lib/math.ts`, Mermaid |
| `/notes/ten-prs.html` | `src/pages/notes/ten-prs.astro` | inline | |
| `/404.html` | `src/pages/404.astro` | inline | |
| `/llms.txt`, `/resume.md`, `/robots.txt` | `src/pages/llms.txt.ts`, `src/pages/resume.md.ts`, `src/pages/robots.txt.ts` | `src/data/resume.yaml` | `src/lib/resume-markdown.ts` |
| `/research/*.pdf`, `/research/FlexFacets.tla` | `src/pages/research/run-broke-not-model.pdf.ts`, `src/pages/research/verifiable-web-artifacts.pdf.ts`, `src/pages/research/FlexFacets.tla.ts` | `paper/` | |
| `/cv/MrityunjayKumar-CV.pdf` | `public/cv/MrityunjayKumar-CV.pdf` | | replace the file, keep the name |
| sitemap | `astro.config.mjs` (`@astrojs/sitemap`) | | |

Data loading, validation and the preview overlay: `src/data/resume.ts` (`resolveResume`),
`src/data/schema.ts` (Zod; unknown keys fail the build), `src/lib/preview.ts`.

## Homepage sections (top to bottom)

All rendered by `src/components/ResumePage.astro` when `isPublicationHome` is true.

| Section | Component | Data (`src/data/resume.yaml`) | Hooks | Tests |
|---|---|---|---|---|
| Newest item (was the announcement strip, removed in v6) | `src/components/HomeResearch.astro` (first row) | `research.latest`, `research.notes` | `#research .research-note` | `tests/e2e/latest-strip.spec.ts` |
| Bar and nav (detailed résumé only since v6; the homepage has `#top` and no bar) | `src/components/SiteHeader.astro` (`themeToggle` prop); nav items in `ResumePage.astro` (`nav`) | `profile.name` | `.site-header`, `.wordmark`, `.site-nav`, `[data-menu-button]` | `tests/e2e/nav.spec.ts` (scroll-spy), `tests/e2e/nav-and-contact.spec.ts`, `tests/e2e/review-dec5.spec.ts` |
| Hero | `src/components/Hero.astro` (homepage: `.hero--personal` with name, switch, pronunciation, two-sentence bio, icon links; `/latest.html`: v4 hero with facts) | `profile.headline`, `status`, `pronunciation`, `links`; résumé: `intro`, `focus`, `location`, `facts` | `#hero`, `.hero-name`, `.hero-note`, `.hero-title`, `.hero-status`, `.hero-intro`, `.hero-links`, `.hero-facts`, `.hero-primary` | `tests/e2e/site.spec.ts` ("homepage leads with the author", "hero holds its column"), `tests/e2e/hero-motion.spec.ts`, `tests/e2e/engine-floor.spec.ts` |
| Selected engineering work | `src/components/SelectedWork.astro` (dated rows are inline in the component) | none | `#work`, `.work-entry`, `.ed-row-index` (years) | `tests/e2e/site.spec.ts`, `tests/e2e/review-dec9.spec.ts` |
| Research & writing | `src/components/HomeResearch.astro` (entries built in the component from `research.notes`) | `research.notes` | `#research`, `.research-note`, `.featured-study`, `.lead-entry` | `tests/e2e/review-dec5.spec.ts` ("one index"), `tests/e2e/review-dec9.spec.ts`, `tests/e2e/site.spec.ts` ("production accounts") |
| Trajectory | `src/components/Trajectory.astro` (dated eras inline, newest first) | `education` | `#about`, `.era`, `.education` | `tests/e2e/site.spec.ts` ("published page stays generic") |
| Seasonal look (gift in the hero, snow behind the top, Trajectory wrapped in a ribbon on a holiday-red panel; ends by itself the day after `until`, in the visitor's time zone; preview with `?season=holiday` or `?season=off`) | `src/components/HolidayTeaser.astro`, `src/components/HolidaySnow.astro`, `src/components/Trajectory.astro` (`festive`), `src/layouts/Base.astro` (`seasonUntil`, sets `html[data-season]` before paint), `src/components/ResumePage.astro` (leaves it out of builds after `until`) | `profile.teaser` (`summary`, `detail`, `until` YYYY-MM-DD; never the company or a start date) | `#hero details.teaser`, `.teaser-detail`, `.snow`, `#about.is-festive`, `.ribbon` | `tests/e2e/teaser.spec.ts` |
| Theme switch (light default, black on request; stored as `mk-theme`) | `src/components/ThemeToggle.astro`; pre-paint script in `src/layouts/Base.astro` (`themeable`); dark tokens in `src/styles/global.css` | | `[data-theme-toggle]`, `html[data-theme]` | `tests/e2e/theme.spec.ts` |
| Next (removed in v6; `profile.next` is unused, the hero status says it) | | `profile.next` | | `tests/e2e/site.spec.ts` |
| Contact (detailed résumé only since v6; the homepage's ways to reach me are the hero icons) | `src/components/Contact.astro` | `links`, `profile.contactHeading` | `#contact`, `.contact-links`, `data-email-reversed` | `tests/e2e/disclosure.spec.ts`, `tests/e2e/nav-and-contact.spec.ts` |
| Footer | `src/components/SiteFooter.astro` (`column` prop) | | `.site-footer` | `tests/e2e/site.spec.ts` ("visual system") |

The shared section look (centered head, ruled rows, outlined button) is in
`src/styles/global.css` under "Column primitives (DESIGN.md v6)": `.ed-section`, `.ed-head`,
`.ed-title`, `.ed-rows`, `.ed-row`, `.ed-row-org` (inline, opens the sentence), `.ed-more`
("Show N more"), `.btn-outline` (detailed résumé only).

## Detailed résumé only (`/latest.html`)

`src/components/SignalStrip.astro`, `src/components/Work.astro`, `src/components/Research.astro`,
`src/components/Projects.astro`, `src/components/About.astro`, `src/components/PreviewBanner.astro`.
Tests: `tests/e2e/profile-port.spec.ts`, `tests/e2e/site.spec.ts` ("preview loads the detailed
résumé").

## Cross-cutting features

| Feature | Files | Guarded by |
|---|---|---|
| Design tokens, type scale, colours | `src/styles/global.css` (`:root`), `DESIGN.md` | `tests/e2e/site.spec.ts` ("visual system stays readable"), `tests/e2e/slop.spec.ts`, `npm run test:method:vqa` |
| Slop gate (cream paper, serif display, italic accent words, middle dots, numbered sections, eyebrows, arrows on internal links) | `tests/e2e/slop/detectors.ts`, `tests/e2e/slop.spec.ts` | `npm run test:e2e` |
| Visual QA (text under 14px, line length, page model) | `tests/vqa/measure.ts` (allow-list of label classes), `tests/vqa/preflight.spec.ts`, `tests/vqa/method.spec.ts`, `scripts/visual-vqa.mjs`, `scripts/vqa-capture.mjs` | `npm run test:method:vqa` |
| Email never printed; disclosure policy | `src/components/Contact.astro`, `formal/policy/policy.json`, `formal/policy/Disclosure.tla`, `formal/policy/check_artifacts.py` | `tests/e2e/disclosure.spec.ts`, `npm run test:tla` |
| Company I am joining stays unnamed | `src/data/resume.yaml` (`profile.facts`, `profile.status`, `profile.next`) | `tests/e2e/site.spec.ts` ("published page stays generic") |
| TV floor (Chromium 79): no `inset`, `aspect-ratio` only with a fallback, flex `gap` via shim | `formal/engines/floor.json`, `formal/engines/EngineFloor.tla`, `scripts/check-engine-floor.mjs`, `src/scripts/floor-polyfills.js`, `src/scripts/flex-gap-shim.js`, `scripts/engine79/compare.mjs` | `tests/e2e/engine-floor.spec.ts`, `npm run test:engine79` |
| Scroll reveal | `src/lib/reveal.ts` (`REVEAL_TARGETS`, `REVEAL_TEXT`) | `tests/e2e/review-dec9.spec.ts` ("scroll reveal"), `tests/e2e/hero-motion.spec.ts` |
| Load motion and View Transitions | `src/components/Hero.astro` (keyframes), `src/layouts/Base.astro`, `formal/page/PageLoad.tla` | `tests/e2e/hero-motion.spec.ts`, `tests/e2e/page-load-model.spec.ts` |
| Head, metadata, fonts, analytics | `src/layouts/Base.astro` (`PUBLIC_GA_ID`; empty disables analytics) | `tests/e2e/analytics.spec.ts`, `tests/e2e/site.spec.ts` |
| Publication safety (no local overlay in production, preview stays noindex) | `formal/ResumePublication.tla`, `scripts/check-local-overlay.mjs`, `src/data/resume.local.example.yaml` | `npm run test:tla` |
| Math | `src/lib/math.ts` (KaTeX) | `tests/e2e/site.spec.ts` ("eval pipeline design study"), `tests/e2e/paper.spec.ts` |
| Research paper build | `paper/build-run-broke.mjs`, `paper/run-broke-not-model.tex` | `tests/e2e/paper.spec.ts` |
| Hero film (retired from the homepage; files kept, listed in the disclosure policy) | `scripts/hero-video/build.mjs`, `public/media/hero/film/index.html` | `npm run hero:verify` |
| Study C experiment harness (research tooling, not the site) | `scripts/study-c/run.mjs`, `paper/study-c-experiment.md` | `npm run test:study-c:offline` (CI) |

## Change recipes

| Request | Edit | Then run |
|---|---|---|
| Change hero headline, intro or the three evidence rows | `src/data/resume.yaml` (`profile`) | `npx playwright test -g "homepage leads with the author"`, then `-g "hero holds its column"` |
| Update "Now/Next" after the move | `src/data/resume.yaml` (`profile.facts`, `profile.status`, `profile.next`) | `npx playwright test -g "published page stays generic"` |
| Add or edit a work row | `src/components/SelectedWork.astro` | `npx playwright test -g "homepage leads with the author"`, then `-g "rows and panels"` |
| Add a paper, patent or note to the index | `src/data/resume.yaml` (`research.notes`) and the entry list in `src/components/HomeResearch.astro` | `npx playwright test -g "production accounts"`, then `-g "one index"` |
| Change the announcement strip | `src/data/resume.yaml` (`research.latest`) | `npx playwright test tests/e2e/latest-strip.spec.ts` |
| Add a nav item or section | `src/components/ResumePage.astro` (`nav`, section order), new component, `src/lib/reveal.ts` | `npx playwright test tests/e2e/nav.spec.ts tests/e2e/review-dec5.spec.ts` |
| Change colours, sizes or weights | `src/styles/global.css` `:root`, then `DESIGN.md` | `npx playwright test -g "visual system"` then `npm run test:method:vqa` |
| Replace the résumé PDF | `public/cv/MrityunjayKumar-CV.pdf` | `npx playwright test tests/e2e/disclosure.spec.ts` |
| Edit a study page | its file under `src/pages/studies/` | `npx playwright test -g "eval pipeline design study"` or `tests/e2e/paper.spec.ts` |

Before pushing, the full set CI runs (in this order): `npm run test:tla`, `npm run test:e2e`,
`npm run test:engine79`, `npm run test:method:vqa`.

## Test commands, cheapest first

| Command | Time | Use when |
|---|---|---|
| `npm run check:map` | under 1 s | after moving or renaming files |
| `node scripts/check-engine-floor.mjs` (after a build) | ~1 s | any CSS change |
| `python3 formal/policy/check_artifacts.py --repo . --policy formal/policy/policy.json --variant fixed` | ~5 s | contact, links, PDFs, anything that could print personal data |
| `npx astro build` | ~30 s | before any browser test (tests reuse a server on port 4173 that serves `dist/`) |
| `npx playwright test -g "<title>"` | 10 to 30 s | the recipe's narrow tests |
| `npm run test:method:vqa` | ~30 s | type size or layout changes |
| `npm run test:engine79` | ~90 s | layout changes (real Chromium 79) |
| `npm run test:tla` | 1 to 3 min | data, disclosure, overlay or page-load changes |
| `npm run test:e2e` | ~3.5 min on 2 cores, less with more | before pushing (the pre-push hook runs it) |

Both Playwright configs use every core (`workers: '100%'`), locally and in CI. Never pin a suite to one
worker; a test that only passes serially has a timing bug (see `drain()` in `tests/e2e/page-load-model.spec.ts`).

## Traps that have cost time

- Styles in an `.astro` file are scoped. Markdown or `set:html` content (the studies, the paper)
  does not get the scope attribute, so style it with `:global(...)`.
- `tests/e2e/site.spec.ts` asserts on personal contact data for the disclosure checks. Some agent
  environments refuse shell commands that read it; edit it with file tools instead of `sed`/`cat`.
- Playwright scrolls a sticky target into view before clicking. Clicking nav links while the
  page is still smooth-scrolling cancels the scroll; wait for it to settle (see
  `tests/e2e/nav.spec.ts`).
- The test server is reused if one is already on port 4173. Rebuild (`npx astro build`) before
  rerunning tests, or they run against the old `dist/`.
- Nothing on the homepage may be uppercase or monospace, accent blue is for links only, and
  sizes stay on the scale 14, 16, 18, 20, 28, 40, 52, 64. Tests enforce all three.
- Never name the company being joined, and never print the email address.
