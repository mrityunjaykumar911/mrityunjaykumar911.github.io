// Replaces pandoc's MathML with KaTeX output: visible HTML glyphs (Computer Modern, as in the
// ICML PDF) plus a hidden MathML copy for screen readers. Bare MathML renders blank in readers
// and text tools that do not draw MathML; KaTeX's HTML does not depend on that.
//
// Used by build-run-broke.mjs, and runnable on a committed page:
//   node paper/render-math.mjs src/data/papers/run-broke-not-model.html
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import katex from 'katex';

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" };
const unescape = (s) =>
  s.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : entities[name]);

const MATH = /<math display="(inline|block)"[^>]*>[^]*?<annotation encoding="application\/x-tex">([^]*?)<\/annotation>[^]*?<\/math>/g;

export function renderMath(html) {
  let count = 0;
  const out = html.replace(MATH, (_, display, tex) => {
    count += 1;
    return katex.renderToString(unescape(tex), {
      displayMode: display === 'block',
      output: 'htmlAndMathml',
      throwOnError: true,
    });
  });
  if (/<math[\s>]/.test(out.replace(/<span class="katex-mathml">[^]*?<\/span>/g, ''))) {
    throw new Error('render-math: a <math> element without a TeX annotation is left unrendered');
  }
  return { html: out, count };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) throw new Error('usage: node paper/render-math.mjs <file.html>');
  const { html, count } = renderMath(readFileSync(file, 'utf8'));
  writeFileSync(file, html);
  console.log(`render-math: ${count} expressions rendered in ${file}`);
}
