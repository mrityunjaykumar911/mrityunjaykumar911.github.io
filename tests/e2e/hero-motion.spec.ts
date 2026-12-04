import { expect, test, type Page } from '@playwright/test';

// Two kinds of motion, both built on browser features rather than scripts:
// 1. First landing: a CSS-only entrance that ends within 600 ms.
// 2. Moving between pages: a cross-document view transition. Shared elements
//    (header, portrait, headline) morph; the new page opens in a circle from
//    the tapped point. Reduced motion skips both.

const heroAnimationEnds = (page: Page) =>
  page.locator('.hero').evaluate((hero) =>
    hero.getAnimations({ subtree: true })
      // The entrance is time-based; scroll-linked motion (the dock) has no end time.
      .filter((a) => a.timeline === document.timeline)
      .map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)));

test('first landing: CSS-only entrance ends within 600 ms', async ({ page }) => {
  await page.goto('/');
  const headline = page.locator('.hero-headline');
  await expect(headline).toHaveCSS('animation-name', 'headline-reveal');
  await expect(headline.locator('*')).toHaveCount(0);
  await expect(page.locator('.hero-identity img')).toHaveCSS('animation-name', 'portrait-open');
  await expect(page.locator('.hero-card')).toHaveCSS('animation-name', 'card-rise');
  expect(Math.max(...(await heroAnimationEnds(page)))).toBeLessThanOrEqual(600);
});

test('first landing: portrait opens from a circle and the card fades in after the details', async ({ page }) => {
  await page.goto('/');
  const portraitStart = await page.locator('.hero-identity img').evaluate((el) =>
    String((el.getAnimations()[0].effect as KeyframeEffect).getKeyframes()[0].clipPath));
  expect(portraitStart).toMatch(/^circle\(0/);
  const card = await page.locator('.hero-card').evaluate((el) => {
    const a = el.getAnimations()[0];
    return { opacity: String((a.effect as KeyframeEffect).getKeyframes()[0].opacity), delay: a.effect!.getTiming().delay };
  });
  expect(card.opacity).toBe('0');
  expect(Number(card.delay)).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  const faded = await page.locator('.hero').evaluate((hero) =>
    [...hero.querySelectorAll('*')].filter((el) => Number(getComputedStyle(el).opacity) < 1).length);
  expect(faded).toBe(0);
});

test('shared elements carry one unique view-transition name on both hero pages', async ({ page }) => {
  for (const path of ['/', '/latest.html']) {
    await page.goto(path);
    await expect(page.locator('.site-header'), path).toHaveCSS('view-transition-name', 'site-header');
    await expect(page.locator('.hero-identity img'), path).toHaveCSS('view-transition-name', 'hero-portrait');
    // Headlines differ between pages, so the headline is not shared (a morph would ghost the text).
    await expect(page.locator('.hero-headline'), path).toHaveCSS('view-transition-name', 'none');
    const names = await page.evaluate(() =>
      [...document.querySelectorAll('*')].map((el) => getComputedStyle(el).viewTransitionName).filter((n) => n && n !== 'none'));
    expect(new Set(names).size, path).toBe(names.length);
  }
});

const recordArrival = (page: Page) =>
  page.addInitScript(() => {
    addEventListener('pagereveal', (event) => {
      const vt = (event as Event & { viewTransition: ViewTransition | null }).viewTransition;
      const w = window as unknown as Record<string, unknown>;
      w.__arrived = vt ? 'transition' : 'plain';
      vt?.ready.then(() => {
        w.__rootAnimations = document.getAnimations()
          .filter((a) => (a.effect as KeyframeEffect).pseudoElement === '::view-transition-new(root)')
          .map((a) => (a as CSSAnimation).animationName);
        w.__circleAt = getComputedStyle(document.documentElement).getPropertyValue('--vt-x').trim();
      }, () => {});
    });
  });

test('moving between pages: the new page opens in a circle from the tapped link', async ({ page }) => {
  await recordArrival(page);
  await page.goto('/');
  await page.waitForTimeout(700);
  await page.getByRole('link', { name: 'Full experience' }).click();
  await page.waitForURL('**/latest.html');
  await page.waitForFunction(() => (window as unknown as { __rootAnimations?: string[] }).__rootAnimations);
  const arrival = await page.evaluate(() => {
    const w = window as unknown as { __arrived: string; __rootAnimations: string[]; __circleAt: string };
    return { arrived: w.__arrived, root: w.__rootAnimations, x: w.__circleAt };
  });
  expect(arrival.arrived).toBe('transition');
  expect(arrival.root).toContain('circle-reveal');
  const circle = await page.evaluate(() => {
    const a = document.getAnimations().find((x) => (x as CSSAnimation).animationName === 'circle-reveal');
    return a ? { duration: Number(a.effect!.getTiming().duration), easing: String(a.effect!.getTiming().easing) } : null;
  });
  if (circle) {
    expect(circle.duration).toBeGreaterThanOrEqual(550);
    expect(circle.easing).not.toBe('cubic-bezier(0.16, 1, 0.3, 1)');
  }
  expect(arrival.x).toMatch(/^\d+(\.\d+)?px$/);
  // Arriving by transition, the hero does not replay its first-landing entrance.
  await expect(page.locator('.hero-identity img')).toHaveCSS('animation-name', 'none');
});

test('moving between pages: a shared element scrolled off screen does not fly in', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => addEventListener('pagereveal', (event) => {
    (event as Event & { viewTransition: ViewTransition | null }).viewTransition?.ready.then(() => {
      (window as unknown as { __groups: string[] }).__groups = document.getAnimations()
        .map((a) => String((a.effect as KeyframeEffect).pseudoElement ?? ''))
        .filter((p) => p.startsWith('::view-transition-group('));
    }, () => {});
  }));
  await page.goto('/');
  await page.waitForTimeout(700);
  const link = page.getByRole('link', { name: 'Full experience' });
  await link.scrollIntoViewIfNeeded();
  expect(await page.locator('.hero-identity img').evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(0);
  await link.click();
  await page.waitForURL('**/latest.html');
  await page.waitForFunction(() => (window as unknown as { __groups?: string[] }).__groups);
  const groups = await page.evaluate(() => (window as unknown as { __groups: string[] }).__groups);
  expect(groups.some((g) => g.includes('hero-portrait'))).toBe(false);
});

