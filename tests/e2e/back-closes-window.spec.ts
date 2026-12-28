import type { Locator, Page } from '@playwright/test';
import { aMoment } from './decorating.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn, type Extras } from './fake-supabase.ts';

// The browser's Back and a phone's Back gesture close the window open in Your House or the
// Market, before they leave the place (#1407). Every journey starts on the square, so there is
// always somewhere further back to fall to.

const UNSAVED =
  'Your new look isn’t saved. Press Save my look to keep it, or go back again to leave without it.';

const WARDROBE = ['Wardrobe', 'Cupboard: open the wardrobe'] as const;

test.beforeEach(async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 });
});

// ---- Where the player is ----

const scene = (page: Page) => page.locator('.corner__scene');
const dialogs = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function onSquare(page: Page) {
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: /^Your House: / })).toBeAttached();
  await expect(scene(page)).toHaveCount(0);
}

/** In your own house, the room in sight and no window over it. */
async function inHouse(page: Page, address = /\/house$/) {
  await expect(page).toHaveURL(address);
  await expect(scene(page)).toHaveAttribute('data-room', 'home', { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Your House' })).toBeAttached();
  await expect(dialogs(page)).toHaveCount(0);
}

async function inMarket(page: Page) {
  await expect(page).toHaveURL(/\/market$/);
  await expect(page.getByRole('button', { name: /^Buy Red tarboosh/ })).toBeAttached();
  await expect(dialogs(page)).toHaveCount(0);
}

/** A tap on a building of the square. */
async function enter(page: Page, place: 'Your House' | 'Market') {
  // An upright view hides a sign that isn't wholly in it (#1011): bring it in first.
  await page
    .locator('.city__plaque', { hasText: place })
    .evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
  await page.getByRole('link', { name: new RegExp(`^${place}: `) }).click();
}

async function walkHome(page: Page, extras: Extras = {}, updates: unknown[] = []) {
  await signedIn(page, updates, [], null, [], extras);
  await page.goto('/');
  await enter(page, 'Your House');
  await inHouse(page);
}

// ---- A window of the house ----

const inRoom = (page: Page) => page.getByRole('navigation', { name: 'In this room' });
const entryOf = (page: Page, entry: string | RegExp) =>
  inRoom(page).getByRole('button', { name: entry, exact: true });

/** Picked from “In this room”, and past its first moment, when it takes no press. */
async function openWindow(page: Page, [name, entry]: readonly [string, string | RegExp]) {
  // A tap on the spot just tapped, within half a second, is a double tap’s second (#1194).
  await pastDoubleTap(page);
  if (!(await inRoom(page).isVisible())) await button(page, 'In this room').click();
  await entryOf(page, entry).click();
  const panel = page.getByRole('dialog', { name });
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  return panel;
}

/** The focus is on what opened the window: its line in the list, or the list's button. */
async function focusOnOpener(page: Page, entry: string | RegExp) {
  const opener = (await inRoom(page).isVisible())
    ? entryOf(page, entry)
    : button(page, 'In this room');
  await expect(opener).toBeFocused();
}
const unsavedLine = (panel: Locator) => panel.getByRole('status').filter({ hasText: UNSAVED });
const pick = (panel: Locator, choice: string) =>
  panel.locator('label', { hasText: choice }).first().click();
const curls = (panel: Locator) => panel.getByRole('radio', { name: 'Curls' });

test('Back closes a window of the house and shows the room, again the square (#1407)', async ({
  page,
}) => {
  const [, entry] = WARDROBE;
  await walkHome(page);
  // Twice: the second time round is as good as the first.
  for (let again = 0; again < 2; again++) {
    await openWindow(page, WARDROBE);
    await page.goBack();
    await inHouse(page);
    await focusOnOpener(page, entry);
  }
  await page.goBack();
  await onSquare(page);
});

test('a look not saved, also after a failed save: Back asks, then closes without it (#1407, #1398)', async ({
  page,
}) => {
  await walkHome(page);
  let tried = 0;
  await page.route('**/rest/v1/profiles**', (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    tried++;
    return route.fulfill({ status: 500, json: { message: 'no' } });
  });
  const panel = await openWindow(page, WARDROBE);
  await pick(panel, 'Curls');
  await panel.getByRole('button', { name: 'Save my look' }).click();
  await expect(
    panel.getByRole('status').filter({ hasText: 'Couldn’t save your look' }),
  ).toBeVisible();
  await page.goBack();
  await expect(unsavedLine(panel)).toBeVisible();
  await expect(curls(panel)).toBeChecked();
  await expect(page).toHaveURL(/\/house$/);
  await aMoment(page);
  await page.goBack();
  await inHouse(page);
  await focusOnOpener(page, WARDROBE[1]);
  // Nothing was sent by closing it.
  expect(tried).toBe(1);
  await expect(curls(await openWindow(page, WARDROBE))).not.toBeChecked();
  await page.goBack();
  await inHouse(page);
  await page.goBack();
  await onSquare(page);
});

// ---- The Market ----

async function walkToMarket(page: Page) {
  await signedIn(page);
  await page.goto('/');
  await enter(page, 'Market');
  await inMarket(page);
}

test('Back closes a ware’s window in the Market, again the square (#1407)', async ({ page }) => {
  await walkToMarket(page);
  const tryIt = button(page, 'Try it on: Red tarboosh');
  for (let again = 0; again < 2; again++) {
    await pastDoubleTap(page);
    await tryIt.click();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(
      dialog.getByRole('img', { name: 'Your traveler wearing: Red tarboosh' }),
    ).toBeVisible({ timeout: 10_000 });
    await pastDoubleTap(page);
    await page.goBack();
    await inMarket(page);
    await expect(tryIt).toBeFocused();
  }
  await page.goBack();
  await onSquare(page);
});
