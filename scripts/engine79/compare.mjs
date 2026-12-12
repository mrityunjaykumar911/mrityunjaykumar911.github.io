// Load every built page in a real Chromium 79 and in current Chromium, and fail if the
// floor engine loses layout, throws, or cannot render the study diagrams.
//
//   npm run test:engine79            # build first; checks dist/
//   node scripts/engine79/compare.mjs --mutants   # also prove the check can fail
//
// Why a real engine: the CSS-stripping emulation in tests/e2e/engine-floor.spec.ts only
// drops features the scanner already knows about. On Dec 12 the real engine found five
// things it did not (JS syntax, missing runtime APIs, logical shorthands, a Selectors-4
// :not(), a shim reflow bug). See formal/engines/floor.json.
//
// The old engine is chrome-aws-lambda@2.0.2 (HeadlessChrome/79.0.3945.0, unpacked into
// /tmp), driven by puppeteer-core@2.0.0. Current Chromium is Playwright's.
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium as modernChromium } from '@playwright/test';

process.env.AWS_LAMBDA_FUNCTION_NAME ||= 'engine79'; // chrome-aws-lambda unpacks only "on Lambda"
const require = createRequire(import.meta.url);
const lambda = require('chrome-aws-lambda');

const dist = path.resolve('dist');
const viewports = [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }];
const started = Date.now();
const log = (line) => console.log(`[engine79 ${((Date.now() - started) / 1000).toFixed(0).padStart(3)}s] ${line}`);

// ---------- a static server over dist/, with an optional HTML mutation ----------
let mutateHtml = (html) => html;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain', '.ico': 'image/x-icon' };
function resolve(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  for (const candidate of [clean, `${clean}.html`, path.join(clean, 'index.html')]) {
    const file = path.join(dist, candidate);
    if (file.startsWith(dist) && existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}
const server = createServer((req, res) => {
  const file = resolve(req.url);
  if (!file) { res.writeHead(404); res.end('not found'); return; }
  const type = types[path.extname(file)] || 'application/octet-stream';
  let body = readFileSync(file);
  if (type.startsWith('text/html')) body = mutateHtml(body.toString('utf8'));
  res.writeHead(200, { 'content-type': type });
  res.end(body);
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;

const pages = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) { if (name !== '_astro' && name !== 'media') walk(full); continue; }
    if (name.endsWith('.html')) pages.push('/' + path.relative(dist, full).split(path.sep).join('/').replace(/^index\.html$/, ''));
  }
})(dist);
pages.sort();

// ---------- what each browser reports for a page (plain ES5: it also runs in Chromium 79) ----------
const collect = `(function () {
  document.documentElement.removeAttribute('data-reveal');
  var boxes = {};
  var INLINE = /^(A|STRONG|CODE|EM|SPAN|SVG|H1|H2|H3|H4|P|LI|TH|TD|TR|THEAD|TBODY|TABLE|BR|TIME|SMALL|ABBR|SUP|SUB|KBD|B|I|FIGCAPTION|DT|DD|LABEL|SUMMARY|BUTTON|MATH)$/;
  function walk(el, key) {
    var r = el.getBoundingClientRect();
    if (getComputedStyle(el).display !== 'none' && r.width > 0) boxes[key] = [Math.round(r.left), Math.round(r.width), INLINE.test(el.tagName.toUpperCase()) ? 1 : 0];
    for (var i = 0; i < el.children.length; i++) {
      var c = el.children[i];
      if (/^(SCRIPT|STYLE|svg|SVG)$/.test(c.tagName) || c.closest('svg') || c.closest('.katex')) continue;
      var cls = typeof c.className === 'string' ? c.className.trim().split(/\\s+/).filter(function (x) { return x && x.indexOf('astro') < 0 && x.indexOf('is-reveal') < 0; }).join('.') : '';
      walk(c, key + '>' + c.tagName.toLowerCase() + (cls ? '.' + cls : '') + ':' + i);
    }
  }
  walk(document.body, 'body');
  var header = document.querySelector('.site-header');
  var bar = header ? getComputedStyle(header, '::before') : null;
  var links = [].slice.call(document.querySelectorAll('.site-header .site-nav a')).map(function (a) { return a.getBoundingClientRect(); }).filter(function (r) { return r.width > 0; });
  var gaps = [];
  for (var g = 1; g < links.length; g++) if (Math.abs(links[g].top - links[g - 1].top) < 4) gaps.push(Math.round(links[g].left - links[g - 1].right));
  return {
    boxes: boxes,
    barWidth: bar ? parseFloat(bar.width) : null,
    barHeight: bar ? parseFloat(bar.height) : null,
    headerHeight: header ? header.getBoundingClientRect().height : null,
    navGaps: gaps,
    mermaid: document.documentElement.getAttribute('data-mermaid'),
    hasReference: !!document.querySelector('#reference')
  };
})()`;

const openReference = `(function () { var d = document.querySelector('#reference'); if (d) d.open = true; return !!d; })()`;
const mermaidSettled = `(function () { var s = document.documentElement.getAttribute('data-mermaid'); return s === 'rendered' || s === 'error'; })()`;

