import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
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
  turnsLate,
  watch,
} from './opening.ts';

// What the opening screen does when something is wrong (#1619, ask #1599): a bad connection, a
// script that never comes or is broken, storage that is blocked.

const CODE = 'ab'.repeat(32);
const signs = (page: Page) => page.getByRole('link', { name: /Signal Tower/ }).first();

/** Set before a press that must load the page afresh. */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { stayed: true }));
const reloaded = (page: Page) =>
  expect.poll(() => page.evaluate(() => !('stayed' in window)).catch(() => false)).toBe(true);

test(
  'the app’s script held back: after 10 real seconds the words and a Try again for thumb and keyboard',
  { tag: '@phone' },
  async ({ page }) => {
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
  },
);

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
