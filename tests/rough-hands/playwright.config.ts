import { defineConfig, devices } from '@playwright/test';
import base from '../../playwright.config.ts';

// Its own config, so that no other run, here or on GitHub, ever picks these up (#1449).
// Run through scripts/rough-hands.sh.
const root = new URL('../..', import.meta.url).pathname;

type Server = Extract<NonNullable<typeof base.webServer>, { command: string }>;

export default defineConfig({
  ...base,
  testDir: '.',
  testMatch: 'hands.ts',
  outputDir: `${root}test-results/rough-hands`,
  workers: 2,
  timeout: 180_000,
  reporter: './reporter.ts',
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: { ...(base.webServer as Server), cwd: root },
});
