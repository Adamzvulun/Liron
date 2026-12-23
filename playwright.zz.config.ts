import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/zz', fullyParallel: false, reporter: 'list', retries: 0, timeout: 90_000,
  outputDir: '/tmp/claude-0/s/317664824994/scratchpad/p1054/results',
  use: { baseURL: 'http://127.0.0.1:4244' },
  webServer: { command: 'node /tmp/claude-0/s/317664824994/scratchpad/p1054/serve.mjs /tmp/claude-0/s/317664824994/scratchpad/p1054/zz-dist 4244 vercel.json', url: 'http://127.0.0.1:4244', reuseExistingServer: false },
});
