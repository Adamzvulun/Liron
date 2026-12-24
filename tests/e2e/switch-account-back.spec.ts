import type { Page } from '@playwright/test';
import { onChromium, safari } from './engine.ts';
import { expect, roundOver, test } from './fixtures.ts';
import { fakeSession, KEEPER_ID, PASSWORD, signedIn } from './fake-supabase.ts';

// Back can bring a left page out of the browser's memory, still showing the old account (#1111).
// Playwright turns that memory off, and its headless shell has none: this file runs the full
// Chromium with it on. Both options are per worker, so these tests live apart.
test.use({
  channel: safari ? undefined : 'chromium',
  launchOptions: onChromium({
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
    args: ['--disable-best-effort-tasks'], // as in playwright.config.ts, which this replaces
  }),
});

// The pages the browser brought back from memory, noted before the app's own listeners run.
const noteReturns = (page: Page) =>
  page.addInitScript(() => {
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) localStorage.setItem('e2e-from-memory', window.location.pathname);
    });
  });
const fromMemory = (page: Page) =>
  page.evaluate(() => localStorage.getItem('e2e-from-memory')).catch(() => null);

test('Back after "Sign in to another account" doesn’t bring back the signed-in page', async ({
  page,
}) => {
  await signedIn(page);
  await noteReturns(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Another account' }).click();
  await page.getByRole('button', { name: 'Sign in to another account' }).click();
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(signIn).toBeVisible();

  await page.goBack({ waitUntil: 'commit' });
  // Without this the test would prove nothing: the browser did keep the old page.
  await expect.poll(() => fromMemory(page)).toBe('/settings');
  // Started afresh: nobody is signed in here, so it is the way in, not the old Settings.
  await expect(signIn).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);

  // The way on still works: the second account signs in and is offered the first.
  // Held a moment, as a real service is: a page that leaves before the answer signs nobody in.
  await page.route(/\/auth\/v1\/token\?grant_type=password/, async (route) => {
    await new Promise((answer) => setTimeout(answer, 500));
    await route.fulfill({ json: fakeSession(KEEPER_ID) });
  });
  await page.getByLabel('Email').fill('keeper@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await signIn.click();
  // Signed in once the session is stored. The button can't say: it reads "Signing in…" meanwhile.
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('sb-127-auth-token') ?? 'null')?.user.id),
    )
    .toBe(KEEPER_ID);
  // A full load: where the sign-in lands depends on the address Back left in the bar.
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Switch to Adam' })).toBeVisible();
});

test('Back to the account still signed in keeps the finished round', async ({ page }) => {
  await signedIn(page);
  await noteReturns(page);
  await page.clock.install();
  await page.goto('/signal-tower?run=short'); // a 10-second round
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await roundOver(page);
  const score = page.getByText('points', { exact: true });
  await expect(score).toBeVisible({ timeout: 10_000 });

  await page.goto('/welcome/');
  await page.goBack({ waitUntil: 'commit' });
  await expect.poll(() => fromMemory(page)).toBe('/signal-tower');
  // A reload would have started the Signal Tower over: give one the time to happen.
  await page.waitForTimeout(1000);
  await expect(score).toBeVisible();
});

test('Back after signing out in another tab doesn’t bring back the signed-in page', async ({
  page,
}) => {
  await signedIn(page);
  const other = await page.context().newPage();
  await signedIn(other);
  await other.goto('/settings');
  await expect(other.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.goto('/welcome/');

  await other.getByRole('button', { name: 'Sign out' }).click();
  await expect(other).toHaveURL(/\/welcome\//);
  await page.bringToFront();
  await page.goBack({ waitUntil: 'commit' });
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
});
