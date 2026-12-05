// Trace conformance for formal/page/PageLoad.tla.
//
// A recorded page trace is a list of events (ready, read, reveal, hide,
// scroll, settle). Each trace becomes one small TLA+ module whose Next can
// only replay the trace, one event per step, through PageLoad's actions.
// TLC then answers one question: is this trace a behavior of the spec?
//   - "No error has been found"  -> accepted: every event was a legal step.
//   - "Deadlock reached"         -> rejected: the event at i + 1 is not a
//                                   legal step; it violates a hypothesis.
import { spawn } from 'node:child_process';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ensureTlaTools, jarPath, resolveJava, root, toolsDir } from './tla-tools.mjs';

const specPath = path.join(root, 'formal', 'page', 'PageLoad.tla');

const tlaString = (s) => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const tlaBool = (b) => (b ? 'TRUE' : 'FALSE');
const tlaRegions = (regions) => `<<${regions.map(tlaString).join(', ')}>>`;

function tlaEvent(e) {
  switch (e.type) {
    case 'ready':
      return `[type |-> "ready", regions |-> ${tlaRegions(e.regions)}]`;
    case 'render':
    case 'scroll':
    case 'settle':
      return `[type |-> ${tlaString(e.type)}, regions |-> ${tlaRegions(e.regions)}]`;
    case 'reveal':
      return `[type |-> "reveal", t |-> ${e.t}, animated |-> ${tlaBool(e.animated)}]`;
    case 'read':
    case 'hide':
      return `[type |-> ${tlaString(e.type)}, t |-> ${e.t}]`;
    default:
      throw new Error(`Unknown trace event type: ${e.type}`);
  }
}

export function traceModule(moduleName, trace) {
  const [ready] = trace.events;
  if (!ready || ready.type !== 'ready') throw new Error(`${moduleName}: a trace must start with a ready event`);
  return `---- MODULE ${moduleName} ----
\\* Generated from a recorded page trace: ${trace.label}
EXTENDS Naturals, Sequences
VARIABLES region, state, phase, rendered, initIn, i

N == ${trace.n}
Trace == <<
  ${trace.events.map(tlaEvent).join(',\n  ')}
>>

P == INSTANCE PageLoad WITH Targets <- 1..N, Arrived <- ${tlaBool(trace.arrived)}, Enabled <- ${tlaBool(trace.enabled)}
pvars == <<region, state, phase, rendered, initIn>>
ToFn(s) == [t \\in 1..N |-> s[t]]

Init == i = 1 /\\ P!Init(ToFn(Trace[1].regions))

Step(e) ==
  CASE e.type = "read"                  -> P!Read
    [] e.type = "reveal" /\\ e.animated  -> P!ObserverReveal(e.t)
    [] e.type = "reveal" /\\ ~e.animated -> P!PastReveal(e.t) \\/ P!ArrivalReveal(e.t)
    [] e.type = "render"                -> P!FirstRender(ToFn(e.regions))
    [] e.type = "scroll"                -> P!Scroll(ToFn(e.regions))
    [] e.type = "settle"                -> P!Settle(ToFn(e.regions))
    [] OTHER                            -> FALSE

\\* Replay one event per step; once the trace is consumed, stutter.
Next ==
  \\/ i < Len(Trace) /\\ Step(Trace[i + 1]) /\\ i' = i + 1
  \\/ i = Len(Trace) /\\ UNCHANGED <<pvars, i>>
====
`;
}

async function runTlc(java, dir, moduleName) {
  // Each TLC extracts the standard modules into java.io.tmpdir; parallel runs
  // sharing one tmpdir race on those files, so each run gets its own.
  const tmp = path.join(dir, 'tmp', moduleName);
  await mkdir(tmp, { recursive: true });
  return new Promise((resolve) => {
    const child = spawn(java, [
      '-XX:+UseParallelGC', `-Djava.io.tmpdir=${tmp}`, '-cp', jarPath, 'tlc2.TLC',
      '-workers', '1', '-nowarning',
      '-metadir', path.join(dir, 'states', moduleName),
      '-config', path.join(dir, `${moduleName}.cfg`),
      path.join(dir, `${moduleName}.tla`),
    ], { cwd: dir });
    let output = '';
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    child.on('close', (code) => resolve({ code, output }));
  });
}

/**
 * Check every trace against PageLoad.tla. Returns one verdict per trace:
 * { label, accepted, failedAt, event } where failedAt is the 1-based index
 * of the first event TLC could not replay.
 */
export async function checkTraces(traces, { concurrency = 4 } = {}) {
  await ensureTlaTools();
  const java = await resolveJava();
  const dir = path.join(toolsDir, 'page-traces');
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await copyFile(specPath, path.join(dir, 'PageLoad.tla'));

  const jobs = traces.map((trace, k) => ({ trace, moduleName: `PageTrace${k + 1}` }));
  for (const { trace, moduleName } of jobs) {
    await writeFile(path.join(dir, `${moduleName}.tla`), traceModule(moduleName, trace));
    await writeFile(path.join(dir, `${moduleName}.cfg`), 'INIT Init\nNEXT Next\n');
  }

  const verdicts = new Array(jobs.length);
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const k = next++;
      const { trace, moduleName } = jobs[k];
      const { output } = await runTlc(java, dir, moduleName);
      if (output.includes('No error has been found')) {
        verdicts[k] = { label: trace.label, accepted: true };
      } else if (output.includes('Deadlock reached')) {
        const steps = [...output.matchAll(/\/\\ i = (\d+)/g)].map((m) => Number(m[1]));
        const failedAt = (steps.length ? Math.max(...steps) : 0) + 1;
        verdicts[k] = { label: trace.label, accepted: false, failedAt, event: trace.events[failedAt - 1] };
      } else {
        throw new Error(`TLC did not run cleanly for ${trace.label}:\n${output.slice(-3000)}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  return verdicts;
}
