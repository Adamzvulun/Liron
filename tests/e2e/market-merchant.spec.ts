import type { Locator, Page } from '@playwright/test';
import { STARTER } from '../../src/core/home/layout.ts';
import { button, diamonds, piece, said, tabTo, tapCell } from './decorating.ts';
import { enter, expect, pastDoubleTap, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn, type Extras } from './fake-supabase.ts';
import { doublePress } from './second-tap.ts';

// The merchant's board at the Market (#1950, over the database of #1949): one of your things for
// one of his of the same price, and a fee in gold. One swap a day.

/** The words the issue leaves open, and the ones it gives. Change them here. */
const SAYS = {
  board: 'The merchant',
  rule: /one swap a day/i,
  ask: (fee: number) => `One of your things of the same price, and ${fee} gold.`,
  /** The button on each of his things, by the name a screen reader gets. */
  choose: (thing: string) => `Choose what to give for ${thing}`,
  /** The choosing list’s window. */
  chooser: (thing: string) => `Swap for ${thing}`,
  mine: 'What you give',
  worn: 'You’re wearing it.',
  placed: 'It stands in your house.',
  none: 'You have nothing of that price.',
  owned: /\bYours\b/,
  /** What you see of all three before the swap: its label, then its value. */
  give: (thing: string) => new RegExp(`You give:?\\s*${thing}`),
  get: (thing: string) => new RegExp(`You get:?\\s*${thing}`),
  fee: (gold: number) => new RegExp(`Fee:?\\s*${gold} gold`),
  swap: 'Swap',
  yours: (thing: string) => `${thing} is yours.`,
  done: 'The merchant is done for today.',
  already: 'You’ve already swapped today.',
  // As the Market’s other boards say them.
  gold: 'Not enough gold yet.',
  short: (n: number) => `${n} more gold`,
  noAnswer: 'No answer came. It may still have gone through.',
  unreached: 'We couldn’t reach the Market. Check your connection and try again.',
  undrawn: /couldn’t be loaded\. Check your connection\./,
  // Where to find it, and the way there: as the Market already says them.
  inTray: 'At your house, press Decorate. It’s under “In the tray”.',
  inWardrobe: 'In the Wardrobe, look under Gear, then Head.',
  placeIt: 'Place it in your room',
  tryIt: 'Try it on at your house',
};

/** Anything that hurries a player. */
const HURRY =
  /\d\s?(h|min|sec|hours?|minutes?|seconds?)\b|\d:\d\d|only today|today only|last chance|hurry|ends (in|soon)/i;

const board = (page: Page) => page.getByRole('region', { name: SAYS.board, exact: true });
/** One of his things, on its board. */
const thing = (page: Page, name: string) =>
  board(page)
    .getByRole('listitem')
    .filter({ has: page.getByText(name, { exact: true }) });
const choose = (page: Page, name: string) =>
  board(page).getByRole('button', { name: SAYS.choose(name), exact: true });
/** Every way to start a swap that can be pressed. */
const onOffer = (page: Page) =>
  board(page).getByRole('button', { name: /^Choose what to give/, disabled: false });
const chooser = (page: Page, name: string) =>
  page.getByRole('dialog', { name: SAYS.chooser(name), exact: true });
const mine = (window: Locator, name: string) =>
  window.getByRole('radio', { name: new RegExp(`^${name}\\b`) });
/** As a player picks one: by its name. */
const pick = (window: Locator, name: string) => window.getByText(name, { exact: true }).click();
const swap = (window: Locator) => window.getByRole('button', { name: SAYS.swap, exact: true });
const canSwap = (window: Locator) =>
  window.getByRole('button', { name: SAYS.swap, exact: true, disabled: false });
/** Words said where a screen reader hears them. */
const heard = (page: Page, words: string) =>
  page
    .getByRole('status')
    .or(page.getByRole('alert'))
    .filter({ hasText: words })
    .filter({ visible: true })
    .first();
/** The Market’s purse, on the wares’ board. */
const purse = (page: Page, gold: number) =>
  page
    .getByRole('region', { name: 'Today’s wares' })
    .getByText(`${gold.toLocaleString('en-US')} gold`, { exact: true });
const holdsFocus = (within: Locator) =>
  expect.poll(() => within.evaluate((el) => el.contains(document.activeElement))).toBe(true);
