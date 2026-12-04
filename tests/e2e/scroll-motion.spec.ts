import { expect, test, type Page } from '@playwright/test';

// Scroll-linked motion: progress follows the scroll position (CSS scroll-driven
// animations), so it reverses when you scroll back and never hides content
// for good. Reduced motion and unsupported browsers get a still page.

const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForTimeout(150);
};
const style = (page: Page, selector: string, prop: string, pseudo?: string) =>
  page.locator(selector).first().evaluate((el, [prop, pseudo]) =>
    getComputedStyle(el, pseudo || null).getPropertyValue(prop), [prop, pseudo ?? ''] as const);
const scaleOf = (value: string) => (value === 'none' || value === '' ? 1 : Number(value.split(' ')[0]));

for (const [label, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]] as const) {
  test(`hero headline docks into the header as you scroll, and comes back (${label})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await page.waitForTimeout(700);
    expect(Number(await style(page, '.hero-dock', 'opacity'))).toBe(1);
    expect(Number(await style(page, '.header-role', 'opacity'))).toBeLessThan(0.05);

    await scrollTo(page, 420);
    expect(Number(await style(page, '.hero-dock', 'opacity'))).toBeLessThan(0.05);
    expect(scaleOf(await style(page, '.hero-dock', 'scale'))).toBeLessThan(0.9);
    expect(Number(await style(page, '.header-role', 'opacity'))).toBeGreaterThan(0.95);
    await expect(page.locator('.header-role')).toHaveText('Member of Technical Staff');

    await scrollTo(page, 0);
    expect(Number(await style(page, '.hero-dock', 'opacity'))).toBe(1);
    expect(Number(await style(page, '.header-role', 'opacity'))).toBeLessThan(0.05);
  });
}

test('work tiles grow to full size as they reach the middle of the screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForTimeout(700);
  const tileTop = await page.locator('.work-entry').first().evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await scrollTo(page, tileTop - 900 + 40);
  expect(scaleOf(await style(page, '.work-entry', 'scale'))).toBeLessThan(0.97);
  await scrollTo(page, tileTop - 300);
  expect(scaleOf(await style(page, '.work-entry', 'scale'))).toBe(1);
  // Content is never hidden: the tile stays fully opaque throughout.
  expect(Number(await style(page, '.work-entry', 'opacity'))).toBe(1);
});

test('the study page shows reading progress in the header', async ({ page }) => {
  await page.goto('/studies/eval-pipeline.html');
  await expect(page.locator('.site-header')).toHaveAttribute('data-progress', '');
  await scrollTo(page, 0);
  expect(scaleOf(await style(page, '.site-header', 'scale', '::after'))).toBeLessThan(0.02);
  const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await scrollTo(page, max / 2);
  const mid = scaleOf(await style(page, '.site-header', 'scale', '::after'));
  expect(mid).toBeGreaterThan(0.4);
  expect(mid).toBeLessThan(0.6);
  await scrollTo(page, max);
  expect(scaleOf(await style(page, '.site-header', 'scale', '::after'))).toBeGreaterThan(0.98);

  await page.goto('/');
  await expect(page.locator('.site-header')).not.toHaveAttribute('data-progress', /.*/);
});

test('reduced motion: nothing follows the scroll', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await scrollTo(page, 420);
  const scrollLinked = await page.evaluate(() =>
    document.getAnimations().filter((a) => !(a.timeline instanceof DocumentTimeline)).length);
  expect(scrollLinked).toBe(0);
  expect(Number(await style(page, '.hero-dock', 'opacity'))).toBe(1);
});
