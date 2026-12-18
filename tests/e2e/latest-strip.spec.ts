import { expect, test } from '@playwright/test';

// The newest published item (research.latest in resume.yaml). Until DESIGN.md v6 it sat in a strip
// above the bar; now it leads the writing list, and no page carries a strip.

test('the newest item leads the writing list and opens its page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const first = page.locator('#research .research-note').first();
  await expect(first).toBeVisible();
  await expect(first.locator('h3')).toHaveText('The run broke, not the model.');
  await expect(first).toHaveAttribute('href', '/studies/run-broke-not-model.html');
  // A 44px target is not required for a row link, but it must not be cramped.
  expect((await first.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await first.click();
  await expect(page).toHaveURL(/\/studies\/run-broke-not-model\.html$/);
});

test('on a phone the name, bio and links fill the first screen with no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.locator('.hero-name')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.hero-intro')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.hero-links')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

for (const path of ['/', '/latest.html', '/method.html', '/studies/run-broke-not-model.html']) {
  test(`no strip on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('.latest-strip')).toHaveCount(0);
  });
}
