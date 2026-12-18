import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { checkTraces } from '../../scripts/page-trace-tlc.mjs';

/**
 * Hypothesis testing for the page-load reveal machine, on every built page.
 *
 * Each page is loaded in a real browser with an init script that records an
 * event trace: DOMContentLoaded, every geometry read of a reveal target,
 * every reveal and un-reveal, every scroll, and a final settle. TLC then
 * checks that each trace is a behavior of formal/page/PageLoad.tla
 * (hypotheses H1-H4 are listed in that file).
 *
 * The mutants at the end prove the check can fail: each one injects a real
 * behavioral bug into the page and must be rejected at the hypothesis it
 * breaks.
 */

type Trace = { label: string; n: number; arrived: boolean; enabled: boolean; events: any[] };

const DIST = path.resolve('dist');
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
] as const;
const SETTLE_MS = 1500;

/**
 * Every built HTML page, except redirect stubs (they navigate away before any
 * script runs). A stub is only excluded if it carries no reveal script, so
 * the exclusion cannot hide a page this spec is about.
 */
function builtPages(): string[] {
  const out: string[] = [];
  const excluded: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.html')) {
        const html = readFileSync(full, 'utf8');
        const url = '/' + path.relative(DIST, full).split(path.sep).join('/');
        if (!/http-equiv="refresh"/i.test(html)) out.push(url);
        else if (html.includes('root.dataset.reveal')) throw new Error(`${url} is a redirect stub that runs the reveal script; it must be traced`);
        else excluded.push(url);
      }
    }
  };
  walk(DIST);
  test.info().annotations.push({ type: 'excluded redirect stubs', description: excluded.join(', ') || 'none' });
  return out.map((p) => (p === '/index.html' ? '/' : p)).sort();
}

/** Runs in every document before any page script. Never reads geometry through the wrapper. */
const RECORDER = `(() => {
  const T = (window.__pageTrace = []);
  const gbcr = Element.prototype.getBoundingClientRect;
  const index = new Map();
  const regions = () => [...index.keys()].map((el) => {
    const r = gbcr.call(el);
    if (r.width === 0 && r.height === 0) return 'none';
    if (r.bottom <= 0) return 'above';
    if (r.top >= innerHeight) return 'below';
    return 'in';
  });
  Element.prototype.getBoundingClientRect = function () {
    if (index.has(this)) T.push({ type: 'read', t: index.get(this) });
    return gbcr.call(this);
  };
  // Ground truth for arrival: the pagereveal event itself, not what any page
  // script happened to read. Registered first, so it runs before the page's own
  // pagereveal listeners.
  addEventListener('pagereveal', (e) => {
    T.arrived = !!e.viewTransition;
    if (T.some((x) => x.type === 'ready')) T.push({ type: 'render', regions: regions() });
  }, { once: true, capture: true });
  window.__trace = {
    scrollTo(y) { window.scrollTo({ top: y, behavior: 'instant' }); T.push({ type: 'scroll', regions: regions() }); },
    settle() { T.push({ type: 'settle', regions: regions() }); },
    meta() { return { n: index.size, arrived: !!T.arrived, enabled: !!T.enabled }; },
  };
  document.addEventListener('DOMContentLoaded', () => {
    const script = [...document.scripts].find((s) => s.textContent.includes('root.dataset.reveal'));
    const m = script && script.textContent.match(/querySelectorAll\\(("(?:[^"\\\\]|\\\\.)*")\\)/);
    if (m) document.querySelectorAll(JSON.parse(m[1])).forEach((el, i) => index.set(el, i + 1));
    T.enabled = document.documentElement.hasAttribute('data-reveal');
    T.push({ type: 'ready', regions: regions() });
    // One reveal adds two classes in one task, so a batch can hold several
    // records per target. Compare against the last state we logged, not the
    // record's oldValue, so each reveal or hide is logged exactly once.
    const shown = new Map();
    new MutationObserver((records) => {
      for (const rec of records) {
        const t = index.get(rec.target);
        if (!t) continue;
        const had = shown.get(t) === true;
        const has = rec.target.classList.contains('is-revealed');
        if (!had && has) T.push({ type: 'reveal', t, animated: rec.target.classList.contains('is-revealing') });
        if (had && !has) T.push({ type: 'hide', t });
        shown.set(t, has);
      }
    }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }, { once: true });
})();`;

