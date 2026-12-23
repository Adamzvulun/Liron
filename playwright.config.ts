// THROWAWAY BRANCH, never merged: the Arena measurement (dev's checkpoint 51354670866).
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);
/** For tests/phone-specs.test.ts, which the build type-checks. */
export const PHONE_SPECS: string[] = [];
/** dev before #1135, built beside this one. */
const OLD = '5328b1c385cb70a2ca155fcf3e9984b3845e2b4d';
const env = {
  VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e',
};
const server = (port: number, command: string) => ({
  command,
  url: `http://localhost:${port}`,
  reuseExistingServer: false,
  timeout: 240_000,
  env,
});

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'arena-probe.spec.ts',
  fullyParallel: true,
  retries: 0,
  workers: 2,
  reporter: process.env.CI ? 'github' : 'list',
  // The job stops at 15 minutes and would take the output with it.
  globalTimeout: 11 * 60_000,
  projects: [{ name: 'probe' }],
  webServer: [
    server(PORT, `npm run build && npx vite preview --port ${PORT} --strictPort`),
    server(
      PORT + 1,
      `(test -d /tmp/arena-old || git worktree add -f --detach /tmp/arena-old ${OLD}) && ` +
        `ln -sfn "$PWD/node_modules" /tmp/arena-old/node_modules && cd /tmp/arena-old && ` +
        `npm run build && npx vite preview --port ${PORT + 1} --strictPort`,
    ),
  ],
});
