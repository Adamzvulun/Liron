import { heldEnter } from './second-tap.ts';
import type { Page } from '@playwright/test';
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  STARTER,
  type Layout,
} from '../../src/core/home/layout.ts';
import {
  aMoment,
  at,
  BARE,
  button,
  diamond,
  diamonds,
  editing,
  lift,
  piece,
  press,
  said,
  stands,
  steppedBack,
  tapCell,
} from './decorating.ts';
import { expect, expectCrash, test } from './fixtures.ts';
import { signedIn, type Extras } from './fake-supabase.ts';

const CHAIR: Layout = { ...BARE, pieces: [...BARE.pieces, at('home-chair', 2, 6)] };

const UNSURE = 'Your room may not be saved yet. Check your connection.';

const toSquare = (page: Page) => page.getByRole('link', { name: '← Back to the square' });

// What the full check and the later plays found in Your House, its roof and the Wardrobe
// (#1417, #1441, #1387, #1418, #1458, #1411).

const OWNED = FURNITURE_PIECES.map((d) => d.id);
const LOST_ROOM = 'Your last changes to the room couldn’t be saved.';

async function furnished(page: Page) {
  // The figure comes with the room; a bare roof has no piece to wait for.
  await expect(page.locator('.corner__scene [data-part="legL"]').first()).toBeVisible();
  await expect(page.locator('.corner__loading')).toHaveCount(0);
}

/**
 * The house, opened from the square, so Back has somewhere to go. `before` adds a route of the
 * test's own: after the fake server's, so that it is asked first.
 */
async function house(page: Page, extras: Extras = {}, hash = '', before?: () => Promise<unknown>) {
  await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER, ...extras });
  await before?.();
  await page.goto('/');
  await page.goto(`/house${hash}`);
  await furnished(page);
}

async function enter(page: Page) {
  await button(page, 'Decorate').click();
  await expect(diamonds(page).first()).toBeVisible();
}

/** Holds every answer to `url` (of this method) until called with how it went. */
async function hold(page: Page, url: string, method = 'POST') {
  const waiting: ((ok: boolean) => void)[] = [];
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    const ok = await new Promise<boolean>((done) => waiting.push(done));
    if (ok) await route.fallback();
    else await route.fulfill({ status: 500, json: { message: 'boom' } });
  });
  /** Answers the `n`th request, and waits until the page has it. */
  return async (ok: boolean, n = 0) => {
    await expect.poll(() => waiting.length).toBeGreaterThan(n);
    const done = page.waitForResponse(
      (r) => r.request().method() === method && r.url().includes(url.replaceAll('*', '')),
    );
    waiting[n]?.(ok);
    await (await done).finished();
  };
}
const holdSave = (page: Page) => hold(page, '**/rest/v1/rpc/save_home');

async function moveChest(page: Page, isMobile: boolean) {
  await enter(page);
  await lift(page, isMobile, STARTER, 'home:chest');
  await tapCell(page, isMobile, [6, 7]);
  await expect(said(page, 'Set down the travel chest.')).toBeVisible();
}

/** Done with no answer yet, then Back twice: out of Decorate while the save goes on. */
async function doneAndLeave(page: Page) {
  await button(page, 'Done').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.deco__say')).toContainText('is still being saved');
  await steppedBack(page);
  await page.goBack();
  await expect(button(page, 'Decorate')).toBeVisible();
}

/** The roof's read: held until called, or failing. */
async function roofRead(page: Page, fails = false) {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let down = true;
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    const { p_room } = route.request().postDataJSON() as { p_room?: string };
    if (p_room !== 'roof' || !down) return route.fallback();
    if (fails) return route.fulfill({ status: 500, json: {} });
    await held;
    return route.fallback();
  });
  return () => {
    down = false;
    release();
  };
}

