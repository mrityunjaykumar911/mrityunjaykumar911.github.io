import { expect, test, type Page } from '@playwright/test';

// The theme switch (DESIGN.md v6): the light paper by default, black on request. The choice is
// stored in localStorage ('mk-theme') and applied before first paint on the pages built from
// ResumePage (the homepage and the detailed résumé). Other pages keep the light paper.

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (rgb: string) => {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g)!.slice(0, 3).map(Number);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const bodyColor = (page: Page) => page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor);
const storeTheme = (page: Page, theme: string) =>
  page.addInitScript((value) => {
    try { localStorage.setItem('mk-theme', value); } catch {}
  }, theme);

test('the switch turns the page black and back, and says which it is', async ({ page }) => {
  await page.goto('/');
  const toggle = page.locator('#hero [data-theme-toggle]');
  await expect(toggle).toHaveAccessibleName('Dark theme');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await bodyColor(page)).toBe('rgb(251, 251, 250)');

  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await bodyColor(page)).toBe('rgb(0, 0, 0)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#000000');

  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await bodyColor(page)).toBe('rgb(251, 251, 250)');
});

test('the choice is remembered across reloads and between the homepage and the résumé', async ({ page }) => {
  await page.goto('/');
  await page.locator('#hero [data-theme-toggle]').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#hero [data-theme-toggle]')).toHaveAttribute('aria-pressed', 'true');

  // The résumé's bar carries the same switch, and it reads the same stored choice.
  await page.goto('/latest.html');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const barToggle = page.locator('.site-header [data-theme-toggle]');
  await expect(barToggle).toHaveAttribute('aria-pressed', 'true');
  await barToggle.click();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('a stored dark theme is applied before the body is parsed, so the page never flashes light', async ({ page }) => {
  await storeTheme(page, 'dark');
  // Record the theme at the moment <body> enters the document: before any paint is possible.
  await page.addInitScript(() => {
    const w = window as unknown as { __themeAtBody?: string | null };
    new MutationObserver((_records, observer) => {
      if (!document.body) return;
      w.__themeAtBody = document.documentElement.getAttribute('data-theme');
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/');
  expect(await page.evaluate(() => (window as unknown as { __themeAtBody?: string | null }).__themeAtBody)).toBe('dark');
  // Non-vacuity: without the head script the attribute would only arrive with the module script.
  await expect(page.locator('head script[data-theme-init]')).toHaveCount(1);
});

test('dark text keeps 4.5:1 against the black paper, links included', async ({ page }) => {
  await storeTheme(page, 'dark');
  for (const path of ['/', '/latest.html']) {
    await page.goto(path);
    await page.waitForTimeout(1500);
    const paper = await bodyColor(page);
    expect(paper, path).toBe('rgb(0, 0, 0)');
    const colors = await page.evaluate(() =>
      [...document.querySelectorAll('main *, .site-footer *, .site-header *')]
        .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()) && el.getClientRects().length > 0)
        .map((el) => ({ text: (el.textContent ?? '').trim().slice(0, 40), color: getComputedStyle(el).color })));
    expect(colors.length, path).toBeGreaterThan(20);
    for (const { text, color } of colors) expect(contrast(color, paper), `${path}: "${text}" ${color}`).toBeGreaterThanOrEqual(4.5);
  }
});

test('pages outside the résumé keep the light paper whatever is stored', async ({ page }) => {
  await storeTheme(page, 'dark');
  await page.goto('/method.html');
  await expect(page.locator('head script[data-theme-init]')).toHaveCount(0);
  expect(await page.locator('html').getAttribute('data-theme')).toBeNull();
});

test('the switch still works when storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('blocked', 'SecurityError'); };
    Storage.prototype.getItem = () => { throw new DOMException('blocked', 'SecurityError'); };
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.locator('#hero [data-theme-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(errors).toEqual([]);
});
