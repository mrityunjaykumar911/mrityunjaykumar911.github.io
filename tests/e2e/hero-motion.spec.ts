import { expect, test, type Page } from '@playwright/test';

// Three kinds of motion:
// 1. Load: a CSS-only hero sequence that ends within 1.3 s (the video stage fades
//    in, then the lead line, the actions and the metadata rise in). The proof
//    film then plays, rests 3 s on its closing frame and plays again; a button
//    pauses it.
// 2. Scroll: sections and cards rise in once as they enter the viewport, and a
//    thin bar under the sticky header tracks reading progress.
// 3. Moving between pages: a cross-document view transition. Shared elements
//    (the header) morph; the new page opens in a circle from the tapped
//    point. Reduced motion skips all three.

const heroAnimationEnds = (page: Page) =>
  page.locator('.hero').evaluate((hero) =>
    hero.getAnimations({ subtree: true }).map((a) => Number(a.effect?.getComputedTiming().endTime ?? 0)));

test('load: the video fades in, then the lead, actions and metadata rise in, all within 1.3 s', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.site-header')).toHaveCSS('animation-name', 'header-in');
  await expect(page.locator('.hero-stage')).toHaveCSS('animation-name', 'stage-in');
  const stageStart = await page.locator('.hero-stage').evaluate((el) =>
    String((el.getAnimations()[0].effect as KeyframeEffect).getKeyframes()[0].opacity));
  expect(stageStart).toBe('0');
  // The copy enters in reading order: lead, then actions, then metadata.
  const delays = await page.locator('.hero-copy > *').evaluateAll((els) =>
    els.map((el) => Number(el.getAnimations()[0].effect!.getTiming().delay)));
  expect(delays).toHaveLength(3);
  expect(delays).toEqual([...delays].sort((a, b) => a - b));
  expect(delays[2]).toBeGreaterThan(delays[0]);
  await expect(page.locator('.hero-intro')).toHaveCSS('animation-name', 'detail-in');
  expect(Math.max(...(await heroAnimationEnds(page)))).toBeLessThanOrEqual(1300);
  await page.waitForTimeout(1500);
  const faded = await page.locator('.hero').evaluate((hero) =>
    // Only rendered elements: a <video>'s <source> children have no box and no meaningful opacity.
    [...hero.querySelectorAll('*')].filter((el) => el.getClientRects().length > 0 && Number(getComputedStyle(el).opacity) < 1).length);
  expect(faded).toBe(0);
});

test('shared elements carry one unique view-transition name on both hero pages', async ({ page }) => {
  for (const path of ['/', '/latest.html']) {
    await page.goto(path);
    await expect(page.locator('.site-header'), path).toHaveCSS('view-transition-name', 'site-header');
    // The video is not shared: two pages playing at different points would morph mid-frame.
    await expect(page.locator('.hero-stage'), path).toHaveCSS('view-transition-name', 'none');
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
  await expect(page.locator('.hero-stage')).toHaveCSS('animation-name', 'none');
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
  const link = page.getByRole('link', { name: 'Full experience' });
  // Scroll the hero film just off screen (the link may already be visible on a phone).
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto';
    scrollTo(0, document.querySelector('.hero-stage')!.getBoundingClientRect().bottom + scrollY + 1);
  });
  await link.scrollIntoViewIfNeeded();
  expect(await page.locator('.hero-stage').evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(0);
  await link.click();
  await page.waitForURL('**/latest.html');
  await page.waitForFunction(() => (window as unknown as { __groups?: string[] }).__groups);
  const groups = await page.evaluate(() => (window as unknown as { __groups: string[] }).__groups);
  expect(groups.some((g) => g.includes('hero-'))).toBe(false);
});

