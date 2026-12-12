# Engine floor

Design note for `formal/engines`. Worked example: this site on a 2022 LG OLED.

## The defect (Dec 9 2026)

On a 55 inch 2022 LG TV the home page fell apart: the hero video sat over the header and
the next section. The TV's browser is Chromium 87 (webOS TV 22) and it is never upgraded.

The source CSS was not the cause. It used `max-width` media queries everywhere. The cause
was the build. Vite's default CSS target is a modern baseline, so the minifier (Lightning
CSS) rewrote every `max-width` query into range syntax (`width<=900px`, Chromium 104+). An
old engine drops each such block whole. On top of that, the hero height used `svh`
(Chromium 108+) with no fallback, the hero box used `aspect-ratio` (88+), the narrow hero
was positioned with the `translate` property (104+), `body` used `overflow-x: clip` (90+),
and the eval study used a `:not()` selector list (88+) and `color-mix()` (111+).

## Why a model, and not only a test

A test checks today's build. This class of defect comes from the toolchain, and the
toolchain changes under us: a minifier rewrites source into newer syntax, and deletes a
fallback once its target parses the declaration that overrides it. Both rewrites depend on
the bundler's default target, which rises with every upgrade. You cannot test a future
default. You can quantify over it.

`EngineFloor.tla` does that. A build turns each source usage into what the minifier emits
at the effective target (the floor if pinned, else whatever default the toolchain moved
to), then an engine on the floor loads the page. `NoLayoutLoss`: no essential declaration
is dropped with nothing left in its place. TLC explores every default in
`floor.json:toolchainDefaults`.

The model is small (15 states). It is not the load-bearing part. Its job is the one claim a
test cannot make: the property survives toolchain upgrades if and only if the target is
pinned and every newer feature is guarded.

## One policy, three readers

```
floor.json ─┬─> astro.config.mjs        vite.build.cssTarget = chrome<floor>
            ├─> gen-engine-floor-tla.mjs ─> EF_*.tla ─> TLC      (all toolchain defaults)
            └─> engine-floor.mjs scanner ─┬─> src/   usage classes for the model
                                          ├─> dist/  NoLayoutLoss on shipped bytes
                                          └─> stripForEngine: CSS as Chromium 87 keeps it,
                                              rendered by Playwright
```

`Uses` in the model is not hand-written. The scanner extracts it from `src/`, so a new
`svh` in a component changes the model instance on the next run.

Features are classed `essential` (losing it changes layout or legibility) or `cosmetic`
(balanced line breaks, scroll-linked effects). An essential use is fine if it is in a
motion-only or hover-only context, if an earlier declaration of the same property in the
same rule is floor-safe (`fallback`), or if it sits inside a positive `@supports` for that
feature (`supports`). Range media queries have no guard form; they must not ship.

## Mutation, applied to the instance

As in `formal/policy`, mutants change the instance, not the spec:

| Variant | Change | Expected |
| --- | --- | --- |
| `fixed` | the repository | passes |
| `fixed-reach` | `NeverLoads` as invariant | violated, so `fixed` is not vacuous |
| `mutunpinned` | target not pinned | `NoLayoutLoss`: default 107 ships `mq-range`, Chromium 87 drops it (the Dec 9 bug) |
| `mutnofallback` | one more `svh` with no fallback, target pinned | `NoLayoutLoss` |
| `mutelided` | only fallback-guarded `svh`, target not pinned | `NoLayoutLoss`: at default 120 the fallback is elided |

The byte checker has a 20-case self-test, and `engine-floor.spec.ts` injects three
defects into a copy of `dist/` and requires a FAIL for each.

## What the byte check found that the model could not

`overflow-x: hidden; overflow-x: clip` on `body` is a correct fallback pair. Lightning CSS
deleted the `hidden` line even with the target pinned to Chromium 87, because its
compatibility data treats `clip` as supported there. The model assumes the minifier's
compatibility data is right; the dist check does not. The fix puts `clip` behind
`@supports (overflow-x: clip)`.

The 800x600 render also found a defect that was live on master in current browsers: the
narrow hero added `margin: 0 auto` on top of `left: 50%`, so a video narrower than the
column sat 154px right of centre.

## The real engine (Dec 12 2026)

The Dec 11 TV photos showed the table itself was incomplete: flex `gap` (84) was not in it,
and `inset` (87) passed at a floor of 87. The TV runs optional chaining (the film's pause
control appears) but not flex gap, so it behaves like Chromium 80 to 83; the floor is now 79.

`npm run test:engine79` (`scripts/engine79/compare.mjs`, in CI) loads every built page in a
real HeadlessChrome 79 (`chrome-aws-lambda@2.0.2`) and in current Chromium, at 1920x1080 and
1280x720. It fails on a page error, a non-text box that moves or resizes by more than
max(30px, 6%), header links closer than 20px, a header bar narrower than the viewport, study
diagrams that do not render, or a hero film that does not play. Two mutants must fail: the
page without the flex-gap shim (links touch, as on the TV) and without the runtime polyfills
(Mermaid throws). Its first run found what the table missed:

| Found in Chromium 79 | Since | Fix |
|---|---|---|
| `?.` in four homepage scripts: whole script is a syntax error | 80 | client JS target from `floor.json` (Astro pins `esnext`) |
| `Object.hasOwn`, `Array.prototype.at` called by Mermaid | 93, 92 | `src/scripts/floor-polyfills.js` |
| `padding-inline: var(--gutter)` kept by the minifier | 87 | physical sides; feature `logical-shorthand` |
| `:not(aside.definition-band)`: whole rule dropped | 88 | `:not(.definition-band)`; `not-list` flags any non-simple argument |
| flex-gap shim re-flowed wrapped items onto one line | n/a | line ends keep their margin |

The byte check and the model still matter: they fail at build time and name the declaration.
The real engine is the oracle for what neither knows to look for.

## Limits

- `stripForEngine` models parse-time drops of the features in `floor.json` and nothing
  else. It runs in current Chromium, so it does not cover JavaScript features, Chromium 87
  rendering bugs, or features missing from the table. The real-engine check above covers
  those for Chromium 79, at two viewport sizes and only for the built pages.
- `@supports` evaluation in the emulation is conservative string matching.
- The floor is one engine today. Samsung 2022 TVs run Chromium 85; adding them is one line
  in `floor.json`, and the checker will then list what else needs a fallback (`inset`, 87).
