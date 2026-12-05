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
npm run test:tla
```

The runner uses Java from `JAVA_HOME`, `PATH`, or the git-ignored `.tools/java` directory. It downloads pinned TLA+ tools release `v1.7.4` into `.tools` when needed.

The command checks the safe model and then verifies three deliberate mutants. Each mutant must produce the expected counterexample, demonstrating that the safety invariants are not vacuous.

## What `npm run test:tla` checks

| Model | Claim | Evidence against the real site |
| --- | --- | --- |
| `ResumePublication.tla` | Publication safety (above). `NoPrivateInProduction` is stated over an environment-chosen `overlay`, and its mutant is the realistic one-token fault (the guard without `DEV &&`), not an action that writes private content directly. | `scripts/check-local-overlay.mjs` (canary build + guard mutant) |
| `policy/Disclosure.tla` | Lattice disclosure over every published sink, generated from `policy/policy.json`. `fixed` is the repository and must hold; `current` (the pre-Dec-4-2026 baseline) and three mutants must each fail at their own invariant. | `tests/e2e/disclosure.spec.ts` runs `policy/check_artifacts.py` over every byte in `dist/`, PDFs included, plus one case per failure mode (undeclared PII, missing sink, unreadable PDF) |
| `page/PageLoad.tla` | Page-load reveal hypotheses H1-H4. | `tests/e2e/page-load-model.spec.ts`: traces from every built page, replayed by TLC, plus one mutant per hypothesis |
| `agent/ReleaseGate.tla` | Release gate against TOCTOU. | Run with its seven mutants by `scripts/study-c/tlc.mjs` (Study C) |
| `VisualVariant.tla` | Typographic box constraint. | Cross-checked against the optimizer's enumeration |

Deadlock checking is on everywhere except `agent/`, whose bounded configs stop legitimately when their counters run out; the Study C runner separately requires the safe model to publish.
