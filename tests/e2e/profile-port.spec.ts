import { expect, test } from '@playwright/test';

test('pronunciation renders once, visibly, in Background', async ({ page }) => {
  for (const path of ['/', '/latest.html']) {
    await page.goto(path);
    const line = page.locator('#about').getByText('My name is pronounced MRIT-yen-jay koo-MARR.');
    await expect(line, path).toHaveCount(1);
    await expect(line, path).toBeVisible();
    await expect(page.getByText('MRIT-yen-jay koo-MARR'), path).toHaveCount(1);
  }
  await expect(page.locator('#about')).not.toContainText(/\d{2}\s*\/\s*Background/);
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

  await page.goto('/');
  await expect(page.locator('#projects')).toHaveCount(0);

  const markdown = await (await request.get('/resume.md')).text();
  expect(markdown).toContain('## Graduate Projects');
  for (const title of projectTitles) expect(markdown).toContain(title);
});