const onTheBody = (page: Page) => page.evaluate(() => document.activeElement === document.body);

async function seesAllThree(window: Locator, give: string, get: string, fee: number) {
  await expect(window).toContainText(SAYS.give(give));
  await expect(window).toContainText(SAYS.get(get));
  await expect(window).toContainText(SAYS.fee(fee));
}

/** Opens his thing’s choosing list and picks one of yours; Swap is not pressed. */
async function chooseFor(page: Page, get: string, give: string) {
  await expect(choose(page, get)).toBeEnabled();
  await pastDoubleTap(page);
  await choose(page, get).click();
  await pick(chooser(page, get), give);
  await expect(mine(chooser(page, get), give)).toBeChecked();
  await pastDoubleTap(page);
}

/** Signs in at a Market whose merchant answers by the database’s contract (#1949). */
async function shop(page: Page, extras: Extras, profileUpdates: unknown[] = []) {
  const state = { gold: 500, owned: [] as string[], merchant: {}, ...extras };
  await signedIn(page, profileUpdates, [], null, [], state);
  /** Every swap asked for, as “given>got”. */
  const sent: string[] = [];
  page.on('request', (r) => {
    if (!r.url().endsWith('/rpc/swap_item')) return;
    const { p_give, p_get } = r.postDataJSON() as { p_give: string; p_get: string };
    sent.push(`${p_give}>${p_get}`);
  });
  return { extras: state as Extras & typeof state, sent };
}

/** What is too small to press or cut at the sides, of what is in there. */
async function unfit(within: Locator) {
  const small: string[] = [];
  for (const b of await within.getByRole('button').all()) {
    const box = await b.boundingBox();
    if (box && (box.width < 44 || box.height < 44)) small.push(await b.innerText());
  }
  // What a finger presses for a choice is its label.
  for (const r of await within.getByRole('radio').all()) {
    const size = await r.evaluate((el) => {
      const label = (el as HTMLInputElement).labels?.[0];
      const { width, height } = (label ?? el).getBoundingClientRect();
      return { width, height };
    });
    if (size.width < 44 || size.height < 44) small.push(await r.evaluate((el) => el.outerHTML));
  }
  const cut = await within.evaluate((el) =>
    [...el.querySelectorAll('*')]
      // A picture’s own insides reach past its frame by design.
      .filter((e) => !e.parentElement?.closest('svg'))
      .filter((e) => {
        const { left, right, width } = e.getBoundingClientRect();
        // A pixel-wide box is words for a screen reader alone.
        const spills = e.clientWidth > 1 && e.scrollWidth > e.clientWidth;
        return width > 1 && (left < 0 || right > innerWidth || spills);
      })
      .map((e) => `${e.tagName}: ${e.textContent}`),
  );
  const sideways = await within.page().evaluate(() => document.documentElement.scrollWidth);
  return { small, cut, sideways: Math.max(0, sideways - 320) };
}
const FITS = { small: [], cut: [], sideways: 0 };