test('new page waits for its above-the-fold content before the transition snapshot', async ({ page }) => {
  for (const [path, anchors] of [['/', ['#top', '#hero']], ['/latest.html', ['#top', '#hero']], ['/method.html', ['#top']]] as const) {
    await page.goto(path);
    const expects = await page.locator('head link[rel="expect"][blocking="render"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')));
    expect(expects, path).toEqual(anchors);
    for (const anchor of anchors) await expect(page.locator(anchor), path).toHaveCount(1);
  }
  // No portrait to preload any more; the video poster is not preloaded either, so the name,
  // not a background frame, stays the largest contentful paint.
  await page.goto('/');
  await expect(page.locator('head link[rel="preload"][as="image"]')).toHaveCount(0);
});

// The hero film is a live SVG page in an iframe (public/media/hero/film/). It exposes its clock
// as window.filmState() and window.filmSeek(t) so these checks read the film, not pixels.
type FilmState = { playing: boolean; t: number; end: number; resting: boolean };
type FilmWindow = { filmState?: () => FilmState; filmSeek?: (t: number) => void };
const film = (page: Page) => page.frames().find((f) => f.url().includes('/media/hero/film/'));
const filmState = async (page: Page): Promise<FilmState | null> => {
  const frame = film(page);
  return frame ? frame.evaluate(() => (window as unknown as FilmWindow).filmState?.() ?? null).catch(() => null) : null;
};
const filmTime = async (page: Page) => (await filmState(page))?.t ?? -1;
const seekToEnd = (page: Page) => film(page)!.evaluate(() => {
  const w = window as unknown as FilmWindow; w.filmSeek!(w.filmState!().end - 0.1);
});

test('film: plays with motion, and the button pauses and resumes it', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Pause video' });
  await expect(toggle).toBeVisible();
  await expect.poll(() => filmTime(page)).toBeGreaterThan(0.2);
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Play video' })).toBeVisible();
  await expect.poll(async () => (await filmState(page))?.playing).toBe(false);
  const paused = await filmTime(page);
  await page.waitForTimeout(400);
  expect(await filmTime(page)).toBe(paused);
  await page.getByRole('button', { name: 'Play video' }).click();
  await expect(page.getByRole('button', { name: 'Pause video' })).toBeVisible();
  await expect.poll(() => filmTime(page)).toBeGreaterThan(paused);
});

test('film: holds its last frame for 3 s, then loops; Pause during the hold stops the loop', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => filmTime(page)).toBeGreaterThan(0);
  await seekToEnd(page);
  await expect.poll(async () => (await filmState(page))?.resting).toBe(true);
  // Holding the closing frame: still resting a moment later, and the control still offers Pause.
  await page.waitForTimeout(1500);
  expect((await filmState(page))?.resting).toBe(true);
  await expect(page.getByRole('button', { name: 'Pause video' })).toBeVisible();
  // Then it starts over from the beginning.
  await expect.poll(async () => (await filmState(page))?.resting, { timeout: 4000 }).toBe(false);
  expect(await filmTime(page)).toBeLessThan(2);

  // Pausing during a hold cancels the restart.
  await seekToEnd(page);
  await expect.poll(async () => (await filmState(page))?.resting).toBe(true);
  await page.getByRole('button', { name: 'Pause video' }).click();
  await page.waitForTimeout(3500);
  expect((await filmState(page))?.resting).toBe(true);
  await expect(page.getByRole('button', { name: 'Play video' })).toBeVisible();
});

test('film: waits while the hero is off screen', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => filmTime(page)).toBeGreaterThan(0.2);
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, document.body.scrollHeight); });
  await expect.poll(async () => (await filmState(page))?.playing).toBe(false);
  await page.evaluate(() => scrollTo(0, 0));
  await expect.poll(async () => (await filmState(page))?.playing).toBe(true);
});

test('reduced motion: the film never plays and rests on its closing frame', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect.poll(() => filmState(page)).not.toBeNull();
  await page.waitForTimeout(800);
  const state = await filmState(page);
  expect(state!.playing).toBe(false);
  expect(state!.resting).toBe(true);
  await expect(page.locator('#hero .hero-video-toggle')).toBeHidden();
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
