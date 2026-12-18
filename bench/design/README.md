# Design benchmark: hill climbing a personal website on seven pillars

A redesign should be accepted because it measurably improves the page, not because it looks
newer. This benchmark scores any website on seven pillars in a real browser, and compares each
version of this site with the one before it. A version **climbs** when its total rises and no
pillar falls by more than 3 points: a gain in one pillar may not hide a loss in another.

```
npm run bench:design                                   # every version in targets.json, plus the control
npm run bench:design -- --url "Name=https://example.com" # add any live site (never saved to the repo)
npm run bench:design -- --only v6                      # one target
```

Builds and measurements run in parallel on every core. Each past version is built from its
commit in `.bench-worktrees/` (cached) and served gzipped, as GitHub Pages serves it. Results go
to `results/latest.json` and `results/report.html`.

## The pillars

Each pillar is 0 to 100, measured in Chromium at 390x844 (phone) and 1440x900 (desktop) and
averaged. "First screen" means the viewport at load, with reduced motion so nothing is
mid-animation. The thresholds are in `pillars.mjs` and are fixed: a design climbs only by
changing the page, never by changing the ruler.

| Pillar | Question | Measured |
|---|---|---|
| Reach | Does the first screen answer who, what, proof and how to reach you? | The name visible (in the hero or the bar), a full sentence, a dated item, a contact link, and the name in the top quarter of the screen |
| Readability | Can the whole page be read comfortably? | Share of text at 14px or more, at 4.5:1 contrast or more, with line height 1.4 or more, and paragraphs of 40 to 85 characters per line |
| Calm | Is the first screen quiet? | Distinct type sizes (4 or fewer), text colours (3 or fewer), alignment lines (3 or fewer), decorated boxes (shadows, fills, gradients, borders), and 15 to 150 words. An empty first screen scores 0: it is empty, not calm |
| Speed | Is it light? | Bytes, JavaScript bytes, font bytes, requests and layout shift on a cold load |
| Access | Can everyone use it? | axe-core WCAG 2 A/AA violations weighted by impact, interactive targets of 24px or more, and a visible keyboard focus on the first ten tab stops |
| Robustness | Does it hold up? | No sideways scroll at 320, 390, 768, 1440 and 3840px; the same text without JavaScript and with reduced motion; no text left transparent after reading through |
| Findability | Can people and machines find and cite it? | Title, description, canonical URL, social card, structured data, `lang`, one `h1`, and internal links that resolve |

The total is the mean of the seven.

## How to climb

1. Run the benchmark on the current site and read the lowest pillar, not the total.
2. Change one thing aimed at that pillar.
3. Run again. Keep the change only if the version climbs (total up, no pillar down more than
   3 points). Otherwise revert it.
4. Add the kept version to `targets.json` so the history stays visible.

## The negative control

`control/index.html` is a page built to fail: tiny low-contrast text, a gradient banner where the
name should be, cards with shadows, a 2400px-wide paragraph, broken links, an image without alt
text, and a section hidden by script. The run exits with an error if it scores 50 or more. A ruler
that passes it measures nothing. It scores 47.6 today, and keeps 100 on Speed because it really
is tiny.

## Results (Dec 18 2026)

| Version | Reach | Readability | Calm | Speed | Access | Robustness | Findability | Total | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| Dec 5 baseline | 77.5 | 74.2 | 66.8 | 97.2 | 100 | 100 | 100 | 88.0 | |
| Dec 6 product page | 66.3 | 79.2 | 66.1 | 97.2 | 82 | 100 | 100 | 84.4 | did not climb (reach, access fell) |
| Dec 12 video hero | 55 | 78.5 | 50.3 | 97.2 | 83 | 100 | 100 | 80.6 | did not climb (reach, calm fell) |
| Dec 14 editorial v3 | 88.8 | 77.3 | 64.1 | 93.4 | 100 | 100 | 100 | 89.1 | did not climb (speed fell) |
| Dec 16 quiet v4 | 77.5 | 88.3 | 86.7 | 95.1 | 100 | 100 | 100 | 92.5 | did not climb (reach fell) |
| Dec 17 personal v5 | 88.8 | 93.8 | 87.7 | 95.1 | 100 | 100 | 100 | 95.1 | climbed |
| Dec 18 personal v6 | 100 | 95.9 | 100 | 95.1 | 98.8 | 100 | 100 | 98.5 | climbed |
| Negative control | 22.5 | 20 | 64.5 | 100 | 56 | 70 | 0 | 47.6 | |

What the history says: four of the six redesigns before v5 lost ground on at least one pillar.
The video hero cost the most (the film filled the first screen, so reach and calm fell); the
contrast failures behind the product page and video hero cost access. Robustness and Findability
score 100 on every version, so on this site they guard against regressions but do not rank.

## Limits

- **The ruler was written by the designer of v6.** The pillars encode one view of a good personal
  page (narrow column, few sizes, proof on the first screen), so a high score partly means "agrees
  with the author". An independent check is the missing eighth pillar: blind pairwise preference
  between versions by people or a model, fitted with Bradley-Terry, to test whether the measured
  pillars predict what readers prefer.
- Speed is measured against a local server, so compare it version to version, not against live
  sites reached over the network.
- Scores are deterministic for a given build and browser, but a Chromium update can move them
  slightly; rerun all versions together rather than comparing runs from different months.

## Cross-check with Lighthouse (`npm run bench:lighthouse`)

Google Lighthouse 12 (mobile and desktop presets, averaged) on the same builds, compared by rank
with the pillars it overlaps (results in `results/lighthouse.json`):

| Pillar | Lighthouse | Rank agreement (Spearman) | Reading |
|---|---|---|---|
| Access | Accessibility | 0.87 | Agree: both penalise the two versions with contrast failures |
| Findability | SEO | both 100 on every version | Agree, and neither ranks this site's versions |
| Speed | Performance | -0.43 | Disagree: Speed counts bytes and requests; Lighthouse times the load on a throttled phone |

The disagreement found a real regression the pillars missed. On the mobile preset v6 scores 59
and 60 in two runs, against 76 for v5: first contentful paint is 1.8 s for both, but largest
contentful paint is 5.0 s for v6 against 1.8 s for v5. v6's short hero puts a work row on the
first screen, and work rows are scroll-reveal targets, hidden by CSS until the reveal script runs.
The Speed pillar should therefore time the first screen under CPU throttling, not only count
bytes.
