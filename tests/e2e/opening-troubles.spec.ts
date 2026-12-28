import type { Page } from '@playwright/test';
import { expect, expectCrash, test } from './fixtures.ts';
import { fakeSupabase, signedIn } from './fake-supabase.ts';
import {
  again,
  APP_SCRIPT,
  drawing,
  hasLeft,
  hold,
  isUp,
  LATE,
  opaque,
  openBehindIt,
  skipTo,
  turnsLate,
  watch,
} from './opening.ts';

// What the opening screen does when something is wrong (#1619, ask #1599): a bad connection, a
// script that never comes or is broken, storage that is blocked.

const CODE = 'ab'.repeat(32);
const signs = (page: Page) => page.getByRole('link', { name: /Signal Tower/ }).first();
const signIn = (page: Page) => page.getByRole('heading', { name: 'Sign in' });

/** Set before a press that must load the page afresh. */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { stayed: true }));
const reloaded = (page: Page) =>
  expect.poll(() => page.evaluate(() => !('stayed' in window)).catch(() => false)).toBe(true);

test('the app’s script held back: after 10 real seconds the words and a Try again for thumb and keyboard', async ({
  page,
}) => {
  test.slow();
  await signedIn(page);
  const app = await hold(page, APP_SCRIPT);
  await page.goto('/', { waitUntil: 'commit' });
  await isUp(page);
  await expect(drawing(page).getByText(LATE)).toBeHidden();
  await expect(again(page)).toBeHidden();
  await expect(drawing(page).getByText(LATE)).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => performance.now())).toBeGreaterThanOrEqual(9_500);
  await expect(again(page)).toHaveCount(1);
  await opaque(drawing(page).getByText(LATE), again(page));
  const box = await again(page).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(box?.width).toBeGreaterThanOrEqual(44);
  await isUp(page);
  await page.keyboard.press('Tab');
  await expect(again(page)).toBeFocused();
  await mark(page);
  app.open();
  await page.keyboard.press('Enter');
  await reloaded(page);
  await expect(signs(page)).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
});

test('Try again on an invite link keeps its code', async ({ page }) => {
  await fakeSupabase(page);
  const asked: unknown[] = [];
  await page.route('**/api/join', (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({ json: { open: true } });
  });
  await watch(page);
  const app = await hold(page, APP_SCRIPT);
  await page.goto(`/join#${CODE}`, { waitUntil: 'commit' });
  await isUp(page);
  await turnsLate(page);
  await mark(page);
  app.open();
  await again(page).click();
  await reloaded(page);
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
  await hasLeft(page, { reloaded: true });
  expect(page.url()).toContain(`/join#${CODE}`);
  expect(asked).toEqual([{ action: 'check', code: CODE }]);
});

test('the app’s script broken: the drawing says so after 10 seconds, and Try again works', async ({
  page,
}) => {
  expectCrash();
  await signedIn(page);
  let broken = true;
  await page.route(APP_SCRIPT, (route) =>
    broken
      ? route.fulfill({ contentType: 'text/javascript', body: 'throw new Error("broken")' })
      : route.fallback(),
  );
  await page.goto('/');
  await isUp(page);
  await turnsLate(page);
  broken = false;
  await again(page).click();
  await expect(signs(page)).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
});

test('no script arrives at all: the words still come, from the styles alone', async ({ page }) => {
  await signedIn(page);
  await page.route('**/*.js', (route) => route.abort());
  await page.goto('/');
  await isUp(page);
  await skipTo(page, 9_000);
  await expect(drawing(page).getByText(LATE)).toBeHidden();
  await skipTo(page, 10_500);
  await expect(drawing(page).getByText(LATE)).toBeVisible();
});

test('the app fails to start and draws its error page: the drawing gives way to it', async ({
  page,
}) => {
  expectCrash();
  await fakeSupabase(page);
  await watch(page);
  await page.route('**/assets/AuthScreens-*.js', (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );
  // As with a place’s code (opening-links.spec.ts), the app loads itself once more (#990): what is
  // checked is the page after that.
  let loads = 0;
  page.on('domcontentloaded', () => loads++);
  await openBehindIt(page, '/login');
  await expect.poll(() => loads, { message: 'the app never loaded itself again' }).toBe(2);
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  await hasLeft(page, { reloaded: true });
});

test.describe('with the browser’s storage blocked', () => {
  test.beforeEach(async ({ page }) => {
    await fakeSupabase(page);
    await page.addInitScript(() => {
      for (const kept of ['localStorage', 'sessionStorage'])
        Object.defineProperty(window, kept, {
          get() {
            throw new DOMException('blocked', 'SecurityError');
          },
        });
    });
  });

  test('it still opens', async ({ page }) => {
    const app = await hold(page, APP_SCRIPT);
    await page.goto('/login', { waitUntil: 'commit' });
    await isUp(page);
    await app.arrive();
    await expect(signIn(page)).toBeVisible();
    await expect(drawing(page)).toHaveCount(0);
  });

  test('Try again still works', async ({ page }) => {
    const app = await hold(page, APP_SCRIPT);
    await page.goto('/login', { waitUntil: 'commit' });
    await isUp(page);
    await turnsLate(page);
    app.open();
    await again(page).click();
    await expect(signIn(page)).toBeVisible();
    await expect(drawing(page)).toHaveCount(0);
  });
});

test('storage full, so nothing can be kept: it still opens, and Try again works', async ({
  page,
}) => {
  // Signed out: with storage full today's app can't keep a sign-in either.
  await fakeSupabase(page);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  const app = await hold(page, APP_SCRIPT);
  await page.goto('/login', { waitUntil: 'commit' });
  await isUp(page);
  await turnsLate(page);
  app.open();
  await again(page).click();
  await expect(signIn(page)).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
});
