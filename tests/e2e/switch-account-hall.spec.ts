import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSession, KEEPER_ID } from './fake-supabase.ts';
import {
  ADAM,
  besideKeeperInHall as besideKeeper,
  CURRENT,
  playArabic,
  playMorse,
  startArabic,
  startMorse,
  who,
} from './two-accounts.ts';

// A hall left open in one tab while another tab changes the account (#1142).
interface Write {
  what: string;
  as: string;
}

/** Every write the tab sends, with the account whose token carries it. */
const writesOf = (page: Page) => {
  const writes: Write[] = [];
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    const what =
      /\/rest\/v1\/rpc\/(save_\w+|record_\w+|guide_mark)$/.exec(pathname)?.[1] ??
      (r.method() !== 'GET' && /\/rest\/v1\/(\w+)$/.exec(pathname)?.[1]);
    if (!what || what === 'rpc') return;
    const token = r.headers().authorization?.split('.')[1] ?? '';
    const { sub = '' } = JSON.parse(Buffer.from(token, 'base64url').toString() || '{}') as {
      sub?: string;
    };
    writes.push({ what, as: sub === ADAM ? 'Adam' : sub === KEEPER_ID ? 'Keeper' : sub });
  });
  return writes;
};

/** A second tab switches the device to the keeper, then the hall's tab is looked at again. */
const switchesElsewhere = async (hall: Page, unsaved = false) => {
  const other = await hall.context().newPage();
  await besideKeeper(other);
  await other.goto('/settings');
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  // With a round unsaved in the hall's tab, this one asks first (#1376). The keyboard, as a click
  // this soon would be taken for a double tap's second one.
  if (unsaved) await other.getByRole('button', { name: 'Switch anyway' }).press('Enter');
  await expect.poll(() => who(other)).toBe(KEEPER_ID);
  await hall.bringToFront();
  await hall.waitForTimeout(1500); // it hears of the switch
  return other;
};

/**
 * The pause after an answer, on the page’s clock (`page.clock.install()` first): past the longer
 * one, after a wrong answer. Sat through for real in two-accounts-words.spec.ts.
 */
const skipPause = (page: Page) => () => page.clock.runFor(1200);

/** Whether the round is still there to play on. */
const stillThere = async (page: Page, path: string) => new URL(page.url()).pathname === path;

for (const [hall, path, start, play] of [
  ['the Signal Tower', '/signal-tower', startMorse, playMorse],
  ['the Caravanserai', '/caravanserai', startArabic, playArabic],
] as const) {
  test(`nothing from ${hall}, left open, is saved into the account switched to`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await besideKeeper(page);
    const writes = writesOf(page);
    await start(page);
    await switchesElsewhere(page);
    if (await stillThere(page, path)) await play(page);
    await page.waitForTimeout(500);
    expect(writes.filter((w) => w.as !== 'Adam')).toEqual([]);
    // The tab starts afresh, as the keeper.
    await expect(page).toHaveURL(/:\d+\/$/);
  });
}

test('a save that failed and waits is not sent into the account switched to', async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install();
  await besideKeeper(page);
  let offline = true;
  await page.route(/\/rest\/v1\/rpc\/save_/, (route) =>
    offline ? route.abort() : route.fallback(),
  );
  const writes = writesOf(page);
  await startMorse(page);
  await playMorse(page, skipPause(page));
  await expect(page.getByText(/couldn’t be saved/)).toBeVisible();
  await switchesElsewhere(page, true);
  offline = false;
  if (await stillThere(page, '/signal-tower')) {
    await page.getByRole('button', { name: /Next run|Meet U/ }).click();
    for (const c of 'KMKMKK')
      await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
    await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 20_000 });
  }
  await page.waitForTimeout(500);
  expect(writes.filter((w) => w.as !== 'Adam')).toEqual([]);
});

// A tab that hasn't heard yet: asleep on a phone, or a message still on its way.
test('a tab that has not heard of the switch sends nothing under it, and starts afresh', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await besideKeeper(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined });
  });
  const writes = writesOf(page);
  await startMorse(page);
  await switchesElsewhere(page);
  await page.getByRole('button', { name: 'I’ve got it' }).click();
  // Ten answers, and the letter met is saved.
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
    await page.getByRole('button', { name: 'K', exact: true }).click();
    await skipPause(page)();
  }
  await expect(page).toHaveURL(/:\d+\/$/);
  expect(writes.filter((w) => w.as !== 'Adam')).toEqual([]);
});

test('a round in play is kept while the account stays the same', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await besideKeeper(page);
  await page.route(/\/auth\/v1\/token\?grant_type=refresh_token/, (route) =>
    route.fulfill({ json: fakeSession() }),
  );
  const writes = writesOf(page);
  await startMorse(page);
  const comesBack = () => page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await comesBack();
  // The token has run out: coming back refreshes it.
  const refreshed = page.waitForRequest(/grant_type=refresh_token/);
  await page.evaluate((k) => {
    const s = JSON.parse(localStorage.getItem(k) ?? '{}');
    localStorage.setItem(k, JSON.stringify({ ...s, expires_at: 1 }));
  }, CURRENT);
  await comesBack();
  await refreshed;
  // Another tab of the same account opens, and changes the password.
  const other = await page.context().newPage();
  await besideKeeper(other);
  await other.goto('/settings');
  await other.getByRole('button', { name: 'Password', exact: true }).click();
  await other.getByLabel('New password', { exact: true }).fill('a new long password');
  await other.getByLabel('Confirm password', { exact: true }).fill('a new long password');
  await other.getByRole('button', { name: 'Save new password' }).click();
  await expect(other.getByText(/password (is )?(changed|saved)/i)).toBeVisible();
  await page.bringToFront();
  await page.waitForTimeout(1000);
  await playMorse(page, skipPause(page)); // still on the first letter's card
  await expect.poll(() => writes.some((w) => w.what === 'save_session')).toBe(true);
  expect(writes.filter((w) => w.as !== 'Adam')).toEqual([]);
});

test('two tabs that switch back and forth each start afresh once a time', async ({ page }) => {
  await besideKeeper(page);
  await page.goto('/settings');
  const other = await page.context().newPage();
  await besideKeeper(other);
  await other.goto('/settings');
  const loads = [0, 0];
  [page, other].forEach((tab, i) => tab.on('load', () => loads[i]++));
  const settings = async (tab: Page) => {
    await tab.bringToFront();
    const gear = tab.getByRole('link', { name: 'Settings', exact: true });
    if (await gear.isVisible()) await gear.click();
    return tab.getByRole('button', { name: /^Switch to/ });
  };
  for (const [tab, into] of [
    [page, KEEPER_ID],
    [other, ADAM],
    [page, KEEPER_ID],
    [other, ADAM],
  ] as const) {
    await (await settings(tab)).click();
    await expect.poll(() => who(tab)).toBe(into);
    await tab.waitForTimeout(1500); // both settle
  }
  expect(loads).toEqual([4, 4]);
});
