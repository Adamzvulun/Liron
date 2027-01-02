import type { Locator, Page } from '@playwright/test';
import itemData from '../../content/core/items.json' with { type: 'json' };
import homeData from '../../content/core/home.json' with { type: 'json' };
import { button, diamonds, piece, said, tapCell } from './decorating.ts';
import { enter, expect, pastDoubleTap, test } from './fixtures.ts';
import {
  CHESTS_FOR_SALE,
  FAKE_SUPABASE_URL,
  signedIn,
  STALL,
  TODAY,
  WALLET,
  type Extras,
} from './fake-supabase.ts';

// Rare things at the Market (#1910): eight grand pieces for the house, there every day.

/** As `market_today` lists them (#1909): dearest first, then by id. */
const RARE = itemData.items
  .flatMap((i) => {
    const { kind, price } = i.data as { kind?: string; price?: number };
    return kind === 'treasure' ? [{ id: i.id, price: price as number }] : [];
  })
  .sort((a, b) => b.price - a.price || a.id.localeCompare(b.id))
  .map((r) => {
    const { name, line } = homeData.items.find((i) => i.id === r.id)?.data as {
      name: string;
      line: string;
    };
    return { ...r, line, name: name.charAt(0).toUpperCase() + name.slice(1) };
  });
const rare = (id: string) => RARE.find((r) => r.id === id) as (typeof RARE)[number];
const [FOUNTAIN, BED, DIVAN, SCREEN, LEMON, LOOM] = [
  'home-fountain',
  'home-canopy-bed',
  'home-divan',
  'home-screen',
  'home-lemon-tree',
  'home-loom',
].map(rare);

/** "1,940" or "1940". */
const num = (n: number) => n.toLocaleString('en-US').replace(',', ',?');
const short = (price: number, gold: number) => new RegExp(`${num(price - gold)} more gold`);

const board = (page: Page) => page.getByRole('region', { name: 'Rare things', exact: true });
const thing = (page: Page, r: { name: string }) =>
  board(page).getByRole('listitem').filter({ hasText: r.name });
const buy = (page: Page, r: { name: string }) =>
  thing(page, r).getByRole('button', { name: new RegExp(`^Buy ${r.name} for `) });
const look = (page: Page, r: { name: string }) =>
  thing(page, r).getByRole('button', { name: `See it at home: ${r.name}` });
/** The Market’s purse, on the wares’ board. */
const purse = (page: Page, gold: number) =>
  page
    .getByRole('region', { name: 'Today’s wares' })
    .getByText(`${gold.toLocaleString('en-US')} gold`, { exact: true });

/**
 * Signs in with the database’s half (#1909) answering by its contract. The gold and what is owned
 * are the fake’s own (`extras`), so the top bar and the house follow a buy. `down` answers no
 * read of the stall, and the next buy is done and its answer lost.
 */
async function shop(page: Page, gold: number) {
  const extras: Extras & { gold: number; owned: string[] } = { gold, owned: [] };
  await signedIn(page, [], [], null, [], extras);
  const state = { extras, asked: [] as string[], down: false };
  const rpc = (name: string) => `${FAKE_SUPABASE_URL}/rest/v1/rpc/${name}`;
  await page.route(rpc('market_today'), (route) => {
    if (state.down) return route.abort('internetdisconnected');
    const mine = (w: { id: string; price: number }) => ({
      ...w,
      owned: extras.owned.includes(w.id),
      affordable: extras.gold >= w.price,
    });
    return route.fulfill({
      json: {
        day: TODAY.day,
        wares: STALL.map(mine),
        chests: { left: 3, kinds: CHESTS_FOR_SALE },
        rare: RARE.map(({ id, price }) => ({
          ...mine({ id, price }),
          kind: 'treasure',
          slot: null,
          rarity: 'epic',
        })),
      },
    });
  });
  await page.route(rpc('buy_item'), (route) => {
    const { p_item } = route.request().postDataJSON() as { p_item: string };
    state.asked.push(p_item);
    const ware = [...RARE, ...STALL].find((w) => w.id === p_item);
    const refused = !ware
      ? 'not for sale today'
      : extras.owned.includes(p_item)
        ? 'already owned'
        : extras.gold < ware.price
          ? 'too little gold'
          : null;
    if (refused || !ware)
      return route.fulfill({ status: 400, json: { code: '22023', message: refused } });
    extras.gold -= ware.price;
    extras.owned.push(p_item);
    if (state.down) return route.abort('connectionreset');
    const wallet = { gold: extras.gold, gems: WALLET.gems, streak_shields: 0 };
    return route.fulfill({ json: { item: p_item, wallet } });
  });
  return state;
}

