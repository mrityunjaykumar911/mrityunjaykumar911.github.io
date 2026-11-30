# Mrityunjay Kumar: Personal Site

[![Deploy to GitHub Pages](https://github.com/mrityunjaykumar911/mrityunjaykumar911.github.io/actions/workflows/deploy.yml/badge.svg)](https://github.com/mrityunjaykumar911/mrityunjaykumar911.github.io/actions/workflows/deploy.yml)

Personal portfolio and résumé site built with [Astro](https://astro.build), validated with Zod, tested in Chromium with [Playwright](https://playwright.dev), and deployed as a static site to GitHub Pages.

**Live site:** [mrityunjaykumar911.github.io](https://mrityunjaykumar911.github.io/)

## Why We Migrated

The previous site was generated from a Hugo résumé template, but the repository contained only its generated output. The Hugo source, content files, and effective configuration were absent. Updating the site therefore meant editing a 44 KB generated HTML file directly.

The generated site also had several problems:

- Content, layout, and presentation were tightly coupled in one HTML document.
- The résumé had become difficult to update and validate.
- Metadata for social previews and structured search results was incomplete.
- Analytics used a GA4 identifier with the retired Universal Analytics API.
- Font Awesome loaded a large third-party script for a small icon set.
- Broken and empty links could be published without a build failure.
- There was no automated browser testing or deployment gate.

Astro preserves the important constraint of a fully static GitHub Pages deployment while restoring a maintainable source project.

## Before and After

| Hugo template output | Astro project |
| --- | --- |
| Generated HTML edited by hand | Content stored in YAML |
| No source templates in the repository | Reusable Astro components |
| Content errors discovered after publishing | Zod schema failures during build |
| External fonts and icon scripts | Self-hosted fonts and inline SVG icons |
| Limited SEO and social metadata | Canonical, OpenGraph, Twitter, and JSON-LD metadata |
| No automated tests | Playwright suite with a semantic design-slop audit |
| Branch output deployed directly | Test-gated GitHub Actions deployment |

## Architecture

```text
src/
├── components/          Reusable page sections and shared résumé renderer
├── data/
│   ├── resume.yaml      Default published résumé
│   ├── resume.latest.yaml
│   │                    Public flag-gated detailed résumé
│   ├── resume.local.yaml
│   │                    Optional git-ignored development override
│   ├── resume.ts        Loading, validation, filtering, and overlay merge
│   ├── schema.ts        Zod content schemas
│   └── tex/main.tex     LaTeX source of the résumé PDF
├── layouts/Base.astro   Metadata, fonts, and document shell
├── lib/                 Preview, URL, text, math, and Markdown export helpers
├── pages/
│   ├── index.astro      Default route
│   ├── latest/          Prebuilt detailed route
│   ├── method.astro     Engineering method and case studies
│   ├── studies/         Long-form design studies
│   ├── research/        Research artifacts (TLA+ source, paper PDF)
│   ├── resume.md.ts     Markdown export of the résumé
│   ├── llms.txt.ts      Machine-readable summary for LLM crawlers
│   └── 404.astro        GitHub Pages-compatible error page
└── styles/global.css    Design tokens and shared styles

public/                  Images, fonts, favicon, and résumé PDF
tests/e2e/               Playwright browser tests (see below)
tests/e2e/slop/          Semantic design-slop detectors and fixtures
formal/                  TLA+ models and research scripts
docs/                    Design specs and implementation plans
DESIGN.md                Design system: tokens and rules
```

The site uses no server at runtime. Astro produces static files in `dist/`, and GitHub Pages serves those files directly.

## Design System

[`DESIGN.md`](DESIGN.md) records the visual system: one light palette with a single blue accent, system-font typography at weights 400 and 600, one 18px card radius, one shadow (on the hero card only), a frosted sticky header, and no scroll-linked motion. It follows Apple's design language from [awesome-design-md](https://github.com/VoltAgent/awesome-design-md), the [Vercel Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines), and the anti-slop rules of [taste-skill](https://github.com/Leonxlnx/taste-skill). [`.claude/commands/web-interface-guidelines.md`](.claude/commands/web-interface-guidelines.md) carries Vercel's review command (MIT).

These rules are enforced, not just written down. [`tests/e2e/slop/detectors.ts`](tests/e2e/slop/detectors.ts) audits each rendered page for common signs of AI-generated design: arrows on internal links, dot separators, eyebrow labels, cream backgrounds, everything-in-cards, numbered section markers, hero glows, scroll fades, illegible diagram text, and more. The detectors read meaning rather than matching strings: color in OKLCH, serif glyph shape, sentences segmented with `Intl.Segmenter`, link destinations, and animations that start on scroll. A positive fixture must trip every detector and a clean fixture must trip none.

## Content Model

Most content changes belong in [`src/data/resume.yaml`](src/data/resume.yaml). The build validates this file against [`src/data/schema.ts`](src/data/schema.ts); malformed URLs, missing fields, invalid dates, and unknown top-level keys fail the build.

| Key | Renders as |
| --- | --- |
| `profile` | Hero, headline, intro, figures card (`signals`), and the pronunciation line in Background |
| `experience` | Work history on the detailed résumé |
| `research` | Research and writing index: papers, patent, studies, teaching |
| `projects` | Graduate projects on the detailed résumé only |
| `education` | Education list in Background |

Two content rules are tested:

- Every figure shown on the homepage must also appear in the detailed work history, so a number cannot be published without its source.
- No phone number is published anywhere, PDFs included. Email appears only as an obfuscated link.

The inline prose renderer supports a deliberately small markup subset:

```text
*emphasis*  **strong**  `code`  [link](https://example.com)
```

### Detailed résumé flags

The normal URL displays the default résumé:

```text
https://mrityunjaykumar911.github.io/
```

These URLs display the detailed résumé while preserving the query string:

```text
https://mrityunjaykumar911.github.io/?flags=latest
https://mrityunjaykumar911.github.io/?preview
```

The detailed content comes from [`src/data/resume.latest.yaml`](src/data/resume.latest.yaml). It is included in the static deployment and is therefore **public and discoverable**. The flag controls presentation, not access.

For an uncommitted development override, create `src/data/resume.local.yaml`. It is git-ignored and takes precedence during `astro dev` only.

## Local Development

Use Node.js **26.13.0**, recorded in [`.node-version`](.node-version), and npm
(validated locally with npm **11.20.0**). GitHub Actions reads the same Node
version file. Astro requires at least Node 22.23.4; an arbitrary older Node 22
installation is not sufficient. Install or select the recorded version with your
Node version manager before running the commands below.

Run all website commands from the repository root, not the nested deck project.

```powershell
node --version
Copy-Item .env.example .env
npm ci
npx playwright install chromium
npm run dev
```

The committed lockfile uses public npm URLs, and CI installs from
`https://registry.npmjs.org/`. If your machine routes npm through a private
proxy, set `NPM_CONFIG_REGISTRY` and `NPM_CONFIG_REPLACE_REGISTRY_HOST` in your
shell only. Never add a repository `.npmrc`.

Create `.env` only on initial setup; do not overwrite an existing local file.
`npm ci` installs the committed dependency graph without re-resolving versions.
Use `npm install` only for intentional dependency changes, and commit the updated
manifest and lockfile together after validating a clean `npm ci`.

Open:

```text
http://localhost:4321/
http://localhost:4321/?flags=latest
http://localhost:4321/?preview
```

Create and validate a production build:

```powershell
npm run build
npm run preview
```

`npm run build` runs `astro check` before generating the static site.

## Playwright Tests

Install the Chromium test browser once:

```powershell
npx playwright install chromium
```

Run the complete suite:

```powershell
npm run test:e2e
```

Run with Playwright's interactive UI:

```powershell
npm run test:e2e:ui
```

The suite builds and serves the production site, then runs these files:

| File | Guards |
| --- | --- |
| `site.spec.ts` | Metadata, routes and preview flags, contact obfuscation, no em dashes, mobile layout, the study page, and claim sourcing |
| `slop.spec.ts` | The design-slop audit on every page at 1440px and 390px, its fixtures, and figure provenance |
| `profile-port.spec.ts` | Pronunciation line, graduate projects, and education formatting |
| `contact-privacy.spec.ts` | No phone number in any published file, PDFs included |
| `analytics.spec.ts` | The GA4 snippet loads and a page view is sent |
| `visual.spec.ts` | Pixel baselines; runs on Windows only |

A pre-push hook in [`.githooks/`](.githooks/pre-push) runs the whole suite, and `npm ci` enables it. If Chromium is installed somewhere other than the default, set `PLAYWRIGHT_BROWSERS_PATH` before pushing. After an intended visual change, refresh the Windows baselines with `npx playwright test --update-snapshots`.

Playwright uses a visible list reporter locally. Astro build and preview output is piped to the terminal so startup progress is never silent. On failure, screenshots, traces, and an HTML report are generated; CI uploads the report as an artifact.

### Opt-in generative visual-quality test

The method page has a separate multimodal VQA gate. It captures five actual Chromium views (`3440x1440`, `1920x768`, `1440x900`, `390x844`, and the studies section), records layout measurements, and submits them in one no-retry xAI request. The response must satisfy a strict JSON schema, review every view, score every criterion at least 4/5, and report no critical or major issue.

This test is intentionally excluded from normal CI because it makes a potentially billable provider call. Supply the credential through an external file; the path and credential are not persisted in the report.

```powershell
$env:METHOD_VQA_KEY_FILE='C:\path\to\xai-key.txt'
npm run test:method:vqa
Remove-Item Env:METHOD_VQA_KEY_FILE
```

The command first runs offline parser and one-call safety tests. Screenshots, measurements, and structured evidence are written under `test-results/vqa-artifacts`; the HTML report is written under `test-results/vqa-report`. Raw model output is not persisted. Deterministic preflight blocks horizontal overflow, substantive text below 14px, and a mobile hero longer than 1.1 viewports before any provider call. A passing generative verdict is a fallible visual-review signal, not proof of usability or design quality.

To validate browser capture without a provider call, set `METHOD_VQA_CAPTURE_ONLY=1` and run Playwright directly with `playwright.vqa.config.ts`. Capture-only mode attaches all five screenshots and measurements but does not produce a VQA verdict. It still fails when deterministic preflight finds a visual defect; that failure is evidence that the gate is working, not a provider error.

## CI and Deployment

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs on pushes and pull requests targeting `master`.

```mermaid
flowchart LR
    A[Push or pull request] --> B[npm ci]
    B --> C[Install Chromium]
    C --> D[Playwright tests]
    D -->|push to master| E[Astro static build]
    E --> F[Upload Pages artifact]
    F --> G[Deploy to GitHub Pages]
    D -->|pull request| H[Stop after validation]
```

A deployment cannot start unless the browser tests pass. Failed runs retain the Playwright HTML report for seven days.

### Build Environment Contract

Both CI installation jobs use [`.node-version`](.node-version), `npm ci`, and
the public npm registry. GitHub-hosted runners must not use a private package
proxy. The test job also installs Temurin Java 21 for the
TLA+ checks and Chromium with its Linux dependencies. A runner must be able to
reach npmjs, the Playwright browser CDN, and the sources used by the existing
TLA+ checks. A warm dependency cache is not a substitute for network access.

For another CI runner, reproduce the setup in this order:

```sh
export NPM_CONFIG_REGISTRY=https://registry.npmjs.org/
export NPM_CONFIG_REPLACE_REGISTRY_HOST=npmjs
export SITE_URL=https://mrityunjaykumar911.github.io
npm ci
npx playwright install --with-deps chromium
npm run test:tla
npm run test:study-c:offline
npm run test:e2e
npm run build
```

Select the Node version from `.node-version` and install Java 21 before these
commands. Upload only `dist/` as the Pages artifact after validation succeeds.
Do not publish the source workspace, `.env`, or local resume overlays.

### Build-Time Variables

| Variable | Local Setup | CI/CD |
| --- | --- | --- |
| `SITE_URL` | `.env`, using `.env.example` | Optional GitHub Actions repository variable `SITE_URL`; the workflow defaults to the current public URL |
| `PUBLIC_GA_ID` | `.env`; an empty value disables the existing analytics | Optional workflow environment setting; unset uses the existing code default, explicitly empty disables analytics |
| `DEV_ALLOWED_HOST` | Optional hostname in `.env` for a remote dev preview | Not needed for static build or Pages deployment |
| `NPM_CONFIG_REGISTRY` | Private proxy shell override; public registry otherwise | Explicitly set to `https://registry.npmjs.org/` in the workflow |
| `NPM_CONFIG_REPLACE_REGISTRY_HOST` | `always` for proxy routing | Explicitly set to `npmjs` in the workflow |

Vite's `PUBLIC_*` values are public, not a secret store. Credentials for optional
paid research runs belong outside the repository and normal CI; no provider key
is needed to build, test, or deploy this website. Do not set `PREVIEW_FLAGS` for
a release build. The detailed resume is intentionally public; preview flags and
unlisted URLs are not access controls.

### Dependency Proxy Troubleshooting

- `ETARGET` means the proxy cannot resolve the requested version. Check it with
    `npm view <package> versions --json`; do not delete the lockfile or change
    registries. Choose a compatible available version only as an intentional,
    reviewed dependency update.
- A tarball 404 containing a private feed hostname in CI means a private feed URL leaked into the lockfile or environment.
    Remove that URL and restore `https://registry.npmjs.org/<package>/-/<tarball>.tgz`
    for GitHub Actions. Keep integrity hashes intact and verify with public
    `npm ci`. Local proxy installs may rewrite these public hosts at runtime.
- A 404 at a canonical proxy URL can also mean the locked version is unavailable.
    Do not assume every tarball 404 is a routing defect.
- The repository tracks current public npm releases. If a private proxy
    lacks a locked version, install locally against the public registry instead
    of pinning older versions or adding `overrides`; older pins can drop
    security fixes (for example a DOMPurify sanitizer fix) and conflict with
    Dependabot.
- A missing Chromium executable is fixed by `npx playwright install chromium`
    locally, or `npx playwright install --with-deps chromium` on Linux CI.

GitHub Pages must be configured once under **Settings → Pages → Build and deployment → Source → GitHub Actions**.

## Configurable Deployment URL

The canonical origin and deployment base default to:

```text
https://mrityunjaykumar911.github.io
```

Override them with `SITE_URL` in a local `.env` or CI environment:

```env
SITE_URL=https://www3.cs.stonybrook.edu/~mrkumar/
```

The build derives the Astro base path from this URL, including metadata, sitemap entries, images, fonts, résumé links, and the detailed résumé route. This allows the same source to deploy at a domain root or under a path such as `/~mrkumar/`.

## Common Updates

Update published content:

```text
src/data/resume.yaml
```

Update public detailed content:

```text
src/data/resume.latest.yaml
```

Rebuild the résumé PDF from [`src/data/tex/main.tex`](src/data/tex/main.tex) and copy it over the published file, which keeps its stable URL:

```powershell
cd src/data/tex
latexmk -pdf main.tex
Copy-Item main.pdf ..\..\..\public\cv\MrityunjayKumar-CV.pdf
```

The published PDF never includes a phone number. `main.tex` reads the number
from `src/data/tex/contact.local.tex`, which git ignores:

```tex
\newcommand*{\phonenumber}{+1-...}
```

With that file present, the build is the full CV to send directly. Without it,
the build is the public CV. Remove or rename the file before building the copy
for `public/cv/`; the pre-push suite fails if a phone number reaches the site.

Before pushing:

```powershell
npm run test:e2e
```
