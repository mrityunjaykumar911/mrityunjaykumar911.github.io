// Scroll reveal: what rises in as it enters the viewport, and the script that does it.
//
// One list drives both halves, so the CSS that hides an element before first paint and the
// script that later shows it can never disagree. The hero is never in the list (it has its own
// load sequence) and neither is anything that holds other revealed items.

export const REVEAL_TARGETS = [
  // Section headings and intros
  // Not the Contact heading: its links stay put, so a rising heading would pass over them.
  'main > section:not(.hero):not(.contact-section) > h2',
  'main > section:not(.hero) > header',
  'main > section:not(.hero) > .section-heading',
  'main > section:not(.hero) > .projects-intro',
  'main > section:not(.hero) > .ed-head',
  // Cards and list items, which stagger in a batch
  '.work-entry',
  '.feature-panel',
  '.era',
  '.next-panel',
  '.featured-study',
  '.feature-story',
  '.research-note',
  '.experience',
  '.project',
  '.signal',
  '.capability',
  '.education',
  // The whole Background column, so its closing link moves with its paragraphs.
  '.backstory > div',
  '.about-copy > p',
  // Not the contact links: they are actions, so they are visible and clickable at once.
  '.case-studies > *',
  '.related-study > *',
  'main > .article-body > *',
  // Wide tables and figures sit beside article text and must move with it.
  '.article-shell > .wide',
].join(', ');

// Headings and running text only rise; they never fade. A paragraph caught mid-fade reads as
// washed-out grey, so text is at full strength the moment it is on screen. Cards still fade.
export const REVEAL_TEXT = [
  'main > section:not(.hero):not(.contact-section) > h2',
  'main > section:not(.hero) > header',
  'main > section:not(.hero) > .section-heading',
  'main > section:not(.hero) > .projects-intro',
  'main > section:not(.hero) > .ed-head',
  '.backstory > div',
  '.about-copy > p',
  'main > .article-body > *',
].join(', ');

/** Hidden state, emitted inline in <head> so it applies before first paint. */
export const REVEAL_STYLE = `
:root[data-reveal] :is(${REVEAL_TARGETS}):not(.is-revealed) { opacity: 0; translate: 0 32px; scale: 0.985; }
:root[data-reveal][data-reveal] :is(${REVEAL_TEXT}):not(.is-revealed) { opacity: 1; translate: 0 16px; scale: none; }
`;

/**
 * Runs inline in <head>. Opts the page in only when motion is welcome and the browser can
 * observe intersections, then reveals each target once, the first time it comes into view.
 * Targets that enter together stagger by 80 ms. Anything scrolled past without ever being
 * seen is shown at once, so content is never left hidden. A jump to an anchor (a loaded #hash,
 * a hash change, or a click on an in-page link) shows everything at once before the scroll
 * starts, so the sections it passes are never caught half-faded.
 */
export const revealScript = (targets: string) => `(() => {
  const root = document.documentElement;
  if (!('IntersectionObserver' in window) || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
  root.dataset.reveal = '';
  const show = (el, delay, instant) => {
    if (!instant) {
      el.style.setProperty('--reveal-delay', delay + 'ms');
      el.classList.add('is-revealing');
    }
    el.classList.add('is-revealed');
  };
  const start = () => {
    const pending = new Set(document.querySelectorAll(${JSON.stringify(targets)}));
    // Arriving through a page transition, what is already on screen is part of that
    // transition's snapshot: show it without a second animation.
    const arrivedByTransition = root.dataset.arrival === 'transition';
    const observer = new IntersectionObserver((entries) => {
      let batch = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting || !pending.has(entry.target)) continue;
        pending.delete(entry.target);
        observer.unobserve(entry.target);
        show(entry.target, Math.min(batch++, 5) * 80, false);
      }
    }, { threshold: 0 });
    for (const el of pending) {
      // Read geometry only when it changes the outcome: on a normal load the observer's
      // first callback reports what is on screen, without forcing a synchronous layout.
      if (!arrivedByTransition) {
        observer.observe(el);
        continue;
      }
      const box = el.getBoundingClientRect();
      if (box.top < innerHeight && box.bottom > 0) {
        pending.delete(el);
        show(el, 0, true);
      } else {
        observer.observe(el);
      }
    }
    const showAll = () => {
      if (!pending.size) return;
      for (const el of pending) show(el, 0, true);
      pending.clear();
      observer.disconnect();
    };
    if (location.hash) showAll();
    addEventListener('hashchange', showAll);
    document.addEventListener('click', (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href*="#"]') : null;
      if (link && link.hash && link.origin === location.origin && link.pathname === location.pathname) showAll();
    }, true);
    let queued = false;
    addEventListener('scroll', () => {
      if (queued || !pending.size) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        for (const el of pending) {
          if (el.getBoundingClientRect().bottom > 0) continue;
          pending.delete(el);
          observer.unobserve(el);
          show(el, 0, true);
        }
      });
    }, { passive: true });
  };
  // Start once the DOM is parsed AND the first render has been decided. Base.astro
  // marks a view-transition arrival in pagereveal, which fires after
  // DOMContentLoaded; starting at DOMContentLoaded alone read the flag too early,
  // so content on screen after a page transition animated a second time
  // (formal/page/PageLoad.tla, H2). Browsers without pagereveal start at DOMContentLoaded.
  const parsed = new Promise((done) => {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', done, { once: true });
    else done();
  });
  const revealed = 'onpagereveal' in window
    ? new Promise((done) => addEventListener('pagereveal', done, { once: true }))
    : Promise.resolve();
  Promise.all([parsed, revealed]).then(start);
})();`;