test('new page waits for its above-the-fold content before the transition snapshot', async ({ page }) => {
  for (const [path, anchors] of [['/', ['#top', '#hero']], ['/latest.html', ['#top', '#hero']], ['/method.html', ['#top']]] as const) {
    await page.goto(path);
    const expects = await page.locator('head link[rel="expect"][blocking="render"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')));
    expect(expects, path).toEqual(anchors);
    for (const anchor of anchors) await expect(page.locator(anchor), path).toHaveCount(1);
  }
  await page.goto('/');
  const portrait = await page.locator('.hero-identity img').getAttribute('src');
  await expect(page.locator(`head link[rel="preload"][as="image"][href="${portrait}"]`)).toHaveCount(1);
});

test('reduced motion keeps color transitions and drops movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/404.html');
  const button = page.locator('.button').first();
  const props = (await button.evaluate((el) => getComputedStyle(el).transitionProperty)).split(', ');
  const durations = (await button.evaluate((el) => getComputedStyle(el).transitionDuration)).split(', ');
  expect(props).toContain('background-color');
  expect(props).not.toContain('transform');
  expect(durations[props.indexOf('background-color')]).toBe('0.2s');
});

test('reduced motion: no entrance and no page transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordArrival(page);
  await page.goto('/');
  expect(await heroAnimationEnds(page)).toEqual([]);
  await page.getByRole('link', { name: 'Full experience' }).click();
  await page.waitForURL('**/latest.html');
  await page.waitForFunction(() => (window as unknown as { __arrived?: string }).__arrived);
  const rootAnimations = await page.evaluate(() => (window as unknown as { __rootAnimations?: string[] }).__rootAnimations ?? []);
  expect(rootAnimations).toEqual([]);
  expect(await heroAnimationEnds(page)).toEqual([]);
});
