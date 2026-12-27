import type { Locator, Page } from '@playwright/test';
import { STARTER } from '../../src/core/home/layout.ts';
import { aMoment } from './decorating.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, signedIn, type Extras } from './fake-supabase.ts';

// The browser's Back and a phone's Back gesture close the window open in Your House or the
// Market, before they leave the place (#1407). Every journey starts on the square, so there is
// always somewhere further back to fall to.

const UNSAVED =
  'Your new look isn’t saved. Press Save my look to keep it, or go back again to leave without it.';
const BASMA = '00000000-0000-0000-0000-0000000000b2';

const WINDOWS = [
  ['Wardrobe', 'Cupboard: open the wardrobe'],
  ['Trophies', 'Shelf: see your trophies'],
  ['Ledger', 'Desk: read your ledger'],
  ['Fellowship', 'Letterbox: open the Fellowship'],
] as const;
const [WARDROBE, , LEDGER] = WINDOWS;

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

const wayBack = (panel: Locator) => panel.getByRole('button', { name: '← Back to the room' });
const unsavedLine = (panel: Locator) => panel.getByRole('status').filter({ hasText: UNSAVED });
const pick = (panel: Locator, choice: string) =>
  panel.locator('label', { hasText: choice }).first().click();
const curls = (panel: Locator) => panel.getByRole('radio', { name: 'Curls' });

/** A second press before the screen can change. */
const pressTwice = (button: Locator) =>
  button.evaluate((el: HTMLElement) => {
    el.click();
    el.click();
  });

test.describe('Back with a window open in Your House (#1407)', () => {
  for (const [name, entry] of WINDOWS)
    test(`${name}: Back closes it and shows the room, again the square`, async ({ page }) => {
      await walkHome(page);
      // Twice: the second time round is as good as the first.
      for (let again = 0; again < 2; again++) {
        await openWindow(page, [name, entry]);
        await page.goBack();
        await inHouse(page);
        await focusOnOpener(page, entry);
      }
      await page.goBack();
      await onSquare(page);
    });

  for (const how of ['its way back', 'Escape'] as const)
    test(`closed by ${how}, one Back then leaves the house`, async ({ page }) => {
      await walkHome(page);
      for (const [name, entry] of [WARDROBE, LEDGER, WARDROBE]) {
        const panel = await openWindow(page, [name, entry]);
        if (how === 'Escape') await page.keyboard.press('Escape');
        else await wayBack(panel).click();
        await inHouse(page);
        await focusOnOpener(page, entry);
      }
      await pastDoubleTap(page);
      await page.goBack();
      await onSquare(page);
    });

  for (const [how, press] of [
    ['a double press', (b: Locator) => b.dblclick()],
    ['two presses before the screen changes', pressTwice],
  ] as const)
    test(`${how} on the way back of a window keeps you in the house`, async ({ page }) => {
      await walkHome(page);
      const panel = await openWindow(page, LEDGER);
      await press(wayBack(panel));
      await expect(dialogs(page)).toHaveCount(0);
      // Whatever a second step back would do has had its time.
      await pastDoubleTap(page);
      await inHouse(page);
      await page.goBack();
      await onSquare(page);
    });

  test('Forward after it opens no window, and the next Back leaves: no dead step', async ({
    page,
  }) => {
    await walkHome(page);
    await openWindow(page, LEDGER);
    await page.goBack();
    await inHouse(page);
    for (let again = 0; again < 2; again++) {
      await page.goForward();
      // Nothing on the screen changes, so only a player's pause can stand before the next press.
      await pastDoubleTap(page);
      await inHouse(page);
      await page.goBack();
      await onSquare(page);
      if (again === 0) {
        await page.goForward();
        await inHouse(page);
      }
    }
  });
});

