import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e', testMatch: 'zz-tmp-1295.spec.ts', workers: 2, retries: 0, reporter: 'list', timeout: 90000,
  use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', browserName: 'chromium', deviceScaleFactor: 2, baseURL: 'http://localhost:4290', reducedMotion: 'reduce', launchOptions: { args: ['--disable-best-effort-tasks'] } } as never,
});
