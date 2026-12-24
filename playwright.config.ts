import { defineConfig, devices } from '@playwright/test';

// Two checkouts at work at once each take a port of their own.
const PORT = Number(process.env.E2E_PORT ?? 4173);

/**
 * The specs that check how things look or work on a phone: each has phone-only steps or
 * measures the screen. On a pull request into `dev`, CI runs only these on the phone, and every
 * spec on the desktop; a release PR into `main`, the checkpoint on `dev` (both PHONE_ALL=1) and
 * every local run run every spec on both (ADR 0005). `tests/phone-specs.test.ts` keeps this list
 * honest.
 */
export const PHONE_SPECS = [
  'admin',
  'arabic-script',
  'arabic-spell',
  'arabic-words',
  'challenges',
  'city-speed',
  'city',
  'corner-decorate',
  'corner-furniture',
  'corner-roof',
  'corner-room',
  'corner-use',
  'corner-walk',
  'dialog-focus',
  'dialogs-short',
  'fellowship',
  'finale-picture',
  'first-page-short',
  'forced-colors',
  'grounds',
  'guide',
  'hall-focus',
  'hall-frame',
  'home',
  'inn-rooms',
  'hud',
  'inn-chat',
  'leave-unsaved',
  'ledger',
  'levelup',
  'load-budget',
  'market',
  'milestone-check',
  'morse-hall',
  'morse-large-text',
  'morse-lesson',
  'morse-send',
  'next-bar',
  'no-deck',
  'one-way-back',
  'people',
  'place-picture',
  'place-waits',
  'places',
  'reload-unsaved',
  'samples',
  'settings',
  'smoke',
  'song',
  'sound',
  'square-life',
  'square-signs',
  'square-steady',
  'square-top',
  'square-unread',
  'tower-rooms',
  'stations',
  'switch-account',
  'two-accounts-words',
  'visiting-live',
  'welcome',
  'wire',
];
const phoneAll = !process.env.CI || process.env.PHONE_ALL === '1';
// The run on Safari's engine (safari.yml), for the iPhones our players use.
const safari = process.env.SAFARI === '1';

export default defineConfig({
  testDir: './tests/e2e',
  // Every test on its own, so CI's shards get equal shares of the work (ci.yml).
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No second try: a test that passes only on its retry is flaky, and CI must say so (#1087).
  // Kept at 0 rather than one retry with --fail-on-flaky-tests: no trace is recorded here, so
  // the retry would add time and tell nothing, and the @timing job would time a second go.
  retries: 0,
  // CI's runner has 4 CPUs since the repo is public: three workers, and the fourth for the
  // pages, the preview server and the tests that wait in real time. The @timing tests run alone
  // (ci.yml).
  workers: process.env.CI ? 3 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // A page can freeze for good (#1174: 8 of 1,612 goes on GitHub, 0 with this): likely a lost wake-up
    // in Chromium's cc/raster/categorized_worker_pool.cc. Goes when Chromium closes that gap.
    launchOptions: { args: ['--disable-best-effort-tasks'] },
  },
  // Phone and desktop count equally (ADR 0005). Both run on Chromium: the cloud session has a
  // pre-installed Chromium only, so never run `playwright install` there.
  projects: safari
    ? [
        // WebKit, and every spec. Named `phone` because the specs ask for that name. The empty
        // launchOptions replace the ones above: WebKit can't start with Chromium's switch.
        { name: 'phone', use: { ...devices['iPhone 15'], launchOptions: {} } },
      ]
    : [
        { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
        {
          name: 'phone',
          use: { ...devices['Pixel 7'] },
          ...(!phoneAll && { testMatch: PHONE_SPECS.map((name) => `${name}.spec.ts`) }),
        },
      ],
  // Tests run against the production build, like the deployed site.
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    // Never reuse: a preview left running serves an old build, so the run fails fast instead.
    reuseExistingServer: false,
    timeout: 120_000,
    // A fake Supabase address: tests answer its requests themselves (tests/e2e/fake-supabase.ts).
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e',
    },
  },
});
