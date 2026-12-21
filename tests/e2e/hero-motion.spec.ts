import { expect, test, type Page } from '@playwright/test';

// Three kinds of motion:
// 1. Load: a CSS-only hero sequence that ends within 1.3 s. On the detailed résumé the
//    kicker, headline, lead and actions rise in, in reading order, and the spec rows fade
//    in; on the homepage (DESIGN.md v6) the bio and the icons rise in under the name.
//    There is no film and no picture in either hero (DESIGN.md v3).
// 2. Scroll: sections and cards rise in once as they enter the viewport, and on the
//    detailed résumé a thin bar under the sticky header tracks reading progress.
// 3. Moving between pages: a cross-document view transition. Shared elements
//    (the header) morph; the new page opens in a circle from the tapped
//    point. Reduced motion skips all three.

const heroAnimationEnds = (page: Page) =>
  page.locator('.hero').evaluate((hero) =>
    hero.getAnimations({ subtree: true }).map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)));

test('load: the copy rises in reading order and the spec rows fade in, all within 1.3 s', async ({ page }) => {
  // DESIGN.md v6: the bar and the spec rows are on the detailed résumé; the homepage has its own test below.
  await page.goto('/latest.html');
  await expect(page.locator('.site-header')).toHaveCSS('animation-name', 'header-in');
  await expect(page.locator('.hero-aside')).toHaveCSS('animation-name', 'stage-in');
  const asideStart = await page.locator('.hero-aside').evaluate((el) =>
    String((el.getAnimations()[0].effect as KeyframeEffect).getKeyframes()[0].opacity));
  expect(asideStart).toBe('0');
  // The copy enters in reading order: kicker, headline, lead, actions.
  const delays = await page.locator('.hero-copy > *').evaluateAll((els) =>
    els.map((el) => Number(el.getAnimations()[0].effect!.getTiming().delay)));
  expect(delays).toHaveLength(4);
  expect(delays).toEqual([...delays].sort((a, b) => a - b));
  expect(delays[3]).toBeGreaterThan(delays[0]);
  await expect(page.locator('.hero-intro')).toHaveCSS('animation-name', 'detail-in');
  expect(Math.max(...(await heroAnimationEnds(page)))).toBeLessThanOrEqual(1300);
  await page.waitForTimeout(1500);
  const faded = await page.locator('.hero').evaluate((hero) =>
    [...hero.querySelectorAll('*')].filter((el) => el.getClientRects().length > 0 && Number(getComputedStyle(el).opacity) < 1).length);
  expect(faded).toBe(0);
  // No film and no picture: the hero is words and spec rows only.
  await expect(page.locator('.hero iframe, .hero video, .hero img')).toHaveCount(0);
});

test('load: on the homepage the bio and the icons rise in under the name, all within 1.3 s', async ({ page }) => {
  await page.goto('/');
  // The name is the first thing painted: it does not move.
  await expect(page.locator('.hero-name')).toHaveCSS('animation-name', 'none');
  // The noscript note is not rendered with JavaScript on, so it is not part of the sequence.
  const delays = await page.locator('.hero-copy > :not(noscript)').evaluateAll((els) =>
    els.map((el) => Number(el.getAnimations()[0].effect!.getTiming().delay)));
  // The bio, then the seasonal teaser when there is one, then the icons: each starts later.
  expect(delays.length).toBeGreaterThanOrEqual(2);
  for (let i = 1; i < delays.length; i += 1) expect(delays[i]).toBeGreaterThan(delays[i - 1]);
  await expect(page.locator('.hero-intro')).toHaveCSS('animation-name', 'detail-in');
  expect(Math.max(...(await heroAnimationEnds(page)))).toBeLessThanOrEqual(1300);
  await page.waitForTimeout(1500);
  const faded = await page.locator('.hero').evaluate((hero) =>
    [...hero.querySelectorAll('*')].filter((el) => el.getClientRects().length > 0 && Number(getComputedStyle(el).opacity) < 1).length);
  expect(faded).toBe(0);
  await expect(page.locator('.hero iframe, .hero video, .hero img')).toHaveCount(0);
});

