import base from './playwright.config.ts';
export default {
  ...base,
  timeout: 120000,
  retries: 0,
  workers: 1,
  projects: [{ name: 'shots', testMatch: 'zz-shots.spec.ts' }],
  webServer: {
    command: 'npx vite --port 4813 --strictPort',
    url: 'http://localhost:4813',
    reuseExistingServer: false,
    timeout: 120000,
    env: (base.webServer as { env: Record<string, string> }).env,
  },
} as typeof base;
