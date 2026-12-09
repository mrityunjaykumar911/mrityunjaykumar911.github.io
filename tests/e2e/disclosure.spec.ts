import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * The concrete half of formal/policy: check_artifacts.py reads every published
 * byte in dist/ (PDFs through pypdf) against policy.json. 'fixed' is the
 * repository and must pass. The other cases prove each failure mode can fire,
 * so a pass is not a check that never looks.
 */

const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const CHECKER = path.resolve('formal/policy/check_artifacts.py');
const POLICY = path.resolve('formal/policy/policy.json');

function check(variant: string, repo = process.cwd()) {
  const r = spawnSync(PYTHON, [CHECKER, '--repo', repo, '--policy', POLICY, '--variant', variant], { encoding: 'utf8' });
  if (r.error) throw r.error;
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

/** A throwaway repo layout holding a copy of dist/ and the PII source of truth. */
function scratchRepo(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'disclosure-'));
  cpSync('dist', path.join(dir, 'dist'), { recursive: true });
  mkdirSync(path.join(dir, 'src', 'data'), { recursive: true });
  cpSync('src/data/resume.yaml', path.join(dir, 'src', 'data', 'resume.yaml'));
  return dir;
}

test.describe.configure({ mode: 'serial' });

test('the published site satisfies the disclosure policy', async () => {
  const { code, out } = check('fixed');
  expect(out, out).toContain('RESULT: PASS');
  expect(code).toBe(0);
});

test('the pre-decision baseline still fails on exactly its four findings', async () => {
  const { code, out } = check('current');
  expect(code).toBe(1);
  const leaks = out.split('\n').filter((l) => l.trim().startsWith('LEAK')).map((l) => l.trim().replace(/\s+/g, ' '));
  expect(leaks.sort()).toEqual([
    'LEAK dist/cv/MrityunjayKumar-CV.pdf <- profile_email as literal',
    'LEAK dist/cv/MrityunjayKumar-CV.pdf <- profile_phone as literal',
    'LEAK dist/index.html <- profile_email as reversed',
    'LEAK dist/latest.html <- profile_email as reversed',
  ]);
});

test('a phone number on a page that does not declare it is caught (C4)', async () => {
  const repo = scratchRepo();
  try {
    appendFileSync(path.join(repo, 'dist', 'index.html'), '<p>Call +1-555-010-0199</p>');
    const { code, out } = check('fixed', repo);
    expect(code).toBe(1);
    expect(out).toMatch(/UNDECLARED\s+dist\/index\.html\s+carries profile_phone/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a declared sink that was not built fails instead of being skipped', async () => {
  const repo = scratchRepo();
  try {
    rmSync(path.join(repo, 'dist', 'notes', 'ten-prs.html'));
    const { code, out } = check('fixed', repo);
    expect(code).toBe(1);
    expect(out).toMatch(/MISSING\s+dist\/notes\/ten-prs\.html/);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a PDF the checker cannot read fails instead of passing uncertified', async () => {
  const repo = scratchRepo();
  try {
    writeFileSync(path.join(repo, 'dist', 'cv', 'MrityunjayKumar-CV.pdf'), 'not a pdf');
    const { code, out } = check('fixed', repo);
    expect(code).toBe(1);
    expect(out).toContain('cannot be certified, so this FAILS');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// The rendered site, judged by TLC (Disclosure.tla, P5 PIIOnAllowedSurface).
// check-disclosure-observed.mjs renders every HTML sink after its scripts run,
// records where each PII value lands, and model-checks that as PolicyObserved.
// These tests only run it; the verdict is TLC's.

function observed(dist = 'dist') {
  const r = spawnSync(process.execPath, ['scripts/check-disclosure-observed.mjs', '--dist', dist], { encoding: 'utf8' });
  if (r.error) throw r.error;
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

/** Plant markup in a scratch copy of dist/index.html, before </body>. */
function plant(repo: string, markup: string) {
  const file = path.join(repo, 'dist', 'index.html');
  writeFileSync(file, readFileSync(file, 'utf8').replace('</body>', `${markup}</body>`));
}

test('TLC accepts the site as rendered: PII lands only where the policy allows', async () => {
  const { code, out } = observed();
  expect(out, out).toContain('[tla] policy/observed passed');
  expect(code).toBe(0);
});

test('F3: an address printed by JavaScript after load is rejected by PIIOnAllowedSurface', async () => {
  const repo = scratchRepo();
  try {
    // The reverted Contact row, reduced to its mechanism: the bytes hold only the
    // reversed address (allowed); a script prints it as text once the page runs.
    plant(repo, `<p id="f3"></p><script>document.getElementById('f3').textContent =
      [...document.querySelector('[data-email-reversed]').dataset.emailReversed].reverse().join('');</script>`);
    const { code, out } = observed(path.join(repo, 'dist'));
    expect(out).toMatch(/OBSERVED index_html\s+<- profile_email\s+on link, source_encoded, text/);
    expect(out).toContain('REJECTED by PIIOnAllowedSurface');
    expect(code).toBe(1);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('the plain address in the served bytes is rejected (anti-scraping is policy, not a test)', async () => {
  const repo = scratchRepo();
  try {
    // Decode it from the page's own reversed copy, so no test file holds the value.
    const html = readFileSync(path.join(repo, 'dist', 'index.html'), 'utf8');
    const reversed = html.match(/data-email-reversed="([^"]+)"/)![1];
    plant(repo, `<!-- ${[...reversed].reverse().join('')} -->`);
    const { code, out } = observed(path.join(repo, 'dist'));
    expect(out).toMatch(/OBSERVED index_html\s+<- profile_email\s+on link, source_literal/);
    expect(out).toContain('REJECTED by PIIOnAllowedSurface');
    expect(code).toBe(1);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a phone number printed on the homepage is rejected', async () => {
  const repo = scratchRepo();
  try {
    plant(repo, '<p>Call +1-555-010-0199</p>');
    const { code, out } = observed(path.join(repo, 'dist'));
    expect(out).toMatch(/OBSERVED index_html\s+<- profile_phone\s+on source_literal, text/);
    expect(code).toBe(1);
    // The homepage is already allowed PII (the email), so only the surface rule sees it.
    expect(out).toContain('REJECTED by PIIOnAllowedSurface');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
