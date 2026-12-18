import { expect, test, type Page } from '@playwright/test';

// Fixes from the December 9 review: one test (or a few) per item, named after it.

const PAPER = '/studies/run-broke-not-model.html';

test.describe('P0: math on the paper page', () => {
  test('every expression renders as visible KaTeX glyphs, with MathML kept for screen readers', async ({ page }) => {
    await page.goto(PAPER);
    const katex = page.locator('.paper-body .katex');
    await expect(katex).toHaveCount(13);
    const boxes = await katex.evaluateAll((els) =>
      els.map((el) => {
        const html = el.querySelector('.katex-html')!;
        const box = html.getBoundingClientRect();
        return { w: box.width, h: box.height, text: html.textContent!.trim(), mathml: !!el.querySelector('.katex-mathml math') };
      }));
    for (const b of boxes) {
      expect(b.w).toBeGreaterThan(4);
      expect(b.h).toBeGreaterThan(4);
      expect(b.text.length).toBeGreaterThan(0);
      expect(b.mathml).toBe(true);
    }
    // No bare MathML is left to depend on the reader's MathML support.
    expect(await page.locator('.paper-body math:not(.katex-mathml math)').count()).toBe(0);
    // The tokens the review found blank: chi-squared and p (Table 5), tau, kappa, the UI2Code^N reference.
    const all = boxes.map((b) => b.text).join(' ');
    for (const token of ['χ', 'τ', 'κ', 'p<0.01', 'N']) expect(all).toContain(token);
    await expect.poll(() => page.evaluate(() => document.fonts.check('16px KaTeX_Main'))).toBe(true);
  });
});

test.describe('P1: rows and panels', () => {
  test('work rows set title and years on one line, with org and summary under the title', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('#work').scrollIntoViewIfNeeded();
    // Measure the settled layout, not the entrance motion: wait until every title shares one edge.
    await expect
      .poll(() => page.locator('.work-entry h3').evaluateAll((els) => new Set(els.map((el) => Math.round(el.getBoundingClientRect().x))).size))
      .toBe(1);
    const rows = await page.locator('.work-entry').all();
    expect(rows.length).toBe(3);
    const titleLefts = new Set<number>();
    for (const row of rows) {
      // DESIGN.md v5: a dated list. Title left, years right on the same line, then org and summary.
      const year = (await row.locator('.ed-row-index').boundingBox())!;
      const head = (await row.locator('h3').boundingBox())!;
      const org = (await row.locator('.ed-row-org').boundingBox())!;
      const body = (await row.locator('.ed-row-body').boundingBox())!;
      // Seen as 2022–2026; read aloud as "2022 to 2026".
      await expect(row.locator('.ed-row-index [aria-hidden="true"]')).toHaveText(/^\d{4}(–\d{4})?$/);
      expect(year.x).toBeGreaterThan(head.x + head.width);
      expect(Math.abs(year.y - head.y)).toBeLessThan(8);
      expect(org.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
      expect(body.y).toBeGreaterThanOrEqual(org.y + org.height - 1);
      expect(Math.abs(body.x - head.x)).toBeLessThan(1);
      titleLefts.add(Math.round(head.x));
    }
    expect(titleLefts.size).toBe(1);
  });

  test('every "What I write" entry is one link, and only links that leave the site end in an arrow', async ({ page }) => {
    await page.goto('/');
    const entries = page.locator('#research .research-note');
    const n = await entries.count();
    expect(n).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < n; i += 1) {
      const entry = entries.nth(i);
      expect(await entry.evaluate((el) => el.tagName)).toBe('A');
      const href = (await entry.getAttribute('href'))!;
      const arrow = (await entry.innerText()).trim().endsWith('↗');
      expect(arrow, href).toBe(/^https?:/.test(href));
    }
  });
});