test('A: while only the roof is still being read, the room says so and can be decorated (#1417)', async ({
  page,
}) => {
  let answer = () => {};
  await house(page, {}, '', async () => (answer = await roofRead(page)));
  const line = page.getByText(/(roof.*(still|loading|reading)|(still|loading|reading).*roof)/i);
  await expect(line).toBeVisible();
  await enter(page);
  await button(page, 'Cancel').click();
  answer();
  await expect(button(page, 'The roof…')).toBeVisible();
  await expect(line).toHaveCount(0);
  // A roof that can’t be read is said, with a way to try again.
  await page.unrouteAll();
  await house(page, {}, '', async () => (answer = await roofRead(page, true)));
  await expect(page.getByText(/Couldn’t read your roof/)).toBeVisible();
  await expect(button(page, 'Decorate')).toBeVisible();
  const again = page.getByRole('button', { name: /try again|reload/i });
  await expect(again).toBeVisible();
  answer();
  await again.click();
  await expect(button(page, 'The roof…')).toBeVisible();
});

test('Back after Forward out of Decorate is not a dead press (#1441)', async ({ page }) => {
  await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER });
  await page.goto('/');
  await page
    .getByRole('link', { name: /Your House/ })
    .first()
    .click();
  await furnished(page);
  await enter(page);
  await page.goBack();
  await expect(button(page, 'Decorate')).toBeVisible();
  // Forward lands on the entry Decorate left, and is sent back: two steps, both waited for.
  await page.evaluate(() => {
    const w = window as { steps?: number };
    w.steps = 0;
    window.addEventListener('popstate', () => (w.steps = (w.steps ?? 0) + 1));
  });
  await page.goForward();
  await page.waitForFunction(() => (window as { steps?: number }).steps === 2);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test.describe('E: the room shows what is being saved (#1441)', () => {
  test('after leaving Decorate, and goes back with a line if the save fails', async ({
    page,
    isMobile,
  }) => {
    await house(page);
    await moveChest(page, isMobile);
    const answer = await holdSave(page);
    await doneAndLeave(page);
    await stands(page, 'home:chest', [6, 6]);
    await answer(false);
    await expect(said(page, LOST_ROOM)).toBeVisible();
    await stands(page, 'home:chest', [9, 3]);
  });

  for (const from of ['room', 'roof'] as const) {
    test(`a piece set out in the ${from} isn’t offered in the other place meanwhile`, async ({
      page,
      isMobile,
    }) => {
      await house(
        page,
        { home: STARTER, roof: ROOF_STARTER },
        from === 'roof' ? '#roof' : undefined,
      );
      await enter(page);
      await button(page, 'Pick up the chair').click();
      await tapCell(page, isMobile, [6, 7]);
      await expect(said(page, 'Set down the chair.')).toBeVisible();
      await holdSave(page);
      await doneAndLeave(page);
      await button(page, from === 'room' ? 'Up to the roof' : 'Down to your room').click();
      await enter(page);
      // Another thing is in the tray, so it is read before the chair is looked for.
      await expect(button(page, 'Pick up the cushion')).toBeVisible();
      await expect(button(page, 'Pick up the chair')).toHaveCount(0);
    });
  }
});

const movedChest: Layout = {
  ...STARTER,
  pieces: STARTER.pieces.map((p) => (p.id === 'home:chest' ? at(p.id, 6, 6) : p)),
};

