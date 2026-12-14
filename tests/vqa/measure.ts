import type { Page } from '@playwright/test';

// Deterministic visual measurements for one page in one viewport. Layout-agnostic on purpose:
// the previous version read class names from a method-page layout that no longer exists, so
// it crashed before measuring anything and nobody noticed because it was not gated.

export const VIEWS = [
  { id: 'ultrawide', width: 3440, height: 1440 },
  { id: 'wide-short', width: 1920, height: 768 },
  { id: 'desktop', width: 1440, height: 900 },
  { id: 'mobile', width: 390, height: 844 },
] as const;

export const PAGES = [
  '/',
  '/latest.html',
  '/method.html',
  '/notes/ten-prs.html',
  '/studies/eval-pipeline.html',
  '/studies/run-broke-not-model.html',
] as const;

// Small type that is allowed by design: labels, metadata, code, captions and chrome.
export const SMALL_TEXT_ALLOWED = [
  'header', 'footer', 'nav', 'code', 'pre', 'kbd', 'figcaption', 'dt', 'th', 'sup', 'sub', 'small',
  '.eyebrow', '.mono-label', '.article-kicker', '.article-byline', '.part-meta', '.study-verdict',
  '.skip-link', '.mermaid', 'svg', '.diagram-scroll', '.katex',
  // Provenance tags in study tables ("Derived, if generation-bound"): the role of a caption.
  '.src',
  // DESIGN.md v3 monospace metadata: section labels, row indices and organisations, the hero
  // kicker, the keyword strip, era dates and panel footers. Labels by role, never sentences.
  '.ed-label', '.ed-row-index', '.ed-row-org', '.hero-kicker', '.keyword-strip', '.era-date', '.panel-foot', '.next-when',
].join(', ');

export type Measurement = {
  horizontalOverflow: number;
  substantiveTextBelow14Px: number;
  smallTextSamples: string[];
  titlePx: number | null;
  ledePx: number | null;
};

export async function measure(page: Page): Promise<Measurement> {
  return page.evaluate((allowed) => {
    const shown = (el: Element) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 && r.height > 0;
    };
    // Whole page, not just the first viewport: tiny text below the fold is still tiny.
    const ownText = (el: Element) =>
      [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('').trim();
    const small = [...document.querySelectorAll('body *')].filter((el) => {
      if (!shown(el) || el.closest(allowed)) return false;
      const own = ownText(el);
      return own.length >= 24 && parseFloat(getComputedStyle(el).fontSize) < 14;
    });
    const h1 = document.querySelector('main h1');
    const lede = document.querySelector('.article-deck, .hero-intro, .study-lede, .lede, main h1 + p');
    return {
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      substantiveTextBelow14Px: small.length,
      smallTextSamples: small.slice(0, 5).map((el) =>
        `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} ` +
        `${getComputedStyle(el).fontSize} "${ownText(el).slice(0, 40)}"`),
      titlePx: h1 ? parseFloat(getComputedStyle(h1).fontSize) : null,
      ledePx: lede ? parseFloat(getComputedStyle(lede).fontSize) : null,
    };
  }, SMALL_TEXT_ALLOWED);
}
