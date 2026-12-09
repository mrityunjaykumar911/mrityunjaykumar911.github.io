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

test.describe('P1: cards', () => {
  test('wide lead cards use both halves above 900px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    for (const card of ['.work-entry.is-lead', '.featured-study']) {
      const head = await page.locator(`${card} .lead-head`).boundingBox();
      const body = await page.locator(`${card} .lead-body`).boundingBox();
      const box = await page.locator(card).boundingBox();
      expect(body!.x).toBeGreaterThan(head!.x + head!.width);
      // The body reaches into the right half of the card.
      expect(body!.x + body!.width).toBeGreaterThan(box!.x + box!.width * 0.75);
    }
  });

  test('every "What I write" card ends in a blue action, with an arrow for other sites', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('#research :is(.featured-study, .research-note)');
    const n = await cards.count();
    expect(n).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < n; i += 1) {
      const card = cards.nth(i);
      const action = card.locator('.card-action');
      await expect(action).toBeVisible();
      await expect(action).toHaveAttribute('aria-hidden', 'true');
      await expect(action).toHaveCSS('color', 'rgb(0, 102, 204)');
      const href = await card.locator('h3 a').getAttribute('href');
      await expect(action.locator('svg')).toHaveCount(/^https?:/.test(href!) ? 1 : 0);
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
    const heading = page.locator('#research > h2');
    // Not yet revealed: hidden by position, but at full strength.
    await expect(heading).not.toHaveClass(/is-revealed/);
    await expect(heading).toHaveCSS('opacity', '1');
    // Cards still start hidden.
    await expect(page.locator('#research .research-note').first()).toHaveCSS('opacity', '0');
  });
});

test.describe('P1 and P2: header, strip and hero actions', () => {
  test('the hero has the only blue pill on the first screen; the nav Résumé is a text link', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const nav = page.locator('.site-nav a.nav-action');
    await expect(nav).toHaveText('Résumé');
    await expect(nav).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('.hero-primary')).toHaveCSS('background-color', 'rgb(0, 113, 227)');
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

  test('"Read my research" is padded to a 48px-tall, 16px-wide-margin target', async ({ page }) => {
    await page.goto('/');
    const link = page.locator('.hero-secondary');
    await expect(link).toHaveCSS('padding-left', '16px');
    await expect(link).toHaveCSS('padding-top', '10px');
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  });

  test('the desktop hero leaves the next band showing, as a cue to scroll', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const next = await page.locator('#work').boundingBox();
    expect(next!.y).toBeLessThan(900 - 60);
  });
});

test.describe('P2: email and callouts', () => {
  test('the email address shows beside the links, and Copy puts it on the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    const row = page.locator('[data-email-row]');
    await expect(row).toBeVisible();
    const mailto = await page.locator('#contact-email').getAttribute('href');
    const address = mailto!.replace(/^mailto:/, '');
    await expect(row.locator('[data-email-text]')).toHaveText(address);
    await row.getByRole('button', { name: 'Copy' }).click();
    await expect(row.getByRole('button', { name: 'Copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
    await expect(row.locator('[data-copy-status]')).toHaveText('Email address copied');
    await expect(row.locator('[data-copy-status]')).toHaveAttribute('aria-live', 'polite');
  });

  test('the static HTML still never holds the address in readable form', async ({ page, request }) => {
    await page.goto('/');
    const address = (await page.locator('#contact-email').getAttribute('href'))!.replace(/^mailto:/, '');
    expect(address).toContain('@');
    const html = await (await request.get('/')).text();
    expect(html).not.toContain(address);
  });

  test('the method page callout uses the card radius', async ({ page }) => {
    await page.goto('/method.html');
    await expect(page.locator('.latest-study')).toHaveCSS('border-radius', '28px');
  });
});
