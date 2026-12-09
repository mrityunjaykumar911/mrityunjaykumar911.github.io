import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { enumerateAdmissible } from './visual-model.mjs';
import { ensureTlaTools, jarPath, resolveJava, root, toolsDir } from './tla-tools.mjs';

function runModel(java, module, config, expectedInvariant = null) {
  const modelName = `${module}-${path.basename(config, '.cfg')}`;
  const stateDir = path.join(toolsDir, 'tlc-states', modelName);
  const result = spawnSync(java, [
    '-XX:+UseParallelGC',
    '-cp',
    jarPath,
    'tlc2.TLC',
    '-workers',
    '1',
    '-nowarning',
    '-metadir',
    stateDir,
    '-config',
    path.join('formal', config),
    path.join('formal', `${module}.tla`),
  ], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });

  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  // Read the final summary line, not a Progress(...) line, and drop thousands
  // separators: "1,810,991 states generated, 25,280 distinct states found, 0 states left".
  // The old pattern matched the first Progress line and read "25,280" as 280.
  const summary = output.match(/([\d,]+) states generated, ([\d,]+) distinct states found, [\d,]+ states left on queue/);
  const distinctStates = summary ? Number(summary[2].replace(/,/g, '')) : NaN;

  if (expectedInvariant === null) {
    if (result.status !== 0 || !output.includes('No error has been found')) {
      process.stderr.write(output);
      throw new Error(`Safe TLA+ model ${module}/${config} did not pass.`);
    }
    console.log(`[tla] ${module}/${config} passed (${distinctStates} distinct states)`);
    return distinctStates;
  }

  const expectedMessage = `Invariant ${expectedInvariant} is violated`;
  if (result.status === 0 || !output.includes(expectedMessage)) {
    process.stderr.write(output);
    throw new Error(`${module}/${config} did not expose ${expectedInvariant}.`);
  }
  console.log(`[tla] ${module}/${config} rejected by ${expectedInvariant}`);
  return distinctStates;
}

await ensureTlaTools();
const java = await resolveJava();

runModel(java, 'ResumePublication', 'safe.cfg');
runModel(java, 'ResumePublication', 'mutant-private.cfg', 'NoPrivateInProduction');
runModel(java, 'ResumePublication', 'mutant-index.cfg', 'PreviewIsNoIndex');
runModel(java, 'ResumePublication', 'mutant-deploy.cfg', 'DeployRequiresValidatedBuild');

// Executable refinement of NoPrivateInProduction: a production build with a
// canary local overlay must not leak it; the build without the DEV guard must.
{
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'check-local-overlay.mjs')], { cwd: root, encoding: 'utf8' });
  process.stdout.write(r.stdout);
  if (r.status !== 0) {
    process.stderr.write(r.stderr);
    throw new Error('Local-overlay refinement check failed.');
  }
}

// Disclosure policy (formal/policy): regenerate the five instances from
// policy.json and require each expected outcome. 'fixed' is the repository and
// must hold; 'current' (the pre-Dec-4 baseline) and each mutant must fail at
// their own invariant, or the passing 'fixed' means nothing. Deadlock checking
// stays on (the old PowerShell runner passed -deadlock; the model never needed it).
{
  const policyDir = path.join(toolsDir, 'policy');
  const { rmSync, mkdirSync, copyFileSync } = await import('node:fs');
  rmSync(policyDir, { recursive: true, force: true });
  mkdirSync(policyDir, { recursive: true });
  const gen = spawnSync('python3', [path.join(root, 'formal', 'policy', 'gen_policy_tla.py'), '--policy', path.join(root, 'formal', 'policy', 'policy.json'), '--out', policyDir], { encoding: 'utf8' });
  if (gen.status !== 0) throw new Error(`gen_policy_tla.py failed:\n${gen.stdout}${gen.stderr}`);
  copyFileSync(path.join(root, 'formal', 'policy', 'Disclosure.tla'), path.join(policyDir, 'Disclosure.tla'));
  const expected = {
    current: 'Safety',
    fixed: null,
    mutunaudited: 'PublishedSinksAreAudited',
    mutpiiblind: 'SinkWithinClearance',
    mutlocalleak: 'ProdCarriesNoLocal',
    // Finding F3: the email printed as text on the homepage. P1-P3 hold for it;
    // only the surface invariant can tell it from the Email button.
    mutvisibleemail: 'PIIOnAllowedSurface',
  };
  for (const [variant, invariant] of Object.entries(expected)) {
    const module = `Policy${variant[0].toUpperCase()}${variant.slice(1)}`;
    mkdirSync(path.join(policyDir, 'tmp-' + variant), { recursive: true });
    const r = spawnSync(java, ['-XX:+UseParallelGC', `-Djava.io.tmpdir=${path.join(policyDir, 'tmp-' + variant)}`, '-cp', jarPath, 'tlc2.TLC', '-workers', 'auto', '-nowarning',
      '-metadir', path.join(policyDir, 'states', variant), '-config', `policy${variant}-safe.cfg`, module], { cwd: policyDir, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    const out = `${r.stdout}${r.stderr}`;
    if (invariant === null) {
      if (!out.includes('No error has been found')) { process.stderr.write(out.slice(-4000)); throw new Error(`Disclosure ${variant} did not pass.`); }
      console.log(`[tla] policy/${variant} passed`);
    } else {
      if (!out.includes(`Invariant ${invariant} is violated`)) { process.stderr.write(out.slice(-4000)); throw new Error(`Disclosure ${variant} did not expose ${invariant}.`); }
      console.log(`[tla] policy/${variant} rejected by ${invariant}`);
    }
  }
}

// Page-load reveal machine (formal/page). Design checks only; conformance of
// every built page is checked by tests/e2e/page-load-model.spec.ts.
runModel(java, 'page/PageLoad', 'page/normal.cfg');
runModel(java, 'page/PageLoad', 'page/arrival.cfg');
runModel(java, 'page/PageLoad', 'page/reach.cfg', 'NeverSettles');

const visualStates = runModel(java, 'VisualVariant', 'visual-safe.cfg');
runModel(java, 'VisualVariant', 'visual-mutant.cfg', 'Admissible');

const admissibleCount = enumerateAdmissible().length;
if (visualStates !== admissibleCount) {
  throw new Error(
    `Refinement mismatch: TLC reached ${visualStates} admissible states, ` +
      `optimizer enumerates ${admissibleCount}.`
  );
}
console.log(`[tla] optimizer feasible region agrees with TLC (${admissibleCount} states)`);
console.log('[tla] safe models and mutation checks passed');
