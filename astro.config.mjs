import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import yaml from '@rollup/plugin-yaml';
import { loadEnv } from 'vite';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { readFileSync } from 'node:fs';

// The engine floor is data, shared with the TLA+ model and the dist checker.
const engineFloor = JSON.parse(readFileSync(new URL('./formal/engines/floor.json', import.meta.url), 'utf8'));
const floorCssTarget = `chrome${Math.min(...engineFloor.engines.map((engine) => engine.chromium))}`;

/**
 * In design-study markdown under src/data/studies/, replace each ```mermaid
 * block with a link to the figure the page renders natively from the same
 * source. Keeps the full doc readable without rendering any diagram twice.
 */
function remarkStudyFigureRefs() {
  return (tree, file) => {
    const filePath = String(file?.path ?? file?.history?.[0] ?? '').replaceAll('\\', '/');
    if (!filePath.includes('/src/data/studies/')) return;
    let figure = 0;
    tree.children = tree.children.map((node) => {
      if (node.type !== 'code' || node.lang !== 'mermaid') return node;
      figure += 1;
      return {
        type: 'paragraph',
        data: { hProperties: { className: ['doc-figure-ref'] } },
        children: [
          { type: 'text', value: 'Diagram: rendered above as ' },
          { type: 'link', url: `#figure-${figure}`, children: [{ type: 'text', value: `Figure ${figure}` }] },
          { type: 'text', value: '.' },
        ],
      };
    });
  };
}

/**
 * Build browser JavaScript for the same engine floor as the CSS. Astro hard-codes the client
 * environment's target to 'esnext', so a top-level build.target is ignored; this hook sets it
 * per environment. Without it, optional chaining and ?? (Chromium 80) reach the floor engine
 * and each script that uses them is a syntax error there (seen in a real Chromium 79).
 */
function floorJsTarget(target) {
  return {
    name: 'engine-floor-js-target',
    configEnvironment(name) {
      if (name === 'client') return { build: { target } };
    },
  };
}

const isDevelopmentServer = process.argv.includes('dev');
const mode = isDevelopmentServer ? 'development' : 'production';
const env = loadEnv(mode, process.cwd(), '');
const siteUrl = env.SITE_URL || 'https://mrityunjaykumar911.github.io';
const deploymentUrl = new URL(siteUrl);
const base = deploymentUrl.pathname.replace(/\/$/, '') || '/';

// This repo is a GitHub *user* site (mrityunjaykumar911.github.io), so it is
// served from the domain root and needs no `base`. A project site would.
//
// Preview query flags require per-request rendering under `astro dev`.
// Production remains a static build and needs no SSR adapter.
export default defineConfig({
  site: deploymentUrl.origin,
  base,
  output: isDevelopmentServer ? 'server' : 'static',
  trailingSlash: 'ignore',
  integrations: [
    sitemap({
      // Error and plain-text utility routes are not search destinations.
      filter: (page) =>
        !page.includes('/404') &&
        !page.endsWith('.txt'),
      serialize: (item) => ({
        ...item,
        url: ['/latest', '/method', '/studies/eval-pipeline', '/studies/run-broke-not-model', '/notes/ten-prs'].some((route) => item.url.endsWith(route))
          ? `${item.url}.html`
          : item.url,
      }),
    }),
  ],
  // Astro 7 changed the default to 'jsx' whitespace rules, which delete the
  // line-break whitespace between inline elements (for example, the spaces
  // around the '·' in role headers). `true` is the lossless compression Astro 5
  // used: it keeps whitespace that affects rendering.
  compressHTML: true,
  markdown: {
    // Astro 7 defaults to the Sätteri Markdown processor, which does not run
    // remark or rehype plugins. Select the unified processor explicitly: the
    // figure-reference plugin needs it, and so does math. Math ($...$ inline,
    // $$...$$ display) is rendered by KaTeX at build time, so no math
    // JavaScript ships and no request leaves the site.
    processor: unified({
      remarkPlugins: [remarkMath, remarkStudyFigureRefs],
      rehypePlugins: [[rehypeKatex, { throwOnError: true, output: 'htmlAndMathml' }]],
    }),
  },
  build: {
    // The page CSS is small (~11 KiB), so inline it rather than make the first
    // paint wait on two extra stylesheet round trips (PageSpeed flagged both
    // as render-blocking on mobile).
    inlineStylesheets: 'always',
    // Emit /404.html rather than /404/index.html — GitHub Pages only serves
    // a custom 404 from the former.
    format: 'file',
  },
  vite: {
    // Lets `import resume from './resume.yaml'` work as a plain module import,
    // so the data file stays human-editable YAML rather than JSON or TS.
    plugins: [yaml(), floorJsTarget(floorCssTarget)],
    build: {
      // Pin the CSS target to the oldest browser engine the site serves (the 55-inch LG
      // OLED, observed to behave like Chromium <= 83; floor 79, see formal/engines). Left at
      // Vite's default, the minifier rewrites `max-width` media queries into range syntax
      // (`width<=900px`, Chromium 104+) and drops vh fallbacks it thinks are dead, so the
      // layout falls apart on TV browsers.
      // scripts/check-engine-floor.mjs fails the build check if this drifts from floor.json.
      cssTarget: floorCssTarget,
    },
    server: {
      allowedHosts: env.DEV_ALLOWED_HOST ? [env.DEV_ALLOWED_HOST] : [],
    },
  },
});
