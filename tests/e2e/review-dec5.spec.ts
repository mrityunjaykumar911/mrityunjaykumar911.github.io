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

  test('name words are never clipped mid-line, and the claim follows the name', async ({ page }) => {
    await page.goto('/');
    const word = page.locator('.hero-name .word').first();
    await expect(word).toHaveCSS('overflow-x', 'visible');
    await expect(word).toHaveCSS('overflow-y', 'visible');
    // The claim starts while the name is still settling, so the hero never sits half-built.
    const delays = await page.evaluate(() => {
      const delay = (el: Element | null) => Number(el?.getAnimations()[0]?.effect?.getTiming().delay ?? NaN);
      return { name: delay(document.querySelector('.hero-name .word > span')), claim: delay(document.querySelector('.hero-headline')) };
    });
    expect(delays.claim).toBeGreaterThan(delays.name);
    expect(delays.claim - delays.name).toBeLessThanOrEqual(200);
  });

  test('hero metadata is clearly legible on the black band (7:1 or better)', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(1500);
    const meta = page.locator('.hero-meta, .hero-meta strong');
    expect(await meta.count()).toBeGreaterThan(0);
    for (const fg of await meta.evaluateAll((els) => els.map((el) => getComputedStyle(el).color))) {
      expect(contrast(fg, 'rgb(0, 0, 0)')).toBeGreaterThanOrEqual(7);
    }
  });

  test('What I write fills the row: the study leads, the index shares the row below', async ({ page }) => {
    await page.goto('/');
    // Measure once the cards have risen in: before that they are still scaled down slightly.
    await page.locator('.research-note').last().scrollIntoViewIfNeeded();
    await page.locator('.featured-study').scrollIntoViewIfNeeded();
    const settled = () =>
      page.locator('.featured-study, .research-note').evaluateAll((els) =>
        els.every((el) => el.getAnimations().length === 0 && getComputedStyle(el).scale !== '0.985'));
    await expect.poll(settled).toBe(true);
    const study = (await page.locator('.featured-study').boundingBox())!;
    const index = (await page.locator('.research-notes').boundingBox())!;
    const notes = await page.locator('.research-note').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()));
    // The study spans the full row, with the index directly beneath it at the same width.
    expect(Math.abs(index!.x - study!.x)).toBeLessThan(2);
    expect(Math.abs(index!.width - study!.width)).toBeLessThan(2);
    expect(index!.y).toBeGreaterThan(study!.y + study!.height);
    // Two notes per row, and both columns end at the edges of the row.
    expect(Math.abs(notes[0].top - notes[1].top)).toBeLessThan(2);
    expect(Math.abs(notes[1].right - (study!.x + study!.width))).toBeLessThan(2);
  });
});

const portraitGroups = (page: Page) =>
  page.addInitScript(() => addEventListener('pagereveal', (event) => {
    (event as Event & { viewTransition: ViewTransition | null }).viewTransition?.ready.then(() => {
      (window as unknown as { __groups: string[] }).__groups = document.getAnimations()
        .map((a) => String((a.effect as KeyframeEffect).pseudoElement ?? ''))
        // Any pseudo-element: a portrait only the old page has fades out on -old, with no -group animation.
        .filter((p) => p.startsWith('::view-transition-'));
    }, () => {});
  }));

for (const [name, selector, url] of [
  ['a study page without a portrait', '.featured-study h3 a', '**/studies/eval-pipeline.html'],
  ['a hero page opened at an anchor', 'a[href="/latest.html#work"]', '**/latest.html#work'],
] as const) {
  test(`the portrait does not float over ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await portraitGroups(page);
    await page.goto('/');
    await page.waitForTimeout(1300);
    const link = page.locator(selector).first();
    await link.scrollIntoViewIfNeeded();
    // The portrait must still be on screen, or the old off-screen rule alone would pass.
    await page.evaluate(() => scrollTo(0, 0));
    await link.evaluate((a: HTMLAnchorElement) => a.click());
    await page.waitForURL(url);
    await page.waitForFunction(() => (window as unknown as { __groups?: string[] }).__groups);
    const groups = await page.evaluate(() => (window as unknown as { __groups: string[] }).__groups);
    expect(groups.some((g) => g.includes('hero-portrait'))).toBe(false);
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
    await page.goto('/');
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