test.describe('Back and a look that isn’t saved (#1407, #1398)', () => {
  test('the first Back asks, the next closes without saving, the third leaves', async ({
    page,
  }) => {
    const updates: unknown[] = [];
    await walkHome(page, {}, updates);
    const panel = await openWindow(page, WARDROBE);
    await pick(panel, 'Curls');
    await page.goBack();
    await expect(unsavedLine(panel)).toBeVisible();
    await expect(curls(panel)).toBeChecked();
    await expect(page).toHaveURL(/\/house$/);
    await aMoment(page);
    await page.goBack();
    await inHouse(page);
    await focusOnOpener(page, WARDROBE[1]);
    expect(updates).toEqual([]);
    const again = await openWindow(page, WARDROBE);
    await expect(curls(again)).not.toBeChecked();
    await page.goBack();
    await inHouse(page);
    await page.goBack();
    await onSquare(page);
  });

  test('two quick Backs never drop it', async ({ page }) => {
    await walkHome(page);
    const panel = await openWindow(page, WARDROBE);
    await pick(panel, 'Curls');
    // The second Back the moment the first has landed, well inside the half second.
    await page.evaluate(() => {
      let landed = 0;
      addEventListener('popstate', () => {
        if (++landed === 1) setTimeout(() => history.back());
        else document.documentElement.dataset.backs = 'two';
      });
      history.back();
    });
    await expect(page.locator('html[data-backs="two"]')).toBeAttached();
    await expect(page).toHaveURL(/\/house$/);
    await expect(unsavedLine(panel)).toBeVisible();
    await expect(curls(panel)).toBeChecked();
    await aMoment(page);
    await page.goBack();
    await inHouse(page);
    await page.goBack();
    await onSquare(page);
  });

  test('asked by Back, then closed by the way back: one Back leaves', async ({ page }) => {
    await walkHome(page);
    const panel = await openWindow(page, WARDROBE);
    await pick(panel, 'Curls');
    await page.goBack();
    await expect(unsavedLine(panel)).toBeVisible();
    await aMoment(page);
    await wayBack(panel).click();
    await inHouse(page);
    await pastDoubleTap(page);
    await page.goBack();
    await onSquare(page);
  });

  test('asked by Escape, Back closes it; a saved look closes at the first Back', async ({
    page,
  }) => {
    const updates: unknown[] = [];
    await walkHome(page, {}, updates);
    let panel = await openWindow(page, WARDROBE);
    await pick(panel, 'Curls');
    await page.keyboard.press('Escape');
    await expect(unsavedLine(panel)).toBeVisible();
    await aMoment(page);
    await page.goBack();
    await inHouse(page);
    expect(updates).toEqual([]);

    panel = await openWindow(page, WARDROBE);
    await pick(panel, 'Curls');
    await panel.getByRole('button', { name: 'Save my look' }).click();
    await expect(panel.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    await page.goBack();
    await inHouse(page);
    await page.goBack();
    await onSquare(page);
  });

  test('after a save that failed, Back still asks', async ({ page }) => {
    await walkHome(page);
    await page.route('**/rest/v1/profiles**', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 500, json: { message: 'no' } })
        : route.fallback(),
    );
    const panel = await openWindow(page, WARDROBE);
    await pick(panel, 'Curls');
    await panel.getByRole('button', { name: 'Save my look' }).click();
    await expect(
      panel.getByRole('status').filter({ hasText: 'Couldn’t save your look' }),
    ).toBeVisible();
    await page.goBack();
    await expect(unsavedLine(panel)).toBeVisible();
    await expect(curls(panel)).toBeChecked();
    await aMoment(page);
    await page.goBack();
    await inHouse(page);
    await page.goBack();
    await onSquare(page);
  });
});

