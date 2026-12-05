import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deterministicVisualIssues, evaluateVisualVqa, parseVisualVqa, VISUAL_VQA_CRITERIA, VISUAL_VQA_PROTOCOL } from './visual-vqa.mjs';

function response(overrides = {}) {
  return JSON.stringify({ protocol: VISUAL_VQA_PROTOCOL, verdict: 'pass', summary: 'The hierarchy and composition are consistently legible.',
    reviewedViews: ['ultrawide', 'wide-short', 'desktop', 'mobile', 'studies'],
    criteria: Object.fromEntries(VISUAL_VQA_CRITERIA.map((name) => [name, { score: 4, evidence: `${name} is visibly coherent.` }])),
    issues: [], uncertainty: ['Static screenshots do not establish interaction quality.'], ...overrides });
}

test('visual VQA parser fails closed on malformed, incomplete, or inconsistent approval', () => {
  assert.equal(parseVisualVqa(response()).passed, true);
  assert.throws(() => parseVisualVqa('{}'), /invalid_visual_vqa_envelope/);
  assert.throws(() => parseVisualVqa(response({ reviewedViews: ['desktop'] })), /invalid_visual_vqa_views/);
  const record = JSON.parse(response());
  record.criteria.readability.score = 3;
  const inconsistent = parseVisualVqa(JSON.stringify(record));
  assert.equal(inconsistent.passed, false);
  assert.equal(inconsistent.verdictConsistent, false);
  record.verdict = 'fail';
  record.issues = [{ severity: 'major', view: 'wide-short', evidence: 'The system labels are too small.', recommendation: 'Increase label size and rebalance the panel.' }];
  assert.equal(parseVisualVqa(JSON.stringify(record)).passed, false);
});

test('fixture VQA client is invoked exactly once and raw output is never persisted', async (context) => {
  const outputDir = await mkdtemp(path.join(tmpdir(), 'visual-vqa-'));
  context.after(() => rm(outputDir, { recursive: true, force: true }));
  let calls = 0;
  const client = { judge: async ({ images }) => { calls++; assert.equal(images.length, 5);
    return { ok: true, text: response(), modelId: 'fixture-vqa', usage: { totalTokens: 10 }, attempts: 1 }; } };
  const images = ['ultrawide', 'wide-short', 'desktop', 'mobile', 'studies'].map((id) => ({ id, buffer: Buffer.from(id) }));
  const report = await evaluateVisualVqa({ images, measurements: { fixture: true }, outputDir, client });
  assert.equal(calls, 1);
  assert.equal(report.passed, true);
  assert.equal(report.rawResponsePersisted, false);
  const persisted = JSON.parse(await readFile(path.join(outputDir, 'report.json'), 'utf8'));
  assert.equal(Object.hasOwn(persisted, 'text'), false);
  await assert.rejects(evaluateVisualVqa({ images, measurements: {}, outputDir, client }), /EEXIST/);
});

test('deterministic preflight blocks overflow, tiny text, a missing or extreme title, and a small lede', () => {
  const ok = { horizontalOverflow: 0, substantiveTextBelow14Px: 0, smallTextSamples: [], titlePx: 52, ledePx: 16 };
  assert.deepEqual(deterministicVisualIssues({ 'desktop /': ok, 'mobile /method.html': { ...ok, ledePx: null } }), []);
  assert.deepEqual(deterministicVisualIssues({ 'mobile /x.html': { horizontalOverflow: 3, substantiveTextBelow14Px: 1,
    smallTextSamples: ['p 12px "tiny body copy"'], titlePx: 108, ledePx: 13 } }), [
    { severity: 'critical', view: 'mobile /x.html', evidence: '3px horizontal overflow' },
    { severity: 'major', view: 'mobile /x.html', evidence: '1 substantive text elements render below 14px: p 12px "tiny body copy"' },
    { severity: 'major', view: 'mobile /x.html', evidence: '108px page title is outside the 28-96px range' },
    { severity: 'major', view: 'mobile /x.html', evidence: '13px lede is below 16px' },
  ]);
  assert.deepEqual(deterministicVisualIssues({ 'desktop /y.html': { ...ok, titlePx: null } }), [
    { severity: 'major', view: 'desktop /y.html', evidence: 'page has no <h1> in <main>' },
  ]);
  assert.throws(() => deterministicVisualIssues({ 'desktop /': null }), /invalid_visual_measurements/);
});
