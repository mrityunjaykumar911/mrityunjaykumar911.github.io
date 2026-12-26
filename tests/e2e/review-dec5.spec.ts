import { expect, test, type Page } from '@playwright/test';

// Regressions from the Dec 5 2026 visual review. Each test fails on the code before the fix.

const contrast = (fg: string, bg: string) => {
  const lum = (c: string) => {
    const [r, g, b] = (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

test.describe('homepage hero on first paint', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the name is the page heading and leads on screen, above the lead line', async ({ page }) => {
    await page.goto('/');
    const name = page.getByRole('heading', { level: 1 });
    await expect(name).toHaveText('Mrityunjay Kumar');
    // DESIGN.md v5 and v6: the homepage opens on the name, visibly, then the headline.
    await expect(name).not.toHaveClass(/sr-only/);
    await expect(name).toBeVisible();
    const nameBox = (await name.boundingBox())!;
    const leadBox = (await page.locator('.hero-title').boundingBox())!;
    expect(nameBox.y + nameBox.height).toBeLessThanOrEqual(leadBox.y);
    // The lead starts before the links, so the hero never sits half-built (v6: icon links).
    const delays = await page.evaluate(() => {
      const delay = (el: Element | null) => Number(el?.getAnimations()[0]?.effect?.getTiming().delay ?? NaN);
      return { lead: delay(document.querySelector('.hero-intro')), actions: delay(document.querySelector('.hero-links')) };
    });
    expect(delays.actions).toBeGreaterThan(delays.lead);
    expect(delays.actions - delays.lead).toBeLessThanOrEqual(200);
  });

  test('hero metadata stays legible on the paper (4.5:1 or better, even at 11px)', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(1500);
    const paper = await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor);
    const meta = page.locator('.hero-kicker, .hero-facts dt, .hero-facts dd, .hero-note');
    expect(await meta.count()).toBeGreaterThan(0);
    for (const fg of await meta.evaluateAll((els) => els.map((el) => getComputedStyle(el).color))) {
      expect(contrast(fg, paper)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('What I write is one index: every entry the same shape, the proposal first', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const rows = page.locator('#research .research-note');
    // DESIGN.md v6: each row carries its year; the kind of work opens its sentence.
    await expect(rows.first().locator('.ed-row-index')).toHaveText(/^\d{4}$/);
    await expect(rows.first().locator('.ed-row-org')).toHaveText(/^Proposal.*:$/);
    await expect(rows.first()).toHaveAttribute('href', '/studies/run-broke-not-model.html');
    // No promotional panels: one list, and every row has a year, a title, a venue and a line.
    await expect(page.locator('#research .feature-panel, #research .side-panel')).toHaveCount(0);
    const n = await rows.count();
    expect(n).toBeGreaterThanOrEqual(6);
    // DESIGN.md v6: five rows show; the rest wait behind one quiet button that reveals them and
    // moves focus to the first one it revealed.
    const more = page.locator('#research [data-show-more]');
    await expect(more).toHaveText(`Show ${n - 5} more`);
    await expect(rows.nth(4)).toBeVisible();
    await expect(rows.nth(5)).toBeHidden();
    await more.click();
    await expect(more).toHaveCount(0);
    await expect(rows.nth(5)).toBeFocused();
    await expect(rows.nth(n - 1)).toBeVisible();
    const lefts = new Set<number>();
    for (let i = 0; i < n; i += 1) {
      const row = rows.nth(i);
      for (const part of ['.ed-row-index', 'h3', '.ed-row-org', '.ed-row-body']) await expect(row.locator(part)).toHaveCount(1);
      lefts.add(Math.round((await row.locator('h3').boundingBox())!.x));
    }
    // Titles share one column edge, once the rows just revealed have settled.
    expect(lefts.size).toBeGreaterThanOrEqual(1);
    await expect
      .poll(() => rows.locator('h3').evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().x))).size))
      .toBe(1);
  });
});

const heroGroups = (page: Page) =>
  page.addInitScript(() => addEventListener('pagereveal', (event) => {
    (event as Event & { viewTransition: ViewTransition | null }).viewTransition?.ready.then(() => {
      (window as unknown as { __groups: string[] }).__groups = document.getAnimations()
        .map((a) => String((a.effect as KeyframeEffect).pseudoElement ?? ''))
        // Any pseudo-element: an element only the old page shares fades out on -old, with no -group animation.
        .filter((p) => p.startsWith('::view-transition-'));
    }, () => {});
  }));