test.describe('Back after a reload, an address or a link out (#1407)', () => {
  test('reloaded with the Wardrobe open, there is no dead step', async ({ page }) => {
    await walkHome(page);
    await openWindow(page, WARDROBE);
    await page.reload();
    await expect(scene(page)).toHaveAttribute('data-room', 'home', { timeout: 10_000 });
    await pastDoubleTap(page);
    // The plan allows either: the window comes back, or the room alone does.
    if (await dialogs(page).count()) {
      await page.goBack();
      await inHouse(page);
    }
    await page.goBack();
    await onSquare(page);
  });

  for (const reloaded of [false, true])
    test(`at #wardrobe${reloaded ? ', reloaded' : ''}, Back closes it, again the square`, async ({
      page,
    }) => {
      await signedIn(page);
      await page.goto('/');
      await onSquare(page);
      await page.goto('/house#wardrobe');
      const panel = page.getByRole('dialog', { name: 'Wardrobe' });
      await expect(panel).toBeVisible();
      await expect(page.locator('.room-panel--opening')).toHaveCount(0);
      if (reloaded) {
        await page.reload();
        await expect(panel).toBeVisible();
        await expect(page.locator('.room-panel--opening')).toHaveCount(0);
      }
      await page.goBack();
      await inHouse(page, /\/house(#wardrobe)?$/);
      await page.goBack();
      await onSquare(page);
    });

  test('to a friend’s house from a window, and a window there: each Back is one step', async ({
    page,
  }) => {
    await walkHome(page, {
      fellowship: { friends: [friendCard(BASMA, 'Basma')], homes: { [BASMA]: STARTER } },
    });
    const theirs = page.getByRole('group', { name: /^Basma’s room, seen from the corner/ });
    const visit = async () => {
      const panel = await openWindow(page, ['Fellowship', 'Letterbox: open the Fellowship']);
      await panel.getByRole('link', { name: 'Visit Basma’s house' }).click();
      await expect(theirs).toBeVisible({ timeout: 10_000 });
      await expect(dialogs(page)).toHaveCount(0);
    };
    await visit();
    await page.goBack();
    await inHouse(page);
    await pastDoubleTap(page);
    await page.goBack();
    await onSquare(page);

    // In again, over to their house, and a window of theirs.
    await enter(page, 'Your House');
    await inHouse(page);
    await visit();
    await pastDoubleTap(page);
    await button(page, 'In this room').click();
    // Their shelf, by whatever words the list gives it.
    const shelf = await inRoom(page)
      .getByRole('button', { name: /^Shelf:/ })
      .textContent();
    await openWindow(page, ['Basma’s trophies', String(shelf).trim()]);
    await page.goBack();
    await expect(dialogs(page)).toHaveCount(0);
    await expect(theirs).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/house/visit/${BASMA}$`));
    await focusOnOpener(page, String(shelf).trim());
    await page.goBack();
    await inHouse(page);
  });

  test('from the Market to your Wardrobe by its link: Back closes, again the Market', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 500 });
    await page.goto('/');
    await enter(page, 'Market');
    await inMarket(page);
    // Reached by a press: no price takes one in the first second (#1695).
    await page.waitForTimeout(1100);
    await button(page, 'Buy Red tarboosh for 60 gold').click();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
    // The link comes where the button was.
    await pastDoubleTap(page);
    await page.getByRole('link', { name: 'Try it on at your house' }).click();
    await expect(page).toHaveURL(/\/house#wardrobe$/);
    const panel = page.getByRole('dialog', { name: 'Wardrobe' });
    await expect(panel).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    await page.goBack();
    await inHouse(page, /\/house(#wardrobe)?$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/market$/);
    await expect(page.getByRole('button', { name: /^Buy Indigo dye/ })).toBeVisible();
  });
});

test.describe('Back and the roof’s offer (#1407)', () => {
  const ask = (page: Page) => page.getByRole('group', { name: 'Open the roof' });

  test('Back closes the offer, again the square', async ({ page }) => {
    await walkHome(page);
    for (let again = 0; again < 2; again++) {
      await pastDoubleTap(page);
      await button(page, 'The roof…').click();
      await expect(ask(page)).toBeVisible();
      await page.goBack();
      await expect(ask(page)).toHaveCount(0);
      await inHouse(page);
      await expect(button(page, 'The roof…')).toBeFocused();
    }
    await page.goBack();
    await onSquare(page);
  });

  for (const how of ['Not now', 'Escape', 'The roof…'] as const)
    test(`closed by ${how}, one Back then leaves the house`, async ({ page }) => {
      await walkHome(page);
      await pastDoubleTap(page);
      await button(page, 'The roof…').click();
      await expect(ask(page)).toBeVisible();
      if (how === 'Escape') await page.keyboard.press('Escape');
      else await button(page, how).click();
      await expect(ask(page)).toHaveCount(0);
      await pastDoubleTap(page);
      await inHouse(page);
      await page.goBack();
      await onSquare(page);
    });
});

// ---- The Market ----

const WARES = [
  ['Try it on', 'Red tarboosh', 'Your traveler wearing: Red tarboosh'],
  ['See it at home', 'Chair', 'A room with your wallpaper and floor, and: Chair'],
] as const;

/** `before` sets up what the Market reads as it opens. */
async function walkToMarket(page: Page, before?: () => Promise<unknown>) {
  await signedIn(page);
  await before?.();
  await page.goto('/');
  await enter(page, 'Market');
  await inMarket(page);
}

/** The ware's window with its picture in, and past its first moment. */
async function tryWare(page: Page, [words, name, described]: (typeof WARES)[number]) {
  await pastDoubleTap(page);
  await button(page, `${words}: ${name}`).click();
  const dialog = page.getByRole('dialog', { name });
  await expect(dialog.getByRole('img', { name: described })).toBeVisible({ timeout: 10_000 });
  await pastDoubleTap(page);
  return dialog;
}

const toWares = (dialog: Locator) =>
  dialog.getByRole('button', { name: 'Back to the wares', exact: true });

test.describe('Back with a window open in the Market (#1407)', () => {
  for (const ware of WARES) {
    const [words, name] = ware;
    const opener = `${words}: ${name}`;

    test(`${words} (${name}): Back shows the wares, again the square`, async ({ page }) => {
      await walkToMarket(page);
      for (let again = 0; again < 2; again++) {
        await tryWare(page, ware);
        await page.goBack();
        await inMarket(page);
        await expect(button(page, opener)).toBeFocused();
      }
      await page.goBack();
      await onSquare(page);
    });

    test(`${words} (${name}): Forward opens nothing, and the next Back leaves`, async ({
      page,
    }) => {
      await walkToMarket(page);
      await tryWare(page, ware);
      await page.goBack();
      await inMarket(page);
      await page.goForward();
      // As above: nothing on the screen changes.
      await pastDoubleTap(page);
      await inMarket(page);
      await page.goBack();
      await onSquare(page);
    });
  }

  for (const [how, close] of [
    ['its button', (d: Locator) => toWares(d).click()],
    ['Escape', (d: Locator) => d.page().keyboard.press('Escape')],
    ['a double press', (d: Locator) => toWares(d).dblclick()],
    ['two presses before the screen changes', (d: Locator) => pressTwice(toWares(d))],
  ] as const)
    test(`closed by ${how}, one Back then leaves the Market`, async ({ page }) => {
      await walkToMarket(page);
      for (const ware of WARES) {
        await close(await tryWare(page, ware));
        await expect(dialogs(page)).toHaveCount(0);
        // Whatever a second step back would do has had its time.
        await pastDoubleTap(page);
        await inMarket(page);
      }
      await page.goBack();
      await onSquare(page);
    });

  test('with your room unread, Back still closes “See it at home”', async ({ page }) => {
    // Routed after the fake server's, so it answers first.
    await walkToMarket(page, () =>
      page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/my_home`, (route) =>
        route.fulfill({ status: 500, json: { message: 'no' } }),
      ),
    );
    // The line is in before the press: it moves the wares down.
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await pastDoubleTap(page);
    await button(page, 'See it at home: Chair').click();
    const dialog = page.getByRole('dialog', { name: 'Chair' });
    await expect(dialog.getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.goBack();
    await inMarket(page);
    await page.goBack();
    await onSquare(page);
  });
});
