import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { loadFloor, stripForEngine } from '../../scripts/engine-floor.mjs';

/**
 * The concrete half of formal/engines.
 *
 * 1. Bytes: scripts/check-engine-floor.mjs evaluates EngineFloor.tla's NoLayoutLoss
 *    on the CSS in dist/, for every engine in floor.json. A copy of dist/ with the
 *    Dec 9 defect put back must fail, so a pass is not a check that never looks.
 * 2. Layout: render the home page with each stylesheet reduced to what the floor
 *    engine keeps (stripForEngine, same feature table), at TV and narrow sizes,
 *    and check the hero geometry that broke on a 2022 LG TV. This is an emulation
 *    in current Chromium, not Chromium 87: it models parse-time drops of the CSS
 *    features in floor.json and nothing else (no JS engine, no rendering bugs).
 */

const floor = loadFloor();
const CHECKER = path.resolve('scripts/check-engine-floor.mjs');

function check(dist: string) {
  const r = spawnSync(process.execPath, [CHECKER, '--dist', dist], { encoding: 'utf8' });
  if (r.error) throw r.error;
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

test.describe.configure({ mode: 'serial' });

test('dist/ keeps every essential declaration on the floor engines', async () => {
  const { code, out } = check('dist');
  expect(out, out).toContain('RESULT: PASS');
  expect(code).toBe(0);
});

test('the checker rejects dist/ with the Dec 9 defects put back', async () => {
  const defects = [
    '@media (width<=900px){.hero{display:block}}',          // what the unpinned minifier shipped
    '.hero{min-height:clamp(520px,88svh - 108px,820px)}',   // svh with its fallback elided
    '.hero-media{left:50%;translate:-50% 0}',               // translate property used for layout
  ];
  for (const defect of defects) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'engine-floor-'));
    cpSync('dist', dir, { recursive: true });
    const index = path.join(dir, 'index.html');
    writeFileSync(index, readFileSync(index, 'utf8').replace('</style>', `${defect}</style>`));
    const { code, out } = check(dir);
    expect(out, `${defect}\n${out}`).toContain('RESULT: FAIL');
    expect(code).toBe(1);
  }
});

/** Serve every HTML document with its stylesheets as the floor engine parses them. */
async function asFloorEngine(page: Page, mutate: (css: string) => string = (css) => css) {
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    const html = (await response.text()).replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (_m, open, css, close) => `${open}${stripForEngine(mutate(css), floor)}${close}`);
    await route.fulfill({ response, body: html });
  });
}

async function heroGeometry(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const hero = box('#hero');
    const media = box('#hero .hero-media');
    const stage = box('#hero .hero-stage');
    const next = box('#hero ~ section');
    return {
      overflowTop: Math.max(0, hero.top - media.top),
      overflowBottom: Math.max(0, media.bottom - hero.bottom),
      stageHeight: stage.height,
      stageBottom: stage.bottom,
      // the film fills the first screen: full width, or full height under the header and strip
      fillsFirstScreen: Math.abs(stage.width - innerWidth) <= 2 || Math.abs(stage.bottom - innerHeight) <= 2,
      stageRatio: stage.width / stage.height,
      mediaCenterOffset: Math.abs((media.left + media.right) / 2 - innerWidth / 2),
      nextBelowHero: next.top >= hero.bottom - 1,
      sideways: document.documentElement.scrollWidth - innerWidth,
      css: [...document.querySelectorAll('style')].map((s) => s.textContent).join(''),
    };
  });
}

for (const viewport of [
  { name: '1080p TV', width: 1920, height: 1080, narrow: false },
  { name: '720p TV', width: 1280, height: 720, narrow: false },
  { name: 'narrow layout', width: 800, height: 600, narrow: true },
]) {
  test(`home hero holds its layout on the floor engine: ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await asFloorEngine(page);
    await page.goto('/');
    const g = await heroGeometry(page);
    // Non-vacuity: the emulation really removed the newer syntax.
    expect(g.css).not.toMatch(/\d(svh|dvh|lvh)\b|@media[^{]*width\s*[<>]|aspect-ratio|[;{]translate:/);
    expect(g.stageHeight).toBeGreaterThan(100);
    expect(Math.abs(g.stageRatio - 16 / 9)).toBeLessThan(0.02);
    expect(g.sideways).toBeLessThanOrEqual(0);
    if (viewport.narrow) {
      expect(g.mediaCenterOffset).toBeLessThan(2);
    } else {
      expect(g.overflowTop).toBeLessThanOrEqual(1);
      expect(g.overflowBottom).toBeLessThanOrEqual(1);
      expect(g.nextBelowHero).toBe(true);
      // The film fills, and fits, the first screen (its width comes from a vh fallback here).
      expect(g.stageBottom).toBeLessThanOrEqual(viewport.height + 1);
      expect(g.fillsFirstScreen).toBe(true);
    }
  });
}

test('the layout check fires when the film loses its vh fallback (the Dec 9 TV failure, today)', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  // Delete the vh line of the film's width, as the minifier would at a modern target; the
  // floor engine then drops the svh line too, the width falls back to the 1120px content
  // column, and the film shrinks to a box in the middle of the TV.
  const vhLine = /--media-w:min\(100vw, ?max\(320px, ?calc\(\(100vh - 108px\) \* 16 \/ 9\)\)\);?/g;
  let removed = 0;
  await asFloorEngine(page, (css) => css.replace(vhLine, () => { removed++; return ''; }));
  await page.goto('/');
  expect(removed).toBeGreaterThan(0); // non-vacuity: the mutation hit the built CSS
  const g = await heroGeometry(page);
  expect(g.fillsFirstScreen).toBe(false);
});
