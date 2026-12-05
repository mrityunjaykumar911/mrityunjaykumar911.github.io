import { expect, test } from '@playwright/test';

const NOTE = '/notes/ten-prs.html';
const PRS = [21, 22, 23, 24, 28, 29, 30, 31, 32, 33, 34];

test('engineering note renders, links every PR, and is linked from the method page', async ({ page }) => {
  await page.goto('/method.html');
  await page.getByRole('link', { name: /Ten pull requests on a résumé site/ }).click();
  await expect(page).toHaveURL(new RegExp(`${NOTE.replace('.', '\\.')}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Ten pull requests on a résumé site/);

  const prLinks = page.locator('.pr-list a');
  await expect(prLinks).toHaveCount(PRS.length);
  for (const n of PRS) {
    await expect(page.locator(`.pr-list a[href$="/pull/${n}"]`)).toHaveCount(1);
  }
});

test('every screenshot in the note loads and reserves its space before it loads', async ({ page }) => {
  await page.goto(NOTE);
  const images = page.locator('main img');
  const count = await images.count();
  expect(count).toBeGreaterThanOrEqual(6);
  for (let i = 0; i < count; i++) {
    const img = images.nth(i);
    // Width and height attributes reserve layout space, so lazy images cannot shift the page.
    await expect(img).toHaveAttribute('width', /^\d+$/);
    await expect(img).toHaveAttribute('height', /^\d+$/);
    await expect(img).toHaveAttribute('alt', /PageSpeed/);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
});

test('the note does not overflow sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(NOTE);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
