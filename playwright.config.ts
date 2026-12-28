import { defineConfig, devices } from '@playwright/test';
import { safari } from './tests/e2e/engine.ts';

// Two checkouts at work at once each take a port of their own.
const PORT = Number(process.env.E2E_PORT ?? 4173);

/**
 * On a pull request into `dev`, CI runs on the phone only the tests tagged `@phone`; a release PR
 * into `main`, the checkpoint on `dev` (both PHONE_ALL=1) and every local run run every test on
 * both devices (ADR 0005). `tests/phone-specs.test.ts` keeps this honest.
 *
 * These files aren't judged yet (#1804), so they still run whole on the phone.
 * shortcut: a list of whole files, to empty as each is judged and its tests are tagged.
 */
export const WHOLE_ON_PHONE: string[] = [
  'keeper-open',
  'late-rounds',
  'silent-recording',
  'mic-after-sound',
  'microphone',
  'morse-lesson-double-tap',
  'admin',
  'admin-finds',
  'admin-history',
  'again-arabic',
  'again-morse',
  'arabic-placed',
  'morse-placed',
  'morse-entrance',
  'arabic-entrance',
  'admin-no-answer',
  'admin-player-settings',
  'admin-snags',
  'arabic-script',
  'arabic-spell',
  'arabic-words',
  'avatar',
  'back-closes-window',
  'back-to-hall',
  'board-faults',
  'challenge-answer',
  'challenges',
  'city-speed',
  'combo',
  'city',
  'corner-decorate',
  'corner-furniture',
  'corner-phone',
  'corner-roof',
  'corner-room',
  'corner-use',
  'corner-walk',
  'device-first',
  'dialog-focus',
  'dialogs-short',
  'far-station',
  'house-finds',
  'fellowship',
  'finale-picture',
  'first-page-short',
  'forced-colors',
  'forty-winters',
  'grounds',
  'guide',
  'house-large-text',
  'guidebook-pictures',
  'hall-focus',
  'hall-frame',
  'hall-story',
  'home',
  'inn-rooms',
  'hud',
  'hall-phone',
  'inn-chat',
  'journey',
  'replay',
  'leave-unsaved',
  'link-other-account',
  'ledger',
  'levelup',
  'load-budget',
  'market',
  'market-finds',
  'market-try',
  'market-timer',
  'market-sign-tap',
  'message-icon',
  'messages',
  'milestone-check',
  'morse-hall',
  'morse-human-keying',
  'morse-key-in-sight',
  'morse-key-window',
  'morse-large-text',
  'morse-lesson',
  'morse-recognition',
  'morse-send',
  'morse-words',
  'other-tab-unsaved',
  'news',
  'next-bar',
  'no-deck',
  'one-way-back',
  'opening',
  'opening-links',
  'opening-square',
  'opening-troubles',
  'people',
  'place-picture',
  'place-waits',
  'places',
  'plays-leftovers',
  'radio-room',
  'reload-unsaved',
  'samples',
  'service-switches',
  'settings',
  'smoke',
  'song',
  'sound',
  'square-life',
  'square-finds',
  'square-signs',
  'square-steady',
  'square-top',
  'square-unread',
  'stranger-at-the-gate',
  'tower-rooms',
  'stations',
  'stories',
  'switch-account',
  'two-accounts-words',
  'visiting-live',
  'volume',
  'welcome',
  'wire',
];
const phoneAll = !process.env.CI || process.env.PHONE_ALL === '1';
// Playwright matches `grep` against “project file describe title tags”.
const phoneInPr = new RegExp(
  ['@phone(?![\\w-])', ...WHOLE_ON_PHONE.map((name) => ` ${name}\\.spec\\.ts `)].join('|'),
);

export default defineConfig({
  testDir: './tests/e2e',
  // Every test on its own, so CI's shards get equal shares of the work (ci.yml).
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // No second try here (#1087), so none locally, for @timing or for the changed specs. CI's four
  // browser parts alone pass --retries 1 (ci.yml, #1370), and name each test that needed it.
  retries: 0,
  // CI's runner has 4 CPUs since the repo is public: three workers, and the fourth for the
  // pages, the preview server and the tests that wait in real time. The @timing tests run alone
  // (ci.yml).
  workers: process.env.CI ? 3 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Only where there is a second try.
    trace: 'on-first-retry',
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
          ...(!phoneAll && { grep: phoneInPr }),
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
