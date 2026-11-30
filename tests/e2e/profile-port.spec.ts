import { expect, test } from '@playwright/test';

test('pronunciation renders once, visibly, in Background', async ({ page }) => {
  for (const path of ['/', '/latest.html']) {
    await page.goto(path);
    const line = page.locator('#about').getByText('My name is pronounced MRIT-yen-jay koo-MARR.');
    await expect(line, path).toHaveCount(1);
    await expect(line, path).toBeVisible();
    await expect(page.getByText('MRIT-yen-jay koo-MARR'), path).toHaveCount(1);
  }
  await expect(page.locator('#about')).not.toContainText(/\d{2}\s*\/\s*Background/);
});