test.describe('the merchant at the Market (#1950)', () => {
  test(
    'by press: what you have and can’t give is said, one is swapped and set down at home',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      // A bench set down and a robe worn; a clock and a stove free; the sun hat is yours already.
      const { extras, sent } = await shop(page, {
        owned: ['home-bench', 'home-clock', 'home-stove', 'robe', 'sunhat'],
        avatar: { gear: { torso: 'robe' } },
        home: {
          ...STARTER,
          pieces: [...STARTER.pieces, { id: 'home-bench', at: [6, 2], facing: 'away' }],
        },
        held: ['home-bench'],
        rareShop: true,
        chestShop: { left: 3 },
      });
      await page.goto('/');
      await enter(page, 'Market');

      await expect(board(page).getByRole('heading', { name: SAYS.board })).toBeVisible();
      await expect(board(page)).toContainText(SAYS.rule);
      const rare = await page
        .getByRole('region', { name: 'Rare things', exact: true })
        .boundingBox();
      const under = await board(page).boundingBox();
      if (!rare || !under) throw new Error('a board is not on the screen');
      expect(under.y, 'under the others').toBeGreaterThanOrEqual(rare.y + rare.height);

      // Dearest first, each with its drawing, its name and what he asks.
      const each = board(page).getByRole('listitem');
      await expect(each).toHaveCount(3);
      for (const [i, [name, fee, drawing]] of (
        [
          ['Guildmaster’s coat', 75, '[data-wear="coat"]'],
          ['Table', 30, 'image[data-piece="home-table"]'],
          ['Straw sun hat', 10, '[data-wear="sunhat"]'],
        ] as const
      ).entries()) {
        await expect(each.nth(i)).toContainText(name);
        await expect(each.nth(i)).toContainText(SAYS.ask(fee));
        await expect(each.nth(i).locator(drawing).first()).toBeAttached();
      }
      await expect(thing(page, 'Straw sun hat')).toContainText(SAYS.owned);
      await expect(choose(page, 'Straw sun hat')).toHaveCount(0);
      await expect(thing(page, 'Guildmaster’s coat')).toContainText(SAYS.none);
      await expect(onOffer(page)).toHaveCount(1);
      const press = await choose(page, 'Table').boundingBox();
      expect(press?.width).toBeGreaterThanOrEqual(44);
      expect(press?.height).toBeGreaterThanOrEqual(44);

      // Your things of that price, and no other.
      await page.waitForTimeout(1000);
      await choose(page, 'Table').click();
      const window = chooser(page, 'Table');
      await expect(window.getByRole('radio')).toHaveCount(4);
      for (const name of ['Bench', 'Scholar’s robe'])
        await expect(mine(window, name)).toBeDisabled();
      await expect(window.getByText(SAYS.placed)).toBeVisible();
      await expect(window.getByText(SAYS.worn)).toBeVisible();
      await expect(mine(window, 'Clock')).toBeEnabled();
      await expect(mine(window, 'Stove')).toBeEnabled();
      // Nothing is picked for you.
      await expect(canSwap(window)).toHaveCount(0);

      // The way back: the phone’s or the browser’s Back closes it, and nothing was swapped.
      await page.goBack();
      await expect(window).toHaveCount(0);
      await expect(page).toHaveURL(/\/market$/);
      await expect(choose(page, 'Table')).toBeFocused();

      await chooseFor(page, 'Table', 'Clock');
      await seesAllThree(window, 'Clock', 'Table', 30);
      await swap(window).click();

      await expect(board(page).getByText(SAYS.yours('Table'))).toBeVisible();
      await expect(window).toHaveCount(0);
      await expect(thing(page, 'Table')).toContainText(SAYS.inTray);
      await expect(board(page)).toContainText(SAYS.done);
      await expect(onOffer(page)).toHaveCount(0);
      await holdsFocus(thing(page, 'Table'));
      await expect(purse(page, 470)).toBeVisible();
      expect(sent).toEqual(['home-clock>home-table']);
      expect(extras.owned).toContain('home-table');
      expect(extras.owned).not.toContain('home-clock');

      // No load on the way: the house knows at once.
      await pastDoubleTap(page);
      await thing(page, 'Table').getByRole('link', { name: SAYS.placeIt }).click();
      await button(page, 'Decorate').click();
      await expect(button(page, 'Pick up the table')).toBeVisible();
      await expect(button(page, 'Pick up the clock')).toHaveCount(0);
      await button(page, 'Pick up the table').click();
      await tapCell(page, isMobile, [5, 7]);
      await expect(said(page, 'Set down the table.')).toBeVisible();
      await button(page, 'Done').click();
      await expect(diamonds(page)).toHaveCount(0);
      await expect(piece(page, 'home-table')).toBeVisible();
      await expect.poll(() => JSON.stringify(extras.home)).toContain('home-table');

      // Still so after a load.
      await page.goto('/market');
      await expect(thing(page, 'Table')).toContainText(SAYS.owned);
      await expect(board(page)).toContainText(SAYS.done);
      await expect(onOffer(page)).toHaveCount(0);

      await page.goto('/guidebook?page=market');
      await expect(page.getByRole('article')).toContainText(/merchant/i);
    },
  );

  test('by keyboard and screen reader: swapped, and then worn', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a keyboard is the computer’s');
    const updates: unknown[] = [];
    const { sent } = await shop(
      page,
      { owned: ['home-chair', 'tarboosh', 'vest'], avatar: { gear: { head: 'tarboosh' } } },
      updates,
    );
    await page.goto('/market');

    const HAT = 'Straw sun hat';
    await tabTo(page, choose(page, HAT));
    await page.keyboard.press('Enter');
    const window = chooser(page, HAT);
    await holdsFocus(window);
    await expect(
      window
        .getByRole('radiogroup', { name: SAYS.mine })
        .or(window.getByRole('group', { name: SAYS.mine })),
    ).toBeVisible();
    await expect(mine(window, 'Red tarboosh')).toBeDisabled();
    await expect(mine(window, 'Red tarboosh')).toHaveAccessibleDescription(SAYS.worn);
    await expect(canSwap(window)).toHaveCount(0);

    // The way back.
    await page.keyboard.press('Escape');
    await expect(window).toHaveCount(0);
    await expect(choose(page, HAT)).toBeFocused();

    await page.keyboard.press('Enter');
    await tabTo(page, mine(window, 'Chair'));
    await page.keyboard.press('Space');
    await expect(mine(window, 'Chair')).toBeChecked();
    // The arrows move among them, past the one you wear.
    await page.keyboard.press('ArrowDown');
    await expect(mine(window, 'Embroidered vest')).toBeChecked();
    await expect(mine(window, 'Embroidered vest')).toBeFocused();
    await seesAllThree(window, 'Embroidered vest', HAT, 10);
    await tabTo(page, swap(window));
    // All three are heard on the way to the button that does it.
    await expect(swap(window)).toHaveAccessibleDescription(
      new RegExp(
        [SAYS.give('Embroidered vest'), SAYS.get(HAT), SAYS.fee(10)]
          .map((r) => r.source)
          .join('[\\s\\S]*'),
      ),
    );
    // A press in a dialog’s first moment is taken for the one that opened it, and does nothing.
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');

    await expect(heard(page, SAYS.yours(HAT))).toBeVisible();
    await expect(window).toHaveCount(0);
    await expect(thing(page, HAT)).toContainText(SAYS.inWardrobe);
    await expect(board(page)).toContainText(SAYS.done);
    await holdsFocus(thing(page, HAT));
    expect(sent).toEqual(['vest>sunhat']);

    await tabTo(page, thing(page, HAT).getByRole('link', { name: SAYS.tryIt }));
    await page.keyboard.press('Enter');
    const wardrobe = page.getByRole('dialog', { name: 'Wardrobe' });
    await expect(wardrobe).toBeVisible();
    await pastDoubleTap(page);
    // The one given is gone: it is among what you don’t have.
    await expect(wardrobe.getByText('Embroidered vest (locked)')).toBeAttached();
    await wardrobe.getByRole('radio', { name: HAT, exact: true }).focus();
    await page.keyboard.press('Space');
    await wardrobe.getByRole('button', { name: 'Save my look' }).press('Enter');
    await expect
      .poll(() => updates)
      .toContainEqual({
        avatar: expect.objectContaining({ gear: expect.objectContaining({ head: 'sunhat' }) }),
      });
  });

  test(
    'a double tap swaps once; a lost answer and a late one take the fee once',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a double tap is a finger’s; one run is enough');
      const { extras, sent } = await shop(page, { owned: ['home-chair'] });
      let bought = 0;
      page.on('request', (r) => {
        if (r.url().endsWith('/rpc/buy_item')) bought++;
      });
      let down = false;
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/merchant_today`, (route) =>
        down ? route.abort('internetdisconnected') : route.fallback(),
      );
      const HAT = 'Straw sun hat';
      const window = chooser(page, HAT);
      /** A new day for the merchant: the chair back, nothing swapped. The gold stays as it is. */
      const anotherDay = async () => {
        extras.owned = ['home-chair'];
        extras.merchant.swapped = null;
        await page.goto('/market');
        await chooseFor(page, HAT, 'Chair');
      };

      await page.goto('/market');
      await chooseFor(page, HAT, 'Chair');
      await doublePress(page, swap(window), true);
      await expect(board(page).getByText(SAYS.yours(HAT))).toBeVisible();
      await expect(window).toHaveCount(0);
      await expect(purse(page, 490)).toBeVisible();
      expect(sent).toEqual(['home-chair>sunhat']);
      expect(bought, 'the second tap bought nothing under it').toBe(0);

      // Done, but the answer is lost and the board can’t be read.
      await anotherDay();
      extras.lose = ['swap_item'];
      down = true;
      await swap(window).tap();
      await expect(heard(page, SAYS.unreached)).toBeVisible();
      await expect(board(page).getByText(SAYS.yours(HAT))).toHaveCount(0);
      down = false;
      await pastDoubleTap(page);
      await swap(window).tap();
      await expect(board(page).getByText(SAYS.yours(HAT))).toBeVisible();
      await expect(purse(page, 480)).toBeVisible();
      expect(sent).toHaveLength(3);

      // No answer for ten seconds, and then it comes.
      await page.clock.install();
      await anotherDay();
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/swap_item`, async (route) => {
        await held;
        await route.fallback();
      });
      await swap(window).tap();
      await expect.poll(() => sent.length).toBe(4);
      await page.clock.runFor('00:11');
      await expect(heard(page, SAYS.noAnswer)).toBeVisible();
      answer();
      await expect(board(page).getByText(SAYS.yours(HAT))).toBeVisible();
      await expect(board(page).getByText(SAYS.noAnswer)).toHaveCount(0);
      await expect(board(page)).toContainText(SAYS.done);
      await expect(purse(page, 470)).toBeVisible();
      expect(sent).toHaveLength(4);
      expect(extras.owned).toEqual(['sunhat']);
    },
  );

  test('refused: the reason in plain words, and the board is read again', async ({ page }) => {
    const { extras, sent } = await shop(page, { owned: ['home-chair', 'vest'] });
    const HAT = 'Straw sun hat';
    const window = chooser(page, HAT);
    const close = async () => {
      if (await window.isVisible()) await page.keyboard.press('Escape');
      await expect(window).toHaveCount(0);
    };
    await page.goto('/market');

    // Put on in another tab.
    await chooseFor(page, HAT, 'Embroidered vest');
    extras.avatar = { gear: { torso: 'vest' } };
    await swap(window).click();
    await expect(heard(page, SAYS.worn)).toBeVisible();
    await close();
    await pastDoubleTap(page);
    await choose(page, HAT).click();
    await expect(mine(window, 'Embroidered vest')).toBeDisabled();
    await expect(window.getByText(SAYS.worn)).toBeVisible();

    // The gold spent in another tab.
    await pick(window, 'Chair');
    await pastDoubleTap(page);
    extras.gold = 5;
    await swap(window).click();
    await expect(heard(page, SAYS.gold)).toBeVisible();
    await close();
    await expect(thing(page, HAT)).toContainText(SAYS.short(5));
    await expect(choose(page, HAT)).toBeDisabled();
    await expect(purse(page, 5)).toBeVisible();
    expect(extras.owned).toEqual(['home-chair', 'vest']);

    // Swapped in another tab.
    extras.gold = 500;
    await page.goto('/market');
    await chooseFor(page, HAT, 'Chair');
    extras.merchant.swapped = { gave: 'vest', got: 'home-table', fee: 30 };
    extras.owned = ['home-chair', 'home-table'];
    await swap(window).click();
    await expect(heard(page, SAYS.already)).toBeVisible();
    await close();
    await expect(board(page)).toContainText(SAYS.done);
    await expect(onOffer(page)).toHaveCount(0);
    await expect(thing(page, 'Table')).toContainText(SAYS.owned);
    expect(sent).toEqual(['vest>sunhat', 'home-chair>sunhat', 'home-chair>sunhat']);
    expect(extras.owned).toEqual(['home-chair', 'home-table']);
  });

  test('a database that doesn’t know him shows no board, and the Market works', async ({
    page,
  }) => {
    const { extras } = await shop(page, { rareShop: true });
    await page.goto('/market');
    await expect(thing(page, 'Table')).toBeVisible();

    delete (extras as Extras).merchant;
    const asked = page.waitForResponse((r) => r.url().endsWith('/rpc/merchant_today'));
    await page.goto('/market');
    expect((await asked).status()).toBe(404);
    await expect(page.getByRole('region', { name: 'Rare things', exact: true })).toBeVisible();
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Buy Red tarboosh for 60 gold' }).click();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
    await expect(board(page)).toHaveCount(0);
    await expect(page.getByText(/couldn’t|try again|merchant/i)).toHaveCount(0);
  });

  test(
    'at 320 px with large text, nothing is cut or too small, and nothing hurries you',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'sets its own phone size; one run is enough');
      await page.setViewportSize({ width: 320, height: 640 });
      await shop(page, {
        owned: ['banner', 'camel-calf', 'falcon', 'gold-sirwal'],
        avatar: { gear: { back: 'banner' } },
      });
      await page.goto('/market');
      // 200% text: the root is 112.5% of the browser’s size, so twice that is 225%.
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      const COAT = 'Guildmaster’s coat';
      await expect(choose(page, COAT)).toBeEnabled();
      await page.evaluate(() => document.fonts.ready);
      expect(await unfit(board(page)), 'the board').toEqual(FITS);
      expect(await board(page).innerText()).not.toMatch(HURRY);

      await pastDoubleTap(page);
      await choose(page, COAT).tap();
      const window = chooser(page, COAT);
      await pick(window, 'Gold-stitched sirwal');
      await seesAllThree(window, 'Gold-stitched sirwal', COAT, 75);
      expect(await unfit(window), 'the choosing list').toEqual(FITS);
      expect(await window.innerText()).not.toMatch(HURRY);

      await pastDoubleTap(page);
      await swap(window).tap();
      await expect(board(page).getByText(SAYS.yours(COAT))).toBeVisible();
      await expect(board(page)).toContainText(SAYS.done);
      expect(await unfit(board(page)), 'done for today').toEqual(FITS);
      expect(await board(page).innerText()).not.toMatch(HURRY);
    },
  );
});

