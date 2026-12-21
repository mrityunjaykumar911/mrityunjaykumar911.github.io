import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// The seasonal teaser (resume.yaml `profile.teaser`, HolidayTeaser.astro, HolidaySnow.astro): a
// gift in the homepage hero that opens to one line, with a snowy view of the Bay above it. It hints
// at the next job without naming the company or a start date. When the yaml block is removed for
// the season, both disappear; these tests then check that nothing is left behind.

const yaml = readFileSync('src/data/resume.yaml', 'utf8');
const seasonal = /^\s{2}teaser:/m.test(yaml);

test.describe('seasonal teaser', () => {
  test.skip(!seasonal, 'no teaser in resume.yaml this season');

  test('the gift opens to one line with a tap, and closes again', async ({ page }) => {
    await page.goto('/');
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
    await page.goto('/');
    const summary = page.locator('#hero details.teaser summary');
    await summary.focus();
    await expect(summary).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#hero details.teaser')).toHaveAttribute('open', '');
    // Native <details>: the summary is exposed as a button-like disclosure with an expanded state.
    const expanded = await page.evaluate(() => document.querySelector('#hero details.teaser')!.hasAttribute('open'));
    expect(expanded).toBe(true);
  });

  test('it works without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/');
    await page.locator('#hero details.teaser summary').click();
    await expect(page.locator('#hero .teaser-detail')).toBeVisible();
    await context.close();
  });

  test('it never names the company or a start date, here or in the data', async ({ page }) => {
    await page.goto('/');
    await page.locator('#hero details.teaser summary').click();
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/hedra/i);
    expect(text).not.toMatch(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d\d\b/);
    expect(text).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    // The repository is public, so the yaml must not carry the date either.
    expect(yaml).not.toMatch(/hedra/i);
    expect(yaml).not.toMatch(/(January|Jan)\s+2027/);
  });

  test('the snow is decoration: hidden from assistive technology, out of the way, outside the hero', async ({ page }) => {
    await page.goto('/');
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
    await page.goto('/');
    await expect(page.locator('.snow')).toBeHidden();
    await page.locator('#hero details.teaser summary').click();
    await expect(page.locator('#hero .teaser-detail')).toBeVisible();
    await context.close();
  });

  test('the winter scene follows the theme and stays clear of the name', async ({ page }) => {
    await page.goto('/');
    const scene = page.locator('.winter');
    await expect(scene).toHaveAttribute('aria-hidden', 'true');
    await expect(scene).toHaveCSS('pointer-events', 'none');
    await expect(scene.locator('.sun')).toBeVisible();
    await expect(scene.locator('.moon')).toBeHidden();
    await page.locator('[data-theme-toggle]').click();
    await expect(scene.locator('.sun')).toBeHidden();
    await expect(scene.locator('.moon')).toBeVisible();
    for (const width of [320, 390, 820, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const art = (await scene.boundingBox())!;
      const name = (await page.locator('.hero-name').boundingBox())!;
      expect(art.y + art.height).toBeLessThanOrEqual(name.y);
      expect(art.x).toBeCloseTo(name.x, 0);
    }
    await page.emulateMedia({ media: 'print' });
    await expect(scene).toBeHidden();
  });

  test('only the homepage has it', async ({ page }) => {
    for (const path of ['/latest.html', '/method.html']) {
      await page.goto(path);
      await expect(page.locator('.teaser, .snow, .winter'), path).toHaveCount(0);
    }
  });
});

test('out of season nothing is left behind', async ({ page }) => {
  test.skip(seasonal, 'the teaser is on this season');
  await page.goto('/');
  await expect(page.locator('.teaser, .snow, .winter')).toHaveCount(0);
});
