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
/** Serve every HTML document with its stylesheets as the floor engine parses them.
 *  Flex gap is parsed but not laid out there, so stripForEngine moves it to --flexgap-*
 *  (registered non-inheriting) and the page's shim runs in 'emulate' mode to read it. */
async function asFloorEngine(
  page: Page,
  mutate: (css: string) => string = (css) => css,
  mutateHtml: (html: string) => string = (html) => html,
) {
  await page.addInitScript(() => {
    for (const name of ['--flexgap-gap', '--flexgap-row-gap', '--flexgap-column-gap']) {
      try { CSS.registerProperty({ name, syntax: '*', inherits: false }); } catch { /* registered already */ }
    }
    (window as unknown as { __flexGapShim?: string }).__flexGapShim = 'emulate';
  });
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    const html = mutateHtml(await response.text()).replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (_m, open, css, close) => `${open}${stripForEngine(mutate(css), floor)}${close}`);
    await route.fulfill({ response, body: html });
  });
}

/** What broke on the TV on Dec 11: the header bar, and flex spacing in the header and footer. */
async function chromeGeometry(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector('.site-header')!;
    const bar = getComputedStyle(header, '::before');
    const gaps = (selector: string) => {
      const items = [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
      const out: number[] = [];
      for (let i = 1; i < items.length; i++) if (Math.abs(items[i].top - items[i - 1].top) < 4) out.push(items[i].left - items[i - 1].right);
      return out;
    };
    return {
      barWidth: parseFloat(bar.width),
      barHeight: parseFloat(bar.height),
      headerHeight: header.getBoundingClientRect().height,
      navGaps: gaps('.site-header .site-nav a'),
      footerGaps: gaps('.site-footer nav a'),
    };
  });
}

async function heroGeometry(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const hero = box('#hero');
    const copy = box('#hero .hero-copy');
    // Homepage (v6) has no aside: the pronunciation note sits between the name and the copy.
    const asideEl = document.querySelector('#hero .hero-aside');
    const aside = asideEl ? asideEl.getBoundingClientRect() : null;
    const title = box('#hero .hero-title');
    const facts = [...document.querySelectorAll('#hero .hero-facts dd')].map((el) => el.getBoundingClientRect());
    const tops = facts.map((r) => Math.round(r.top));
    const inside = (r: DOMRect) => r.left >= hero.left - 1 && r.right <= hero.right + 1;
    const note = document.querySelector('#hero .hero-note');
    const actions = [...document.querySelectorAll('#hero .hero-actions a, #hero .hero-links a')].map((el) => el.getBoundingClientRect());
    const name = document.querySelector('#hero .hero-name');
    const toggle = document.querySelector('#hero .theme-toggle');
    return {
      // The evidence always follows the copy. On the detailed résumé, wide screens set its three
      // facts in one row and narrow screens stack them.
      stacked: aside ? aside.top >= copy.bottom - 1 : false,
      // Homepage (v6): the note sits under the name and above the copy.
      noteBetween: note !== null && name !== null &&
        note.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 1 &&
        note.getBoundingClientRect().bottom <= copy.top + 1,
      // The theme switch shares the name's line, at the column's right edge.
      toggleBesideName: toggle !== null && name !== null &&
        Math.abs((toggle.getBoundingClientRect().top + toggle.getBoundingClientRect().bottom) / 2 - (name.getBoundingClientRect().top + name.getBoundingClientRect().bottom) / 2) <= 4 &&
        toggle.getBoundingClientRect().right <= hero.right + 13,
      factsOneRow: new Set(tops).size === 1,
      titleInside: inside(title),
      factsInside: facts.length > 0 && facts.every(inside),
      // Homepage (DESIGN.md v6): one reading column, at most 440px.
      heroWidth: hero.width,
      heroCentre: Math.abs(hero.left + hero.width / 2 - innerWidth / 2),
      noteInside: note !== null && inside(note.getBoundingClientRect()),
      // Icons are 44px targets whose glyphs align with the column; the target may overhang by 12px.
      actionsInside: actions.length >= 3 && actions.every((r) => r.left >= hero.left - 13 && r.right <= hero.right + 13),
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
    expect(g.sideways).toBeLessThanOrEqual(0);
    expect(g.titleInside).toBe(true);
    expect(g.actionsInside).toBe(true);
    expect(g.noteInside).toBe(true);
    expect(g.noteBetween).toBe(true);
    expect(g.toggleBesideName).toBe(true);
    // DESIGN.md v6: one centred column, never wider than 440px.
    expect(g.heroWidth).toBeLessThanOrEqual(441);
    expect(g.heroCentre).toBeLessThanOrEqual(1);
  });

  test(`résumé hero facts hold their layout on the floor engine: ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await asFloorEngine(page);
    await page.goto('/latest.html');
    const g = await heroGeometry(page);
    expect(g.sideways).toBeLessThanOrEqual(0);
    expect(g.titleInside).toBe(true);
    expect(g.factsInside).toBe(true);
    expect(g.stacked).toBe(true);
    expect(g.factsOneRow).toBe(!viewport.narrow);
  });
}

for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) {
  test(`header bar and link spacing hold on the floor engine at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await asFloorEngine(page);
    // DESIGN.md v6: only the detailed résumé has the bar.
    await page.goto('/latest.html');
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-flexgap-shim'));
    await page.waitForTimeout(150);
    const g = await chromeGeometry(page);
    // The paper bar spans the viewport behind the header, so no page text shows through it.
    expect(g.barWidth).toBeGreaterThanOrEqual(viewport.width - 1);
    expect(g.barHeight).toBeGreaterThanOrEqual(g.headerHeight - 1);
    // Header links keep their 28px spacing; footer links their 24px.
    expect(g.navGaps.length).toBeGreaterThanOrEqual(3);
    for (const gap of g.navGaps) expect(gap).toBeGreaterThanOrEqual(26);
    expect(g.footerGaps.length).toBeGreaterThanOrEqual(1);
    for (const gap of g.footerGaps) expect(gap).toBeGreaterThanOrEqual(22);
  });
}

test('the spacing check fires without the flex-gap shim (the Dec 11 TV render)', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  let removed = 0;
  await asFloorEngine(page, undefined, (html) => html.replace(/<script\b[^>]*data-flexgap-shim-src[^>]*>[\s\S]*?<\/script>/, () => { removed++; return ''; }));
  await page.goto('/latest.html'); // v6: the bar lives here
  await page.waitForTimeout(300);
  expect(removed).toBe(1); // non-vacuity: the shim was in the page and is now gone
  const g = await chromeGeometry(page);
  expect(Math.max(...g.navGaps)).toBeLessThan(2); // "EngineeringWritingAboutContactRésumé"
});

test('the bar check fires when the header bar uses inset (the Dec 11 TV render)', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const longhands = /(\.site-header\[[^\]]*\]:before\{[^}]*?)top:0;bottom:0;left:calc\(50% - 50vw\);right:calc\(50% - 50vw\)/g;
  let removed = 0;
  await asFloorEngine(page, (css) => css.replace(longhands, (_m, head) => { removed++; return `${head}inset:0 calc(50% - 50vw)`; }));
  await page.goto('/latest.html'); // v6: the bar lives here
  await page.waitForTimeout(300);
  expect(removed).toBeGreaterThan(0);
  const g = await chromeGeometry(page);
  expect(g.barWidth).toBeLessThan(10); // no bar: page text shows through the sticky header
});
