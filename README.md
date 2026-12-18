# Mrityunjay Kumar — Personal Site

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
| No automated tests | 146 Playwright browser tests on every core, 25 visual QA checks, TLA+ models and a real Chromium 79 comparison |
| Branch output deployed directly | Test-gated GitHub Actions deployment |

## Architecture

Agents and new contributors: start with [`FEATURES.md`](FEATURES.md), which maps every feature to
its files, data and tests.


```text
src/
├── components/          Reusable page sections and shared résumé renderer
├── data/
│   ├── resume.yaml      Default published résumé
│   ├── resume.latest.yaml
│   │                    Public detailed résumé (/latest.html, indexed)
│   ├── resume.local.yaml
│   │                    Optional git-ignored development override
│   ├── resume.ts        Loading, validation, filtering, and overlay merge
│   └── schema.ts        Zod content schemas
├── layouts/Base.astro   Metadata, fonts, and document shell
├── lib/                 Preview, URL, and text helpers
├── pages/
│   ├── index.astro      Default route
│   ├── latest/          Prebuilt detailed route
│   └── 404.astro        GitHub Pages-compatible error page
└── styles/global.css    Design tokens and shared styles

public/                  Images, fonts, favicon, and résumé PDF
tests/e2e/               Playwright browser tests
```

The site uses no server at runtime. Astro produces static files in `dist/`, and GitHub Pages serves those files directly.

## Content Model

Most content changes belong in [`src/data/resume.yaml`](src/data/resume.yaml). The build validates this file against [`src/data/schema.ts`](src/data/schema.ts); malformed URLs, missing fields, invalid dates, and unknown top-level keys fail the build.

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
The committed lockfile uses public npm tarball URLs so GitHub-hosted runners work
without a Microsoft-only package feed. Microsoft proxy routing is a local
machine environment choice, not a repository-wide CI setting.

```powershell
node --version
npm --version
npm config get registry
npm config get replace-registry-host
Copy-Item .env.example .env
npm ci
npx playwright install chromium
npm run dev
```

On a Microsoft-proxy-enabled workstation, set both variables for the current
PowerShell session before dependency commands:

```powershell
$env:NPM_CONFIG_REGISTRY = 'https://packagefeedproxy.microsoft.io/npm/'
$env:NPM_CONFIG_REPLACE_REGISTRY_HOST = 'always'
npm config get registry
npm config get replace-registry-host
```

Do not add a repository `.npmrc` for the proxy. The proxy is intentionally
machine-local, and GitHub Actions must use `https://registry.npmjs.org/`.
A clean local install should still pass with `npm ci` after the two environment
variables are set.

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

## Design Benchmark

`npm run bench:design` scores every version of the homepage on seven pillars (reach,
readability, calm, speed, access, robustness, findability) in a real browser, on every core, and
says whether each redesign climbed: total up and no pillar down more than 3 points. Six
redesigns between Dec 5 and Dec 18 2026 went from 88.0 to 98.5, but only the last two climbed;
the others each lost ground on a pillar. Method, thresholds, the negative control and the limits
are in [`bench/design/README.md`](bench/design/README.md).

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

Run one test while you work (see the recipes in [`FEATURES.md`](FEATURES.md)):

```powershell
npx playwright test -g "homepage leads with the author"
```

The suite builds and serves the production site. Locally it reuses a server already on port 4173
that serves `dist/`, so run `npx astro build` before rerunning. There are 146 tests in 17 files:

| File | Tests | What it guards |
|---|---|---|
| `site.spec.ts` | 27 | metadata, the hero column at nine sizes, type and colour, links, flags, no em dashes |
| `slop.spec.ts` | 21 | design-slop detectors on every page, and that every figure is backed by the résumé |
| `review-dec5.spec.ts` | 18 | hero first paint, the research index and its "Show N more", scroll reveal, the eval-pipeline page |
| `hero-motion.spec.ts` | 13 | load motion on both heroes, View Transitions, reduced motion, no-JavaScript fallback |
| `engine-floor.spec.ts` | 12 | layout on the TV floor engines (Chromium 79/87), with mutants that must fail |
| `review-dec9.spec.ts` | 11 | dated two-line rows, icon and text-link actions, KaTeX, the newest item |
| `disclosure.spec.ts` | 9 | the email and phone policy on the built bytes (TLA+), with mutants |
| `theme.spec.ts` | 6 | the light/black switch: default, toggle, memory, no flash, contrast on black, blocked storage |
| `latest-strip.spec.ts`, `profile-port.spec.ts` | 6, 5 | the newest item and no strip anywhere; headings, pronunciation, hero icons |
| `paper.spec.ts`, `notes.spec.ts` | 4, 3 | the paper and note pages |
| `page-load-model.spec.ts` | 3 | every page's reveal trace checked against `formal/page/PageLoad.tla`, and no external module script on the résumé pages |
| `visual.spec.ts`, `nav.spec.ts`, `nav-and-contact.spec.ts`, `analytics.spec.ts` | 2 each | screenshots, scroll-spy, analytics |

