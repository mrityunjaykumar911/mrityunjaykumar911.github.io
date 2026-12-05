import { expect, test } from '@playwright/test';

test('the published detailed page carries no preview banner', async ({ page }) => {
  await page.goto('/latest.html');
  await expect(page.locator('.preview-banner')).toBeHidden();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('scroll-spy reaches the last sections, which cannot scroll to the top', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  // Scrolling to the bottom by hand, with no hash, lands on Contact.
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 20_000);
  await expect(page.locator('.site-nav a[aria-current="true"]')).toHaveText('Contact');
  // A clicked section wins at the bottom when it is on screen.
  for (const [hash, label] of [['#about', 'About'], ['#contact', 'Contact'], ['#research', 'Writing']]) {
    await page.locator(`.site-nav a[href="${hash}"]`).click();
    await expect(page.locator('.site-nav a[aria-current="true"]')).toHaveText(label);
  }
});
