import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { IN_PAGE_RULES, auditPage, claimFigures, normaliseFigures } from './slop/detectors';

/**
 * Design-slop audit. Every detector judges the rendered page (styles, geometry, OKLCH colour,
 * glyph shape, sentence segmentation, live animations, link destinations), and every detector
 * is proven twice: it must fire on a page built to commit the indicator, and stay silent on a
 * clean one. Only then is it trusted on the site.
 */

const PAGES = ['/', '/latest.html', '/method.html', '/studies/eval-pipeline.html', '/studies/run-broke-not-model.html', '/notes/ten-prs.html', '/404.html'];
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const fixture = (file: string) => readFileSync(new URL(`./slop/${file}`, import.meta.url), 'utf8');

async function settle(page: Page) {
  // Audit everything a reader can reach: open every collapsed section first.
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  await page.evaluate(() => document.fonts.ready);
  // Diagrams render in the browser; audit them as a reader sees them, after rendering and sizing.
  await page.waitForFunction(
    () => !document.querySelector('pre.mermaid') || ['rendered', 'error'].includes(document.documentElement.dataset.mermaid ?? ''),
    null,
    { timeout: 20_000 }
  );
  // Let one-off load motion (the hero card) finish so it is not mistaken for scroll motion.
  await page.waitForTimeout(1200);
}

/** Scrolls through the page and reports motion that starts because content entered the viewport. */
async function scrollFades(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const found = new Set<string>();
    const root = document.documentElement;
    root.style.scrollBehavior = 'auto';
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (let y = 0; y <= root.scrollHeight; y += innerHeight * 0.6) {
      scrollTo(0, y);
      await frame();
      await new Promise((r) => setTimeout(r, 60));
      for (const anim of document.getAnimations()) {
        const effect = anim.effect as KeyframeEffect | null;
        const target = effect?.target;
        if (!(target instanceof Element) || anim.playState !== 'running') continue;
        if (effect!.getComputedTiming().iterations === Infinity) continue;
        const moves = effect!.getKeyframes().some((k) => 'opacity' in k || 'transform' in k || 'translate' in k || 'filter' in k);
        const scrollLinked = !!anim.timeline && anim.timeline !== document.timeline;
        if (!moves && !scrollLinked) continue;
        const cls = [...target.classList].filter((c) => !c.startsWith('astro-')).join('.');
        found.add(`<${target.tagName.toLowerCase()}${cls ? '.' + cls : ''}> animates as it scrolls into view${scrollLinked ? ' (scroll-linked)' : ''}`);
      }
    }
    scrollTo(0, 0);
    return [...found];
  });
}

test.describe('slop detectors are trustworthy', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('every detector fires on a page that commits every indicator', async ({ page }) => {
    await page.setContent(fixture('slop-fixture.html'));
    await settle(page);
    const findings = await page.evaluate(auditPage);
    for (const rule of IN_PAGE_RULES) expect.soft(findings[rule]?.length ?? 0, `${rule} should fire`).toBeGreaterThan(0);
    expect.soft((await scrollFades(page)).length, 'scroll-fade should fire').toBeGreaterThan(0);

    const copy = await page.locator('main').innerText();
    const unsupported = claimFigures(copy).filter((figure) => !normaliseFigures('7,000 containers').includes(figure));
    expect.soft(unsupported, 'made-up-stats should fire').toEqual(expect.arrayContaining(['10x', '99.9%']));
  });

  test('no detector fires on clean work', async ({ page }) => {
    await page.setContent(fixture('clean-fixture.html'));
    await settle(page);
    const findings = await page.evaluate(auditPage);
    for (const rule of IN_PAGE_RULES) expect.soft(findings[rule] ?? [], `${rule} false positive`).toEqual([]);
    expect.soft(await scrollFades(page), 'scroll-fade false positive').toEqual([]);
    expect.soft(claimFigures(await page.locator('main').innerText()), 'made-up-stats false positive').toEqual([]);
  });

  test('claim figures ignore years, page numbers and identifiers', () => {
    expect(claimFigures('EuroSys 2022, pp. 73–80, patent US11573860B1, P95 < 120s at 7,000 containers, 100M+ documents, 4.6x faster')).toEqual([
      '120s',
      '7,000',
      '100M+',
      '4.6x',
    ]);
  });
});

test.describe('the site has no design slop', () => {
  for (const path of PAGES) {
    for (const viewport of VIEWPORTS) {
      test(`${path} at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(path);
        await settle(page);
        // Read the page as a reader does: scroll through it so every section has risen in.
        await page.evaluate(async () => {
          const root = document.documentElement;
          root.style.scrollBehavior = 'auto';
          const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          for (let y = 0; y <= root.scrollHeight; y += innerHeight * 0.6) {
            scrollTo(0, y);
            await frame();
          }
          scrollTo(0, 0);
        });
        await page.waitForTimeout(1200);
        const findings = await page.evaluate(auditPage);
        for (const rule of IN_PAGE_RULES) expect.soft(findings[rule] ?? [], rule).toEqual([]);
        // Scroll reveal is now a deliberate part of the design (DESIGN.md, motion.scroll) and is
        // covered by tests/e2e/hero-motion.spec.ts, so the scroll-fade detector is not run on the site.
      });
    }
  }

  test('every figure on the homepage is backed by the detailed résumé', async ({ page }) => {
    await page.goto('/latest.html');
    // textContent, not innerText: the résumé keeps detail inside collapsed sections, and a figure
    // there is still published.
    const published = normaliseFigures((await page.locator('#work').textContent()) ?? '');
    await page.goto('/');
    const claims = (await page.locator('.hero, .selected-work').allInnerTexts()).join('\n');
    const unsupported = claimFigures(claims).filter((figure) => !published.includes(figure));
    expect(unsupported, 'figures on the homepage that the résumé does not contain').toEqual([]);
  });

  // resume.md and llms.txt are what crawlers and LLMs read. They are generated, so a figure can
  // reach them without passing the homepage check above (the old "4.6x" did exactly that).
  for (const file of ['/resume.md', '/llms.txt']) {
    test(`every figure in ${file} is backed by the detailed résumé`, async ({ page, request }) => {
      await page.goto('/latest.html');
      const published = normaliseFigures((await page.locator('main').textContent()) ?? '');
      const text = await (await request.get(file)).text();
      const unsupported = claimFigures(text).filter((figure) => !published.includes(figure));
      expect(unsupported, `figures in ${file} that the résumé does not contain`).toEqual([]);
    });
  }

  test('every page states the same years of experience', async ({ page, request }) => {
    const sources: Record<string, string> = {};
    for (const file of ['/resume.md', '/llms.txt']) sources[file] = await (await request.get(file)).text();
    for (const path of ['/', '/latest.html']) {
      await page.goto(path);
      sources[path] = (await page.locator('body').textContent()) ?? '';
      sources[`${path} JSON-LD`] = (await page.locator('script[type="application/ld+json"]').allTextContents()).join('\n');
    }
    const claims = Object.entries(sources).flatMap(([where, text]) =>
      [...text.matchAll(/(\d+)\+\s*years/g)].map((m) => `${where}: ${m[1]}+`)
    );
    expect(claims.length, 'some page states years of experience').toBeGreaterThan(0);
    expect(new Set(claims.map((c) => c.split(': ')[1])), claims.join('\n')).toEqual(new Set(['10+']));
  });
});