test.describe('the merchant, a lost picture and a new day (#1950)', () => {
  // Not UTC: midnight is the player’s own.
  test.use({ timezoneId: 'America/New_York' });
  const at = (day: number, time: string) => new Date(`2026-12-${day}T${time}-05:00`);

  test('a picture that can’t load says so; at midnight an open list gives way to new things', async ({
    page,
  }) => {
    const { extras, sent } = await shop(page, {
      owned: ['home-stove'],
      day: '2026-12-20',
    });
    // The session outlives any date the clock is set to.
    await page.addInitScript(() => {
      for (const key of Object.keys(localStorage).filter((k) => k.endsWith('-auth-token'))) {
        const session = JSON.parse(localStorage.getItem(key) as string) as { expires_at: number };
        localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 4_102_444_800 }));
      }
    });
    await page.clock.install({ time: at(20, '23:50:00') });
    const file = /\/assets\/sunhat-[\w-]{8}\.json$/;
    await page.route(file, (route) => route.abort());
    const failed = page.waitForEvent('requestfailed', (r) => file.test(r.url()));
    await page.goto('/market');
    await expect(thing(page, 'Straw sun hat')).toBeVisible();
    await failed;

    const drawing = thing(page, 'Straw sun hat').locator('[data-wear="sunhat"]');
    const says = board(page).getByText(SAYS.undrawn);
    await expect(says).toBeVisible();
    await expect(drawing).toHaveCount(0);
    await expect(choose(page, 'Table')).toBeEnabled();
    await page.unroute(file);
    await board(page).getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(drawing.first()).toBeAttached();
    await expect(says).toHaveCount(0);
    await expect.poll(() => onTheBody(page)).toBe(false);

    // The list is open as the day turns: what he brought is gone with it.
    await chooseFor(page, 'Table', 'Stove');
    await page.clock.pauseAt(at(20, '23:59:50'));
    extras.day = '2026-12-21';
    extras.merchant.things = ['slippers', 'home-desert', 'kufi'];
    await page.clock.runFor('00:15');
    await page.clock.resume();
    await expect(thing(page, 'Desert picture')).toBeVisible();
    await expect(thing(page, 'Table')).toHaveCount(0);
    await expect(chooser(page, 'Table')).toHaveCount(0);
    await expect.poll(() => onTheBody(page)).toBe(false);
    expect(sent).toEqual([]);

    await chooseFor(page, 'Desert picture', 'Stove');
    await swap(chooser(page, 'Desert picture')).click();
    await expect(board(page).getByText(SAYS.yours('Desert picture'))).toBeVisible();
    expect(sent).toEqual(['home-stove>home-desert']);
  });
});
