import { expect, test } from '@playwright/test';
import { deterministicVisualIssues, evaluateVisualVqa } from '../../scripts/visual-vqa.mjs';
import { measure } from './measure';

// Generative judge for the method page. Opt-in: it needs METHOD_VQA_KEY_FILE and a model call,
// and its verdict is not deterministic. The deterministic gate is preflight.spec.ts.
const keyFile = process.env.METHOD_VQA_KEY_FILE;

const views = [
  { id: 'ultrawide', width: 3440, height: 1440, selector: null },
  { id: 'wide-short', width: 1920, height: 768, selector: null },
  { id: 'desktop', width: 1440, height: 900, selector: null },
  { id: 'mobile', width: 390, height: 844, selector: null },
  { id: 'studies', width: 1440, height: 900, selector: '#case-studies' },
] as const;

test('generative VQA judges the method page in five views', async ({ browser }, testInfo) => {
  test.skip(!keyFile, 'METHOD_VQA_KEY_FILE not set: generative judge skipped; preflight.spec.ts still gates');
  const images: Array<{ id: string; buffer: Buffer }> = [];
  const measurements: Record<string, unknown> = {};
  for (const view of views) {
    const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('/method.html', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    if (view.selector) await page.locator(view.selector).scrollIntoViewIfNeeded();
    measurements[`${view.id} /method.html`] = await measure(page);
    const buffer = await page.screenshot({ fullPage: false, animations: 'disabled', caret: 'hide' });
    images.push({ id: view.id, buffer });
    await testInfo.attach(`${view.id}-${view.width}x${view.height}`, { body: buffer, contentType: 'image/png' });
    await context.close();
  }
  expect(deterministicVisualIssues(measurements)).toEqual([]);
  const report = await evaluateVisualVqa({ images, measurements, outputDir: testInfo.outputPath('generative-vqa'), keyFile: keyFile! });
  await testInfo.attach('generative-vqa-report', { body: Buffer.from(JSON.stringify(report, null, 2)), contentType: 'application/json' });
  expect(report.verdictConsistent, JSON.stringify(report, null, 2)).toBe(true);
  expect(report.passed, JSON.stringify(report, null, 2)).toBe(true);
});
