import { expect, test } from '@playwright/test';

test('the published detailed page carries no preview banner', async ({ page }) => {
  await page.goto('/latest.html');
  await expect(page.locator('.preview-banner')).toBeHidden();
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('scroll-spy reaches the last sections, which cannot scroll to the top', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // DESIGN.md v6: only the detailed résumé has the bar.
  await page.goto('/latest.html');
  // Scrolling to the bottom by hand, with no hash, lands on Contact.
  await page.mouse.move(700, 500);
  await page.mouse.wheel(0, 40_000);
  await expect(page.locator('.site-nav a[aria-current="true"]')).toHaveText('Contact');
  // A clicked section wins at the bottom when it is on screen. Each click waits for the previous
  // smooth scroll to come to rest, as a reader would: Playwright scrolls a sticky target into view
  // before it clicks, and doing that mid-scroll cancels the page's own smooth scroll.
  const settled = () => page.evaluate(() => new Promise<boolean>((resolve) => {
    const y = scrollY;
    setTimeout(() => resolve(scrollY === y), 200);
  }));
  for (const [hash, label] of [['#about', 'About'], ['#contact', 'Contact'], ['#research', 'Research']]) {
    await expect.poll(settled).toBe(true);
    await page.locator(`.site-nav a[href="${hash}"]`).click();
    await expect(page.locator('.site-nav a[aria-current="true"]')).toHaveText(label);
  }
});