/**
 * Settle means the event queue has drained, not that wall time has passed. Intersection
 * observations are delivered as a task after a rendering update, so under CPU contention (tests
 * run on every core) a fixed wait can end before a pending reveal is delivered. After the minimum
 * wait, run a few frames, each followed by a task, so every queued observation lands first. A page
 * that never reveals (the mutants below) still ends hidden, so H1 can still fail.
 */
async function drain(page: Page) {
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))));
    }
  });
}

async function collect(page: Page, label: string): Promise<Trace> {
  await page.waitForTimeout(SETTLE_MS);
  await drain(page);
  await page.evaluate(() => (window as any).__trace.settle());
  const meta = await page.evaluate(() => (window as any).__trace.meta());
  const events = await page.evaluate(() => (window as any).__pageTrace.slice());
  return { label, ...meta, events };
}

async function scrollScenario(page: Page, url: string, label: string): Promise<Trace> {
  await page.goto(url);
  const { height, step } = await page.evaluate(() => ({ height: document.documentElement.scrollHeight, step: Math.round(innerHeight * 0.75) }));
  for (let y = step; y < height + step; y += step) {
    await page.evaluate((top) => (window as any).__trace.scrollTo(top), y);
    await page.waitForTimeout(150);
  }
  return collect(page, label);
}

async function jumpScenario(page: Page, url: string, label: string): Promise<Trace> {
  await page.goto(url);
  await page.evaluate(() => (window as any).__trace.scrollTo(document.documentElement.scrollHeight));
  return collect(page, label);
}

/**
 * Reach the page through a same-origin navigation started by a real click.
 * A script-dispatched click has no user activation, so no view transition runs.
 */
async function arrivalScenario(page: Page, url: string, label: string): Promise<Trace> {
  await page.goto(url === '/' ? '/latest.html' : '/');
  await page.evaluate((href) => {
    const a = document.createElement('a');
    a.href = href; a.id = 'trace-go'; a.textContent = 'go';
    a.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;padding:12px;background:#fff';
    document.body.append(a);
  }, url);
  await Promise.all([
    page.waitForURL((u) => u.pathname === (url === '/' ? '/' : url)),
    page.click('#trace-go'),
  ]);
  await page.waitForLoadState('load');
  return collect(page, label);
}

async function recordingContext(browser: any, viewport: { width: number; height: number }, mutant?: string): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(RECORDER);
  if (mutant) await context.addInitScript(mutant);
  return context;
}

test.describe.configure({ mode: 'serial' });

test('every built page conforms to PageLoad.tla (H1-H4)', async ({ browser }) => {
  test.setTimeout(600_000);
  const pages = builtPages();
  expect(pages.length, 'no built pages found').toBeGreaterThan(0);

  const traces: Trace[] = [];
  for (const vp of VIEWPORTS) {
    const context = await recordingContext(browser, vp);
    const page = await context.newPage();
    for (const url of pages) {
      traces.push(await scrollScenario(page, url, `${url} ${vp.name} scroll`));
      traces.push(await jumpScenario(page, url, `${url} ${vp.name} jump`));
      traces.push(await arrivalScenario(page, url, `${url} ${vp.name} arrival`));
    }
    await context.close();
  }

  // Non-vacuity of the recording itself: the hypotheses must actually be exercised.
  const events = traces.flatMap((t) => t.events);
  expect(traces.some((t) => t.arrived), 'no trace arrived through a view transition, so H2 was never exercised').toBe(true);
  expect(events.some((e) => e.type === 'reveal' && e.animated), 'no observer reveal was recorded').toBe(true);
  expect(events.some((e) => e.type === 'reveal' && !e.animated), 'no instant reveal was recorded').toBe(true);
  expect(events.some((e) => e.type === 'read'), 'no geometry read was recorded').toBe(true);

  const verdicts = await checkTraces(traces);
  const rejected = verdicts.filter((v: any) => !v.accepted);
  test.info().annotations.push({ type: 'traces', description: `${verdicts.length} traces, ${traces.length - rejected.length} accepted` });
  expect(rejected, 'traces TLC could not replay (the event is the first illegal step)').toEqual([]);
});

