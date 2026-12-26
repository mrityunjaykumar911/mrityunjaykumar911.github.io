# Publication Safety Model

`ResumePublication.tla` specifies the correctness-sensitive state of the public resume site. It deliberately excludes typography and layout optimization, which remain in Astro/CSS and are checked by Playwright.

## Safety invariants

- Production never renders the git-ignored local overlay.
- Canonical root and detailed routes remain indexable.
- Query-driven preview content remains `noindex`.
- A static build requires passing validation.
- Deployment requires both passing validation and a ready build.

## Refinement map

| TLA+ state | Implementation boundary | Executable refinement check |
| --- | --- | --- |
| `mode`, `content`, `overlay` | `src/lib/preview.ts`, `src/data/resume.ts` | `scripts/check-local-overlay.mjs`: a production build with a canary `resume.local.yaml` must not leak it; the same build with `import.meta.env.DEV &&` deleted must leak it into `latest.html` |
| `request`, `robots` | `ResumePage.astro`, `Base.astro` | Canonical, robots, and sitemap tests |
| `tests`, `build`, `deployment` | `.github/workflows/deploy.yml` | CI job dependencies |
| Rendered geometry | Astro components and CSS | Playwright geometry and screenshot tests |

The model proves properties of this abstract publication state machine. It does not prove that the Astro implementation refines the model automatically; Playwright and workflow checks are the executable refinement boundary.

## Run

```powershell
npm run test:tla   # the models, checked by Manyan, and the refinement checks
npm run test:tlc   # the same models, checked by TLC
```

[Manyan](https://manyan.julin.ai/) is a fast checker for TLA+ that needs no Java. It comes from npm at one exact version and runs as WebAssembly, so it sees only the model files it is given. It is young, so TLC stays as a second opinion: both must give the expected answer for every model, and CI runs both.

The trace checks (`scripts/page-trace-tlc.mjs`, `scripts/check-disclosure-observed.mjs`) and Study C use TLC only.

TLC uses Java from `JAVA_HOME`, `PATH`, or the git-ignored `.tools/java` directory. It downloads pinned TLA+ tools release `v1.7.4` into `.tools` when needed.

Each command checks the safe model and then verifies three deliberate mutants. Each mutant must produce the expected counterexample, demonstrating that the safety invariants are not vacuous.

## What `npm run test:tla` checks

| Model | Claim | Evidence against the real site |
| --- | --- | --- |
| `ResumePublication.tla` | Publication safety (above). `NoPrivateInProduction` is stated over an environment-chosen `overlay`, and its mutant is the realistic one-token fault (the guard without `DEV &&`), not an action that writes private content directly. | `scripts/check-local-overlay.mjs` (canary build + guard mutant) |
| `policy/Disclosure.tla` | Lattice disclosure over every published sink, generated from `policy/policy.json`. `fixed` is the repository and must hold; `current` (the pre-Dec-4-2026 baseline) and three mutants must each fail at their own invariant. | `tests/e2e/disclosure.spec.ts` runs `policy/check_artifacts.py` over every byte in `dist/`, PDFs included, plus one case per failure mode (undeclared PII, missing sink, unreadable PDF) |
| `engines/EngineFloor.tla` | The page keeps every essential declaration on the oldest engine in `engines/floor.json` (a 2022 LG TV, Chromium 87), for every default CSS target a toolchain upgrade may adopt. Instantiated from usage classes scanned out of `src/`. `fixed` must hold and reach a loaded page; three mutants (unpinned target, unguarded svh, fallback-only under an unpinned target) must each fail at `NoLayoutLoss`. | `tests/e2e/engine-floor.spec.ts`: `scripts/check-engine-floor.mjs` evaluates `NoLayoutLoss` on the CSS bytes in `dist/` (three injected defects must fail), and the home hero is rendered with its CSS reduced to what Chromium 87 keeps, at 1920x1080, 1280x720 and 800x600 |
| `page/PageLoad.tla` | Page-load reveal hypotheses H1-H4. | `tests/e2e/page-load-model.spec.ts`: traces from every built page, replayed by TLC, plus one mutant per hypothesis |
| `agent/ReleaseGate.tla` | Release gate against TOCTOU. | Run with its seven mutants by `scripts/study-c/tlc.mjs` (Study C) |
| `VisualVariant.tla` | Typographic box constraint. | Cross-checked against the optimizer's enumeration |

Deadlock checking is on everywhere except `agent/`, whose bounded configs stop legitimately when their counters run out; the Study C runner separately requires the safe model to publish.