test.describe('P1: scroll reveal', () => {
  const dimText = (page: Page) =>
    page.evaluate(() =>
      [...document.querySelectorAll('main :is(h2, p, header, li)')].filter((el) => {
        const box = el.getBoundingClientRect();
        if (box.bottom <= 0 || box.top >= innerHeight || box.height === 0) return false;
        let node: Element | null = el;
        while (node && node !== document.body) {
          if (Number(getComputedStyle(node).opacity) < 1) return true;
          node = node.parentElement;
        }
        return false;
      }).length);

  test('jumping to Contact on latest.html leaves nothing on screen faded', async ({ page }) => {
    await page.goto('/latest.html');
    await page.locator('.site-nav').getByRole('link', { name: 'Contact' }).click();
    await expect(page).toHaveURL(/#contact$/);
    // Checked mid-scroll, while sections slide past, and again once the scroll has settled.
    await expect.poll(() => page.evaluate(() => scrollY), { intervals: [16] }).toBeGreaterThan(300);
    expect(await dimText(page)).toBe(0);
    await page.waitForTimeout(900);
    expect(await dimText(page)).toBe(0);
  });

  test('loading a #hash shows every reveal target at once', async ({ page }) => {
    await page.goto('/latest.html#contact');
    await expect.poll(() => page.evaluate(() =>
      document.querySelectorAll('[class]').length > 0 &&
      [...document.querySelectorAll('.work-entry, .experience, .research-note, .project')].every((el) => el.classList.contains('is-revealed')))).toBe(true);
  });

  test('headings and text rise in without ever fading', async ({ page }) => {
    await page.goto('/');
    const heading = page.locator('#research > .ed-head');
    // Not yet revealed: hidden by position, but at full strength.
    await expect(heading).not.toHaveClass(/is-revealed/);
    await expect(heading).toHaveCSS('opacity', '1');
    // Cards still start hidden.
    await expect(page.locator('#research .research-note').first()).toHaveCSS('opacity', '0');
  });
});

test.describe('P1 and P2: header, strip and hero actions', () => {
  test('the hero has the only outlined action on the first screen; the nav Résumé is a text link', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const nav = page.locator('.site-nav a.nav-action');
    await expect(nav).toHaveText('Résumé');
    await expect(nav).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(nav).toHaveCSS('border-top-width', '0px');
    // DESIGN.md v5: the homepage has no buttons at all. Its hero actions are underlined text links.
    for (const action of await page.locator('#hero .hero-actions a').all()) {
      await expect(action).toHaveCSS('border-top-width', '0px');
      await expect(action).toHaveCSS('text-decoration-line', 'underline');
    }
    // The detailed résumé keeps the one button shape: an ink outline, square, unfilled at rest.
    await page.goto('/latest.html');
    const primary = page.locator('.hero-primary');
    await expect(primary).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(primary).toHaveCSS('border-top-width', '1px');
    await expect(primary).toHaveCSS('border-top-color', 'rgb(29, 35, 38)');
    await expect(primary).toHaveCSS('border-radius', '0px');
  });

  test('the whole announcement strip opens the item', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const strip = await page.locator('.latest-strip').boundingBox();
    const href = await page.locator('.latest-strip a').getAttribute('href');
    // Tap near the strip's left edge, well away from "Read it".
    await page.mouse.click(strip!.x + 12, strip!.y + strip!.height / 2);
    await expect(page).toHaveURL(new RegExp(`${href!.replace(/[.?]/g, '\\$&')}$`));
  });

  test('the menu button shows × while the drawer is open', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const button = page.locator('[data-menu-button]');
    await expect(button.locator('.icon-open')).toBeVisible();
    await expect(button.locator('.icon-close')).toBeHidden();
    await button.click();
    await expect(button.locator('.icon-close')).toBeVisible();
    await expect(button.locator('.icon-open')).toBeHidden();
    await expect(button).toHaveAccessibleName('Close navigation');
  });

  test('the hero text links are full-height tap targets', async ({ page }) => {
    await page.goto('/');
    for (const link of await page.locator('.hero-secondary').all()) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('P2: callouts', () => {
  // Where the email may appear is no longer asserted here: it is policy, judged by TLC
  // (formal/policy, PIIOnAllowedSurface; tests/e2e/disclosure.spec.ts runs it on the
  // rendered site). Hand-written privacy checks are what let finding F3 through.

  test('the method page callout uses the square corners of the system', async ({ page }) => {
    await page.goto('/method.html');
    await expect(page.locator('.latest-study')).toHaveCSS('border-radius', '0px');
  });
});
