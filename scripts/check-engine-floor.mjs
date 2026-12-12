// Byte-level half of formal/engines: evaluate EngineFloor.tla's NoLayoutLoss on
// the CSS that dist/ actually ships, for every engine in floor.json, and check
// that the build pins its CSS target to the floor (the model's Pinned).
//
//   node scripts/check-engine-floor.mjs [--dist dist]   -> RESULT: PASS | FAIL
//   node scripts/check-engine-floor.mjs --self-test     -> each known failure must fire
import path from 'node:path';
import { configPinsFloor, cssOfFile, filesUnder, loadFloor, lost, pageShips, scanCss } from './engine-floor.mjs';
import { readFileSync } from 'node:fs';

const root = process.cwd();
const floor = loadFloor(root);

export function checkDist(dist) {
  const problems = [];
  if (!configPinsFloor(root)) problems.push('astro.config.mjs does not pin vite.build.cssTarget to floor.json');
  const files = filesUnder(dist, ['.html', '.css']);
  // A stylesheet file is shimmed only if every page that could load it ships the shim.
  const allPagesShip = files.filter((f) => f.endsWith('.html')).every((f) => pageShips(readFileSync(f, 'utf8'), floor));
  for (const file of files) {
    const shimmed = file.endsWith('.html') ? pageShips(readFileSync(file, 'utf8'), floor) : allPagesShip;
    const uses = scanCss(cssOfFile(file), floor, { shimmed });
    for (const engine of floor.engines) {
      for (const use of lost(uses, floor, engine.chromium)) {
        problems.push(`${path.relative(root, file)}: ${engine.id} (Chromium ${engine.chromium}) drops ${use.feature} (since ${floor.features[use.feature].since}) with no fallback: ${use.where}`);
      }
    }
  }
  return problems;
}

// Each case must be judged as stated, or a passing dist/ proves nothing.
const selfTests = [
  ['range media query (the Dec 9 TV bug)', '@media (width<=900px){.a{display:block}}', 1],
  ['min-width media query', '@media (min-width:1800px){.a{display:block}}', 0],
  ['svh with no fallback', '.hero{min-height:88svh}', 1],
  ['svh after a vh fallback', '.hero{min-height:88vh;min-height:88svh}', 0],
  ['svh fallback elided by the minifier', '.hero{min-height:clamp(520px,88svh - 108px,820px)}', 1],
  ['svh in a custom property, unguarded', '.hero{--w:calc(100svh - 1px)}', 1],
  ['svh in a custom property under @supports', '@supports (height:1svh){.hero{--w:calc(100svh - 1px)}}', 0],
  ['translate property used for layout', '.m{left:50%;translate:-50% 0}', 1],
  ['translate property in a keyframe', '@keyframes k{from{translate:0 -100%}}', 0],
  ['translate property in the reveal state', ':root[data-reveal] .x{translate:0 32px}', 0],
  ['aspect-ratio with no fallback', '.s{aspect-ratio:16/9}', 1],
  ['aspect-ratio under @supports', '@supports (aspect-ratio:16/9){.s{aspect-ratio:16/9}}', 0],
  [':has() for layout', '.g:has(.x){display:grid}', 1],
  [':has() for hover feedback', '.g:has(a:hover){transform:translateY(-4px)}', 0],
  [':not() selector list', '.s>:not(.a,.b){max-width:1120px}', 1],
  ['chained :not()', '.s>:not(.a):not(.b){max-width:1120px}', 0],
  [':not() with a compound selector (dropped on Chromium 79)', '.s>:not(aside.band){max-width:1120px}', 1],
  [':not() with one class', '.s>:not(.band){max-width:1120px}', 0],
  ['logical shorthand padding-inline', '.s{padding-inline:var(--gutter)}', 1],
  ['logical longhand padding-inline-start', '.s{padding-inline-start:8px}', 0],
  ['overflow clip with no fallback', 'body{overflow-x:clip}', 1],
  ['text-wrap is cosmetic', 'h1{text-wrap:balance}', 0],
  ['color-mix with no fallback', '.x{background:color-mix(in srgb,red 14%,transparent)}', 1],
  ['@container', '@container (min-width:400px){.a{display:grid}}', 1],
  ['flex gap on a page without the shim (the Dec 11 TV bug)', '.nav{display:flex;gap:28px}', 1],
  ['grid gap is not flex gap', '.g{display:grid;gap:28px}', 0],
  ['zero gap is no gap', '.n{display:flex;gap:0}', 0],
  ['inset with no fallback', '.b:before{position:absolute;inset:0}', 1],
];

// Cases judged on a page that ships the runtime shim.
const shimTests = [
  ['flex gap on a page with the shim', '.nav{display:flex;gap:28px}', 0],
  ['the shim does not cover inset', '.b:before{position:absolute;inset:0}', 1],
];

export function selfTest() {
  const failures = [];
  for (const [name, css, expected] of selfTests) {
    const got = lost(scanCss(css, floor), floor).length;
    if (got !== expected) failures.push(`${name}: expected ${expected} lost, got ${got}`);
  }
  for (const [name, css, expected] of shimTests) {
    const got = lost(scanCss(css, floor, { shimmed: true }), floor).length;
    if (got !== expected) failures.push(`${name}: expected ${expected} lost, got ${got}`);
  }
  return failures;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) {
    const failures = selfTest();
    for (const f of failures) console.log(`  FAIL ${f}`);
    console.log(`[engines] self-test: ${selfTests.length - failures.length}/${selfTests.length} cases judged as expected`);
    console.log(`RESULT: ${failures.length ? 'FAIL' : 'PASS'}`);
    process.exit(failures.length ? 1 : 0);
  }
  const distIndex = process.argv.indexOf('--dist');
  const dist = path.resolve(distIndex > 0 ? process.argv[distIndex + 1] : 'dist');
  const problems = checkDist(dist);
  for (const p of problems) console.log(`  ${p}`);
  const floorText = floor.engines.map((e) => `${e.id} (Chromium ${e.chromium})`).join(', ');
  console.log(`[engines] floor: ${floorText}; ${problems.length} problem(s)`);
  console.log(`RESULT: ${problems.length ? 'FAIL' : 'PASS'}`);
  process.exit(problems.length ? 1 : 0);
}
