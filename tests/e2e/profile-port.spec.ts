import { expect, test } from '@playwright/test';

test('pronunciation renders once, visibly', async ({ page }) => {
  // Homepage: under the name in the hero (DESIGN.md v6). Detailed résumé: in Background.
  for (const [path, where, text] of [
    ['/', '#hero', 'Pronounced MRIT-yen-jay koo-MARR.'],
    ['/latest.html', '#about', 'My name is pronounced MRIT-yen-jay koo-MARR.'],
  ] as const) {
    await page.goto(path);
    const line = page.locator(where).getByText(text);
    await expect(line, path).toHaveCount(1);
    await expect(line, path).toBeVisible();
    await expect(page.getByText('MRIT-yen-jay koo-MARR'), path).toHaveCount(1);
  }
  await expect(page.locator('#about')).not.toContainText(/\d{2}\s*\/\s*Background/);
});

test('pronounced name stays on one line on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, selector] of [['/', '#hero .hero-note em'], ['/latest.html', '#about .pronunciation .pronounced-name']] as const) {
    await page.goto(path);
    const name = page.locator(selector);
    await expect(name, path).toHaveText('MRIT-yen-jay koo-MARR');
    expect(await name.evaluate((el) => el.getClientRects().length), path).toBe(1);
  }
});

test('education dates and places read without a space before the comma', async ({ page }) => {
  await page.goto('/latest.html');
  const text = (await page.locator('#about').innerText()).replace(/\s+/g, ' ');
  expect(text).toContain('May 2020, Stony Brook');
  expect(text).not.toMatch(/\s,/);
});

const projectTitles = [
  'Fault-tolerant key-value store on Raft',
  'Distributed MapReduce library',
  'Versioned backup filesystem for the Linux kernel',
  'File encryption system call',
  'Mood- and activity-based music recommender',
];

test('detailed resume lists graduate projects apart from publications', async ({ page, request }) => {
  await page.goto('/latest.html');
  const projects = page.locator('#projects');
  await expect(projects.getByRole('heading', { level: 2 })).toHaveText('Graduate projects');
  const items = projects.locator('li');
  await expect(items).toHaveCount(5);
  await expect(items.locator('h3')).toHaveText(projectTitles);
  for (const summary of await items.locator('.project-summary').allTextContents()) {
    expect(summary.trim().length).toBeGreaterThan(20);
  }
  await expect(projects.locator('a')).toHaveCount(0);
  for (const text of ['Raft', 'MapReduce', 'backup filesystem']) {
    await expect(page.locator('#research')).not.toContainText(text);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await projects.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  await expect(items.nth(1).locator('.project-summary')).toHaveText(
    'A MapReduce library, based on the original paper, that recovers from worker failures.'
  );
  await expect(items.nth(2).locator('.project-context')).toHaveText('File Systems Lab (Prof. Erez Zadok), Stony Brook');
  await expect(projects).not.toContainText(/\bFSL\b/);

  await page.goto('/');
  await expect(page.locator('#projects')).toHaveCount(0);

  const markdown = await (await request.get('/resume.md')).text();
  expect(markdown).toContain('## Graduate Projects');
  for (const title of projectTitles) expect(markdown).toContain(title);
});

test('homepage headings are direct and the detailed résumé links to its PDF', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#work-title')).toHaveText('Selected engineering work');
  await expect(page.locator('#research-title')).toHaveText('Research & writing');
  // DESIGN.md v6: no Contact section on the homepage. The ways to reach me are the hero's icons,
  // each named for screen readers, and the full résumé is one of them.
  await expect(page.locator('#contact-title')).toHaveCount(0);
  const hero = page.locator('#hero .hero-links');
  for (const name of ['LinkedIn', 'GitHub', 'Email', 'Full résumé']) await expect(hero.getByRole('link', { name })).toHaveCount(1);
  await expect(page.locator('#hero').getByRole('link', { name: 'Full résumé' })).toHaveAttribute('href', '/latest.html');
  await expect(hero.getByRole('link', { name: 'Email' })).toHaveAttribute('href', /^mailto:/);

  await page.goto('/latest.html');
  await expect(page.locator('#contact-title')).toHaveCount(1);
  await expect(page.locator('.hero-title')).toHaveText('I build infrastructure for reinforcement learning and agent execution.');
  await expect(page.locator('#hero').getByRole('link', { name: 'Full résumé' })).toHaveCount(0);
  await expect(page.locator('#hero').getByRole('link', { name: 'Résumé PDF' })).toHaveAttribute('href', '/cv/MrityunjayKumar-CV.pdf');
});
