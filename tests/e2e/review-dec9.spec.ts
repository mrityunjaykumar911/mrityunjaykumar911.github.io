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
  test('work rows set title and years on one line, and one sentence that opens with the org under it', async ({ page }) => {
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
      const body = (await row.locator('.ed-row-body').boundingBox())!;
      // Seen as 2022–2026; read aloud as "2022 to 2026".
      await expect(row.locator('.ed-row-index [aria-hidden="true"]')).toHaveText(/^\d{4}(–\d{4})?$/);
      expect(year.x).toBeGreaterThan(head.x + head.width);
      expect(Math.abs(year.y - head.y)).toBeLessThan(8);
      // DESIGN.md v6: two lines. The sentence opens with the organisation, inline.
      expect(body.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
      expect(Math.abs(body.x - head.x)).toBeLessThan(1);
      await expect(row.locator('.ed-row-body > .ed-row-org')).toHaveCount(1);
      await expect(row.locator('.ed-row-body')).toHaveText(/^[^.]+: /);
      titleLefts.add(Math.round(head.x));
    }
    expect(titleLefts.size).toBe(1);
  });

  test('every "What I write" entry is one link, and only links that leave the site carry an arrow, after the year', async ({ page }) => {
    await page.goto('/');
    const entries = page.locator('#research .research-note');
    const n = await entries.count();
    expect(n).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < n; i += 1) {
      const entry = entries.nth(i);
      expect(await entry.evaluate((el) => el.tagName)).toBe('A');
      const href = (await entry.getAttribute('href'))!;
      // DESIGN.md v6: two-line rows, so the arrow sits on the title line, right after the year.
      const index = (await entry.locator('.ed-row-index').textContent())!;
      expect(/^\d{4}↗$/.test(index), href).toBe(/^https?:/.test(href));
      expect(/^\d{4}(↗)?$/.test(index), href).toBe(true);
      await expect(entry.locator('.ed-row-go'), href).toHaveCount(/^https?:/.test(href) ? 1 : 0);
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
    // DESIGN.md v6: the homepage has no bar and no buttons. Its ways out are borderless icons.
    await page.goto('/');
    await expect(page.locator('.site-nav, .btn-outline')).toHaveCount(0);
    for (const action of await page.locator('#hero .hero-links a').all()) {
      await expect(action).toHaveCSS('border-top-width', '0px');
      await expect(action).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
    // The detailed résumé keeps the bar, whose Résumé is a text link, and the one button shape:
    // an ink outline, square, unfilled at rest.
    await page.goto('/latest.html');
    const nav = page.locator('.site-nav a.nav-action');
    await expect(nav).toHaveText('Résumé');
    await expect(nav).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(nav).toHaveCSS('border-top-width', '0px');
    const primary = page.locator('.hero-primary');
    await expect(primary).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(primary).toHaveCSS('border-top-width', '1px');
    await expect(primary).toHaveCSS('border-top-color', 'rgb(29, 35, 38)');
    await expect(primary).toHaveCSS('border-radius', '0px');
  });

  test('the whole newest item opens it, not just its title', async ({ page }) => {
    // DESIGN.md v6: the announcement strip is gone; the newest item leads the writing list.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const row = page.locator('#research .research-note').first();
    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    const href = await row.getAttribute('href');
    // Tap the sentence under the title, near the row's left edge.
    await page.mouse.click(box.x + 12, box.y + box.height - 8);
    await expect(page).toHaveURL(new RegExp(`${href!.replace(/[.?]/g, '\\$&')}$`));
  });

  test('the menu button shows × while the drawer is open', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // DESIGN.md v6: only the detailed résumé has the bar and its menu.
    await page.goto('/latest.html');
    const button = page.locator('[data-menu-button]');
    await expect(button.locator('.icon-open')).toBeVisible();
    await expect(button.locator('.icon-close')).toBeHidden();
    await button.click();
    await expect(button.locator('.icon-close')).toBeVisible();
    await expect(button.locator('.icon-open')).toBeHidden();
    await expect(button).toHaveAccessibleName('Close navigation');
  });

  test('the hero text links are full-height tap targets', async ({ page }) => {
    // DESIGN.md v6: the homepage hero's links are icons, plus the theme switch; each is 44 by 44.
    await page.goto('/');
    const targets = await page.locator('#hero .hero-links a, #hero .theme-toggle').all();
    expect(targets.length).toBe(5);
    for (const link of targets) {
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await page.goto('/latest.html');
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
