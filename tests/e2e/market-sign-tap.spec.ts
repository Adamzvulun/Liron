import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

/**
 * A tap aimed at the Market's sign never buys (#1695). The sign's second tap comes after the
 * square's half-second guard, when the Market is open and a price stands under the finger.
 * Names assumed: the sign's wooden board is .city__board, a ware .market__ware, its price's
 * button .market__buy, labeled “Buy <ware> for <price> gold”.
 */

/** `across` and `down`: a spot on the sign's board that a price comes under, from 0 to 1. */
const SIZES = [
  // Not the middle: the Red tarboosh's price ends 6 px short of it.
  { width: 375, height: 812, touch: true, across: 0.2, down: 0.5 },
  // Not the middle: the Chair's price ends a few pixels above it (“See it at home” is there).
  { width: 1280, height: 800, touch: false, across: 0.5, down: 0.15 },
  { width: 1280, height: 500, touch: false, across: 0.5, down: 0.5 },
];
type Size = (typeof SIZES)[number];

/** `on`: the price's button a finger or the Enter key pressed, if it was one. */
type Press = { on: string | null; at: number };
type Seen = Window & { presses: Press[]; shown: number[] };

/** A signed-in player with gold for any ware; says what was bought. */
async function player(page: Page) {
  await signedIn(page, [], [], null, [], { gold: 500 });
  // When each press came and when the wares showed, both on the page's own clock.
  await page.addInitScript(() => {
    const seen = window as unknown as Seen;
    seen.presses = [];
    seen.shown = [];
    const label = (el: Element | null | undefined) => el?.getAttribute('aria-label') ?? null;
    addEventListener(
      'pointerdown',
      (e) => {
        // By where the buttons stand, not by the target: a guard may let a press pass through.
        const under = [...document.querySelectorAll('.market__buy')].find((b) => {
          const r = b.getBoundingClientRect();
          return (
            e.clientX >= r.left &&
            e.clientX <= r.right &&
            e.clientY >= r.top &&
            e.clientY <= r.bottom
          );
        });
        seen.presses.push({ on: label(under), at: e.timeStamp });
      },
      true,
    );
    addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Enter') return;
        const button = (e.target as Element).closest('.market__buy');
        seen.presses.push({ on: label(button), at: e.timeStamp });
      },
      true,
    );
    let there = false;
    new MutationObserver(() => {
      const now = !!document.querySelector('.market__ware');
      if (now && !there) seen.shown.push(performance.now());
      there = now;
    }).observe(document, { subtree: true, childList: true });
  });
  const bought: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/buy_item'))
      bought.push((r.postDataJSON() as { p_item: string }).p_item);
  });
  return bought;
}

const lastPress = (page: Page) =>
  page.evaluate(() => (window as unknown as Seen).presses.at(-1) as Press);
const lastShown = (page: Page) =>
  page.evaluate(() => (window as unknown as Seen).shown.at(-1) as number);
/** The moment, on the page's clock. */
const until = (page: Page, at: number) => page.waitForFunction((t) => performance.now() >= t, at);
/** The wares of the visit number `visit` are out. */
const waresOut = (page: Page, visit = 1) =>
  page.waitForFunction((n) => (window as unknown as Seen).shown.length >= n, visit);

/** The square as it stays: the picture, the fonts, the bar's step and the signs. */
async function square(page: Page) {
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(page.getByRole('navigation', { name: 'Next on your road' })).toBeVisible();
  await expect(page.locator('.city__plaque')).toHaveCount(6);
  await page.evaluate(() => document.fonts.ready);
}

/** Opens the square and finds the spot on the Market's sign. */
async function atSign(page: Page, size: Size) {
  await square(page);
  const board = await page.locator('.city__place--market .city__board').boundingBox();
  if (!board) throw new Error('the Market’s sign is not on the screen');
  return { x: board.x + board.width * size.across, y: board.y + board.height * size.down };
}

/** A finger, or a mouse's single click: taps this far apart are no double click to a computer. */
const tap = (page: Page, size: Size, at: { x: number; y: number }) =>
  size.touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y);

