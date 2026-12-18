// Seven pillars of a personal website, each scored 0-100 from measurements taken in a real
// browser. The in-page functions below run inside the page (page.evaluate), so each one is
// self-contained. The scoring functions turn measurements into scores with fixed, published
// thresholds: a design climbs only by changing the page, never by changing the ruler.

export const PILLARS = ['reach', 'readability', 'calm', 'speed', 'access', 'robustness', 'findability'];

export const VIEWPORTS = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1440, height: 900 },
];

/** 1 at `good`, 0 at `bad`, linear in between; works in either direction. */
export const ramp = (value, good, bad) => {
  if (good === bad) return value <= good ? 1 : 0;
  const t = (value - bad) / (good - bad);
  return Math.max(0, Math.min(1, t));
};
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (x) => Math.round(x * 1000) / 10;

/* ------------------------------------------------------------------------------------------
 * In-page measurements
 * ---------------------------------------------------------------------------------------- */

/** What the first screen shows: who, what, proof, contact, and how busy it is. */
export function firstScreenFacts() {
  const H = innerHeight;
  // Visible to a sighted reader: rendered, not transparent, and larger than a screen-reader-only
  // clip (sr-only labels are 1px boxes).
  const visible = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const onFirst = (el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < H && r.width > 0 && r.height > 0;
  };
  const ownText = (el) =>
    [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
  const textEls = [...document.body.querySelectorAll('*')].filter(
    (el) => !el.closest('script,style,noscript,svg,template') && ownText(el).length > 0 && visible(el) && onFirst(el)
  );
  // Who: the page's name (its h1, even a screen-reader-only one, or the title's first part) is
  // visible somewhere on the first screen, in the hero or the bar.
  const name = ((document.querySelector('h1')?.textContent ?? '').trim() || document.title.split(/[|\-–]/)[0]).replace(/\s+/g, ' ').trim();
  const h1 = name.length > 1
    ? textEls.filter((el) => el.textContent.replace(/\s+/g, ' ').includes(name)).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0]
    : undefined;
  const sentence = textEls.some((el) => {
    const t = (el.closest('p,li,dd,blockquote') ?? el).textContent.replace(/\s+/g, ' ').trim();
    return t.length >= 40 && /[a-z]{3,}.*[.!?]$/i.test(t) && !el.closest('nav,footer');
  });
  const yearRe = /\b(19[89]\d|20[0-3]\d)\b/;
  const proof = textEls.some((el) => yearRe.test(ownText(el)) && !el.closest('footer') && !/©/.test(ownText(el)));
  const links = [...document.querySelectorAll('a[href]')].filter((a) => visible(a) && onFirst(a));
  const contact = links.some((a) => {
    const href = a.getAttribute('href') ?? '';
    const label = `${a.textContent} ${a.getAttribute('aria-label') ?? ''} ${a.getAttribute('title') ?? ''}`;
    return /^mailto:|linkedin\.com|github\.com|twitter\.com|x\.com|#contact|-email/i.test(href) || /\b(contact|email)\b/i.test(label);
  });
  const sizes = new Set(textEls.map((el) => Math.round(parseFloat(getComputedStyle(el).fontSize))));
  const colors = new Set(textEls.map((el) => getComputedStyle(el).color));
  const blocks = textEls.filter((el) => getComputedStyle(el).display !== 'inline');
  // Alignment lines: a block lines up on the edge it is aligned to (left, right or centre).
  const edges = new Set(blocks.map((el) => {
    const r = el.getBoundingClientRect();
    const align = getComputedStyle(el).textAlign;
    const x = align === 'right' || align === 'end' ? r.right : align === 'center' ? (r.left + r.right) / 2 : r.left;
    return `${align === 'right' || align === 'end' ? 'R' : align === 'center' ? 'C' : 'L'}${Math.round(x / 4) * 4}`;
  }));
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  const decorated = [...document.body.querySelectorAll('*')].filter((el) => {
    if (!visible(el) || !onFirst(el) || el.closest('svg')) return false;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width * r.height < 400) return false;
    const filled = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== bodyBg;
    const bordered = ['Top', 'Right', 'Bottom', 'Left'].filter((k) => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== 'none').length >= 2;
    return s.boxShadow !== 'none' || s.backgroundImage !== 'none' || filled || bordered;
  }).length;
  const words = textEls.filter((el) => !el.closest('nav')).map(ownText).join(' ').split(/\s+/).filter(Boolean).length;
  return {
    who: Boolean(h1),
    h1Top: h1 ? h1.getBoundingClientRect().top / H : 1,
    what: sentence,
    proof,
    contact,
    sizes: sizes.size,
    colors: colors.size,
    edges: edges.size,
    decorated,
    words,
  };
}

