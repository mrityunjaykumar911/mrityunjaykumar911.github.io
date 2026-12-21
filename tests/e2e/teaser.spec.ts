import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// The seasonal look (resume.yaml `profile.teaser`): a gift in the homepage hero that opens to one
// line, snow behind the top of the page, and Trajectory wrapped in a green ribbon on a holiday-red
// panel. It hints at the next job without naming the company or a start date.
//
// It ends by itself: Base.astro marks <html data-season="holiday"> before first paint only while
// the visitor's own date is on or before `until`, and every seasonal style needs that mark. A
// build made well after `until` leaves the markup out altogether. These tests pin the browser
// clock, so they hold whatever day they run on.

const yaml = readFileSync('src/data/resume.yaml', 'utf8');
const until = /^\s{4}until:\s*'?(\d{4}-\d{2}-\d{2})'?/m.exec(yaml)?.[1];
const dayAfterSlack = new Date(Date.now() - 36 * 3600 * 1000).toISOString().slice(0, 10);
// Same rule as ResumePage.astro: is the seasonal markup in this build?
const seasonal = /^\s{2}teaser:/m.test(yaml) && !!until && until >= dayAfterSlack;

const nextDay = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
/** Pin the clock to local noon on the last day of the season, then open the page. */
const openInSeason = async (page: Page, path = '/') => {
  await page.clock.setFixedTime(new Date(`${until}T12:00:00`));
  await page.goto(path);
};