/**
 * A double tap’s second, on what has moved under the finger: `next` is tapped in the page the
 * moment `words` are on it. Returns whether `next` could be pressed then.
 */
async function secondTapOn(page: Page, next: Locator, words: string) {
  await page.evaluate(
    ({ el, words }) => {
      const b = el as HTMLButtonElement;
      const seen = new MutationObserver(() => {
        if (!document.body.textContent.includes(words)) return;
        seen.disconnect();
        const { x, y, width, height } = b.getBoundingClientRect();
        const at = { clientX: x + width / 2, clientY: y + height / 2 };
        const tap = { ...at, bubbles: true, cancelable: true, detail: 1 };
        Object.assign(window, { tappedLive: b.isConnected && !b.disabled });
        b.dispatchEvent(new MouseEvent('mousedown', tap));
        b.dispatchEvent(new MouseEvent('click', tap));
      });
      seen.observe(document.body, { subtree: true, childList: true, characterData: true });
    },
    { el: await next.elementHandle(), words },
  );
  return () => page.evaluate(() => (window as unknown as { tappedLive?: boolean }).tappedLive);
}

/** A picture in there, once all of its files are in. */
async function drawing(within: Locator, id: string) {
  const picture = within.locator(`svg:has(image[data-piece="${id}"])`);
  await picture.scrollIntoViewIfNeeded();
  await expect(picture.locator('g[visibility]')).toHaveCount(0);
  await expect(picture).toBeVisible();
  return picture;
}

/** How many px the piece, or you beside it, reaches out of its picture. */
const cutOff = (picture: Locator, part: string) =>
  picture.locator(part).evaluate((el) => {
    const a = el.getBoundingClientRect();
    const b = (el.closest('svg') as SVGSVGElement).getBoundingClientRect();
    return Math.max(b.left - a.left, b.top - a.top, a.right - b.right, a.bottom - b.bottom);
  });

