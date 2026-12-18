import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/vqa',
  timeout: 300_000,
  fullyParallel: true,
  retries: 0,
  // Tests share no state, so they run on every core.
  workers: '100%',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'test-results/vqa-report' }]],
  outputDir: 'test-results/vqa-artifacts',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'on',
  },
  webServer: {
    // --ignore-lock keeps astro preview in the foreground (see playwright.config.ts); without it
    // Astro 7 backgrounds the server under an agent and Playwright sees the command exit.
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --ignore-lock',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});