test('M1: while “Saving…”, neither the room nor the piece in your hand takes a move (#1441)', async ({
  page,
  isMobile,
}) => {
  await house(page);
  await moveChest(page, isMobile);
  await lift(page, isMobile, movedChest, 'home:chest');
  const answer = await holdSave(page);
  await button(page, 'Done').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  const line = await page.locator('.deco__say').innerText();
  /** By its place on the screen: what is inert takes no click of Playwright’s own. */
  const tap = async (name: string) => {
    const target = page.locator('.deco__side button', { hasText: name });
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error(`no ${name}`);
    await aMoment(page);
    await press(page, isMobile, [box.x + box.width / 2, box.y + box.height / 2]);
  };
  const unchanged = async () => {
    await aMoment(page);
    await expect(page.locator('.deco__say')).toHaveText(line);
    await expect(button(page, 'Put it back')).toBeVisible();
    await stands(page, 'home:chest', [6, 6]);
  };
  // Each looks and reads as waiting, keeps the focus it is given, and stays where it was.
  const art = (name: string) =>
    button(page, name).evaluate((el) => getComputedStyle(el).borderImageSource);
  for (const name of ['Store the travel chest', 'Put it back', 'Pick up the chair']) {
    await expect(button(page, name)).toBeDisabled();
    // Drawn as Cancel is, which waits too.
    expect(await art(name)).toBe(await art('Cancel'));
  }
  await button(page, 'Put it back').focus();
  await page.keyboard.press('Enter');
  await unchanged();
  await expect(button(page, 'Put it back')).toBeFocused();
  await tap('Pick up the chair');
  await unchanged();
  await tap('Store the travel chest');
  await unchanged();
  await page.locator('.corner__room').focus();
  await page.keyboard.press('ArrowLeft');
  await unchanged();
  await page.keyboard.press('Escape');
  await unchanged();
  await tapCell(page, isMobile, [5, 7]);
  await unchanged();
  await answer(true);
  await expect(button(page, 'Decorate')).toBeVisible();
});

test('I: a piece that fails to load is said in the Wardrobe, with a way to try again (#1418)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], { owned: ['tarboosh'] });
  let down = true;
  await page.route('**/assets/tarboosh*.json', (route) =>
    down ? route.abort() : route.fallback(),
  );
  await page.goto('/house#wardrobe');
  const panel = page.getByRole('dialog', { name: 'Wardrobe' });
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  const mirror = panel.locator('.wardrobe__figure');
  await expect(mirror.locator('[data-part="legL"]')).toBeAttached();
  const before = await mirror.innerHTML();
  await panel.locator('label', { hasText: /tarboosh/i }).click();
  await expect(panel.getByText(/couldn’t (be )?load/i)).toBeVisible();
  const again = panel.getByRole('button', { name: /try again|reload/i });
  await expect(again).toBeVisible();
  down = false;
  await again.click();
  await expect(panel.getByText(/couldn’t (be )?load/i)).toHaveCount(0);
  await expect.poll(() => mirror.innerHTML()).not.toBe(before);
});

test('K: the house that couldn’t open offline has a way back to the square (#1411)', async ({
  page,
  context,
}) => {
  // The house's code fails on purpose: the card below is what a player gets.
  expectCrash();
  await signedIn(page);
  await page.goto('/');
  const door = page.getByRole('link', { name: /Your House/ }).first();
  await expect(door).toBeVisible();
  await context.setOffline(true);
  await door.click();
  await expect(page.getByRole('alert').filter({ hasText: 'couldn’t open' })).toBeVisible();
  const back = page
    .getByRole('link', { name: /Back to the square/ })
    .or(page.getByRole('button', { name: /Back to the square/ }));
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(door).toBeVisible();
});

test('D: a roof purchase with no answer says so after 10 seconds (#1417)', async ({ page }) => {
  await page.clock.install();
  await house(page, { gems: 50 });
  const answer = await hold(page, '**/rest/v1/rpc/open_roof');
  await button(page, 'The roof…').click();
  const offer = page.locator('.corner__offer');
  await offer.getByRole('button', { name: /^Open the roof for/ }).click();
  await expect(button(page, 'Opening…')).toBeDisabled();
  await page.clock.runFor(10_000);
  await expect(page.getByText(/No answer came/)).toBeVisible();
  await expect(button(page, 'Opening…')).toHaveCount(0);
  await expect(page.getByText(/couldn’t|failed/i)).toHaveCount(0);
  // Late, the answer still counts.
  await answer(true);
  await expect(page.getByRole('heading', { name: 'Your roof', exact: true })).toBeVisible();
});

