// Shared TLA+ tooling: two checkers with one interface, a pinned, checksum-verified
// tla2tools.jar and a Java resolver. Used by scripts/check-tla.mjs and the page-load trace test.
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { run } from '@soasme/manyan';
import { tmpdir } from 'node:os';
import path from 'node:path';
export const root = process.cwd();
export const toolsDir = path.join(root, '.tools');
export const jarPath = process.env.TLA_TOOLS_JAR || path.join(toolsDir, 'tla2tools.jar');
const tlaToolsUrl = 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar';
const tlaToolsSha256 = '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88';

async function exists(filePath) {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function findPortableJava(directory) {
  if (!(await exists(directory))) return null;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const result = await findPortableJava(entryPath);
      if (result) return result;
    } else if (entry.name === (process.platform === 'win32' ? 'java.exe' : 'java')) {
      if (path.basename(path.dirname(entryPath)) === 'bin') return entryPath;
    }
  }
  return null;
}

export async function resolveJava() {
  if (process.env.JAVA_HOME) {
    const candidate = path.join(
      process.env.JAVA_HOME,
      'bin',
      process.platform === 'win32' ? 'java.exe' : 'java'
    );
    if (await exists(candidate)) return candidate;
  }

  const portable = await findPortableJava(path.join(toolsDir, 'java'));
  if (portable) return portable;

  const probe = spawnSync('java', ['-version'], { encoding: 'utf8' });
  if (!probe.error) return 'java';

  throw new Error('Java 17+ is required. Set JAVA_HOME or install a JRE.');
}

export async function ensureTlaTools() {
  if (!(await exists(jarPath))) {
    await mkdir(path.dirname(jarPath), { recursive: true });
    const response = await fetch(tlaToolsUrl);
    if (!response.ok) {
      throw new Error(`Could not download TLC: ${response.status} ${response.statusText}`);
    }
    await writeFile(jarPath, Buffer.from(await response.arrayBuffer()));
  }

  const digest = createHash('sha256').update(await readFile(jarPath)).digest('hex');
  if (digest !== tlaToolsSha256) {
    throw new Error(`TLC checksum mismatch: expected ${tlaToolsSha256}, received ${digest}`);
  }
}

// Each checker takes a folder, a module and a config in it, and gives back the exit status and the
// report. Manyan prints what TLC prints, so one set of expectations reads both.
//
// Manyan runs as WebAssembly: it sees only the files passed to it, and has no network or disk.
export async function manyan({ cwd, module, config }) {
  const names = (await readdir(cwd)).filter((name) => name.endsWith('.tla') || name === config);
  const files = Object.fromEntries(await Promise.all(names.map(async (name) => [name, await readFile(path.join(cwd, name), 'utf8')])));
  return run(['-nowarning', '-noGenerateSpecTE', '-timeout', '300', '-config', config, module], { files });
}

export async function tlc({ cwd, module, config, workers = '1' }) {
  await ensureTlaTools();
  const scratch = await mkdtemp(path.join(tmpdir(), 'tlc-'));
  try {
    const result = spawnSync(await resolveJava(), [
      '-XX:+UseParallelGC', `-Djava.io.tmpdir=${scratch}`, '-cp', jarPath, 'tlc2.TLC',
      '-workers', workers, '-nowarning', '-metadir', path.join(scratch, 'states'), '-config', config, module,
    ], { cwd, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