/**
 * Each mutant injects one behavioral bug. TLC must reject its trace, and at
 * the event type that breaks the named hypothesis; otherwise the check is
 * vacuous for that hypothesis.
 */
const MUTANTS = [
  {
    hypothesis: 'H3 no forced layout on a normal load',
    // The pre-#32 reveal script measured every target at DOMContentLoaded.
    script: `document.addEventListener('DOMContentLoaded', () => {
      const s = [...document.scripts].find((x) => x.textContent.includes('root.dataset.reveal'));
      const m = s && s.textContent.match(/querySelectorAll\\(("(?:[^"\\\\]|\\\\.)*")\\)/);
      if (m) document.querySelectorAll(JSON.parse(m[1])).forEach((el) => el.getBoundingClientRect());
    });`,
    scenario: jumpScenario,
    url: '/',
    rejectedAt: 'read',
  },
  {
    hypothesis: 'H1 nothing is left hidden',
    // Drop the scroll listener that shows content scrolled past unseen.
    script: `(() => { const add = window.addEventListener; window.addEventListener = function (type, ...rest) { if (type === 'scroll') return; return add.call(this, type, ...rest); }; })();`,
    scenario: jumpScenario,
    url: '/',
    rejectedAt: 'settle',
  },
  {
    hypothesis: 'H2 arrival does not replay',
    // The shipped bug before this fix: hide pagereveal from the script, so it starts at
    // DOMContentLoaded, before Base.astro has marked the arrival.
    // (Window is a global interface: the handler is an own property of window.)
    script: `delete window.onpagereveal;`,
    scenario: arrivalScenario,
    // A replay needs a reveal target on screen at arrival. The homepage's first screen is the
    // hero band alone (the hero is never a reveal target), so the method page carries this one.
    url: '/method.html',
    rejectedAt: 'reveal',
  },
  {
    hypothesis: 'H4 reveals are monotone',
    // Hide a revealed target again.
    script: `addEventListener('load', () => setTimeout(() => { const el = document.querySelector('.is-revealed'); if (el) el.classList.remove('is-revealed'); }, 600));`,
    scenario: scrollScenario,
    url: '/',
    rejectedAt: 'hide',
  },
] as const;

test('each hypothesis has a mutant that TLC rejects', async ({ browser }) => {
  test.setTimeout(300_000);
  const traces: Trace[] = [];
  for (const m of MUTANTS) {
    const context = await recordingContext(browser, VIEWPORTS[0], m.script);
    const page = await context.newPage();
    traces.push(await m.scenario(page, m.url, `mutant: ${m.hypothesis}`));
    await context.close();
  }
  const verdicts = await checkTraces(traces);
  verdicts.forEach((v: any, k: number) => {
    expect(v.accepted, `${MUTANTS[k].hypothesis}: the mutant's trace was accepted, so the check is vacuous`).toBe(false);
    expect(v.event?.type, `${MUTANTS[k].hypothesis}: rejected at the wrong event`).toBe(MUTANTS[k].rejectedAt);
  });
});

/**
 * The cause of a real H2 regression in v6: a shared import turned an inline module script into
 * an external file. The browser rendered while it loaded, so pagereveal fired before
 * DOMContentLoaded and on-screen rows were painted hidden, then popped in after the transition.
 * Keep every module script on the reveal pages inline.
 */
test('pages with on-screen reveal targets load no external module script', () => {
  for (const file of ['index.html', 'latest.html']) {
    const html = readFileSync(path.join(DIST, file), 'utf8');
    expect(html.match(/<script type="module" src=[^>]*>/g) ?? [], file).toEqual([]);
    expect(html, file).toMatch(/<script type="module">/);
  }
});
