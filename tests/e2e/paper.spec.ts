import { expect, test } from '@playwright/test';

const PAPER = '/studies/run-broke-not-model.html';
const PDF = '/research/run-broke-not-model.pdf';

test('the method page is divided into dated parts, newest first', async ({ page }) => {
  await page.goto('/method.html');
  const parts = page.locator('main > section.method-part > h2');
  await expect(parts).toHaveText([
    'Latest: The Run Broke, Not the Model',
    'Three completed studies',
    'An architecture study',
    'Engineering notes',
  ]);
  // The contents list names the same four parts and links to each.
  for (const id of ['latest', 'studies', 'architecture', 'notes']) {
    await expect(page.locator(`nav.method-contents a[href="#${id}"]`)).toHaveCount(1);
    await expect(page.locator(`#${id}`)).toHaveCount(1);
  }
  for (const id of ['#latest', '#architecture', '#notes']) await expect(page.locator(`${id} time`)).toHaveText('December 2026');
  for (const id of ['#study-a', '#study-b', '#study-c']) {
    await expect(page.locator(`${id} .study-status time`).first()).toHaveText('September 2026');
  }
  await expect(page.locator('#study-b .study-status time').nth(1)).toHaveText('December 2026');
});

test('the latest study links to the paper page and its PDF', async ({ page, request }) => {
  await page.goto('/method.html');
  await expect(page.locator('#latest').getByRole('link', { name: 'PDF version' })).toHaveAttribute('href', PDF);
  await page.locator('#latest').getByRole('link', { name: 'Read the paper' }).click();
  await expect(page).toHaveURL(new RegExp(`${PAPER.replaceAll('.', '\\.')}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Run Broke, Not the Model');

  const pdf = await request.get(PDF);
  expect(pdf.ok()).toBe(true);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
});

test('the paper page follows the LaTeX source: numbered sections, numbered tables and figure', async ({ page }) => {
  await page.goto(PAPER);
  const paper = page.locator('article.paper-body');
  await expect(paper.locator('.paper-abstract h2')).toHaveText('Abstract');
  await expect(paper.locator('h2[data-number]')).toHaveText([
    '1 Introduction',
    '2 Background and Related Work',
    '3 Method',
    '4 Case Study: A Deployed Website',
    '5 Evaluation Protocol',
    '6 Limitations',
    '7 Conclusion',
  ]);
  const captions = await paper.locator('caption').allInnerTexts();
  expect(captions.map((c) => c.split(':')[0])).toEqual(['Table 1', 'Table 2', 'Table 3', 'Table 4', 'Table 5', 'Table 6', 'Table 7']);
  await expect(paper.locator('figure svg')).toHaveCount(1);
  await expect(paper.locator('figcaption')).toHaveText(/^Figure 1: /);
  await expect(paper.locator('#references')).toHaveText('References');
  // Every table cell carries its column name, so the phone layout can label it.
  expect(await paper.locator('td:not([data-label]), td[data-label=""]').count()).toBe(0);
});

test('the paper page does not overflow sideways on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PAPER);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
