import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
