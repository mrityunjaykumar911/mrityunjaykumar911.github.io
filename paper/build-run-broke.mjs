// Builds "The Run Broke, Not the Model" from one LaTeX source into both outputs:
//   paper/run-broke-not-model.pdf            (pdflatex, served at /research/run-broke-not-model.pdf)
//   src/data/papers/run-broke-not-model.html (pandoc, rendered at /studies/run-broke-not-model.html)
//
// Run from the repository root after editing the .tex or the figure:
//   node paper/build-run-broke.mjs
// Needs pdflatex, pandoc and rsvg-convert on PATH. Both outputs are committed, so the site
// build itself needs none of these tools.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { renderMath } from './render-math.mjs';
import { fromHtml } from 'hast-util-from-html';
import { toHtml } from 'hast-util-to-html';
import { visit, SKIP } from 'unist-util-visit';

const paperDir = new URL('./', import.meta.url);
const name = 'run-broke-not-model';
const figure = 'figures/run-verdict-pipeline';
// The ICML 2026 style and bibliography files live in paper/icml2026/ (from the official author kit).
const icml = new URL('./icml2026/', paperDir).pathname;
const env = { ...process.env, TEXINPUTS: `${icml}:`, BSTINPUTS: `${icml}:` };
const run = (cmd, args) => execFileSync(cmd, args, { cwd: paperDir, env, stdio: ['ignore', 'pipe', 'inherit'] }).toString();

// 1. The figure: one SVG source; LaTeX needs PDF.
run('rsvg-convert', ['-f', 'pdf', '-o', `${figure}.pdf`, `${figure}.svg`]);

// 2. The PDF: LaTeX, BibTeX, then LaTeX twice so citations and numbers settle.
const latex = () => run('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', `${name}.tex`]);
latex();
run('bibtex', [name]);
latex();
latex();

// 3. The HTML body. The abstract lives in pandoc's metadata, so a tiny template puts it first.
const template = new URL(`./.${name}.pandoc.html`, paperDir);
writeFileSync(
  template,
  '$if(abstract)$<section class="paper-abstract" aria-labelledby="abstract">\n<h1 id="abstract">Abstract</h1>\n$abstract$\n</section>\n$endif$\n$body$\n'
);
// pandoc cannot read the ICML title block, and the page sets its own title, so drop it.
const source = new URL(`./.${name}.html-source.tex`, paperDir);
// The ICML preamble is dropped too: pandoc loops on icml2026.sty's macros, and needs none of them.
const latexSource = readFileSync(new URL(`${name}.tex`, paperDir), 'utf8').replace(/%% ICML-HEADER-BEGIN[^]*?%% ICML-HEADER-END\n/g, '');
// Two-column floats (figure*, table*) are a page-layout matter; pandoc only reads the plain forms.
const htmlSource = latexSource.slice(latexSource.indexOf('\\begin{document}')).replace(/\\(begin|end)\{(figure|table)\*\}/g, '\\$1{$2}')
  // L{width} is a ragged-right p{width} (array package); pandoc only knows p.
  .replace(/\\begin\{tabular\}\{[^\n]*\}/g, (spec) => spec.replaceAll('L{', 'p{'));
writeFileSync(source, `\\documentclass{article}\n${htmlSource}`);
const html = run('pandoc', [
  source.pathname, '-f', 'latex', '-t', 'html5', '--mathml', '--number-sections',
  '--citeproc', `--bibliography=${name}.bib`, '--metadata=title:The Run Broke, Not the Model', `--template=${template.pathname}`,
]);
rmSync(template);
rmSync(source);

// 4. What pandoc cannot do: number captions, inline the figure, label table cells for the phone layout,
//    and set \paragraph headings run-in, as the PDF does.
const tree = fromHtml(html, { fragment: true });
const svg = fromHtml(readFileSync(new URL(`${figure}.svg`, paperDir), 'utf8'), { fragment: true, space: 'svg' })
  .children.find((n) => n.type === 'element');
const text = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(text).join(''));
let tables = 0;
let figures = 0;

visit(tree, 'element', (node, index, parent) => {
  if (node.tagName === 'table') {
    tables += 1;
    node.children = node.children.filter((c) => !(c.type === 'element' && c.tagName === 'colgroup'));
    const caption = node.children.find((c) => c.type === 'element' && c.tagName === 'caption');
    if (caption) caption.children.unshift({ type: 'text', value: `Table ${tables}: ` });
    const head = [];
    visit(node, 'element', (cell) => { if (cell.tagName === 'th') head.push(text(cell).trim()); });
    let column = 0;
    visit(node, 'element', (cell) => {
      if (cell.tagName === 'tr') column = 0;
      if (cell.tagName === 'td') cell.properties.dataLabel = head[column++] ?? '';
    });
    return SKIP;
  }
  if (node.tagName === 'figure') {
    figures += 1;
    const caption = node.children.find((c) => c.type === 'element' && c.tagName === 'figcaption');
    if (caption) caption.children.unshift({ type: 'text', value: `Figure ${figures}: ` });
    node.children = node.children.map((c) =>
      c.type === 'element' && (c.tagName === 'img' || c.tagName === 'embed')
        ? { type: 'element', tagName: 'div', properties: { className: ['figure-scroll'] }, children: [svg] }
        : c
    );
    return SKIP;
  }
  // The page title is the <h1>, so \section becomes <h2> and \subsection <h3>. (pandoc's own
  // --shift-heading-level-by would renumber the sections from 0.1.)
  if (/^h[123]$/.test(node.tagName)) {
    node.tagName = `h${Number(node.tagName[1]) + 1}`;
    return;
  }
  // \paragraph{Name.} becomes a run-in bold lead on the next paragraph.
  if (node.tagName === 'h4' && parent) {
    const next = parent.children.slice(index + 1).find((c) => c.type === 'element');
    if (next?.tagName === 'p') {
      // --number-sections numbers \paragraph too ("2.0.0.1"); the PDF does not, so drop it.
      const lead = node.children.filter((c) => !(c.type === 'element' && c.properties.className?.includes('header-section-number')));
      if (lead[0]?.type === 'text') lead[0] = { ...lead[0], value: lead[0].value.trimStart() };
      next.children.unshift({ type: 'element', tagName: 'strong', properties: {}, children: lead }, { type: 'text', value: ' ' });
      parent.children.splice(index, 1);
      return index;
    }
  }
});

// citeproc puts the bibliography in div#refs without a heading; the PDF has one.
const refs = tree.children.findIndex((n) => n.type === 'element' && n.properties?.id === 'refs');
if (refs < 0) throw new Error('no bibliography in the pandoc output');
tree.children.splice(refs, 0, { type: 'element', tagName: 'h2', properties: { id: 'references' }, children: [{ type: 'text', value: 'References' }] }, { type: 'text', value: '\n' });

if (tables !== 7 || figures !== 1) throw new Error(`expected 7 tables and 1 figure, found ${tables} and ${figures}`);
const out = new URL(`../src/data/papers/${name}.html`, paperDir);
mkdirSync(new URL('./', out), { recursive: true });
// 5. Inline and display math as KaTeX HTML (with hidden MathML), so it never depends on MathML support.
const { html: page } = renderMath(toHtml(tree));
writeFileSync(out, `<!-- Generated by paper/build-run-broke.mjs from paper/${name}.tex. Do not edit. -->\n${page}\n`);
console.log(`wrote paper/${name}.pdf and src/data/papers/${name}.html (${tables} tables, ${figures} figure)`);