Playwright uses a visible list reporter locally. Astro build and preview output is piped to the terminal so startup progress is never silent. On failure, screenshots, traces, and an HTML report are generated; CI uploads the report as an artifact.

### Parallel runs

Both Playwright configs run on every core (`workers: '100%'`), locally and in CI. Until December
17, 2026 they did not: the e2e config used Playwright's default of half the cores, which is a
single worker on a 2-core machine, and CI pinned it to 1. VQA was pinned to one worker with
`fullyParallel: false`, although its tests share no state.

Measured on the same build, on a 2-core Intel Xeon at 2.1 GHz:

| Suite | 1 worker (before) | Every core (now) | Speedup |
|---|---|---|---|
| e2e, 137 tests | 406 s (6 min 46 s) | 224 s (3 min 44 s) | 1.81× |
| VQA, 25 tests | 29 s | 24 s | 1.2× (mostly server start-up) |

In CI (GitHub's 4-core `ubuntu-latest` runner), from the job logs:

| Run | Workers | e2e | VQA |
|---|---|---|---|
| Last master run before the change | 1 | 134 tests, 5.9 min | 20.3 s |
| PR #64 | 4 | 137 tests, 3.0 min | 22.1 s |

More cores help further, up to a floor. Files that set `mode: 'serial'` (`disclosure`,
`engine-floor`, `page-load-model`) run on one worker each. The slowest is
`page-load-model.spec.ts`, about 2.4 minutes on its own, so no machine finishes the suite faster
than that until that file is split.

Running in parallel exposed one hidden timing bug. The page-load trace settled after a fixed
1.5-second wait, so under load an IntersectionObserver callback could arrive after "settle" and
the model rejected a correct page. It now settles once the event loop has drained: a few frames,
each followed by a task. A test that passes only when run alone has a timing bug; fix it rather
than pinning workers to 1.

### Visual QA gate

`npm run test:method:vqa` has two layers.

**Deterministic preflight (gated in CI).** `tests/vqa/preflight.spec.ts` measures every page at four viewports (`3440x1440`, `1920x768`, `1440x900`, `390x844`), 24 checks in all, with no model call. It fails on horizontal overflow, substantive text below 14px (labels, captions, code and chrome are exempt; see `tests/vqa/measure.ts`), a missing `<h1>` or one outside 28-96px, and a lede below 16px. The rules are layout-agnostic: the previous version read class names from a method-page layout that a redesign removed, so it crashed instead of checking anything.

**Generative judge (opt-in).** `tests/vqa/method.spec.ts` captures the method page in five views (the four above plus the studies section) and submits them in one no-retry xAI request. The response must satisfy a strict JSON schema, review every view, score every criterion at least 4/5, and report no critical or major issue. It runs only when `METHOD_VQA_KEY_FILE` is set; otherwise it is reported as skipped. CI has no xAI key, so in CI it is always skipped and only the preflight gates deploys. A model verdict can differ between runs on the same screenshots, so treat it as a fallible review signal, not proof of design quality.

```powershell
$env:METHOD_VQA_KEY_FILE='C:\path\to\xai-key.txt'
npm run test:method:vqa
Remove-Item Env:METHOD_VQA_KEY_FILE
```

The command first runs offline parser and one-call safety tests. Screenshots, measurements, and structured evidence are written under `test-results/vqa-artifacts`; the HTML report is written under `test-results/vqa-report`. Raw model output is not persisted.

## CI and Deployment

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs on pushes and pull requests targeting `master`.

```mermaid
flowchart LR
    A[Push or pull request] --> B[npm ci]
    B --> C[Install Chromium]
    C --> D[Playwright tests]
    D --> V[Visual QA gate]
    V -->|push to master| E[Astro static build]
    E --> F[Upload Pages artifact]
    F --> G[Deploy to GitHub Pages]
    V -->|pull request| H[Stop after validation]
```

A deployment cannot start unless the browser tests pass. Failed runs retain the Playwright HTML report for seven days.

### Build Environment Contract

Both CI installation jobs use [`.node-version`](.node-version), `npm ci`, and
the public npm registry. GitHub-hosted runners must not use the Microsoft
employee/package-feed proxy. The test job also installs Temurin Java 21 for the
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
| `NPM_CONFIG_REGISTRY` | Microsoft proxy shell override; public registry otherwise | Explicitly set to `https://registry.npmjs.org/` in the workflow |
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
- A tarball 404 containing `/_packaging/` or an internal Azure Feed hostname
    in CI means a private feed URL leaked into the lockfile or environment.
    Remove that URL and restore `https://registry.npmjs.org/<package>/-/<tarball>.tgz`
    for GitHub Actions. Keep integrity hashes intact and verify with public
    `npm ci`. Local proxy installs may rewrite these public hosts at runtime.
- A 404 at a canonical proxy URL can also mean the locked version is unavailable.
    Do not assume every tarball 404 is a routing defect.
- The repository tracks current public npm releases. If the Microsoft proxy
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

Replace the résumé PDF while keeping its stable URL:

```text
public/cv/MrityunjayKumar-CV.pdf
```

Before pushing:

```powershell
npm run test:e2e
```