async function visitModern(browser, url, viewport) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.route('**/*', (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
  const page = await context.newPage();
  await page.goto(origin + url, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  if (await page.evaluate(openReference)) await page.waitForFunction(mermaidSettled, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  const result = await page.evaluate(collect);
  await context.close();
  return result;
}

async function visitFloor(browser, url, viewport) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error.message).split('\n')[0]));
  await page.setRequestInterception(true);
  page.on('request', (request) => (request.url().startsWith(origin) || request.url().startsWith('data:') ? request.continue() : request.abort()));
  await page.setViewport(viewport);
  await page.goto(origin + url, { waitUntil: 'load', timeout: 90000 });
  await page.waitFor(1500);
  if (await page.evaluate(openReference)) await page.waitForFunction(mermaidSettled, { timeout: 60000 }).catch(() => {});
  await page.waitFor(500);
  const result = await page.evaluate(collect);
  result.errors = errors;
  if (url === '/') {
    const film = page.frames().find((frame) => frame.url().includes('/media/hero/film/'));
    result.film = film ? await film.evaluate('(function () { var a = window.filmState(); return new Promise(function (done) { setTimeout(function () { var b = window.filmState(); done({ playing: b.playing, advanced: b.t - a.t }); }, 800); }); })()').catch(() => null) : null;
  }
  await page.close();
  return result;
}

// ---------- the rules ----------
function judge(url, viewport, modern, floor) {
  const problems = [];
  for (const error of floor.errors) problems.push(`page error: ${error}`);
  if (floor.barWidth !== null && (floor.barWidth < viewport.width - 1 || floor.barHeight < floor.headerHeight - 1)) problems.push(`header bar ${floor.barWidth}x${floor.barHeight}, want ${viewport.width}x${floor.headerHeight}`);
  if (modern.navGaps.length >= 2 && floor.navGaps.some((gap) => gap < 20)) problems.push(`header links touch: gaps ${floor.navGaps.join(',')} (current Chromium ${modern.navGaps.join(',')})`);
  if (floor.hasReference && floor.mermaid !== 'rendered') problems.push(`study diagrams: data-mermaid=${floor.mermaid}`);
  if (url === '/' && (!floor.film || !floor.film.playing || floor.film.advanced <= 0)) problems.push(`hero film not playing: ${JSON.stringify(floor.film)}`);
  // Layout: every non-text box present in both, outermost differences only.
  const moved = [];
  for (const [key, [left, width, inline]] of Object.entries(modern.boxes)) {
    const other = floor.boxes[key];
    if (!other || inline) continue;
    const tolerance = Math.max(30, 0.06 * width); // text shaping and ch units differ between engines
    if (Math.abs(other[0] - left) > tolerance || Math.abs(other[1] - width) > tolerance) moved.push([key, [left, width], other.slice(0, 2)]);
  }
  const outermost = moved.filter(([key]) => !moved.some(([other]) => other !== key && key.startsWith(`${other}>`)));
  for (const [key, a, b] of outermost.slice(0, 5)) problems.push(`layout: ${key.slice(-90)} current [left ${a[0]}, width ${a[1]}] vs 79 [left ${b[0]}, width ${b[1]}]`);
  if (outermost.length > 5) problems.push(`layout: ${outermost.length - 5} more`);
  return problems;
}

async function run(label, urls, sizes) {
  const modern = await modernChromium.launch();
  const floor = await lambda.puppeteer.launch({ executablePath: await lambda.executablePath, args: lambda.args, headless: true });
  const version = await floor.version();
  if (!/Chrome\/79\./.test(version)) throw new Error(`expected Chromium 79, got ${version}`);
  log(`${label}: ${version} vs current Chromium ${modern.version()}, ${urls.length} page(s) x ${sizes.length} size(s)`);
  let failures = 0;
  for (const url of urls) {
    for (const viewport of sizes) {
      const saved = mutateHtml;
      mutateHtml = (html) => html; // the baseline is always the unmutated site
      const a = await visitModern(modern, url, viewport);
      mutateHtml = saved;
      const b = await visitFloor(floor, url, viewport);
      const problems = judge(url, viewport, a, b);
      failures += problems.length ? 1 : 0;
      log(`${problems.length ? 'FAIL' : 'ok  '} ${url || '/'} at ${viewport.width}x${viewport.height}${problems.length ? '' : ` (${Object.keys(b.boxes).length} boxes, nav ${b.navGaps.join(',') || '-'})`}`);
      for (const problem of problems) log(`       ${problem}`);
    }
  }
  await floor.close();
  await modern.close();
  return failures;
}

let exitCode = 0;
try {
  const failures = await run('site', pages, viewports);
  if (failures) { log(`RESULT: FAIL (${failures} page/size combination(s))`); exitCode = 1; }
  else log(`RESULT: PASS (${pages.length} pages x ${viewports.length} sizes)`);

  if (process.argv.includes('--mutants')) {
    // Each mutant must be caught, or a passing run proves nothing.
    const mutants = [
      ['without the flex-gap shim', /<script\b[^>]*data-flexgap-shim-src[^>]*>[\s\S]*?<\/script>/, ['/']],
      ['without the runtime polyfills', /<script\b[^>]*data-floor-polyfills[^>]*>[\s\S]*?<\/script>/, ['/studies/eval-pipeline']],
    ];
    for (const [name, pattern, urls] of mutants) {
      let removed = 0;
      mutateHtml = (html) => html.replace(pattern, () => { removed++; return ''; });
      const caught = await run(`mutant ${name}`, urls, [viewports[0]]);
      mutateHtml = (html) => html;
      if (!removed) { log(`mutant ${name}: VACUOUS (nothing was removed)`); exitCode = 1; }
      else if (!caught) { log(`mutant ${name}: NOT CAUGHT`); exitCode = 1; }
      else log(`mutant ${name}: caught`);
    }
  }
} finally {
  server.close();
}
process.exit(exitCode);
