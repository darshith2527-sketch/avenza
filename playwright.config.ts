import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against the dev server with ENABLE_DEV_ROUTES=true, so each
 * spec can reset the demo data through /api/dev/reset.
 *
 * PLAYWRIGHT_CHROME_PATH lets the suite use an installed Chrome instead of
 * Playwright's downloaded browser (useful where downloads are blocked).
 */
const executablePath = process.env.PLAYWRIGHT_CHROME_PATH;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3000',
    launchOptions: executablePath ? { executablePath } : undefined,
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