test('the season has a last day in the data, written as a plain date', () => {
  test.skip(!/^\s{2}teaser:/m.test(yaml), 'no teaser in resume.yaml');
  expect(until, 'resume.yaml profile.teaser.until').toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test.describe('seasonal teaser', () => {
  test.skip(!seasonal, 'the season is over or there is no teaser in resume.yaml');

  test('the gift opens to one line with a tap, and closes again', async ({ page }) => {
    await openInSeason(page);
    const teaser = page.locator('#hero details.teaser');
    const summary = teaser.locator('summary');
    await expect(summary).toHaveText('Something big is wrapped and waiting under the tree.');
    await expect(teaser.locator('.teaser-detail')).toBeHidden();
    // A tap target, not a speck.
    expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await summary.click();
    await expect(teaser.locator('.teaser-detail')).toBeVisible();
    await expect(teaser.locator('.teaser-detail')).toHaveText('A new chapter at an AI inference company, with more to share soon.');
    await summary.click();
    await expect(teaser.locator('.teaser-detail')).toBeHidden();
  });

  test('it opens from the keyboard and is announced as expandable', async ({ page }) => {
    await openInSeason(page);
    const summary = page.locator('#hero details.teaser summary');
    await summary.focus();
    await expect(summary).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#hero details.teaser')).toHaveAttribute('open', '');
    // Native <details>: the summary is exposed as a button-like disclosure with an expanded state.
    const expanded = await page.evaluate(() => document.querySelector('#hero details.teaser')!.hasAttribute('open'));
    expect(expanded).toBe(true);
  });

  test('without JavaScript the page is the everyday design, never half dressed', async ({ browser }) => {
    // The season needs the visitor's clock, so without a script there is no season: no gift, no
    // snow, no panel, and every row of Trajectory is there.
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('#hero .hero-teaser')).toBeHidden();
    await expect(page.locator('.snow')).toBeHidden();
    await expect(page.locator('#about')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('#about .ribbon')).toBeHidden();
    await expect(page.locator('#about .era')).toHaveCount(4);
    for (const era of await page.locator('#about .era').all()) await expect(era).toBeVisible();
    await context.close();
  });

  test('it never names the company or a start date, here or in the data', async ({ page }) => {
    await openInSeason(page);
    await page.locator('#hero details.teaser summary').click();
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/hedra/i);
    expect(text).not.toMatch(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d\d\b/);
    expect(text).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    // The repository is public, so the yaml must not carry the start date either.
    expect(yaml).not.toMatch(/hedra/i);
    expect(yaml).not.toMatch(/(January|Jan)\s+2027/);
  });

  test('the snow is decoration: hidden from assistive technology, out of the way, outside the hero', async ({ page }) => {
    await openInSeason(page);
    const snow = page.locator('.snow');
    await expect(snow).toHaveAttribute('aria-hidden', 'true');
    await expect(snow).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('.hero .snow')).toHaveCount(0);
    expect(await snow.locator('i').count()).toBeGreaterThan(10);
    // A short flurry, never an endless loop.
    const iterations = await snow.locator('i').evaluateAll((els) => [...new Set(els.map((el) => getComputedStyle(el).animationIterationCount))]);
    expect(iterations).toEqual(['2']);
    // It never causes sideways scroll, from a small phone to a wide screen.
    for (const width of [320, 390, 1440, 3840]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBeLessThanOrEqual(0);
    }
    // The teaser still takes a tap through the snow.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#hero details.teaser summary').click();
    await expect(page.locator('#hero .teaser-detail')).toBeVisible();
  });

  test('with reduced motion there is no snow, and the gift still opens', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await openInSeason(page);
    await expect(page.locator('.snow')).toBeHidden();
    await page.locator('#hero details.teaser summary').click();
    await expect(page.locator('#hero .teaser-detail')).toBeVisible();
    await context.close();
  });

  test('only the homepage has it', async ({ page }) => {
    for (const path of ['/latest.html', '/method.html']) {
      await openInSeason(page, path);
      await expect(page.locator('.teaser, .snow, .ribbon, .is-festive'), path).toHaveCount(0);
    }
  });

  test('the season ends by itself the day after `until`, in any time zone', async ({ browser }) => {
    // Each instant is written in that zone's own offset, so it is 23:59 and 00:01 where the visitor is.
    for (const [timezoneId, offset] of [['America/New_York', '-05:00'], ['Asia/Kolkata', '+05:30']]) {
      const context = await browser.newContext({ timezoneId });
      const page = await context.newPage();
      // The last minute of the last day: still in season.
      await page.clock.setFixedTime(new Date(`${until}T23:59:00${offset}`));
      await page.goto('/');
      await expect(page.locator('html'), timezoneId).toHaveAttribute('data-season', 'holiday');
      await expect(page.locator('#hero .teaser summary')).toBeVisible();
      await expect(page.locator('#about .rb-front').first()).toBeAttached();
      // One minute past midnight: the everyday design, with nothing left behind.
      await page.clock.setFixedTime(new Date(`${nextDay(until!)}T00:01:00${offset}`));
      await page.reload();
      await expect(page.locator('html'), timezoneId).not.toHaveAttribute('data-season', /.+/);
      await expect(page.locator('#hero .hero-teaser')).toBeHidden();
      await expect(page.locator('.snow')).toBeHidden();
      await expect(page.locator('#about')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(page.locator('#about .rb-front')).toHaveCount(0);
      await expect(page.locator('#about .ribbon-wrap')).toHaveCSS('padding-left', '0px');
      await context.close();
    }
  });

  test('a preview flag shows either look on any day', async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${until}T12:00:00`));
    await page.goto('/?season=off');
    await expect(page.locator('#hero .hero-teaser')).toBeHidden();
    await expect(page.locator('#about')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.clock.setFixedTime(new Date(`${nextDay(until!)}T12:00:00`));
    await page.goto('/?season=holiday');
    await expect(page.locator('#hero .teaser summary')).toBeVisible();
    await expect(page.locator('#about')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });

  test('in season Trajectory is wrapped: an edge-to-edge panel, readable type, the ribbon clear of the words', async ({ page }) => {
    for (const theme of ['light', 'dark'] as const) {
      await page.addInitScript((t) => localStorage.setItem('mk-theme', t), theme);
      for (const width of [320, 390, 1440, 3840]) {
        await page.setViewportSize({ width, height: 900 });
        await openInSeason(page);
        const where = `${theme} ${width}px`;
        const about = page.locator('#about');
        await about.scrollIntoViewIfNeeded();
        // Holiday red runs edge to edge, without widening the page.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBeLessThanOrEqual(0);
        await expect(about).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(about).toHaveCSS('clip-path', /inset/);
        // Every line of text keeps 4.5:1 on the panel.
        const ratios = await about.evaluate((section) => {
          const rgb = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
          const lum = (c: number[]) => {
            const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const bg = lum(rgb(getComputedStyle(section).backgroundColor));
          return [...section.querySelectorAll('h2, h3, .era-date, .era-body, .education')].map((el) => {
            const fg = lum(rgb(getComputedStyle(el).color));
            return { text: el.textContent!.trim().slice(0, 24), ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) };
          });
        });
        for (const { text, ratio } of ratios) expect(ratio, `${where}: ${text}`).toBeGreaterThanOrEqual(4.5);
        // The ribbon is drawn, decorative, and stays in the gutter left of the words, on screen.
        const ribbon = about.locator('.ribbon');
        await expect(ribbon).toHaveAttribute('aria-hidden', 'true');
        await expect(ribbon).toHaveCSS('pointer-events', 'none');
        expect(await about.locator('.rb-front').count(), where).toBeGreaterThan(2);
        const art = (await about.locator('.ribbon-art').boundingBox())!;
        const firstText = Math.min(...(await about.locator('.era h3, .era-body').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left))));
        expect(art.x + art.width, where).toBeLessThanOrEqual(firstText);
        expect(art.x, where).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test('in print the season is left out', async ({ page }) => {
    await openInSeason(page);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#about')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('#about .ribbon')).toBeHidden();
    await expect(page.locator('.snow')).toBeHidden();
  });
});

test('out of season nothing is left behind', async ({ page }) => {
  test.skip(seasonal, 'the season markup is in this build');
  await page.goto('/');
  await expect(page.locator('.teaser, .snow, .ribbon, .is-festive')).toHaveCount(0);
  await expect(page.locator('script[data-season-init]')).toHaveCount(0);
});
