// Keeps FEATURES.md honest: every repository path it names in backticks must exist.
// Run: npm run check:map (also in CI and the pre-push hook). Exits 1 with the missing paths.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const map = readFileSync(join(root, 'FEATURES.md'), 'utf8');

// A path is a backticked token that starts in a top-level folder or is a root file.
const TOP = /^(src|tests|scripts|formal|paper|public|docs|\.github|\.githooks)\//;
const ROOT_FILES = /^[A-Za-z0-9._-]+\.(md|mjs|ts|json)$/;

const paths = new Set();
for (const [, token] of map.matchAll(/`([^`\s]+)`/g)) {
  const path = token.replace(/[#?].*$/, '').replace(/[),.:;]+$/, '');
  if (TOP.test(path) || ROOT_FILES.test(path)) paths.add(path);
}

const missing = [...paths].filter((path) => !existsSync(join(root, path)));
if (paths.size < 40) {
  console.error(`check:map found only ${paths.size} paths in FEATURES.md; the parser is probably broken.`);
  process.exit(1);
}
if (missing.length) {
  console.error(`FEATURES.md names ${missing.length} path(s) that do not exist:`);
  for (const path of missing) console.error(`  ${path}`);
  process.exit(1);
}
console.log(`check:map: all ${paths.size} paths in FEATURES.md exist.`);
