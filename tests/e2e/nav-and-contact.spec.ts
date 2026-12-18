import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 900 } });

// DESIGN.md v6: the bar, its scroll-spy and the Contact section live on the detailed résumé; the
// homepage has neither (its ways to reach me are the hero icons, tested in profile-port.spec.ts).

test('scroll-spy follows manual scrolling to the end of the page and honors nav clicks', async ({ page }) => {
  await page.goto('/latest.html');
  // Read without waiting: at the top of the page no link is current, and that is correct.
  const current = () =>
    page.evaluate(() => document.querySelector('.site-nav a[aria-current="true"]')?.getAttribute('href') ?? null);
  await page.mouse.move(720, 450);
  // Scroll by hand, as a reader does, past Writing and down to the footer.
  for (let i = 0; i < 160; i++) await page.mouse.wheel(0, 150);
  await expect
    .poll(() => page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 2))
    .toBe(true);
  await expect.poll(current).toBe('#contact');

  // A click on About makes About current.
  await page.locator('.site-nav a[href="#about"]').click();
  await expect.poll(current).toBe('#about');
  // Scrolling by hand releases the pin: back at the end of the page, Contact is current again.
  await page.waitForTimeout(800);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 150);
  await expect
    .poll(() => page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 2))
    .toBe(true);
  await expect.poll(current).toBe('#contact');
  // Back at the top, above every section, nothing is current. Wait out any smooth scroll first.
  await page.waitForTimeout(800);
  await page.mouse.wheel(0, -100000);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect.poll(current).toBe(null);
});

test('contact links are fully visible the moment Contact scrolls into view', async ({ page }) => {
  await page.goto('/latest.html');
  await page.waitForTimeout(800);
  await page.locator('#contact').evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  // Read on the next frames, before any 700ms fade could finish.
  const states = await page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return [...document.querySelectorAll<HTMLElement>('.contact-links > a')].map((a) => {
      const s = getComputedStyle(a);
      return { text: a.textContent?.trim(), opacity: s.opacity, translate: s.translate };
    });
  });
  expect(states.length).toBe(4);
  for (const s of states) expect(s, s.text).toMatchObject({ opacity: '1', translate: 'none' });
});