test('F: a save landing late leaves the focus on “Back to the square” (#1441)', async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  await house(page);
  await moveChest(page, isMobile);
  const answer = await holdSave(page);
  await button(page, 'Done').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  await page.clock.runFor(10_000);
  await expect(page.locator('.deco__say')).toHaveText(UNSURE);
  await toSquare(page).focus();
  await answer(true);
  await expect(editing(page)).toHaveCount(0);
  await aMoment(page);
  await expect(toSquare(page)).toBeFocused();
});

test('H: a tray button can be seen whole at 320 × 180, 400% zoom (#1387)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 180 });
  await house(page);
  await enter(page);
  const first = button(page, 'Pick up the chair');
  await first.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(first).toBeInViewport({ ratio: 0.99 });
});

// The double press that happened was on Store (#1458).
test('J: Enter held on “Store the chair” does it once (#1458)', async ({ page }) => {
  await house(page, { home: CHAIR });
  await enter(page);
  await diamond(page, [2, 6]).press('Enter');
  await expect(button(page, 'Store the chair')).toBeVisible();
  await heldEnter(page, button(page, 'Store the chair'));
  // Nothing is in the hand again.
  await expect(button(page, 'Put it back')).toHaveCount(0);
  await expect(button(page, 'Pick up the chair')).toBeVisible();
  await expect(piece(page, 'home-chair')).toHaveCount(0);
});

// Group 3: it is on the live site (2.8.0's notes, “Known, and left”).
test('a piece of your look that is slow or fails to load is said in the room, and tried again (#1694)', async ({
  page,
}) => {
  await page.clock.install();
  await signedIn(page, [], [], null, [], {
    owned: ['tarboosh'],
    avatar: { build: 'average', gear: { torso: 'tunic', head: 'tarboosh' } },
  });
  // The hat's file: held, then failing, then there.
  let hat: 'held' | 'down' | 'up' = 'held';
  let asked = 0;
  let fail = () => {};
  const failed = new Promise<void>((done) => (fail = done));
  await page.route('**/assets/tarboosh*.json', async (route) => {
    asked += 1;
    if (hat === 'up') return route.fallback();
    if (hat === 'held') await failed;
    await route.abort();
  });
  await page.goto('/house');
  await expect(button(page, 'In this room')).toBeVisible();
  const line = (words: RegExp) =>
    page.getByRole('status').or(page.getByRole('alert')).filter({ hasText: words });
  const slow =
    /your (look|figure)\b.*\b(still|loading)|\b(still|loading)\b.*\byour (look|figure)\b/i;
  await expect.soft(line(slow), 'while the hat is on its way').toBeVisible();
  hat = 'down';
  fail();
  const lost = /\b(look|figure)\b.*couldn’t (be )?load/i;
  await expect(line(lost)).toBeVisible();
  await expect(line(slow)).toHaveCount(0);
  const again = page.getByRole('button', { name: /try again/i });
  await expect(again).toBeVisible();
  const figure = page.locator('.corner__scene g[data-facing]:not([data-friend])');
  await expect(figure.locator('[data-part="legL"]')).toBeAttached();
  const hatless = await figure.innerHTML();
  // The page's own next try waits for a clock that stands still: only the button asks now.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  let before = asked;
  await again.click();
  await expect.poll(() => asked).toBeGreaterThan(before);
  await expect(line(lost)).toBeVisible();
  hat = 'up';
  before = asked;
  await again.press('Enter');
  await expect.poll(() => asked).toBeGreaterThan(before);
  await expect(line(lost)).toHaveCount(0);
  await expect(again).toHaveCount(0);
  await expect.poll(() => figure.innerHTML()).not.toBe(hatless);
  // The keyboard isn't dropped with the button.
  await expect(page.locator('body')).not.toBeFocused();
});
