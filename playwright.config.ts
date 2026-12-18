import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.PORT ?? 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // One retry on CI only, and the trace from that retry shows what went wrong.
  // Locally a failure fails, so flaky tests get noticed instead of hidden.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Business rules are checked once, at the API, where boundaries are cheap to cover.
    { name: 'api', testDir: './tests/api' },
    // Player journeys run in all three browser engines.
    { name: 'chromium', testDir: './tests/ui', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', testDir: './tests/ui', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', testDir: './tests/ui', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'node app/start.mjs',
    url: `${baseURL}/api/health`,
    env: { PORT: String(port), TEST_MODE: '1' },
    reuseExistingServer: !process.env.CI,
  },
});