test.describe('rare things at the Market (#1910)', () => {
  test('one is looked at, bought and set down at home, and is still there', async ({
    page,
    isMobile,
  }) => {
    const state = await shop(page, 1060);
    await page.goto('/');
    await enter(page, 'Market');

    await expect(board(page).getByRole('heading', { name: 'Rare things' })).toBeVisible();
    await expect(board(page)).toContainText('Always here. Save up for the one you want.');
    const chests = await page.getByRole('region', { name: 'Chests', exact: true }).boundingBox();
    const under = await board(page).boundingBox();
    if (!chests || !under) throw new Error('a board is not on the screen');
    expect(under.y, 'under the chests').toBeGreaterThanOrEqual(chests.y + chests.height);

    const each = board(page).getByRole('listitem');
    await expect(each).toHaveCount(8);
    for (const [i, r] of RARE.entries()) {
      await expect(each.nth(i)).toContainText(r.name);
      await expect(each.nth(i)).toContainText(r.line);
      await expect(buy(page, r)).toContainText(new RegExp(num(r.price)));
      if (r.price > 1060) {
        await expect(buy(page, r)).toBeDisabled();
        await expect(thing(page, r)).toContainText(short(r.price, 1060));
      } else {
        await expect(buy(page, r)).toBeEnabled();
        await expect(thing(page, r)).not.toContainText('more gold');
      }
    }

    // Too dear, and still to be seen in your own room with you beside it.
    await look(page, FOUNTAIN).click();
    const dialog = page.getByRole('dialog', { name: FOUNTAIN.name });
    await expect((await drawing(dialog, FOUNTAIN.id)).locator('[data-you]')).toBeAttached();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(look(page, FOUNTAIN)).toBeFocused();

    await pastDoubleTap(page);
    await buy(page, LEMON).click();
    await expect(board(page).getByText(`${LEMON.name} is yours.`)).toBeVisible();
    await expect(board(page)).toContainText('At your house, press Decorate.');
    await expect(buy(page, LEMON)).toHaveCount(0);
    // The keyboard stays on that thing.
    await expect
      .poll(() => thing(page, LEMON).evaluate((li) => li.contains(document.activeElement)))
      .toBe(true);
    await expect(purse(page, 60)).toBeVisible();
    // The others follow the purse.
    await expect(buy(page, LOOM)).toBeDisabled();
    await expect(thing(page, LOOM)).toContainText(short(LOOM.price, 60));
    expect(state.asked).toEqual([LEMON.id]);

    // No load on the way: the house knows at once.
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await enter(page, 'Your House');
    await button(page, 'Decorate').click();
    await button(page, 'Pick up the lemon tree').click();
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, 'Set down the lemon tree.')).toBeVisible();
    await button(page, 'Done').click();
    await expect(diamonds(page)).toHaveCount(0);
    await expect(piece(page, LEMON.id)).toBeVisible();
    await expect.poll(() => JSON.stringify(state.extras.home)).toContain(LEMON.id);

    await page.goto('/market');
    await expect(thing(page, LEMON)).toContainText(/\byours\b/i);
    await expect(thing(page, LEMON)).not.toContainText(new RegExp(num(LEMON.price)));
    await expect(buy(page, LEMON)).toHaveCount(0);
    await page.goto('/house');
    await expect(piece(page, LEMON.id)).toBeVisible();
  });

  test(
    'a second tap buys nothing else, and a lost answer takes the gold once',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a double tap is a finger’s; one run is enough');
      const state = await shop(page, 5000);
      await page.goto('/market');
      await expect(buy(page, SCREEN)).toBeEnabled();
      await page.waitForLoadState('networkidle');

      const live = await secondTapOn(page, buy(page, LEMON), `${SCREEN.name} is yours.`);
      await buy(page, SCREEN).tap();
      await expect(board(page).getByText(`${SCREEN.name} is yours.`)).toBeVisible();
      await expect.poll(live, 'or the second tap proved nothing').toBe(true);
      await pastDoubleTap(page);
      expect(state.asked).toEqual([SCREEN.id]);

      // The connection goes as the gold is taken: no answer, and the board can’t be read.
      state.down = true;
      await buy(page, LEMON).tap();
      await expect(
        board(page).getByText('We couldn’t reach the Market. Check your connection and try again.'),
      ).toBeVisible();
      state.down = false;
      await pastDoubleTap(page);
      await buy(page, LEMON).tap();
      await expect(thing(page, LEMON)).toContainText(/\byours\b|already have/i);
      await expect(buy(page, LEMON)).toHaveCount(0);
      await expect(purse(page, 5000 - SCREEN.price - LEMON.price)).toBeVisible();
      expect(state.asked).toEqual([SCREEN.id, LEMON.id, LEMON.id]);
      expect(state.extras.owned).toEqual([SCREEN.id, LEMON.id]);
    },
  );

  test('another tab spent the gold: plain words, and the board is read again', async ({ page }) => {
    const state = await shop(page, 1060);
    await page.goto('/market');
    await expect(buy(page, LEMON)).toBeEnabled();

    state.extras.gold = 200;
    await buy(page, LEMON).click();
    await expect(
      board(page).getByRole('status').filter({ hasText: 'Not enough gold yet.' }),
    ).toBeVisible();
    await expect(buy(page, LEMON)).toBeDisabled();
    await expect(thing(page, LEMON)).toContainText(short(LEMON.price, 200));
    await expect(thing(page, FOUNTAIN)).toContainText(short(FOUNTAIN.price, 200));
    await expect(purse(page, 200)).toBeVisible();
    expect(state.asked).toEqual([LEMON.id]);
    expect(state.extras.owned).toEqual([]);
  });

  test(
    'at 320 px with large text, no price or word is cut, nor the two largest pieces',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'sets its own phone size; one run is enough');
      await page.setViewportSize({ width: 320, height: 640 });
      // Short of all eight, so each also says how much is missing.
      await shop(page, 30);
      await page.goto('/market');
      await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
      await expect(board(page).getByRole('button', { name: /^Buy/ })).toHaveCount(8);

      for (const b of await board(page).getByRole('button').all()) {
        const box = await b.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      const cut = await board(page).evaluate((el) =>
        [...el.querySelectorAll('*')]
          // A picture’s own insides reach past its frame by design.
          .filter((e) => !e.parentElement?.closest('svg'))
          .filter((e) => {
            const { left, right, width } = e.getBoundingClientRect();
            // A pixel-wide box is words for a screen reader alone.
            const spills = e.clientWidth > 1 && e.scrollWidth > e.clientWidth;
            return width > 1 && (left < 0 || right > innerWidth || spills);
          })
          .map((e) => `${e.getAttribute('class')}: ${e.textContent}`),
      );
      expect(cut).toEqual([]);

      for (const r of [BED, DIVAN]) {
        const small = await drawing(thing(page, r), r.id);
        expect(await cutOff(small, `image[data-piece="${r.id}"]`), r.name).toBeLessThanOrEqual(1);
        await look(page, r).tap();
        const dialog = page.getByRole('dialog', { name: r.name });
        const large = await drawing(dialog, r.id);
        for (const part of [`image[data-piece="${r.id}"]`, '[data-you]'])
          expect(await cutOff(large, part), `${r.name}: ${part}`).toBeLessThanOrEqual(1);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await pastDoubleTap(page);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      );
    },
  );
});
