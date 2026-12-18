#!/usr/bin/env node
// Design hill-climbing benchmark: scores website versions on seven pillars (bench/design/pillars.mjs)
// and reports whether each version climbed. Versions are git refs of this repository (built in
// their own worktrees) or live URLs. Builds and measurements run in parallel on every core.
//
//   node bench/design/run.mjs                         # every target in bench/design/targets.json
//   node bench/design/run.mjs --url "Some site=https://example.com"   # add a live site (not saved in the repo)
//   node bench/design/run.mjs --only "v6"             # one target by name substring
//
// Writes bench/design/results/latest.json and bench/design/results/report.html.

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync, symlinkSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import * as P from './pillars.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const CORES = Math.max(1, cpus().length);
const args = process.argv.slice(2);
const flag = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1]] : []));
const log = (...m) => console.log(`[bench ${new Date().toISOString().slice(11, 19)}]`, ...m);

/** Run tasks with at most `limit` in flight; results keep input order. */
async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const sh = (cmd, cmdArgs, cwd) => new Promise((resolve, reject) => {
  const child = spawn(cmd, cmdArgs, { cwd, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { err += d; });
  child.stdout.on('data', () => {});
  child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${cmdArgs.join(' ')} failed (${code}) in ${cwd}\n${err.slice(-2000)}`))));
});

/* ---- targets ------------------------------------------------------------------------- */
let targets = JSON.parse(readFileSync(path.join(here, 'targets.json'), 'utf8')).targets;
for (const spec of flag('--url')) {
  const at = spec.indexOf('=');
  targets.push({ name: spec.slice(0, at), url: spec.slice(at + 1), external: true });
}
const only = flag('--only')[0];
if (only) targets = targets.filter((t) => t.name.includes(only));

/* ---- build each git ref in its own worktree (cached by commit) ------------------------- */
const WT = path.join(repo, '.bench-worktrees');
mkdirSync(WT, { recursive: true });
const modules = realpathSync(path.join(repo, 'node_modules'));
await pool(targets.filter((t) => t.ref), CORES, async (t) => {
  const dir = path.join(WT, t.ref);
  const stamp = path.join(dir, '.bench-built');
  if (existsSync(stamp)) { log(`cached ${t.name}`); return; }
  if (!existsSync(dir)) await sh('git', ['worktree', 'add', '--detach', '-f', dir, t.ref], repo);
  if (!existsSync(path.join(dir, 'node_modules'))) symlinkSync(modules, path.join(dir, 'node_modules'));
  log(`building ${t.name} (${t.ref})`);
  await sh('npx', ['astro', 'build'], dir);
  writeFileSync(stamp, new Date().toISOString());
  log(`built ${t.name}`);
});

/* ---- serve each build gzipped, as GitHub Pages does ----------------------------------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.xml': 'application/xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.ico': 'image/x-icon' };
const GZIP = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.xml']);
function serve(root) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
      if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
      if (!existsSync(file)) { res.writeHead(404, { 'content-type': 'text/html' }).end('not found'); return; }
      const ext = path.extname(file);
      const headers = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-store' };
      if (GZIP.has(ext) && /gzip/.test(req.headers['accept-encoding'] ?? '')) {
        res.writeHead(200, { ...headers, 'content-encoding': 'gzip' }).end(gzipSync(readFileSync(file)));
      } else {
        res.writeHead(200, headers);
        createReadStream(file).pipe(res);
      }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}
const servers = [];
for (const t of targets) {
  if (t.url) continue;
  const s = await serve(t.dir ? path.join(repo, t.dir) : path.join(WT, t.ref, 'dist'));
  servers.push(s.server);
  t.url = s.url;
}

/* ---- measure -------------------------------------------------------------------------- */
const AXE = readFileSync(path.join(modules, 'axe-core/axe.min.js'), 'utf8');
const browser = await chromium.launch();
const settle = (page, ms = 1500) => page.waitForTimeout(ms);
const scrollThrough = (page) => page.evaluate(async () => {
  document.documentElement.style.scrollBehavior = 'auto';
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  for (let y = 0; y <= document.documentElement.scrollHeight; y += innerHeight * 0.6) { scrollTo(0, y); await frame(); await new Promise((r) => setTimeout(r, 60)); }
  scrollTo(0, 0);
});
const textLength = (page) => page.evaluate(() => (document.querySelector('main') ?? document.body).innerText.replace(/\s+/g, ' ').trim().length);

async function measure(t) {
  const started = Date.now();
  log(`measuring ${t.name}`);
  const result = { name: t.name, ref: t.ref ?? null, url: t.external ? t.url : null, date: t.date ?? null, control: Boolean(t.control), viewports: {} };

  // Reach, calm, readability, targets, focus and axe: reduced motion, so nothing is mid-animation.
  const reach = [], calm = [], readability = [], access = [];
  let findability = null;
  for (const vp of P.VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(t.url, { waitUntil: 'load' });
    await settle(page);
    const first = await page.evaluate(P.firstScreenFacts);
    reach.push(P.scoreReach(first));
    calm.push(P.scoreCalm(first));
    readability.push(P.scoreReadability(await page.evaluate(P.readabilityFacts)));
    const targetsFacts = await page.evaluate(P.targetFacts);
    let focusChecked = 0, focusVisible = 0;
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press('Tab');
      const shown = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' || /underline/.test(s.textDecorationLine);
      });
      if (shown === null) continue;
      focusChecked += 1; focusVisible += shown ? 1 : 0;
    }
    await page.addScriptTag({ content: AXE });
    const violations = await page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
    });
    access.push(P.scoreAccess({ violations, ...targetsFacts, focusChecked, focusVisible }));
    if (vp.name === 'desktop') {
      const facts = await page.evaluate(() => ({
        title: document.title,
        description: document.querySelector('meta[name="description"]')?.content ?? '',
        canonical: Boolean(document.querySelector('link[rel="canonical"]')),
        ogTitle: Boolean(document.querySelector('meta[property="og:title"]')),
        ogImage: Boolean(document.querySelector('meta[property="og:image"]')),
        jsonLd: Boolean(document.querySelector('script[type="application/ld+json"]')),
        lang: Boolean(document.documentElement.lang),
        h1Count: document.querySelectorAll('h1').length,
        links: [...new Set([...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => h.startsWith(location.origin)).map((h) => h.split('#')[0]))].slice(0, 30),
      }));
      let linksOk = 0;
      for (const href of facts.links) {
        const res = await ctx.request.get(href, { failOnStatusCode: false, maxRedirects: 5 }).catch(() => null);
        if (res && res.status() < 400) linksOk += 1;
      }
      findability = P.scoreFindability({ ...facts, linksChecked: facts.links.length, linksOk });
      result.viewports.desktop = { first, violations };
    } else {
      result.viewports.phone = { first, violations };
    }
    await ctx.close();
  }

  // Speed: a cold desktop load with normal motion.
  const speedCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await speedCtx.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; })
      .observe({ type: 'layout-shift', buffered: true });
  });
  const speedPage = await speedCtx.newPage();
  const sizes = [];
  speedPage.on('requestfinished', (req) => sizes.push(req.sizes().then((s) => ({ type: req.resourceType(), bytes: s.responseBodySize + s.responseHeadersSize })).catch(() => ({ type: req.resourceType(), bytes: 0 }))));
  await speedPage.goto(t.url, { waitUntil: 'load' });
  await settle(speedPage, 2500);
  const done = await Promise.all(sizes);
  const speed = P.scoreSpeed({
    bytes: done.reduce((s, r) => s + r.bytes, 0),
    jsBytes: done.filter((r) => r.type === 'script').reduce((s, r) => s + r.bytes, 0),
    fontBytes: done.filter((r) => r.type === 'font').reduce((s, r) => s + r.bytes, 0),
    requests: done.length,
    cls: await speedPage.evaluate(() => window.__cls),
  });
  result.speedRaw = { bytes: done.reduce((s, r) => s + r.bytes, 0), requests: done.length };

  // Robustness: normal motion after a read-through, without JavaScript, reduced motion, and widths.
  await scrollThrough(speedPage);
  await settle(speedPage);
  const strandedHidden = await speedPage.evaluate(() => [...(document.querySelector('main') ?? document.body).querySelectorAll('*')].filter((el) =>
    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) &&
    // Rendered, but transparent through itself or an ancestor (opacity is not inherited, so a
    // faded-out section's text reports opacity 1 on its own).
    el.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length > 0 &&
    !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length);
  const jsText = await textLength(speedPage);
  await speedCtx.close();
  const noJs = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
  const noJsPage = await noJs.newPage();
  await noJsPage.goto(t.url, { waitUntil: 'load' });
  const noJsText = await textLength(noJsPage);
  await noJs.close();
  const rm = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const rmPage = await rm.newPage();
  await rmPage.goto(t.url, { waitUntil: 'load' });
  await settle(rmPage, 800);
  const reducedText = await textLength(rmPage);
  const widths = [];
  for (const width of [320, 390, 768, 1440, 3840]) {
    await rmPage.setViewportSize({ width, height: 900 });
    await rmPage.goto(t.url, { waitUntil: 'load' });
    widths.push({ width, overflow: await rmPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) });
  }
  await rm.close();
  const robustness = P.scoreRobustness({ widths, noJsText, jsText, reducedText, strandedHidden });

  const avg = (list) => ({ score: Math.round((list.reduce((s, x) => s + x.score, 0) / list.length) * 10) / 10, parts: list.map((x) => x.parts) });
  result.pillars = {
    reach: avg(reach),
    readability: avg(readability),
    calm: avg(calm),
    speed,
    access: avg(access),
    robustness,
    findability,
  };
  result.total = Math.round((P.PILLARS.reduce((s, k) => s + result.pillars[k].score, 0) / P.PILLARS.length) * 10) / 10;
  log(`done ${t.name}: ${result.total} in ${((Date.now() - started) / 1000).toFixed(0)}s`);
  return result;
}

const t0 = Date.now();
log(`${targets.length} targets on ${CORES} cores`);
const results = await pool(targets, CORES, measure);
await browser.close();
for (const s of servers) s.close();

/* ---- verdicts and report -------------------------------------------------------------- */
// A version climbs when its total rises and no pillar falls by more than 3 points.
const versions = results.filter((r, i) => !targets[i].external && !targets[i].control);
for (let i = 1; i < versions.length; i += 1) {
  const prev = versions[i - 1], cur = versions[i];
  const drops = P.PILLARS.filter((k) => cur.pillars[k].score < prev.pillars[k].score - 3);
  cur.verdict = { delta: Math.round((cur.total - prev.total) * 10) / 10, drops, climbed: cur.total > prev.total && drops.length === 0 };
}

const outDir = flag('--out')[0] ?? path.join(here, 'results');
mkdirSync(outDir, { recursive: true });
// Live sites are measured for comparison but never written into the repository's results.
const saved = results.filter((r, i) => !targets[i].external);
writeFileSync(path.join(outDir, 'latest.json'), `${JSON.stringify({ generated: new Date().toISOString(), cores: CORES, pillars: P.PILLARS, results: saved }, null, 2)}\n`);
writeFileSync(path.join(outDir, 'report.html'), report(flag('--out')[0] ? results : saved));

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pad('target', 24)}${P.PILLARS.map((k) => pad(k.slice(0, 11), 12)).join('')}${pad('total', 8)}verdict`);
for (const r of results) {
  const v = r.verdict ? `${r.verdict.climbed ? 'climbed' : 'did not climb'} (${r.verdict.delta >= 0 ? '+' : ''}${r.verdict.delta}${r.verdict.drops.length ? `; fell: ${r.verdict.drops.join(', ')}` : ''})` : '';
  console.log(`${pad(r.name, 24)}${P.PILLARS.map((k) => pad(r.pillars[k].score, 12)).join('')}${pad(r.total, 8)}${v}`);
}
log(`finished in ${((Date.now() - t0) / 1000).toFixed(0)}s`);

// Non-vacuity: the negative control must fail. A ruler that passes it measures nothing.
const control = results.find((r) => r.control);
if (control && control.total >= 50) {
  console.error(`[bench] the negative control scored ${control.total} (must be under 50): the ruler is broken`);
  process.exitCode = 1;
}

function report(rows) {
  // Lines run across the site's versions only; the control and any live site are comparisons, not
  // steps in the climb, so they appear as dashed totals and in the table.
  const steps = rows.filter((r) => !r.control && !r.url);
  const others = rows.filter((r) => r.control || r.url);
  const W = 760, H = 260, L = 40, B = 56, T = 16;
  const xs = (i) => L + 20 + (steps.length === 1 ? 0 : (i * (W - L - 60)) / (steps.length - 1));
  const ys = (v) => T + (1 - v / 100) * (H - T - B);
  const series = [...P.PILLARS, 'total'];
  const colors = ['#2f5672', '#6b8f71', '#b07d48', '#7a5c99', '#a44a3f', '#3f7f8f', '#8a8f3f', '#1d2326'];
  const value = (r, k) => (k === 'total' ? r.total : r.pillars[k].score);
  const label = (name, i) => {
    const [a, ...b] = escape(name).split(' ');
    const rest = b.join(' ');
    const [d, ...e] = rest.split(' ');
    return `<text x="${xs(i)}" y="${H - B + 18}" text-anchor="middle" font-size="10" fill="#3d4448"><tspan x="${xs(i)}">${a} ${d}</tspan><tspan x="${xs(i)}" dy="13">${e.join(' ')}</tspan></text>`;
  };
  const chart = `<svg viewBox="0 0 ${W} ${H + 40}" role="img" aria-label="Pillar scores by version">
    ${[0, 25, 50, 75, 100].map((v) => `<line x1="${L}" x2="${W - 20}" y1="${ys(v)}" y2="${ys(v)}" stroke="#e3e5e2"/><text x="${L - 8}" y="${ys(v) + 4}" text-anchor="end" font-size="11" fill="#646b6f">${v}</text>`).join('')}
    ${others.map((r) => `<line x1="${L}" x2="${W - 20}" y1="${ys(r.total)}" y2="${ys(r.total)}" stroke="#646b6f" stroke-dasharray="4 4"/><text x="${W - 22}" y="${ys(r.total) - 4}" text-anchor="end" font-size="10" fill="#646b6f">${escape(r.name)}: ${r.total}</text>`).join('')}
    ${series.map((k, si) => `<polyline fill="none" stroke="${colors[si]}" stroke-width="${k === 'total' ? 3 : 1.5}" points="${steps.map((r, i) => `${xs(i)},${ys(value(r, k))}`).join(' ')}"/>`).join('')}
    ${steps.map((r, i) => label(r.name, i)).join('')}
    ${series.map((k, si) => `<g transform="translate(${L + si * 88},${H + 22})"><rect width="10" height="10" fill="${colors[si]}"/><text x="14" y="9" font-size="11" fill="#3d4448">${k}</text></g>`).join('')}
  </svg>`;
  const table = `<table><thead><tr><th>Version</th>${P.PILLARS.map((k) => `<th>${k}</th>`).join('')}<th>Total</th><th>Verdict</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><th>${escape(r.name)}</th>${P.PILLARS.map((k) => `<td>${r.pillars[k].score}</td>`).join('')}<td><strong>${r.total}</strong></td><td>${r.verdict ? `${r.verdict.climbed ? 'climbed' : 'did not climb'} (${r.verdict.delta >= 0 ? '+' : ''}${r.verdict.delta})${r.verdict.drops.length ? `, fell: ${r.verdict.drops.join(', ')}` : ''}` : ''}</td></tr>`).join('')}
  </tbody></table>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Design benchmark</title>
  <style>body{font:15px/1.5 system-ui,sans-serif;color:#1d2326;background:#fbfbfa;max-width:900px;margin:40px auto;padding:0 20px}
  table{border-collapse:collapse;width:100%;font-size:13px;margin-top:24px}th,td{padding:6px 8px;border-bottom:1px solid #e3e5e2;text-align:right}
  th:first-child,td:last-child{text-align:left}h1{font-size:22px;font-weight:500}p{color:#3d4448}</style>
  <h1>Design benchmark: seven pillars</h1>
  <p>Each pillar is scored 0 to 100 in Chromium at 390x844 and 1440x900 (see bench/design/README.md). A version climbs when its total rises and no pillar falls by more than 3 points.</p>
  ${chart}${table}</html>`;
}
function escape(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