test('shared elements carry one unique view-transition name on both hero pages', async ({ page }) => {
  for (const path of ['/', '/latest.html']) {
    await page.goto(path);
    // DESIGN.md v6: only the detailed résumé has the bar, so only there does it morph.
    if (path === '/') await expect(page.locator('.site-header'), path).toHaveCount(0);
    else await expect(page.locator('.site-header'), path).toHaveCSS('view-transition-name', 'site-header');
    // The lead differs between pages, so it is not shared (a morph would ghost the text).
    await expect(page.locator('.hero-intro'), path).toHaveCSS('view-transition-name', 'none');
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
  await page.locator('.hero').getByRole('link', { name: 'Full résumé' }).click();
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
  await expect(page.locator('.hero-aside')).toHaveCSS('animation-name', 'none');
});

test('moving between pages: nothing from the hero flies in', async ({ page }) => {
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
  const link = page.locator('.work-entry').last();
  // Scroll the hero just off screen, then follow a work row to the detailed résumé.
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    scrollTo(0, document.querySelector('.hero')!.getBoundingClientRect().bottom + scrollY + 1);
  });
  await link.scrollIntoViewIfNeeded();
  expect(await page.locator('.hero').evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(0);
  await link.click();
  await page.waitForURL(/\/latest\.html#work$/);
  await page.waitForFunction(() => (window as unknown as { __groups?: string[] }).__groups);
  const groups = await page.evaluate(() => (window as unknown as { __groups: string[] }).__groups);
  expect(groups.some((g) => g.includes('hero-'))).toBe(false);
});

test('new page waits for its above-the-fold content before the transition snapshot', async ({ page }) => {
  // DESIGN.md v6: the first screen reaches into the lists, so the résumé pages wait for all of
  // <main>. Waiting only for #hero let an arrival paint on-screen rows hidden (PageLoad.tla, H2).
  for (const [path, anchors] of [['/', ['#top', '#main']], ['/latest.html', ['#top', '#main']], ['/method.html', ['#top']]] as const) {
    await page.goto(path);
    const expects = await page.locator('head link[rel="expect"][blocking="render"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')));
    expect(expects, path).toEqual(anchors);
    for (const anchor of anchors) await expect(page.locator(anchor), path).toHaveCount(1);
  }
  // Nothing to preload: the hero has no picture, so the headline is the largest contentful paint.
  await page.goto('/');
  await expect(page.locator('head link[rel="preload"][as="image"]')).toHaveCount(0);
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
  await page.locator('.hero').getByRole('link', { name: 'Full résumé' }).click();
  await page.waitForURL('**/latest.html');
  await page.waitForFunction(() => (window as unknown as { __arrived?: string }).__arrived);
  const rootAnimations = await page.evaluate(() => (window as unknown as { __rootAnimations?: string[] }).__rootAnimations ?? []);
  expect(rootAnimations).toEqual([]);
  expect(await heroAnimationEnds(page)).toEqual([]);
});

const hiddenInMain = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('main *')].filter((el) => getComputedStyle(el).opacity === '0').length);

test('scroll: sections rise in once as they arrive, in a short stagger', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForTimeout(1400);
  // DESIGN.md v6: the work and writing lists start on the first screen; Trajectory is the list
  // below the fold.
  const cards = page.locator('.era');
  // Below the fold and not yet seen: held back.
  await expect(cards.first()).not.toBeInViewport();
  await expect(cards.first()).toHaveCSS('opacity', '0');
  await page.locator('.timeline').scrollIntoViewIfNeeded();
  await expect(cards.first()).toHaveClass(/is-revealed/);
  const delays = await cards.evaluateAll((els) => els.map((el) => getComputedStyle(el).getPropertyValue('--reveal-delay').trim()));
  expect(new Set(delays).size).toBeGreaterThan(1);
  await expect.poll(() => cards.evaluateAll((els) => els.every((el) => getComputedStyle(el).opacity === '1'))).toBe(true);
  // Once shown, an item stays shown when scrolled away and back.
  await page.evaluate(() => scrollTo(0, 0));
  await expect(cards.first()).toHaveCSS('opacity', '1');
});

test('scroll: jumping past content never leaves it hidden', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect.poll(() => hiddenInMain(page)).toBe(0);
});

test('scroll: a bar under the header tracks reading progress', async ({ page }) => {
  // DESIGN.md v6: only the detailed résumé has the bar.
  await page.goto('/latest.html');
  const progress = () => page.locator('.site-header').evaluate((el) => new DOMMatrix(getComputedStyle(el, '::after').transform).a);
  expect(await progress()).toBe(0);
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2);
  });
  await expect.poll(progress).toBeGreaterThan(0.3);
  await expect.poll(progress).toBeLessThan(0.7);
});

test('reduced motion: nothing is held back for scroll and there is no progress bar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveAttribute('data-reveal');
  await expect(page.locator('.work-entry').first()).toHaveCSS('opacity', '1');
  // The progress bar lives under the bar, which only the detailed résumé has (DESIGN.md v6).
  await page.goto('/latest.html');
  await expect(page.locator('html')).not.toHaveAttribute('data-reveal');
  expect(await page.locator('.site-header').evaluate((el) => getComputedStyle(el, '::after').content)).toBe('none');
});

test('without JavaScript every section is visible', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/');
  // The CSS-only load sequence still plays; once it ends, nothing is held back.
  await page.waitForTimeout(1500);
  expect(await hiddenInMain(page)).toBe(0);
  await context.close();
});
