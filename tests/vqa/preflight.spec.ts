import { expect, test } from '@playwright/test';
import { deterministicVisualIssues } from '../../scripts/visual-vqa.mjs';
import { measure, PAGES, VIEWS } from './measure';

// Deterministic visual gate: every page, four viewports, no model call. Runs in CI.
for (const path of PAGES) {
  for (const view of VIEWS) {
    test(`visual preflight ${path} @ ${view.id} ${view.width}x${view.height}`, async ({ browser }, testInfo) => {
      const context = await browser.newContext({ viewport: { width: view.width, height: view.height }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await page.goto(path, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const measurement = await measure(page);
      const key = `${view.id} ${path}`;
      const issues = deterministicVisualIssues({ [key]: measurement });
      if (issues.length) {
        await testInfo.attach(`${view.id}.png`, { body: await page.screenshot(), contentType: 'image/png' });
      }
      await context.close();
      expect(issues, JSON.stringify(measurement, null, 2)).toEqual([]);
    });
  }
}