/** The Market is open, the press was on a price, and nothing came of it. */
async function nothingBought(page: Page, bought: string[]) {
  await expect(page).toHaveURL(/\/market$/);
  expect((await lastPress(page)).on, 'the second tap landed on a price').toMatch(/^Buy /);
  // Long enough for a purchase to be asked for and shown.
  await page.waitForTimeout(600);
  expect(bought, 'the second tap on the sign bought a ware').toEqual([]);
  await expect(page.getByText('500 gold', { exact: true })).toBeVisible();
}

/** The sign tapped twice, `gap` ms apart (later only if the wares aren't out by then). */
async function signTwice(page: Page, size: Size, gap: number, visit = 1) {
  const at = await atSign(page, size);
  await tap(page, size, at);
  const first = (await lastPress(page)).at;
  await waresOut(page, visit);
  await until(page, first + gap);
  await tap(page, size, at);
  const second = (await lastPress(page)).at;
  expect(second - first).toBeGreaterThanOrEqual(gap);
  expect(second - (await lastShown(page)), 'soon after the wares showed').toBeLessThan(800);
}

for (const size of SIZES) {
  const by = `by ${size.touch ? 'finger' : 'mouse'} at ${size.width}x${size.height}`;

  test.describe(`the Market’s sign tapped twice, ${by} (#1695)`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(test.info().project.name !== (size.touch ? 'phone' : 'desktop'), 'its own size');
      await page.setViewportSize({ width: size.width, height: size.height });
    });

    for (const gap of [520, 900]) {
      test(`${gap} ms apart buys nothing`, async ({ page }) => {
        const bought = await player(page);
        await page.goto('/');
        await signTwice(page, size, gap);
        await nothingBought(page, bought);
      });
    }

    test('with a slow stall, soon after the wares first show, buys nothing', async ({ page }) => {
      const bought = await player(page);
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route('**/rest/v1/rpc/market_today', async (route) => {
        await held;
        await route.fallback();
      });
      await page.goto('/');
      const at = await atSign(page, size);
      await tap(page, size, at);
      const first = (await lastPress(page)).at;
      await expect(page.getByText('Setting out the wares…')).toBeVisible();
      // Long past any count that starts at the first tap.
      await until(page, first + 1500);
      answer();
      await waresOut(page);
      const shown = await lastShown(page);
      await until(page, shown + 400);
      await tap(page, size, at);
      const second = (await lastPress(page)).at;
      expect(shown - first).toBeGreaterThanOrEqual(1500);
      expect(second - shown).toBeGreaterThanOrEqual(400);
      expect(second - shown).toBeLessThan(800);
      await nothingBought(page, bought);
    });

    test('on a second visit, the stall already known, buys nothing', async ({ page }) => {
      const bought = await player(page);
      await page.goto('/');
      await tap(page, size, await atSign(page, size));
      await waresOut(page);
      await page.getByRole('link', { name: 'Back to the square' }).click();
      await expect(page).toHaveURL(/\/$/);
      await signTwice(page, size, 900, 2);
      await nothingBought(page, bought);
    });

    test('a price pressed 1.5 s after the wares show takes one press', async ({ page }) => {
      const bought = await player(page);
      await page.goto('/');
      const at = await atSign(page, size);
      await tap(page, size, at);
      await waresOut(page);
      await until(page, (await lastShown(page)) + 1500);
      // The same spot, now meant.
      await tap(page, size, at);
      expect((await lastPress(page)).on).toMatch(/^Buy /);
      await expect(page.getByText(/ is yours\.$/)).toBeVisible();
      expect(bought).toHaveLength(1);
    });
  });
}

test('by keyboard, Enter on the sign and then on a price buys at once (#1695)', async ({
  page,
}) => {
  const bought = await player(page);
  await page.goto('/');
  await square(page);
  await page.getByRole('link', { name: /^Market: / }).focus();
  await page.keyboard.press('Enter');
  await waresOut(page);
  const price = page.getByRole('button', { name: 'Buy Red tarboosh for 60 gold' });
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    if (await price.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(price).toBeFocused();
  await page.keyboard.press('Enter');
  const press = await lastPress(page);
  expect(press.on).toBe('Buy Red tarboosh for 60 gold');
  expect(press.at - (await lastShown(page)), 'as soon as it is reached').toBeLessThan(800);
  await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
  await expect(page.getByText('440 gold', { exact: true })).toBeVisible();
  expect(bought).toEqual(['tarboosh']);
});
