// Executable refinement for ResumePublication.tla's NoPrivateInProduction.
//
// The model states the overlay guard; it cannot prove src/data/resume.ts has it.
// This check does, on the real build:
//   1. Copy the repo to a temp dir (never touching a developer's real
//      resume.local.yaml), write a local overlay carrying a random canary,
//      run a production build, and require that NO file in dist/ contains it.
//   2. Mutant: delete `import.meta.env.DEV && ` from the guard in the copy,
//      rebuild, and require that the canary DOES reach dist/latest.html.
//      If the mutant does not leak, step 1 proves nothing.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const GUARD = 'const overlay = import.meta.env.DEV && localOverlay ? localOverlay : publicOverlay;';
const UNGUARDED = 'const overlay = localOverlay ? localOverlay : publicOverlay;';
const SKIP = new Set(['node_modules', 'dist', '.git', '.tools', '.astro', 'test-results', 'playwright-report']);

const canary = `CANARY${randomBytes(6).toString('hex').toUpperCase()}`;

async function copyRepo() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'overlay-check-'));
  await cp(root, dir, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(root, src);
      if (!rel) return true;
      if (SKIP.has(rel.split(path.sep)[0])) return false;
      // A developer's real overlay is private: never copy it.
      return !/^src[\\/]data[\\/]resume\.local\.ya?ml$/.test(rel);
    },
  });
  await symlink(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  const example = await readFile(path.join(root, 'src/data/resume.local.example.yaml'), 'utf8');
  const overlay = example
    .replace(/^(\s*summary: ).*$/m, `$1${canary} summary.`)
    .replace(/^(\s*tagline: ).*$/m, `$1${canary} tagline.`)
    .replace(/^(\s*role: ).*$/m, `$1${canary} role`);
  if (!overlay.includes(canary)) throw new Error('could not place the canary in the overlay');
  await writeFile(path.join(dir, 'src/data/resume.local.yaml'), overlay);
  return dir;
}

function build(dir) {
  const r = spawnSync(process.execPath, [path.join(dir, 'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, PREVIEW_FLAGS: '' },
  });
  if (r.status !== 0) throw new Error(`astro build failed in ${dir}:\n${(r.stdout + r.stderr).slice(-3000)}`);
}

async function filesContaining(dir, needle) {
  const hits = [];
  const walk = async (d) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if ((await readFile(p)).includes(needle)) hits.push(path.relative(dir, p));
    }
  };
  await walk(path.join(dir, 'dist'));
  return hits;
}

const dir = await copyRepo();
try {
  build(dir);
  const leaked = await filesContaining(dir, canary);
  if (leaked.length) throw new Error(`local overlay leaked into the production build: ${leaked.join(', ')}`);
  console.log('[overlay] production build with a local overlay: canary absent from dist/');

  const resumeTs = path.join(dir, 'src/data/resume.ts');
  const source = await readFile(resumeTs, 'utf8');
  if (!source.includes(GUARD)) throw new Error('guard line not found in src/data/resume.ts; update this check and ResumePublication.tla together');
  await writeFile(resumeTs, source.replace(GUARD, UNGUARDED));
  await rm(path.join(dir, 'dist'), { recursive: true, force: true });
  build(dir);
  const mutantLeaks = await filesContaining(dir, canary);
  if (!mutantLeaks.some((f) => f.replace(/\\/g, '/') === 'dist/latest.html')) {
    throw new Error(`mutant without the DEV guard did not leak the canary (found in: ${mutantLeaks.join(', ') || 'nothing'}); the check is vacuous`);
  }
  console.log(`[overlay] mutant without \`import.meta.env.DEV &&\` leaks the canary into ${mutantLeaks.join(', ')}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