for (const [name, selector, url] of [
  ['a study page without a hero', '.featured-study', '**/studies/eval-pipeline.html'],
  ['a hero page opened at an anchor', 'a[href="/latest.html#work"]', '**/latest.html#work'],
] as const) {
  test(`nothing from the hero floats over ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await heroGroups(page);
    await page.goto('/');
    await page.waitForTimeout(1300);
    const link = page.locator(selector).first();
    await link.scrollIntoViewIfNeeded();
    // The hero must still be on screen, or an off-screen rule alone would pass.
    await page.evaluate(() => scrollTo(0, 0));
    await link.evaluate((a: HTMLAnchorElement) => a.click());
    await page.waitForURL(url);
    await page.waitForFunction(() => (window as unknown as { __groups?: string[] }).__groups);
    const groups = await page.evaluate(() => (window as unknown as { __groups: string[] }).__groups);
    expect(groups.some((g) => g.includes('hero-'))).toBe(false);
  });
}

test.describe('scroll reveal never overlaps content that does not move', () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    for (const path of ['/', '/latest.html', '/notes/ten-prs.html']) {
      test(`${path} at ${viewport.width}px`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.goto(path);
        await page.waitForTimeout(300);
        const hits = await page.evaluate(() => {
          // Put every reveal target back at its start offset, painted, and look for collisions.
          const style = document.createElement('style');
          style.textContent = ':root[data-reveal] *{transition:none!important;opacity:1!important}';
          document.head.append(style);
          document.querySelectorAll('.is-revealed').forEach((el) => el.classList.remove('is-revealed', 'is-revealing'));
          const moved = (el: Element) => { const t = getComputedStyle(el).translate; return !!t && t !== 'none' && t !== '0px'; };
          const moving = [...document.querySelectorAll('main *')].filter(moved);
          const related = (el: Element) => moving.some((m) => m === el || m.contains(el) || el.contains(m));
          const still = [...document.querySelectorAll('main a, main p, main li, main h2, main h3, main dd, main dt, main figure, main table')]
            .filter((el) => !related(el) && el.getBoundingClientRect().height > 0);
          const out: string[] = [];
          for (const m of moving) {
            const a = m.getBoundingClientRect();
            for (const s of still) {
              const c = s.getBoundingClientRect();
              const ix = Math.min(a.right, c.right) - Math.max(a.left, c.left);
              const iy = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
              if (ix > 4 && iy > 4) out.push(`<${m.tagName.toLowerCase()}> over "${s.textContent?.trim().slice(0, 30)}"`);
            }
          }
          return [...new Set(out)];
        });
        expect(hits).toEqual([]);
      });
    }
  }
});

test.describe('navigation', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('only the current section is underlined, even with the pointer on another link', async ({ page }) => {
    // DESIGN.md v6: only the detailed résumé has the bar.
    await page.goto('/latest.html');
    await page.locator('.site-nav a[href="#about"]').click();
    await expect(page.locator('.site-nav a[aria-current="true"]')).toHaveText('About');
    // Move the pointer by coordinates: locator.hover() would scroll the page and change the section.
    const writing = (await page.locator('.site-nav a[href="#research"]').boundingBox())!;
    await page.mouse.move(writing.x + writing.width / 2, writing.y + writing.height / 2);
    await page.waitForTimeout(300);
    await expect(page.locator('.site-nav a[aria-current="true"]')).toHaveText('About');
    const underlined = await page.evaluate(() =>
      [...document.querySelectorAll('.site-nav a')].filter((a) => getComputedStyle(a).textDecorationLine.includes('underline')).map((a) => a.textContent?.trim()));
    expect(underlined).toEqual(['About']);
  });

  test('Skip to content works from the keyboard: focus and scroll move to <main>', async ({ page }) => {
    await page.goto('/latest.html');
    await page.evaluate(() => scrollTo(0, 1500));
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
    await expect.poll(() => page.evaluate(() => Math.round(document.getElementById('main')!.getBoundingClientRect().top))).toBeLessThanOrEqual(80);
  });
});

test.describe('eval-pipeline technical reference', () => {
  const open = async (page: Page) => {
    await page.goto('/studies/eval-pipeline.html');
    await page.locator('#reference > summary').click();
    await page.waitForFunction(() => ['rendered', 'error'].includes(document.documentElement.dataset.mermaid ?? ''), null, { timeout: 20_000 });
  };

  test('a far chapter link scrolls all the way and marks its chip', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    await page.locator('.study-nav a[href="#results"]').click();
    await expect.poll(() => page.evaluate(() => Math.round(document.getElementById('results')!.getBoundingClientRect().top)), { timeout: 5000 })
      .toBeLessThan(300);
    await expect(page.locator('.study-nav a[aria-current="true"]')).toHaveText('Sizing estimate');
  });

  for (const width of [1440, 390, 320]) {
    test(`summary values line up at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page);
      const rows = await page.evaluate(() => {
        const byRow = new Map<number, number[]>();
        for (const cell of document.querySelectorAll('.hero-facts > div')) {
          const top = Math.round(cell.getBoundingClientRect().top);
          const bottom = Math.round(cell.querySelector('dd')!.getBoundingClientRect().bottom);
          byRow.set(top, [...(byRow.get(top) ?? []), bottom]);
        }
        return [...byRow.values()];
      });
      for (const bottoms of rows) expect(new Set(bottoms).size).toBe(1);
    });
  }

  test('a diagram fitted to its column does not overflow it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page);
    // Wide diagrams may scroll to keep 11px labels; a fitted one must not miss by a few pixels.
    const nearMisses = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('#reference .diagram-scroll, #reference .diagram-scroll pre.mermaid')]
        .map((box) => box.scrollWidth - box.clientWidth)
        .filter((over) => over > 1 && over < 40));
    expect(nearMisses).toEqual([]);
  });
});
