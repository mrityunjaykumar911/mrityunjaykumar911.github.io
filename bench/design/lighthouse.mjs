#!/usr/bin/env node
// Cross-check: does Google Lighthouse agree with the benchmark's own pillars?
// Runs Lighthouse (mobile and desktop presets) on every version in targets.json, in parallel on
// every core, and compares rankings: speed vs Performance, access vs Accessibility,
// findability vs SEO. Run `npm run bench:design` first; it builds the versions and writes the
// pillar scores this script compares against.
//
//   node bench/design/lighthouse.mjs [--url "Name=https://example.com"]

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { cpus } from 'node:os';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const CORES = Math.max(1, cpus().length);
const args = process.argv.slice(2);
const urls = args.flatMap((a, i) => (a === '--url' ? [args[i + 1]] : []));
const log = (...m) => console.log(`[lighthouse ${new Date().toISOString().slice(11, 19)}]`, ...m);

const targets = JSON.parse(readFileSync(path.join(here, 'targets.json'), 'utf8')).targets.filter((t) => t.ref);
for (const spec of urls) { const at = spec.indexOf('='); targets.push({ name: spec.slice(0, at), url: spec.slice(at + 1), external: true }); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.xml': 'application/xml', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf', '.ico': 'image/x-icon' };
const GZIP = new Set(['.html', '.css', '.js', '.json', '.svg', '.txt', '.xml']);
const serve = (root) => new Promise((resolve) => {
  const server = createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!existsSync(file) && existsSync(`${file}.html`)) file = `${file}.html`;
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404).end(); return; }
    const ext = path.extname(file);
    const body = readFileSync(file);
    const gz = GZIP.has(ext) && /gzip/.test(req.headers['accept-encoding'] ?? '');
    res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', ...(gz ? { 'content-encoding': 'gzip' } : {}) }).end(gz ? gzipSync(body) : body);
  });
  server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
});

const servers = [];
for (const t of targets) {
  if (t.url) continue;
  const dist = path.join(repo, '.bench-worktrees', t.ref, 'dist');
  if (!existsSync(dist)) throw new Error(`${t.name} is not built; run npm run bench:design first`);
  const s = await serve(dist);
  servers.push(s.server);
  t.url = s.url;
}

const CHROME_PATH = chromium.executablePath();
const lighthouse = (url, preset) => new Promise((resolve, reject) => {
  const cli = ['--yes', 'lighthouse@12', url, '--quiet', '--output=json', '--output-path=stdout',
    '--only-categories=performance,accessibility,best-practices,seo',
    '--chrome-flags=--headless=new --no-sandbox', ...(preset === 'desktop' ? ['--preset=desktop'] : [])];
  const child = spawn('npx', cli, { env: { ...process.env, CHROME_PATH }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('close', (code) => {
    if (code !== 0) { reject(new Error(`lighthouse ${url} (${preset}) failed: ${err.slice(-800)}`)); return; }
    const lhr = JSON.parse(out);
    resolve(Object.fromEntries(Object.entries(lhr.categories).map(([k, c]) => [k, Math.round(c.score * 100)])));
  });
});

async function pool(items, limit, fn) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

// One job per target and preset, spread across every core.
const jobs = targets.flatMap((t) => ['mobile', 'desktop'].map((preset) => ({ t, preset })));
log(`${jobs.length} Lighthouse runs on ${CORES} cores`);
const t0 = Date.now();
const done = await pool(jobs, CORES, async ({ t, preset }) => {
  const scores = await lighthouse(t.url, preset);
  log(`${t.name} (${preset}): ${JSON.stringify(scores)}`);
  return { name: t.name, preset, scores };
});
for (const s of servers) s.close();

// Average the two presets per target.
const rows = targets.map((t) => {
  const mine = done.filter((d) => d.name === t.name);
  const avg = (k) => Math.round(mine.reduce((s, d) => s + d.scores[k], 0) / mine.length);
  return { name: t.name, external: Boolean(t.external), performance: avg('performance'), accessibility: avg('accessibility'), bestPractices: avg('best-practices'), seo: avg('seo'), byPreset: mine.map((d) => ({ preset: d.preset, ...d.scores })) };
});

// Agreement with the benchmark's pillars, by rank (Spearman), over the site's own versions.
const bench = JSON.parse(readFileSync(path.join(here, 'results', 'latest.json'), 'utf8')).results;
const ranks = (xs) => {
  const sorted = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < sorted.length;) {
    let j = i; while (j + 1 < sorted.length && sorted[j + 1][0] === sorted[i][0]) j += 1;
    for (let k = i; k <= j; k += 1) r[sorted[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
};
const spearman = (a, b) => {
  const ra = ranks(a), rb = ranks(b);
  const m = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = m(ra), mb = m(rb);
  const cov = ra.reduce((s, x, i) => s + (x - ma) * (rb[i] - mb), 0);
  const va = ra.reduce((s, x) => s + (x - ma) ** 2, 0), vb = rb.reduce((s, x) => s + (x - mb) ** 2, 0);
  return va === 0 || vb === 0 ? null : Math.round((cov / Math.sqrt(va * vb)) * 100) / 100;
};
const versions = rows.filter((r) => !r.external);
const pillar = (name, k) => bench.find((b) => b.name === name)?.pillars[k].score;
const pairs = [['speed', 'performance'], ['access', 'accessibility'], ['findability', 'seo']];
const agreement = pairs.map(([p, l]) => {
  const a = versions.map((r) => pillar(r.name, p)), b = versions.map((r) => r[l]);
  return { pillar: p, lighthouse: l, spearman: spearman(a, b), pillarRange: [Math.min(...a), Math.max(...a)], lighthouseRange: [Math.min(...b), Math.max(...b)] };
});

writeFileSync(path.join(here, 'results', 'lighthouse.json'), `${JSON.stringify({ generated: new Date().toISOString(), lighthouse: '12', cores: CORES, rows: versions, agreement }, null, 2)}\n`);

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pad('target', 24)}${pad('perf', 7)}${pad('a11y', 7)}${pad('best', 7)}${pad('seo', 7)}| ours: speed access findability total`);
for (const r of rows) {
  const b = bench.find((x) => x.name === r.name);
  console.log(`${pad(r.name, 24)}${pad(r.performance, 7)}${pad(r.accessibility, 7)}${pad(r.bestPractices, 7)}${pad(r.seo, 7)}| ${b ? `${pad(b.pillars.speed.score, 6)}${pad(b.pillars.access.score, 7)}${pad(b.pillars.findability.score, 12)}${b.total}` : '(not in latest.json)'}`);
}
console.log('\nRank agreement across the site\'s versions (Spearman; null = one side is constant):');
for (const a of agreement) console.log(`  ${pad(a.pillar, 12)} vs ${pad(a.lighthouse, 14)} ${a.spearman}   ours ${a.pillarRange.join('-')}, Lighthouse ${a.lighthouseRange.join('-')}`);
log(`finished in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
