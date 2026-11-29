/**
 * Semantic detectors for the "AI design slop" indicators.
 *
 * Each detector judges the rendered page, not its source text: computed styles, geometry,
 * colour in OKLCH, glyph shape, sentence and word segmentation, running animations, and
 * where a link actually goes. `auditPage` runs inside the browser and must stay
 * self-contained (Playwright serialises it), so every helper lives inside it.
 *
 * Two indicators need more than one page state and run from the spec instead:
 * scroll-fade (needs scrolling) and made-up-stats (needs the published résumé).
 */

export const IN_PAGE_RULES = [
  'arrows-on-links',
  'separator-dots',
  'eyebrow-overuse',
  'cream-background',
  'highlighted-word',
  'sparkle-icons',
  'everything-in-cards',
  'word-quiet',
  'numbered-sections',
  'pulsing-dots',
  'hero-glow',
  'serif-display',
  'colored-left-border',
  'icon-card-row',
  'pill-above-headline',
  'word-real',
  'two-word-sentences',
  'dithering',
  'sideways-table',
  'illegible-diagram-text',
  'one-word-lines',
] as const;

export type InPageRule = (typeof IN_PAGE_RULES)[number];
export type Findings = Partial<Record<InPageRule, string[]>>;

export function auditPage(): Findings {
  const out: Record<string, string[]> = {};
  const add = (rule: string, detail: string) => {
    (out[rule] ??= []).includes(detail) || out[rule].push(detail);
  };

  // ---------- helpers ----------
  const all = [...document.querySelectorAll<HTMLElement>('body *')].filter((el) => !el.closest('script, style, template, noscript'));
  const visibleCache = new Map<Element, boolean>();
  const isVisible = (el: Element): boolean => {
    if (visibleCache.has(el)) return visibleCache.get(el)!;
    let result = true;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (r.width < 2 || r.height < 2 || s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) result = false;
    else if (el.parentElement && el.parentElement !== document.body) result = isVisible(el.parentElement) || getComputedStyle(el.parentElement).display === 'contents';
    visibleCache.set(el, result);
    return result;
  };
  const text = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const ownText = (el: Element) =>
    [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
  const name = (el: Element) => {
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).filter((c) => c && !c.startsWith('astro-')) : [];
    return `<${el.tagName.toLowerCase()}${cls.length ? '.' + cls.join('.') : ''}> "${text(el).slice(0, 48)}"`;
  };

  type RGBA = [number, number, number, number];
  const parseColor = (c: string): RGBA | null => {
    let m = c.match(/^rgba?\(([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0] / 255, p[1] / 255, p[2] / 255, p[3] ?? 1];
    }
    m = c.match(/^color\(srgb ([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    }
    return null;
  };
  const oklab = ([r, g, b]: RGBA) => {
    const lin = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
    const [R, G, B] = [lin(r), lin(g), lin(b)];
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const oklch = (c: RGBA) => {
    const [L, a, b] = oklab(c);
    let H = (Math.atan2(b, a) * 180) / Math.PI;
    if (H < 0) H += 360;
    return { L, C: Math.hypot(a, b), H };
  };
  const deltaE = (x: RGBA, y: RGBA) => {
    const [a, b] = [oklab(x), oklab(y)];
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  };
  const backgroundOf = (el: Element | null): RGBA => {
    for (let e = el; e; e = e.parentElement) {
      const c = parseColor(getComputedStyle(e).backgroundColor);
      if (c && c[3] > 0.5) return c;
    }
    return [1, 1, 1, 1];
  };
  const overlapsX = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left;

  const cardCache = new Map<Element, boolean>();
  const isCard = (el: Element): boolean => {
    if (cardCache.has(el)) return cardCache.get(el)!;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    let result = false;
    if (r.width >= 120 && r.height >= 72 && parseFloat(s.borderTopLeftRadius) >= 6) {
      const own = parseColor(s.backgroundColor);
      const filled = !!own && own[3] > 0.5 && deltaE(own, backgroundOf(el.parentElement)) > 0.015;
      const bordered = (['Top', 'Right', 'Bottom', 'Left'] as const).every(
        (k) => parseFloat(s.getPropertyValue(`border-${k.toLowerCase()}-width`)) >= 1 && s.getPropertyValue(`border-${k.toLowerCase()}-style`) !== 'none'
      );
      result = filled || bordered || s.boxShadow !== 'none';
    }
    cardCache.set(el, result);
    return result;
  };

  const headings = all.filter((el) => el.matches('h1, h2, h3, .hero-headline, [role="heading"]') && isVisible(el));
  const eyebrowOf = (h: Element): Element | null => {
    let prev = h.previousElementSibling;
    while (prev && !isVisible(prev)) prev = prev.previousElementSibling;
    if (!prev) return null;
    const hr = h.getBoundingClientRect();
    const pr = prev.getBoundingClientRect();
    const words = text(prev).split(/\s+/).filter(Boolean).length;
    const small = parseFloat(getComputedStyle(prev).fontSize) <= parseFloat(getComputedStyle(h).fontSize) * 0.6;
    const gap = hr.top - pr.bottom;
    return words > 0 && words <= 6 && small && gap >= -2 && gap <= 28 && overlapsX(pr, hr) ? prev : null;
  };
  const wordSeg = new Intl.Segmenter('en', { granularity: 'word' });
  const sentenceSeg = new Intl.Segmenter('en', { granularity: 'sentence' });

  // 1. Arrows on links: a trailing arrow is allowed only when it means something
  //    (the link leaves the site, opens mail, or downloads a file).
  {
    const links = all.filter((el) => el.matches('a[href], button, [role="button"]') && isVisible(el) && text(el));
    let decorated = 0;
    for (const a of links) {
      const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
      let last: Node | null = null;
      while (walker.nextNode()) if (walker.currentNode.textContent!.trim()) last = walker.currentNode;
      let textRight = Infinity;
      if (last) {
        const range = document.createRange();
        range.selectNodeContents(last);
        const rects = range.getClientRects();
        textRight = rects.length ? rects[rects.length - 1].right : Infinity;
      }
      const trailingIcon = [...a.querySelectorAll('svg, img')].some((i) => {
        const r = i.getBoundingClientRect();
        return isVisible(i) && r.width <= 28 && r.left >= textRight - 1;
      });
      const trailingGlyph = /[→↗↘➔➜⟶›»⇢]\s*$/.test(text(a));
      if (!trailingIcon && !trailingGlyph) continue;
      decorated++;
      const href = a.getAttribute('href') ?? '';
      // Meaningful: leaves the site, opens mail or phone, downloads, or opens a raw (non-HTML) file.
      let meaningful =
        /^(mailto|tel):/i.test(href) || a.hasAttribute('download') || /\.(?!html?(?:$|[?#]))[a-z0-9]{1,5}($|[?#])/i.test(href);
      if (!meaningful && href) {
        try {
          meaningful = new URL(href, location.href).origin !== location.origin;
        } catch {
          /* unparsable href: treat as internal */
        }
      }
      if (!meaningful) add('arrows-on-links', `${name(a)} stays on this site but ends in an arrow`);
    }
    if (links.length >= 6 && decorated / links.length > 0.6)
      add('arrows-on-links', `${decorated} of ${links.length} links end in an icon`);
  }

  // 2. Separator dots joining label fragments ("A · B · C").
  for (const el of all) {
    if (el.closest('code, pre, svg') || !isVisible(el)) continue;
    if (/\S\s*[·•∙⋅]\s*\S/.test(ownText(el))) add('separator-dots', `${name(el)} joins fragments with a dot`);
  }

  // 3. Eyebrow overuse: small short labels sitting directly above headings.
  {
    const eyebrowed = headings.filter((h) => eyebrowOf(h));
    if (eyebrowed.length >= 2 && eyebrowed.length / headings.length > 0.25)
      for (const h of eyebrowed) add('eyebrow-overuse', `${name(eyebrowOf(h)!)} sits above ${name(h)}`);
  }

  // 4. Cream backgrounds: large light surfaces with a warm yellow-orange hue.
  for (const el of [document.documentElement, document.body, ...all]) {
    const big = el === document.documentElement || el === document.body;
    const r = el.getBoundingClientRect();
    if (!big && (!isVisible(el) || r.width < innerWidth * 0.4 || r.height < 160)) continue;
    const c = parseColor(getComputedStyle(el).backgroundColor);
    if (!c || c[3] < 0.5) continue;
    const { L, C, H } = oklch(c);
    if (L >= 0.86 && C >= 0.006 && H >= 40 && H <= 110)
      add('cream-background', `${big ? `<${el.tagName.toLowerCase()}>` : name(el)} is cream (OKLCH ${L.toFixed(2)} ${C.toFixed(3)} ${H.toFixed(0)})`);
  }

  // 5. One word set apart inside a headline (italic, other face, colour, weight, gradient).
  for (const h of headings) {
    const hs = getComputedStyle(h);
    const ht = text(h);
    if (ht.length < 8) continue;
    for (const c of h.querySelectorAll('*')) {
      if (c instanceof SVGElement || c.closest('.katex, math, mjx-container') || !isVisible(c)) continue;
      const ct = text(c);
      if (!ct || ct.length >= ht.length * 0.6) continue;
      const cs = getComputedStyle(c);
      const diff: string[] = [];
      if (cs.fontStyle !== hs.fontStyle) diff.push('italic');
      if (cs.fontFamily !== hs.fontFamily) diff.push('typeface');
      if (Math.abs(parseFloat(cs.fontWeight) - parseFloat(hs.fontWeight)) >= 200) diff.push('weight');
      const [cc, hc] = [parseColor(cs.color), parseColor(hs.color)];
      if (cc && hc && deltaE(cc, hc) > 0.08) diff.push('colour');
      if (cs.backgroundClip === 'text' || cs.getPropertyValue('-webkit-background-clip') === 'text') diff.push('gradient');
      if (diff.length) add('highlighted-word', `${name(h)} sets "${ct.slice(0, 30)}" apart by ${diff.join(' + ')}`);
    }
  }

  // 6. Sparkle icons: emoji/sparkle glyphs in copy, and small SVGs shaped like 4-8 point stars.
  {
    const sparkleGlyph = /[\p{Emoji_Presentation}✦-❋⭐★☆]/u;
    for (const el of all) if (isVisible(el) && sparkleGlyph.test(ownText(el))) add('sparkle-icons', `${name(el)} uses a pictograph`);
    for (const svg of document.querySelectorAll('svg')) {
      const r = svg.getBoundingClientRect();
      if (!isVisible(svg) || r.width > 40 || r.height > 40) continue;
      const pts: [number, number][] = [];
      for (const p of svg.querySelectorAll<SVGGeometryElement>('path, polygon')) {
        const len = p.getTotalLength();
        for (let i = 0; i < 180; i++) {
          const q = p.getPointAtLength((len * i) / 180);
          pts.push([q.x, q.y]);
        }
      }
      if (pts.length < 60) continue;
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const bins = new Array(36).fill(0);
      for (const [x, y] of pts) {
        const k = Math.floor((((Math.atan2(y - cy, x - cx) * 180) / Math.PI + 360) % 360) / 10);
        bins[k] = Math.max(bins[k], Math.hypot(x - cx, y - cy));
      }
      const filled = bins.filter((b) => b > 0);
      if (filled.length < 30) continue;
      const max = Math.max(...filled);
      const min = Math.min(...filled);
      const peaks = bins.filter((b, i) => b > 0.8 * max && b >= bins[(i + 35) % 36] && b > bins[(i + 1) % 36]).length;
      if (min > 0 && max / min >= 2.4 && peaks >= 4 && peaks <= 8 && (svg.getAttribute('fill') ?? 'currentColor') !== 'none')
        add('sparkle-icons', `${name(svg.parentElement ?? svg)} has a star-shaped icon`);
    }
  }

  // 7. Everything in a card: share of visible copy that sits inside card surfaces.
  {
    const main = document.querySelector('main') ?? document.body;
    let total = 0;
    let carded = 0;
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const p = walker.currentNode.parentElement;
      if (!p || p.closest('script, style') || !isVisible(p)) continue;
      const len = walker.currentNode.textContent!.replace(/\s+/g, '').length;
      total += len;
      for (let e: Element | null = p; e && e !== main; e = e.parentElement)
        if (isCard(e)) {
          carded += len;
          break;
        }
    }
    if (total > 400 && carded / total > 0.5) add('everything-in-cards', `${Math.round((100 * carded) / total)}% of the copy sits inside cards`);
  }

  // 8 + 16. "quiet", and "real" in its intensifier sense, found by word segmentation of the rendered copy.
  //         "real" is technical, not slop, when it is a compound ("real-time") or when it qualifies
  //         concrete data or workloads as opposed to synthetic ones ("real pages", "real traffic").
  {
    const copy = text(document.querySelector('main') ?? document.body);
    const segs = [...wordSeg.segment(copy)];
    const words = segs.map((s, i) => ({ ...s, i })).filter((s) => s.isWordLike);
    const around = (i: number) => segs.slice(Math.max(0, i - 6), i + 7).map((s) => s.segment).join('').trim();
    // "real" is slop when it inflates an evaluative noun ("real results", "real impact", "real teams").
    // When it contrasts actual with apparent or synthetic ("the real bottleneck", "real human labels"),
    // it carries meaning and is left alone.
    const evaluative =
      /^(results?|impact|value|difference|change|problems?|solutions?|people|teams?|customers?|users?|growth|outcomes?|work|progress|power|magic|talk|deal|story|stories|wins?|benefits?|experiences?|insights?|innovation|craft|care|quality|leverage)$/;
    words.forEach((w, k) => {
      const word = w.segment.toLowerCase();
      if (/^quiet(ly|er|est|ness)?$/.test(word)) add('word-quiet', `"…${around(w.i)}…"`);
      if (word === 'really') add('word-real', `"…${around(w.i)}…"`);
      if (word === 'real') {
        const compound = segs[w.i + 1]?.segment === '-';
        const head = words[k + 1]?.segment.toLowerCase() ?? '';
        if (!compound && evaluative.test(head)) add('word-real', `"…${around(w.i)}…"`);
      }
    });
  }

  // 9. Numbered sections: zero-padded ordinals, or a running sequence, on section headings.
  {
    const ordinal = (s: string) => s.match(/^\s*(0\d|\d{1,2})(?:\s*[/.):·-]\s+|\s+)\S/);
    const numbered: [Element, number, boolean][] = [];
    for (const h of headings) {
      if (h.closest('ol')) continue;
      for (const source of [h, eyebrowOf(h)]) {
        const m = source && ordinal(text(source));
        if (m) numbered.push([source!, Number(m[1]), m[1].startsWith('0')]);
      }
    }
    // A long document's own outline ("1. Problem", "2. Architecture" as headings inside an article) is
    // structure, not decoration. Zero-padded ordinals and numbers in labels above headings are decoration.
    const outline = (el: Element, padded: boolean) => !padded && headings.includes(el as HTMLElement) && !!el.closest('article');
    const decorative = numbered.filter(([el, , padded]) => !outline(el, padded));
    const sequence = decorative.filter(([, n], i) => i > 0 && n === decorative[i - 1][1] + 1).length >= 1;
    for (const [el, , padded] of decorative) if (padded || sequence) add('numbered-sections', `${name(el)} numbers a section`);
  }

  // 10. Pulsing dots: small round elements animating forever.
  for (const anim of document.getAnimations()) {
    const target = (anim.effect as KeyframeEffect | null)?.target;
    if (!(target instanceof Element) || anim.effect!.getComputedTiming().iterations !== Infinity) continue;
    const r = target.getBoundingClientRect();
    if (r.width <= 24 && r.height <= 24 && parseFloat(getComputedStyle(target).borderTopLeftRadius) >= r.width * 0.4)
      add('pulsing-dots', `${name(target)} pulses forever`);
  }

  // 11. Glows behind the hero: blurred shapes, radial washes or coloured halo shadows in the first screen.
  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.top > innerHeight || !isVisible(el)) continue;
    for (const pseudo of [null, '::before', '::after'] as const) {
      const s = getComputedStyle(el, pseudo);
      if (pseudo && s.content === 'none') continue;
      const where = `${name(el)}${pseudo ?? ''}`;
      const blur = s.filter.match(/blur\(([\d.]+)px\)/);
      if (blur && Number(blur[1]) >= 8) add('hero-glow', `${where} is a blurred shape`);
      if (/radial-gradient|conic-gradient/.test(s.backgroundImage)) add('hero-glow', `${where} paints a radial wash`);
      for (const shadow of s.boxShadow.split(/,(?![^(]*\))/)) {
        const color = parseColor(shadow.trim());
        const lengths = shadow.replace(/rgba?\([^)]*\)|color\([^)]*\)/, '').match(/-?[\d.]+px/g)?.map(parseFloat) ?? [];
        if (color && (lengths[2] ?? 0) >= 40 && oklch(color).C >= 0.05) add('hero-glow', `${where} casts a coloured halo`);
      }
    }
  }

  // 12. Serif display type, judged from the glyph itself: serifs make the top and foot of "I" wider than its stem.
  {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const seen = new Map<string, number>();
    const serifRatio = (s: CSSStyleDeclaration) => {
      const key = `${s.fontStyle} ${s.fontWeight} ${s.fontFamily}`;
      if (seen.has(key)) return seen.get(key)!;
      ctx.clearRect(0, 0, 320, 320);
      ctx.font = `${s.fontStyle} ${s.fontWeight} 220px ${s.fontFamily}`;
      ctx.fillText('I', 120, 260);
      const data = ctx.getImageData(0, 0, 320, 320).data;
      const ink = (y: number) => {
        let n = 0;
        for (let x = 0; x < 320; x++) if (data[(y * 320 + x) * 4 + 3] > 128) n++;
        return n;
      };
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < 320; y++)
        if (ink(y)) {
          if (top < 0) top = y;
          bottom = y;
        }
      const h = bottom - top;
      const ratio = top < 0 ? 0 : Math.max(ink(top + Math.round(h * 0.03)), ink(bottom - Math.round(h * 0.03))) / Math.max(1, ink(Math.round(top + h / 2)));
      seen.set(key, ratio);
      return ratio;
    };
    for (const el of all) {
      if (el.closest('.katex, math, mjx-container')) continue; // math typesetting, not display type
      const s = getComputedStyle(el);
      if (!isVisible(el) || !ownText(el) || (parseFloat(s.fontSize) < 28 && !headings.includes(el))) continue;
      if (serifRatio(s) >= 1.6) add('serif-display', `${name(el)} is set in a serif display face`);
    }
  }

  // 13. Coloured left borders: a saturated accent bar on one side only.
  for (const el of all) {
    if (!isVisible(el)) continue;
    const s = getComputedStyle(el);
    const left = parseFloat(s.borderLeftWidth);
    const others = Math.max(parseFloat(s.borderTopWidth), parseFloat(s.borderRightWidth), parseFloat(s.borderBottomWidth));
    const color = parseColor(s.borderLeftColor);
    const bar = left >= 2 && s.borderLeftStyle !== 'none' && others < 1 && !!color && color[3] > 0.3 && oklch(color).C >= 0.04;
    const inset = /inset/.test(s.boxShadow) && /\s([2-9]|\d{2,})px 0px 0px/.test(s.boxShadow);
    if (bar || inset) add('colored-left-border', `${name(el)} has a coloured left bar`);
  }

  // 14. Three icon cards in a row: 3+ sibling cards on one row, each led by an icon.
  for (const parent of new Set(all.map((el) => el.parentElement))) {
    if (!parent) continue;
    const cards = [...parent.children].filter((c) => isVisible(c) && isCard(c));
    if (cards.length < 3) continue;
    const rows = new Map<number, Element[]>();
    for (const c of cards) {
      const key = Math.round(c.getBoundingClientRect().top / 4);
      rows.set(key, [...(rows.get(key) ?? []), c]);
    }
    for (const row of rows.values()) {
      if (row.length < 3) continue;
      const led = row.filter((c) => {
        const cr = c.getBoundingClientRect();
        return [...c.querySelectorAll('svg, img')].some((i) => {
          const r = i.getBoundingClientRect();
          return isVisible(i) && r.width <= 64 && r.top < cr.top + cr.height * 0.45 && !i.closest('a');
        });
      });
      if (led.length >= 3) add('icon-card-row', `${row.length} icon-led cards in one row under ${name(parent)}`);
    }
  }

  // 15. Pills above the headline: small rounded badges directly over a heading.
  {
    const pills = all.filter((el) => {
      if (!isVisible(el) || !text(el) || text(el).split(/\s+/).length > 6) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (r.height < 16 || r.height > 44 || r.width > 360 || parseFloat(s.borderTopLeftRadius) < r.height / 2 - 1) return false;
      const bg = parseColor(s.backgroundColor);
      return (!!bg && bg[3] > 0.3 && deltaE(bg, backgroundOf(el.parentElement)) > 0.01) || parseFloat(s.borderTopWidth) >= 1;
    });
    for (const h of headings) {
      const hr = h.getBoundingClientRect();
      for (const p of pills) {
        const pr = p.getBoundingClientRect();
        if (pr.bottom <= hr.top + 1 && hr.top - pr.bottom <= 56 && overlapsX(pr, hr)) add('pill-above-headline', `${name(p)} badges ${name(h)}`);
      }
    }
  }

  // 18. Two-word sentences, found by sentence segmentation of prose blocks.
  {
    const prose = 'p, h1, h2, h3, h4, li, dd, blockquote, figcaption, .hero-headline';
    const abbreviation = /^(?:[A-Z]|Prof|Dr|Mr|Mrs|Ms|St|vs|etc|pp|No|Fig|Inc|Ltd|Jr|Sr|e\.g|i\.e)\.$/i;
    for (const el of all) {
      if (!el.matches(prose) || el.closest('nav, button, code, pre') || el.querySelector(prose) || !isVisible(el)) continue;
      // The segmenter splits after initials and abbreviations ("M. Kumar", "pp. 73"); glue those back
      // onto the following segment so a citation is judged as one sentence.
      const sentences: string[] = [];
      let carry = '';
      for (const { segment } of sentenceSeg.segment(text(el))) {
        const joined = (carry + segment).trim();
        const lastToken = joined.split(/\s+/).pop() ?? '';
        if (abbreviation.test(lastToken)) carry = joined + ' ';
        else {
          sentences.push(joined);
          carry = '';
        }
      }
      if (carry.trim()) sentences.push(carry.trim());
      // A bold run-in head ("<strong>Budget limit.</strong> The provider…") is a label, not a sentence.
      const lead = el.firstElementChild;
      const runIn =
        lead && lead.matches('strong, b') && el.textContent!.trimStart().startsWith(lead.textContent!.trim()) ? lead.textContent!.trim() : '';
      for (const t of sentences) {
        if (!/[.!]$/.test(t) || t === runIn || /^\(.*\)\.?$/.test(t)) continue; // run-in head, or a citation year
        const words = [...wordSeg.segment(t)].filter((w) => w.isWordLike);
        if (words.length > 0 && words.length <= 2 && !/^\d/.test(t)) add('two-word-sentences', `${name(el)}: "${t}"`);
      }
    }
  }

  // 20. Dithering: pixelated rendering, tiny repeating dot patterns, noise or posterising filters, canvases.
  for (const el of all) {
    if (!isVisible(el)) continue;
    const s = getComputedStyle(el);
    if (/pixelated|crisp-edges/.test(s.imageRendering)) add('dithering', `${name(el)} renders pixelated`);
    const size = s.backgroundSize.match(/^([\d.]+)px/);
    if (/url\(|gradient/.test(s.backgroundImage) && size && Number(size[1]) <= 6) add('dithering', `${name(el)} tiles a tiny dot pattern`);
    if (el instanceof HTMLCanvasElement && el.getBoundingClientRect().width >= 64) add('dithering', `${name(el)} is a canvas texture`);
  }
  for (const f of document.querySelectorAll('filter')) {
    if (f.querySelector('feTurbulence') || f.querySelector('feFuncR[type="discrete"], feFuncA[type="discrete"]'))
      add('dithering', `svg filter #${f.id || '?'} adds noise or posterisation`);
  }

  // Layout: a data table that only fits by scrolling sideways (on a phone it reads as clipped columns
  // and tall, mostly empty rows). Tables are expected to reflow to the width they are given.
  for (const table of document.querySelectorAll('table')) {
    if (!isVisible(table)) continue;
    let box: Element | null = table.parentElement;
    while (box && box !== document.body && !/(auto|scroll|hidden|clip)/.test(getComputedStyle(box).overflowX)) box = box.parentElement;
    const room = box && box !== document.body ? box.clientWidth : document.documentElement.clientWidth;
    if (table.getBoundingClientRect().width > room + 2) add('sideways-table', `${name(table)} is ${Math.round(table.getBoundingClientRect().width)}px wide in ${Math.round(room)}px`);
  }

  // Layout: text squeezed into a column so narrow that it breaks after almost every word
  // ("Member of / Technical / Staff", a table header one word per line).
  for (const el of all) {
    if (!el.matches('p, li, th, td, dt, dd, h1, h2, h3, h4, figcaption, span, a') || !isVisible(el) || el.closest('svg, code, pre, nav')) continue;
    const words = ownText(el).split(/\s+/).filter((w) => /\p{L}/u.test(w));
    if (words.length < 6) continue; // short headings may wrap at large sizes; long text should not
    const tops = new Set<number>();
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.textContent!.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) if (rect.width > 0) tops.add(Math.round(rect.top));
    }
    if (tops.size >= Math.max(4, words.length * 0.8)) add('one-word-lines', `${name(el)} breaks into ${tops.size} lines for ${words.length} words`);
  }

  // Layout: diagram labels shrunk below legibility because the figure was scaled to fit its frame.
  for (const svg of document.querySelectorAll('svg')) {
    if (!isVisible(svg) || svg.getBoundingClientRect().width < 120) continue;
    const labels = [...svg.querySelectorAll('text, foreignObject *')].filter((t) => ownText(t) || (t.tagName === 'text' && t.textContent!.trim()));
    if (labels.length < 3) continue;
    const heights = labels.map((t) => t.getBoundingClientRect().height).filter((h) => h > 0).sort((a, b) => a - b);
    const median = heights[Math.floor(heights.length / 2)] ?? 0;
    if (median > 0 && median < 10) add('illegible-diagram-text', `${name(svg.closest('figure') ?? svg)} labels render ${median.toFixed(1)}px tall`);
  }

  return out as Findings;
}

/**
 * Figures that make a claim: thousands separators, multipliers, percentages, magnitudes, durations.
 * Bare years and page numbers are not claims.
 */
export function claimFigures(copy: string): string[] {
  const found = new Set<string>();
  const pattern = /(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)(\s?(?:%|x|×|ms|s|[KMB]\+?|\+))?(?![\w])/g;
  for (const m of copy.matchAll(pattern)) {
    const [, number, unit = ''] = m;
    if (!unit && !number.includes(',')) continue;
    found.add((number + unit).replace(/\s/g, '').replace('×', 'x'));
  }
  return [...found];
}

export const normaliseFigures = (copy: string) => copy.replace(/\s/g, '').replace(/×/g, 'x');
