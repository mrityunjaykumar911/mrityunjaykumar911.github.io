import { expect, test, type Page } from '@playwright/test';

// Three kinds of motion:
// 1. Load: a CSS-only hero sequence that ends within 1.3 s (the portrait opens,
//    the name rises in word by word, the claim and details follow).
// 2. Scroll: sections and cards rise in once as they enter the viewport, and a
//    thin bar under the sticky header tracks reading progress.
// 3. Moving between pages: a cross-document view transition. Shared elements
//    (header, portrait) morph; the new page opens in a circle from the tapped
//    point. Reduced motion skips all three.

const heroAnimationEnds = (page: Page) =>
  page.locator('.hero').evaluate((hero) =>
    hero.getAnimations({ subtree: true }).map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)));

test('load: the name rises in word by word and the sequence ends within 1.3 s', async ({ page }) => {
  await page.goto('/');
  const headline = page.locator('.hero-name');
  const words = headline.locator('.word > span');
  expect(await words.count()).toBeGreaterThan(1);
  await expect(words.first()).toHaveCSS('animation-name', 'word-rise');
  // Words enter one after another, and the sentence still reads as one line of text.
  const delays = await words.evaluateAll((spans) => spans.map((s) => Number(s.getAnimations()[0].effect!.getTiming().delay)));
  expect(delays).toEqual([...delays].sort((a, b) => a - b));
  expect(delays.at(-1)!).toBeGreaterThan(delays[0]);
  expect((await headline.innerText()).replace(/\s+/g, ' ').trim()).toMatch(/^\S+( \S+)+$/);
  await expect(page.locator('.site-header')).toHaveCSS('animation-name', 'header-in');
  await expect(page.locator('.hero-identity img')).toHaveCSS('animation-name', 'portrait-open');
  await expect(page.locator('.hero-headline')).toHaveCSS('animation-name', 'detail-in');
  expect(Math.max(...(await heroAnimationEnds(page)))).toBeLessThanOrEqual(1300);
});

test('load: portrait opens from a circle and the claim fades in after the name', async ({ page }) => {
  await page.goto('/');
  const portraitStart = await page.locator('.hero-identity img').evaluate((el) =>
    String((el.getAnimations()[0].effect as KeyframeEffect).getKeyframes()[0].clipPath));
  expect(portraitStart).toMatch(/^circle\(0/);
  const nameDelay = await page.locator('.hero-name .word > span').first().evaluate((el) =>
    Number(el.getAnimations()[0].effect!.getTiming().delay));
  const claim = await page.locator('.hero-headline').evaluate((el) => {
    const a = el.getAnimations()[0];
    return { opacity: String((a.effect as KeyframeEffect).getKeyframes()[0].opacity), delay: a.effect!.getTiming().delay };
  });
  expect(claim.opacity).toBe('0');
  expect(Number(claim.delay)).toBeGreaterThan(nameDelay);
  await page.waitForTimeout(1500);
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

const hiddenInMain = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('main *')].filter((el) => getComputedStyle(el).opacity === '0').length);

test('scroll: sections rise in once as they arrive, in a short stagger', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.waitForTimeout(1400);
  const cards = page.locator('.research-note');
  // Below the fold and not yet seen: held back.
  await expect(cards.first()).toHaveCSS('opacity', '0');
  await page.locator('.research-notes').scrollIntoViewIfNeeded();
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
  await page.goto('/');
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
