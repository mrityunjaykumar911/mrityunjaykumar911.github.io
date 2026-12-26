// Run every model: the safe ones must pass, and every planted mutant must fail at its own invariant.
//
//   npm run test:tla   checks the models with Manyan, and the refinement checks beside them. No Java.
//   npm run test:tlc   checks the same models with TLC, which must give the same answers. CI runs both.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { generate } from './gen-engine-floor-tla.mjs';
import { manyan, root, tlc, toolsDir } from './tla-tools.mjs';
import { enumerateAdmissible } from './visual-model.mjs';

const second = process.argv.includes('--tlc');
const [checker, tag] = second ? [tlc, 'tlc'] : [manyan, 'tla'];

// `expected` is the invariant the model must break, or null when it must pass.
async function check(label, model, expected = null) {
  const { status, output } = await checker(model);
  const right = expected === null
    ? status === 0 && output.includes('No error has been found')
    : status !== 0 && output.includes(`Invariant ${expected} is violated`);
  if (!right) {
    process.stderr.write(output.slice(-4000));
    throw new Error(expected === null ? `${label} did not pass.` : `${label} did not expose ${expected}.`);
  }
  // Read the final summary line, not a Progress(...) line, and drop thousands separators:
  // "1,810,991 states generated, 25,280 distinct states found, 0 states left on queue".
  const summary = output.match(/[\d,]+ states generated, ([\d,]+) distinct states found, [\d,]+ states left on queue/);
  const states = summary ? Number(summary[1].replace(/,/g, '')) : NaN;
  console.log(`[${tag}] ${label} ${expected === null ? `passed (${states} distinct states)` : `rejected by ${expected}`}`);
  return states;
}

const inFormal = (module, config, expected) => {
  const [folder, name] = [path.dirname(module), path.basename(module)];
  return check(`${module}/${path.basename(config)}`, {
    cwd: path.join(root, 'formal', folder), module: `${name}.tla`, config: path.basename(config),
  }, expected);
};

// Node scripts beside the models. They check the site, not a model, so one run is enough.
function refinement(script, args, message) {
  if (second) return;
  const result = spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' });
  process.stdout.write(result.stdout);
  if (result.status !== 0) {
    process.stderr.write(result.stderr);
    throw new Error(message);
  }
}

await inFormal('ResumePublication', 'safe.cfg');
await inFormal('ResumePublication', 'mutant-private.cfg', 'NoPrivateInProduction');
await inFormal('ResumePublication', 'mutant-index.cfg', 'PreviewIsNoIndex');
await inFormal('ResumePublication', 'mutant-deploy.cfg', 'DeployRequiresValidatedBuild');

// Executable refinement of NoPrivateInProduction: a production build with a
// canary local overlay must not leak it; the build without the DEV guard must.
refinement('check-local-overlay.mjs', [], 'Local-overlay refinement check failed.');

// Disclosure policy (formal/policy): regenerate the instances from policy.json and
// require each expected outcome. 'fixed' is the repository and must hold; 'current'
// (the pre-Dec-4 baseline) and each mutant must fail at their own invariant, or the
// passing 'fixed' means nothing. Deadlock checking stays on.
{
  const policyDir = path.join(toolsDir, 'policy');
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
    const module = `Policy${variant[0].toUpperCase()}${variant.slice(1)}.tla`;
    await check(`policy/${variant}`, { cwd: policyDir, module, config: `policy${variant}-safe.cfg`, workers: 'auto' }, invariant);
  }
}

// Engine floor (formal/engines): instantiate EngineFloor.tla from floor.json and
// the usage classes scanned out of src/, then require each outcome. 'fixed' is the
// repository and must pass and must reach a loaded page; each mutant (applied to
// the instance, not the spec) must fail at NoLayoutLoss. The dist/ bytes are
// checked by tests/e2e/engine-floor.spec.ts with the same scanner.
{
  const engines = path.join(toolsDir, 'engines');
  rmSync(engines, { recursive: true, force: true });
  for (const run of generate(engines)) {
    await check(`engines/${run.variant}`, { cwd: engines, module: run.module, config: run.cfg }, run.expect);
    if (run.expect === null) console.log(`[${tag}] engines/${run.variant} covers ${run.uses} usage classes (pinned=${run.pinned})`);
  }
  refinement('check-engine-floor.mjs', ['--self-test'], 'Engine-floor checker self-test failed.');
}

// Page-load reveal machine (formal/page). Design checks only; conformance of
// every built page is checked by tests/e2e/page-load-model.spec.ts.
await inFormal('page/PageLoad', 'page/normal.cfg');
await inFormal('page/PageLoad', 'page/arrival.cfg');
await inFormal('page/PageLoad', 'page/reach.cfg', 'NeverSettles');

const visualStates = await inFormal('VisualVariant', 'visual-safe.cfg');
await inFormal('VisualVariant', 'visual-mutant.cfg', 'Admissible');

const admissibleCount = enumerateAdmissible().length;
if (visualStates !== admissibleCount) {
  throw new Error(
    `Refinement mismatch: the model reaches ${visualStates} admissible states, ` +
      `optimizer enumerates ${admissibleCount}.`
  );
}
console.log(`[${tag}] optimizer feasible region agrees with the model (${admissibleCount} states)`);
console.log(`[${tag}] safe models and mutation checks passed`);
