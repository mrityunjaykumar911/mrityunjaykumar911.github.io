import { expect, test } from '@playwright/test';

// The strip above the bar points at the newest published item (research.latest in resume.yaml).

test('the homepage strip links to the newest item and sits above the bar', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const strip = page.getByRole('complementary', { name: 'Latest' });
  await expect(strip).toBeVisible();
  await expect(strip).toContainText('New research proposal: The Run Broke, Not the Model.');
  const link = strip.getByRole('link', { name: 'Read it' });
  await expect(link).toHaveAttribute('href', '/studies/run-broke-not-model.html');

  // Above the sticky bar, and it scrolls away while the bar stays. Measure once the bar has slid in.
  // (The reading-progress bar is scroll-linked and never finishes, so only time-based animations count.)
  await expect
    .poll(() =>
      page.locator('.site-header').evaluate((el) =>
        el.getAnimations().filter((a) => a.timeline === document.timeline && a.playState === 'running').length))
    .toBe(0);
  const stripBox = (await strip.boundingBox())!;
  const barBox = (await page.locator('.site-header').boundingBox())!;
  expect(stripBox.y + stripBox.height).toBeLessThanOrEqual(barBox.y + 1);
  await page.evaluate(() => scrollTo(0, 600));
  await expect(strip).not.toBeInViewport();
  await expect(page.locator('.site-header')).toBeInViewport();

  // One line, and a 44px target that does not make the strip taller.
  expect(stripBox.height).toBeLessThanOrEqual(48);
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await link.click();
  await expect(page).toHaveURL(/\/studies\/run-broke-not-model\.html$/);
});

test('the strip wraps cleanly on a phone and keeps the lead line on the first screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('complementary', { name: 'Latest' })).toBeVisible();
  await expect(page.locator('.hero-intro')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

for (const path of ['/latest.html', '/method.html', '/studies/run-broke-not-model.html']) {
  test(`no strip on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('.latest-strip')).toHaveCount(0);
  });
}
