// The disclosure policy's verdict on the real site, decided by TLC.
//
// 1. Serve a built dist/ and render every HTML sink in policy.json in Chromium,
//    after its scripts run, recording the visible text and the link targets.
// 2. formal/policy/observe_surfaces.py turns that, plus the served bytes and the
//    PDFs, into the Carried table: where each PII value actually lands.
// 3. gen_policy_tla.py emits PolicyObserved (the fixed policy with that Carried),
//    and TLC checks Safety on it, PIIOnAllowedSurface included.
//
// So a value that only appears once JavaScript runs (finding F3, the homepage
// address row) is in scope, and the pass/fail comes from the model, not from an
// assertion written for one case.
//
//   node scripts/check-disclosure-observed.mjs [--dist dist]
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { ensureTlaTools, jarPath, resolveJava, root, toolsDir } from './tla-tools.mjs';

const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const policyDir = path.join(root, 'formal', 'policy');
const policyPath = path.join(policyDir, 'policy.json');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.pdf': 'application/pdf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.xml': 'application/xml', '.txt': 'text/plain' };

function serve(dist) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(dist, p);
    if (!file.startsWith(dist) || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function render(dist, sinks) {
  const server = await serve(dist);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const rendered = {};
  try {
    for (const [key, sink] of Object.entries(sinks)) {
      if (!sink.path.endsWith('.html')) continue;
      const rel = sink.path.replace(/^dist\//, '');
      if (!existsSync(path.join(dist, rel))) continue;
      const page = await browser.newPage();
      await page.goto(`${base}/${rel}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600); // late scripts: the email link, reveals
      rendered[key] = await page.evaluate(() => ({
        text: document.body.innerText,
        links: [...document.querySelectorAll('a[href], area[href], form[action]')]
          .map((el) => el.getAttribute('href') ?? el.getAttribute('action'))
          .map((h) => { try { return decodeURIComponent(h); } catch { return h; } }),
      }));
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  return rendered;
}

/** Observe dist/ and let TLC judge it. Returns { ok, violated, log }. */
export async function checkObserved({ dist = path.join(root, 'dist') } = {}) {
  dist = path.resolve(dist);
  if (!existsSync(dist)) throw new Error(`No build at ${dist}; run the build first.`);
  const policy = JSON.parse(readFileSync(policyPath, 'utf8'));
  const sinks = Object.fromEntries(Object.entries(policy.sinks).filter(([k]) => !k.startsWith('_')));

  const work = path.join(toolsDir, 'policy-observed', String(process.pid));
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  writeFileSync(path.join(work, 'rendered.json'), JSON.stringify(await render(dist, sinks)));

  const obs = spawnSync(PYTHON, [path.join(policyDir, 'observe_surfaces.py'), '--repo', root, '--policy', policyPath,
    '--dist', dist, '--rendered', path.join(work, 'rendered.json'), '--out', path.join(work, 'observed.json')], { encoding: 'utf8' });
  if (obs.status !== 0) throw new Error(`observe_surfaces.py failed:\n${obs.stdout}${obs.stderr}`);

  const gen = spawnSync(PYTHON, [path.join(policyDir, 'gen_policy_tla.py'), '--policy', policyPath, '--out', work,
    '--observed', path.join(work, 'observed.json')], { encoding: 'utf8' });
  if (gen.status !== 0) throw new Error(`gen_policy_tla.py failed:\n${gen.stdout}${gen.stderr}`);
  copyFileSync(path.join(policyDir, 'Disclosure.tla'), path.join(work, 'Disclosure.tla'));

  await ensureTlaTools();
  const java = await resolveJava();
  const tlc = spawnSync(java, ['-XX:+UseParallelGC', `-Djava.io.tmpdir=${work}`, '-cp', jarPath, 'tlc2.TLC',
    '-workers', 'auto', '-nowarning', '-metadir', path.join(work, 'states'), '-config', 'policyobserved-safe.cfg',
    'PolicyObserved'], { cwd: work, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  const out = `${tlc.stdout}${tlc.stderr}`;
  const violated = out.match(/Invariant (\w+) is violated/)?.[1] ?? null;
  const ok = out.includes('No error has been found');
  const log = `${obs.stdout}${ok ? '[tla] policy/observed passed' : `[tla] policy/observed REJECTED by ${violated ?? 'an error'}\n${out.slice(-3000)}`}\n`;
  rmSync(work, { recursive: true, force: true });
  return { ok, violated, log };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--dist');
  const result = await checkObserved(i > 0 ? { dist: process.argv[i + 1] } : {});
  process.stdout.write(result.log);
  process.exit(result.ok ? 0 : 1);
}
