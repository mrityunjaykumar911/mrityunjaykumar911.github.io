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