/** Text size, line length, contrast and line height over the whole page's reading text. */
export function readabilityFacts() {
  const visible = (el) => {
    if (!el.checkVisibility({ opacityProperty: false, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const ownText = (el) =>
    [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [r, g, b, a];
    }
    const s = c.match(/color\(srgb ([^)]+)\)/);
    if (s) {
      const [r, g, b, , a = 1] = s[1].split(/[ /]+/).filter(Boolean).map(Number);
      return [r * 255, g * 255, b * 255, a];
    }
    return [0, 0, 0, 1];
  };
  const lum = ([r, g, b]) => {
    const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
  };
  const background = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let out = [255, 255, 255];
    for (const [r, g, b, a] of layers.reverse()) out = [r * a + out[0] * (1 - a), g * a + out[1] * (1 - a), b * a + out[2] * (1 - a)];
    return out;
  };
  const els = [...document.body.querySelectorAll('*')].filter(
    (el) => !el.closest('script,style,noscript,svg,template,code,pre') && ownText(el).length >= 3 && visible(el)
  );
  const rows = els.map((el) => {
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    const fg = parse(s.color);
    const bg = background(el);
    const blended = [fg[0] * fg[3] + bg[0] * (1 - fg[3]), fg[1] * fg[3] + bg[1] * (1 - fg[3]), fg[2] * fg[3] + bg[2] * (1 - fg[3])];
    const [hi, lo] = [lum(blended), lum(bg)].sort((a, b) => b - a);
    const text = ownText(el);
    let cpl = null;
    if (text.length >= 120 && s.display !== 'inline') {
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      cpl = el.textContent.replace(/\s+/g, ' ').trim().length / Math.max(1, tops.size);
    }
    const lh = s.lineHeight === 'normal' ? 1.2 : parseFloat(s.lineHeight) / size;
    return { size, contrast: (hi + 0.05) / (lo + 0.05), cpl, lh: text.length >= 60 ? lh : null };
  });
  return rows;
}

/** Interactive targets and keyboard focus. */
export function targetFacts() {
  const visible = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && r.bottom > 0;
  };
  const interactive = [...document.querySelectorAll('a[href],button,input,select,textarea,[role="button"]')].filter(visible);
  // Inline links inside running text are exempt from target size (WCAG 2.5.8).
  const sized = interactive.filter((el) => !(el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p,li')?.textContent.trim().length > el.textContent.trim().length + 20));
  const ok = sized.filter((el) => { const r = el.getBoundingClientRect(); return r.width >= 24 && r.height >= 24; }).length;
  return { targets: sized.length, okTargets: ok };
}

/* ------------------------------------------------------------------------------------------
 * Scoring
 * ---------------------------------------------------------------------------------------- */

export function scoreReach(f) {
  // Who, what, proof and contact on the first screen, and the name not pushed down by chrome.
  const parts = { who: +f.who, what: +f.what, proof: +f.proof, contact: +f.contact, nameHigh: ramp(f.h1Top, 0.25, 0.6) };
  const score = 0.225 * (parts.who + parts.what + parts.proof + parts.contact) + 0.1 * parts.nameHigh;
  return { score: pct(score), parts };
}

export function scoreReadability(rows) {
  const reading = rows.filter((r) => r.size > 0);
  const parts = {
    size: mean(reading.map((r) => +(r.size >= 14))),
    contrast: mean(reading.map((r) => +(r.contrast >= 4.5))),
    measure: mean(reading.filter((r) => r.cpl !== null).map((r) => +(r.cpl >= 40 && r.cpl <= 85))) || (reading.some((r) => r.cpl !== null) ? 0 : 1),
    lineHeight: mean(reading.filter((r) => r.lh !== null).map((r) => +(r.lh >= 1.4))),
  };
  return { score: pct(mean(Object.values(parts))), parts };
}

export function scoreCalm(f) {
  const parts = {
    sizes: ramp(f.sizes, 4, 10),
    colors: ramp(f.colors, 3, 8),
    edges: ramp(f.edges, 3, 10),
    decoration: ramp(f.decorated, 0, 12),
    words: f.words < 15 ? ramp(f.words, 15, 0) : ramp(f.words, 150, 400),
  };
  // An empty first screen is not calm, it is empty: below 30 words the score scales down to 0.
  const content = ramp(f.words, 30, 0);
  return { score: pct(mean(Object.values(parts)) * content), parts: { ...parts, content } };
}

export function scoreSpeed(m) {
  const parts = {
    bytes: ramp(m.bytes, 500e3, 3e6),
    js: ramp(m.jsBytes, 50e3, 1e6),
    requests: ramp(m.requests, 20, 100),
    layoutShift: ramp(m.cls, 0.02, 0.25),
    fonts: ramp(m.fontBytes, 100e3, 600e3),
  };
  return { score: pct(mean(Object.values(parts))), parts };
}

export function scoreAccess(m) {
  const weights = { critical: 10, serious: 5, moderate: 2, minor: 1 };
  const penalty = m.violations.reduce((sum, v) => sum + (weights[v.impact] ?? 1) * Math.min(v.nodes, 5), 0);
  const parts = {
    axe: Math.max(0, 1 - penalty / 100),
    targets: m.targets ? m.okTargets / m.targets : 1,
    focus: m.focusChecked ? m.focusVisible / m.focusChecked : 0,
  };
  return { score: pct(0.6 * parts.axe + 0.2 * parts.targets + 0.2 * parts.focus), parts };
}

export function scoreRobustness(m) {
  const parts = {
    noSidewaysScroll: m.widths.filter((w) => w.overflow <= 0).length / m.widths.length,
    withoutJavaScript: Math.min(1, m.noJsText / Math.max(1, m.jsText) / 0.95),
    nothingStrandedHidden: ramp(m.strandedHidden, 0, 5),
    reducedMotion: Math.min(1, m.reducedText / Math.max(1, m.jsText) / 0.95),
  };
  return { score: pct(mean(Object.values(parts))), parts };
}

export function scoreFindability(m) {
  const parts = {
    title: +(m.title.length >= 10 && m.title.length <= 70),
    description: +(m.description.length >= 50 && m.description.length <= 170),
    canonical: +m.canonical,
    socialCard: +(m.ogTitle && m.ogImage),
    structuredData: +m.jsonLd,
    lang: +m.lang,
    oneH1: +(m.h1Count === 1),
    linksResolve: m.linksChecked ? m.linksOk / m.linksChecked : 1,
  };
  return { score: pct(mean(Object.values(parts))), parts };
}
