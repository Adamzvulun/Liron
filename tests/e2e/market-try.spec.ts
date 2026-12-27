import type { Locator, Page } from '@playwright/test';
import { DEFAULT_LOOK, DYES } from '../../src/core/avatar/looks.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, signedIn, STALL, TODAY } from './fake-supabase.ts';

// Try a ware on, or see it at home, before buying (#1280, docs/design/redrawn-v0/1280-try-on.md).

const PROMISE = 'Only you see this. Nothing is bought or saved.';
const MY_HOME = `${FAKE_SUPABASE_URL}/rest/v1/rpc/my_home`;
const friends = () => ({
  friends: [friendCard('00000000-0000-0000-0000-0000000000f1', 'Basma')],
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const ware = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });
const back = (dialog: Locator) =>
  dialog.getByRole('button', { name: 'Back to the wares', exact: true });

/** A dialog’s first moment presses nothing (useDialogFocus, `settle`): press until it closes. */
const pressUntilClosed = (dialog: Locator, press: () => Promise<void>) =>
  expect(async () => {
    await press();
    await expect(dialog).toHaveCount(0, { timeout: 400 });
  }).toPass({ intervals: [500] });

const UNREAD =
  /^Your room couldn’t be read, so these are the starting walls and floor\. Check your connection\./;

/** The addresses of the pictures in a picture of a room. */
const hrefs = async (of: Locator) =>
  (
    await of.locator('image').evaluateAll((all) => all.map((el) => el.getAttribute('href') ?? ''))
  ).join(' ');

/** A stall with these wares for the house. */
const onTheStall = (page: Page, ids: readonly string[]) =>
  page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/market_today`, (route) =>
    route.fulfill({
      json: {
        day: TODAY.day,
        wares: ids.map((id) => ({
          id,
          kind: id.startsWith('home') ? 'furniture' : 'style',
          slot: null,
          rarity: 'common',
          price: 100,
          owned: false,
          affordable: false,
        })),
      },
    }),
  );

async function box(of: Locator) {
  const found = await of.boundingBox();
  if (!found) throw new Error('not on the page');
  return found;
}

test.describe('trying a ware before buying it (#1280)', () => {
  test('a player who can’t pay tries one on and comes back, by keyboard and by press', async ({
    page,
    isMobile,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.goto('/market');
    await expect(button(page, 'Buy Red tarboosh for 60 gold')).toBeDisabled();
    const opener = button(page, 'Try it on: Red tarboosh');
    await expect(opener).toHaveText('Try it on');
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    const closed = async () => {
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(page).toHaveURL(/\/market$/);
    };

    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(back(dialog)).toBeFocused();
    await expect(dialog.getByText('Trying on', { exact: true })).toBeVisible();
    await expect(dialog.getByText(PROMISE)).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription(PROMISE);
    const picture = dialog.getByRole('img', { name: 'Your traveler wearing: Red tarboosh' });
    await expect(picture.locator('[data-wear="tarboosh"]').first()).toBeAttached();
    // One button, and nothing to buy with.
    await expect(dialog.getByRole('button')).toHaveCount(1);
    for (const key of ['Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      await expect(back(dialog)).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await closed();

    // Again, and out by the button.
    await page.keyboard.press('Enter');
    await expect(back(dialog)).toBeFocused();
    await pressUntilClosed(dialog, () => page.keyboard.press('Enter'));
    await closed();

    // By finger on a phone, mouse on a computer. A press beside the panel does nothing.
    const press = (on: Locator) => (isMobile ? on.tap() : on.click());
    await opener.blur();
    await press(opener);
    await expect(back(dialog)).toBeFocused();
    if (isMobile) await page.touchscreen.tap(4, 4);
    else await page.mouse.click(4, 4);
    await expect(dialog).toBeVisible();
    await pressUntilClosed(dialog, () => press(back(dialog)));
    await closed();
  });

  test('each ware opens its own picture, and nothing is bought, saved or changed', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the same at any size; the phone’s steps are in the tests around it');
    // The saved look wears a robe: a dye puts the tunic back on for the picture only.
    await signedIn(page, [], [], null, [], {
      gold: 500,
      owned: ['robe'],
      avatar: { ...DEFAULT_LOOK, gear: { torso: 'robe', back: 'satchel' } },
    });
    // The fake stall has no companion and no floor.
    const wares = [
      ...STALL,
      { id: 'camel-calf', kind: 'gear', slot: 'pet', rarity: 'rare', price: 200 },
      { id: 'floor-terracotta', kind: 'style', slot: null, rarity: 'common', price: 100 },
    ];
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/market_today`, (route) =>
      route.fulfill({
        json: {
          day: TODAY.day,
          wares: wares.map((w) => ({ ...w, owned: w.id === 'robe', affordable: true })),
        },
      }),
    );
    await page.goto('/');
    const portrait = page.getByRole('img', { name: 'Your portrait' });
    await expect(portrait.locator('[data-wear="robe"]').first()).toBeAttached();
    const face = await portrait.innerHTML();
    await page.getByRole('link', { name: /^Market: / }).click();
    await expect(ware(page, 'Camel calf')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Every request that could write, from here on. Reading your room is the one allowed.
    const sent: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith(FAKE_SUPABASE_URL) || r.url() === MY_HOME) return;
      if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method()))
        sent.push(`${r.method()} ${new URL(r.url()).pathname}`);
    });

    const figure = (dialog: Locator, id: string) => dialog.locator(`[data-wear="${id}"]`).first();
    const each = [
      ['Try it on', 'Red tarboosh', 'Trying on', 'Your traveler wearing: Red tarboosh'],
      ['Try it on', 'Indigo dye', 'Trying on', /^Your traveler.s tunic in: Indigo dye$/],
      ['See it with you', 'Camel calf', 'Beside you', 'Your traveler with: Camel calf'],
      ['See it at home', 'Chair', 'At home', 'A room with your wallpaper and floor, and: Chair'],
      ['See it at home', 'Terracotta floor', 'At home', 'A room with: Terracotta floor'],
    ] as const;
    for (const [words, name, small, described] of each) {
      const opener = button(page, `${words}: ${name}`);
      await expect(opener).toHaveText(words);
      await opener.click();
      const dialog = page.getByRole('dialog', { name });
      await expect(dialog.getByText(small, { exact: true })).toBeVisible();
      await expect(dialog.getByRole('img', { name: described })).toBeVisible();
      if (name === 'Red tarboosh') await expect(figure(dialog, 'tarboosh')).toBeAttached();
      if (name === 'Camel calf') {
        await expect(figure(dialog, 'camel-calf')).toBeAttached();
        await expect(figure(dialog, 'robe')).toBeAttached();
      }
      if (name === 'Indigo dye') {
        await expect(figure(dialog, 'tunic')).toBeAttached();
        await expect(dialog.locator('[data-wear="robe"]')).toHaveCount(0);
        const indigo = DYES.find((d) => d.id === 'indigo-dye') as (typeof DYES)[number];
        const shades = [indigo.light, indigo.mid, indigo.dark].map(
          (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`,
        );
        const fills = await dialog
          .getByRole('img', { name: described })
          .evaluate((el) =>
            [...el.querySelectorAll('[data-wear="tunic"] *')].map((p) => getComputedStyle(p).fill),
          );
        expect(
          fills.filter((f) => shades.includes(f)),
          'the tunic isn’t indigo',
        ).not.toEqual([]);
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }

    // The shield has nothing to try, and nor does what you own.
    for (const name of ['Streak shield', 'Scholar’s robe'])
      await expect(ware(page, name).getByRole('button', { name: /^(Try|See) / })).toHaveCount(0);

    // Then one is bought: its own request is the first that writes, and its button goes.
    await expect(page.getByText('500 gold', { exact: true })).toBeVisible();
    // Reached by a press: no price takes one in the first second (#1695), and the five windows
    // can be through before it is over.
    await page.waitForTimeout(1100);
    await button(page, 'Buy Red tarboosh for 60 gold').click();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
    expect(sent).toEqual(['POST /rest/v1/rpc/buy_item']);
    await expect(button(page, 'Try it on: Red tarboosh')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Try it on at your house' })).toBeVisible();

    // Back at the square you look as you did.
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await expect.poll(() => portrait.innerHTML()).toBe(face);
  });

  test('See it at home waits for your room, and says when it couldn’t be read (#1365)', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the same at any size');
    await signedIn(page, [], [], null, [], {
      gold: 10,
      owned: ['wallpaper-zellige', 'floor-dark-oak'],
      home: { ...STARTER, wallpaper: 'zellige', floor: 'dark-oak' },
    });
    let fail = () => {};
    const held = new Promise<void>((done) => (fail = done));
    await page.route(MY_HOME, async (route) => {
      await held;
      await route.fulfill({ status: 500, json: { message: 'down' } });
    });
    await page.goto('/market');
    const opener = button(page, 'See it at home: Chair');
    await expect(opener).toHaveText('See it at home');
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'Chair' });
    await expect(dialog.getByText('Getting it ready…')).toBeVisible();
    await expect(back(dialog)).toBeFocused();
    fail();
    // The starting walls and floor, and it says they are not yours.
    const plain = dialog.getByRole('img', { name: 'A room with: Chair', exact: true });
    await expect(plain).toBeVisible();
    await expect(dialog.getByText('Getting it ready…')).toHaveCount(0);
    expect(await hrefs(plain)).toMatch(/walls-plaster.*floor-planks|floor-planks.*walls-plaster/);
    await expect(dialog.getByRole('alert')).toHaveText(UNREAD);

    // Another go reads it, with the window still open and the keyboard on the way back.
    await page.unroute(MY_HOME);
    let arrive = () => {};
    const walls = new Promise<void>((done) => (arrive = done));
    await page.route(/walls-zellige/, async (route) => {
      await walls;
      await route.continue();
    });
    await dialog.getByRole('button', { name: 'Try again' }).click();
    // The room is read and its walls aren't in yet: it still says it is getting ready.
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(dialog.getByText('Getting it ready…')).toBeVisible();
    arrive();
    const yours = dialog.getByRole('img', {
      name: 'A room with your wallpaper and floor, and: Chair',
    });
    await expect(yours).toBeVisible();
    await expect.poll(() => hrefs(yours)).toMatch(/walls-zellige/);
    expect(await hrefs(yours)).toMatch(/floor-dark-oak/);
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(back(dialog)).toBeFocused();
  });

  test('the board and See it at home show the corner room’s own pictures (#1365)', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], {
      gold: 10,
      home: { ...STARTER, wallpaper: 'zellige', floor: 'dark-oak' },
    });
    const wares = [
      ['home-chair', 'Chair', /home-chair\.room/],
      ['home-clock', 'Clock', /home-clock\.right/],
      ['home-kilim', 'Kilim', /home-kilim\.room/],
      ['wallpaper-sea-wash', 'Sea-wash wallpaper', /walls-sea-wash/],
      ['floor-terracotta', 'Terracotta floor', /floor-terracotta/],
    ] as const;
    await onTheStall(
      page,
      wares.map(([id]) => id),
    );
    await page.goto('/market');
    for (const [id, name, file] of wares) {
      const small = ware(page, name).locator('svg.market__room');
      await expect.poll(() => hrefs(small), name).toMatch(file);
      // Your walls and floor, but for the part the ware changes.
      if (!id.startsWith('wallpaper')) expect(await hrefs(small)).toMatch(/walls-zellige/);
      if (!id.startsWith('floor')) expect(await hrefs(small)).toMatch(/floor-dark-oak/);
      await expect(small.locator('g[visibility]')).toHaveCount(0);

      await button(page, `See it at home: ${name}`).click();
      const picture = page.getByRole('dialog', { name }).getByRole('img');
      await expect(picture).toBeVisible();
      expect(await hrefs(picture)).toMatch(file);
      // You stand in it, to show how large it is.
      await expect(picture.locator('[data-you]')).toBeAttached();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });

  test('a picture that can’t load says so, and Try again loads it (#1365)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 10 });
    // Every load of your own page would set this again: Try again must not be one.
    let loads = 0;
    await page.clock.install();
    page.on('load', () => loads++);
    const chair = /\/assets\/home-chair\.room[^/]*\.avif$/;
    const tarboosh = /\/assets\/tarboosh-[^/]*\.json$/;
    await page.route(chair, (route) => route.abort());
    await page.route(tarboosh, (route) => route.abort());
    await page.goto('/market');
    // Both kinds failed: one line says so for both (#1418).
    const line = page.getByText(
      'Some of the wares’ pictures couldn’t be loaded. Check your connection.',
    );
    await expect(line).toBeVisible();
    // It moved the wares as it came: a tap in the next 400 ms is nobody’s.
    await page.waitForTimeout(500);

    const open = async (opens: string, name: string) => {
      await button(page, `${opens}: ${name}`).click();
      const dialog = page.getByRole('dialog', { name });
      // At once, not after the ten seconds a slow one is given.
      await expect(dialog.getByRole('alert')).toHaveText(
        'The picture couldn’t be loaded. Check your connection.',
        { timeout: 3000 },
      );
      await expect(dialog.getByText('Getting it ready…')).toHaveCount(0);
      return dialog;
    };
    for (const [opens, name, file] of [
      ['See it at home', 'Chair', chair],
      ['Try it on', 'Red tarboosh', tarboosh],
    ] as const) {
      const dialog = await open(opens, name);
      // Shapes are asked for again by themselves too: with the clock stopped, only the press asks.
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);
      // A try of its own that the pause set off still fails before the file is let through.
      await page.waitForTimeout(500);
      await page.unroute(file);
      const asked = page.waitForRequest(file, { timeout: 3000 });
      // Forced: a stopped clock never calls the dialog still.
      await dialog.getByRole('button', { name: 'Try again' }).click({ force: true });
      await asked;
      await page.clock.resume();
      await expect(dialog.getByRole('img')).toBeVisible();
      await expect(dialog.getByRole('alert')).toHaveCount(0);
      await expect(back(dialog)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }
    // And the board's own go. Its line stays in the page, so that a second failure is said.
    const status = await page.locator('.market__lost').elementHandle();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(line).toHaveCount(0);
    expect(await status?.evaluate((el) => el.isConnected)).toBe(true);
    await expect(ware(page, 'Chair').locator('svg.market__room g[visibility]')).toHaveCount(0);
    expect(loads).toBe(1);
  });

  test('whatever hangs on a wall is seen whole, with you beside it (#1365)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 10 });
    const wares = [
      ['home-clock', 'Clock'],
      ['home-desert', 'Desert picture'],
      ['home-harbor', 'Harbor picture'],
      ['home-banner-signal', 'Signalers’ banner'],
      ['home-banner-crossing', 'Crossing banner'],
    ] as const;
    await onTheStall(
      page,
      wares.map(([id]) => id),
    );
    await page.goto('/market');
    for (const [id, name] of wares) {
      await button(page, `See it at home: ${name}`).click();
      const picture = page.getByRole('dialog', { name }).getByRole('img');
      const you = picture.locator('[data-you] svg').first();
      await expect(you).toBeVisible();
      const [a, b] = await Promise.all([box(you), box(picture.locator(`[data-piece="${id}"]`))]);
      // Beside it with room to spare, not under it: no head or hat touches the ware.
      expect(a.x - (b.x + b.width), `${name}: the gap beside it`).toBeGreaterThan(a.width / 3);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  });

  test('a slow picture’s Try again is whole on a small phone with large text (#1365)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sets a phone size; one run is enough');
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.clock.install();
    // Never answered.
    await page.route(/\/assets\/home-chair\.room[^/]*\.avif$/, () => {});
    await page.goto('/market', { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await button(page, 'See it at home: Chair').tap();
    const dialog = page.getByRole('dialog', { name: 'Chair' });
    await expect(dialog.getByText('Getting it ready…')).toBeVisible();
    await page.clock.fastForward(10_000);
    await expect(dialog.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 });
  });

  test('a second tap after the board’s Try again buys nothing (#1365)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a double tap is a finger’s');
    await signedIn(page, [], [], null, [], { gold: 500 });
    let reads = 0;
    let buys = 0;
    page.on('request', (r) => {
      if (r.url() === MY_HOME && r.method() === 'POST') reads++;
      if (r.url().endsWith('/rpc/buy_item')) buys++;
    });
    await page.route(/\/assets\/home-chair\.room[^/]*\.avif$/, (route) => route.abort());
    await page.goto('/market');
    const line = page.getByText(
      'The pictures for your house couldn’t be loaded. Check your connection.',
    );
    await expect(line).toBeVisible();
    const buy = button(page, 'Buy Red tarboosh for 60 gold');
    await page.unroute(/\/assets\/home-chair\.room[^/]*\.avif$/);
    await button(page, 'Try again').tap();
    await expect(line).toHaveCount(0);
    // Where the wares have moved up to, at once.
    await buy.tap();
    await page.waitForTimeout(500);
    expect(buys).toBe(0);
    // A room that was read isn't read again for a picture: offline, it would be lost.
    expect(reads).toBe(1);
    // Later, the same tap buys.
    await buy.tap();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
    expect(buys).toBe(1);
  });

  test('the board says your room couldn’t be read, and reads it again from there (#1365)', async ({
    page,
    isMobile,
  }) => {
    await signedIn(page, [], [], null, [], {
      gold: 500,
      home: { ...STARTER, wallpaper: 'zellige' },
    });
    // Each read of your room waits here for its answer.
    const waiting: ((ok: boolean) => void)[] = [];
    await page.route(MY_HOME, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      const ok = await new Promise<boolean>((done) => waiting.push(done));
      if (ok) await route.fallback();
      else await route.fulfill({ status: 500, json: { message: 'down' } });
    });
    const answer = async (ok: boolean) => {
      await expect.poll(() => waiting.length).toBe(1);
      waiting.shift()?.(ok);
    };
    let buys = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/rpc/buy_item')) buys++;
    });
    await page.goto('/market');
    await answer(false);
    const line = page.getByRole('status').filter({ hasText: UNREAD });
    await expect(line).toBeVisible();

    const again = button(page, 'Try again');
    const reading = page.getByText('Reading your room…');
    // The line stays in the page as its words change, so they are said (role="status").
    const node = await page.locator('.market__lost').elementHandle();
    // Failing again: it says it is reading, then why not, and the keyboard stays put.
    await again.press('Enter');
    await expect(reading).toBeVisible();
    await expect(again).toBeFocused();
    // A read that never answers: another press starts a fresh one.
    await expect.poll(() => waiting.length).toBe(1);
    await again.press('Enter');
    await expect.poll(() => waiting.length).toBe(2);
    waiting.shift();
    await answer(false);
    await expect(line).toBeVisible();
    await expect(again).toBeFocused();

    await again.press('Enter');
    await answer(true);
    await expect(again).toHaveCount(0);
    expect(await node?.evaluate((el) => el.isConnected)).toBe(true);
    // To the first ware for the house, whose line is gone.
    await expect(ware(page, 'Chair').locator('[data-price]')).toBeFocused();
    // The wares have just moved up: a tap now is the second of a double tap.
    if (isMobile) await button(page, 'Buy Red tarboosh for 60 gold').tap();
    else await button(page, 'Buy Red tarboosh for 60 gold').click();
    await expect
      .poll(() => hrefs(ware(page, 'Chair').locator('svg.market__room')))
      .toMatch(/walls-zellige/);
    expect(buys).toBe(0);
  });

  test('a room that never answers is said, and a late answer is used (#1365)', async ({ page }) => {
    await page.clock.install();
    await signedIn(page, [], [], null, [], { gold: 10 });
    const waiting: (() => void)[] = [];
    await page.route(MY_HOME, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await new Promise<void>((done) => waiting.push(done));
      await route.fallback();
    });
    await page.goto('/market');
    const line = page.getByRole('status').filter({ hasText: UNREAD });
    const chair = ware(page, 'Chair').locator('svg.market__room');
    await expect(button(page, 'See it at home: Chair')).toBeVisible();
    await expect.poll(() => waiting.length).toBe(1);
    await expect(line).toHaveCount(0);
    await page.clock.fastForward(10_000);
    await expect(line).toBeVisible();
    // The starting walls and floor, in the meantime.
    await expect(chair).toBeVisible();
    await expect(chair.locator('g[visibility]')).toHaveCount(0);
    // Another go that never answers ends the same way.
    const again = line.getByRole('button', { name: 'Try again' });
    await again.click();
    await expect(page.getByText('Reading your room…')).toBeVisible();
    await expect.poll(() => waiting.length).toBe(2);
    await page.clock.fastForward(10_000);
    await expect(line).toBeVisible();
    // The older read's late answer is ignored.
    const old = page.waitForResponse(MY_HOME);
    waiting[0]?.();
    await (await old).finished();
    await page.clock.runFor(500);
    await expect(line).toBeVisible();
    // The newest one's, late, takes the line away.
    waiting[1]?.();
    await expect(line).toHaveCount(0);
  });

  for (const [moved, name] of [
    ['', 'a late answer keeps the keyboard that was on Try again (#1365)'],
    ['link', 'a late answer doesn’t pull back a focus that moved on (#1365)'],
    ['blank', 'a late answer doesn’t pull back after a click on blank space (#1365)'],
  ] as const) {
    test(name, async ({ page }) => {
      await page.clock.install();
      await signedIn(page, [], [], null, [], { gold: 10 });
      let arrive = () => {};
      const held = new Promise<void>((done) => (arrive = done));
      await page.route(MY_HOME, async (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        await held;
        await route.fallback();
      });
      await page.goto('/market');
      await expect(button(page, 'See it at home: Chair')).toBeVisible();
      await page.clock.fastForward(10_000);
      // Reached, not pressed.
      const again = button(page, 'Try again');
      await again.focus();
      const next = button(page, 'Buy Red tarboosh for 60 gold');
      const elsewhere = page.getByRole('link', { name: 'Back to the square' });
      if (moved === 'link') await elsewhere.focus();
      if (moved === 'blank') await page.locator('.panel__note').first().click();
      arrive();
      await expect(again).toHaveCount(0);
      await expect(next).toBeVisible();
      const price = ware(page, 'Chair').locator('[data-price]');
      if (moved === 'blank') await expect(page.locator('body')).toBeFocused();
      else await expect(moved ? elsewhere : price).toBeFocused();
    });
  }

  test('“See it at home” stays open on a room that never answers (#1365)', async ({ page }) => {
    await page.clock.install();
    await signedIn(page, [], [], null, [], { gold: 10 });
    let reads = 0;
    await page.route(MY_HOME, (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      reads++;
    });
    await page.goto('/market');
    await button(page, 'See it at home: Chair').click();
    const dialog = page.getByRole('dialog', { name: 'Chair' });
    await expect(dialog.getByText('Getting it ready…')).toBeVisible();
    await page.clock.fastForward(10_000);
    await expect(dialog.getByRole('alert')).toHaveText(UNREAD);
    await expect(dialog.getByRole('img')).toBeVisible();
    await dialog.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => reads).toBe(2);
    await expect(dialog).toBeVisible();
  });

  test('“Getting it ready…” keeps the picture’s room with large text (#1365)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sets a phone size; one run is enough');
    await page.setViewportSize({ width: 320, height: 640 });
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.route(/\/assets\/tarboosh-[^/]*\.json$/, () => {});
    await page.goto('/market');
    await page.addStyleTag({ content: ':root { font-size: 150% !important }' });
    await button(page, 'Try it on: Red tarboosh').click();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(dialog.getByText('Getting it ready…')).toBeVisible();
    await expect(dialog.locator('.tryon__mirror')).not.toHaveCSS('min-height', '0px');
  });

  test('a late picture’s Try again is whole with very large text (#1365)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sets a phone size; one run is enough');
    await page.setViewportSize({ width: 320, height: 640 });
    await page.clock.install();
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.route(/\/assets\/tarboosh-[^/]*\.json$/, () => {});
    await page.goto('/market');
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await button(page, 'Try it on: Red tarboosh').click();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(dialog.getByText('Getting it ready…')).toBeVisible();
    await page.clock.fastForward(10_000);
    await expect(dialog.locator('.tryon__mirror')).toHaveCSS('border-top-left-radius', '0px');
    await expect(dialog.getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 });
  });

  test('a failed picture’s words and Try again are clear on a small phone with large text (#1365)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sets a phone size; one run is enough');
    await page.setViewportSize({ width: 320, height: 640 });
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.route(/\/assets\/tarboosh-[^/]*\.json$/, (route) => route.abort());
    await page.goto('/market');
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    // The board’s own line moves the wares as it comes: no press lands for a moment (#1418).
    await expect(page.locator('.market__lost')).toContainText('couldn’t be loaded');
    await page.waitForTimeout(450);
    await button(page, 'Try it on: Red tarboosh').click();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    const again = dialog.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    // No arch behind the words, and all of the button above the way back.
    await expect(dialog.locator('.tryon__mirror')).toHaveCSS('border-top-left-radius', '0px');
    const under = async () => {
      const a = await again.boundingBox();
      const foot = await dialog.locator('.dialog__foot').boundingBox();
      return a && foot ? a.y + a.height - foot.y : 999;
    };
    await expect.poll(under).toBeLessThanOrEqual(1);
  });

  test('a tap as the board’s line changes its words buys nothing (#1365)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'on a phone the words take more or fewer lines');
    await signedIn(page, [], [], null, [], { gold: 500 });
    const waiting: (() => void)[] = [];
    await page.route(MY_HOME, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await new Promise<void>((done) => waiting.push(done));
      await route.fulfill({ status: 500, json: { message: 'down' } });
    });
    const fail = async () => {
      await expect.poll(() => waiting.length).toBe(1);
      waiting.shift()?.();
    };
    let buys = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/rpc/buy_item')) buys++;
    });
    await page.goto('/market');
    const buy = button(page, 'Buy Red tarboosh for 60 gold');
    await expect(buy).toBeVisible();
    // The line comes late, under a tap already on its way.
    await fail();
    const line = page.getByRole('status').filter({ hasText: UNREAD });
    await expect(line).toBeVisible();
    await buy.tap();
    await page.waitForTimeout(500);
    expect(buys).toBe(0);
    // The words get shorter at the press, and the wares move up.
    await button(page, 'Try again').tap();
    await buy.tap();
    await expect(page.getByText('Reading your room…')).toBeVisible();
    await page.waitForTimeout(500);
    expect(buys).toBe(0);
    // And longer again as the read fails, and they move down.
    await fail();
    await expect(line).toBeVisible();
    await buy.tap();
    await page.waitForTimeout(500);
    expect(buys).toBe(0);
    // Later the same tap buys.
    await buy.tap();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
  });

  test('on a computer the price buttons are level, and the board still fits the screen', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has one ware to a row');
    // Short of gold for the robe and the shield, so some columns have a line more.
    await signedIn(page, [], [], null, [], { gold: 100, fellowship: friends() });
    await page.goto('/market');
    await expect(page.getByRole('button', { name: 'Give to a friend' })).toHaveCount(4);
    const tops = await page
      .getByRole('button', { name: /^Buy / })
      .evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().y)));
    expect(tops).toHaveLength(5);
    expect(new Set(tops).size, `price buttons at ${tops.join(', ')}`).toBe(1);

    // Under the price, above “Give to a friend”.
    const tarboosh = ware(page, 'Red tarboosh');
    const [price, look, give] = await Promise.all(
      [
        tarboosh.getByRole('button', { name: /^Buy / }),
        button(page, 'Try it on: Red tarboosh'),
        tarboosh.getByRole('button', { name: 'Give to a friend' }),
      ].map(box),
    );
    expect(look.y).toBeGreaterThanOrEqual(price.y + price.height);
    expect(give.y).toBeGreaterThanOrEqual(look.y + look.height - 1);
    expect(look.height).toBe(36);

    // Escape in the picture closes the picture, not the friends list behind it.
    await tarboosh.getByRole('button', { name: 'Give to a friend' }).click();
    const list = tarboosh.getByRole('group', { name: 'Give Red tarboosh to a friend' });
    await expect(list).toBeVisible();
    const opener = button(page, 'Try it on: Indigo dye');
    const dialog = page.getByRole('dialog', { name: 'Indigo dye' });
    // A press this soon after the list opened is dropped (#1305): press until it lands.
    await expect(async () => {
      await opener.click();
      await expect(dialog).toBeVisible({ timeout: 400 });
    }).toPass({ intervals: [500] });
    await expect(back(dialog)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(list).toBeVisible();

    // The last line at the start is market.spec’s (#1288). Here the board is at its tallest: with
    // a friends list open, and after a buy (not both at once: the design promises no room for it).
    await page.setViewportSize({ width: 1600, height: 880 });
    // The last half minute: the longest the last line gets.
    await page.clock.setFixedTime(new Date(2026, 10, 2, 23, 59, 30));
    await page.goto('/market');
    const last = page.getByText('New wares in less than a minute');
    await tarboosh.getByRole('button', { name: 'Give to a friend' }).click();
    await expect(list).toBeVisible();
    await expect(last, 'with a friends list open').toBeInViewport({ ratio: 1 });
    await page.goto('/market');
    await button(page, 'Buy Red tarboosh for 60 gold').click();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
    await expect(last, 'after a buy').toBeInViewport({ ratio: 1 });
  });

  test('on a phone the pictures fit, small, with large text and on its side', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sets phone sizes; one run is enough');
    await signedIn(page, [], [], null, [], { gold: 130, fellowship: friends() });
    await page.goto('/market');
    // Both ways to look first are one line, each tall enough for a finger.
    const tarboosh = ware(page, 'Red tarboosh');
    const opener = button(page, 'Try it on: Red tarboosh');
    await expect(opener).toBeVisible();
    const look = await box(opener);
    const give = await box(tarboosh.getByRole('button', { name: 'Give to a friend' }));
    expect(Math.abs(look.y - give.y)).toBeLessThanOrEqual(1);
    expect(look.height).toBeGreaterThanOrEqual(46);

    const both = [
      ['Try it on: Red tarboosh', 'Red tarboosh', 'Your traveler wearing: Red tarboosh'],
      ['See it at home: Chair', 'Chair', 'A room with your wallpaper and floor, and: Chair'],
    ] as const;
    // [width, height, text size in %].
    for (const [width, height, text] of [
      [320, 640, 100],
      [320, 640, 200],
      [740, 360, 100],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto('/market');
      // 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
      if (text === 200) await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      for (const [opens, name, described] of both) {
        const on = `${name}, ${width} x ${height}, text at ${text}%`;
        await button(page, opens).tap();
        const dialog = page.getByRole('dialog', { name });
        const picture = dialog.getByRole('img', { name: described });
        await expect(picture).toBeVisible();
        await expect(back(dialog), on).toBeInViewport({ ratio: 1 });
        expect(
          await dialog.evaluate((el) =>
            Math.max(el.scrollWidth - el.clientWidth, document.body.scrollWidth - innerWidth),
          ),
          `${on}: sideways`,
        ).toBeLessThanOrEqual(0);
        if (text === 100) await expect(picture, on).toBeInViewport({ ratio: 1 });
        if (width > height) {
          // Two columns: the picture, then the words and the button.
          const art = await box(picture);
          for (const beside of [dialog.getByText(PROMISE), back(dialog)])
            expect((await box(beside)).x, on).toBeGreaterThanOrEqual(art.x + art.width);
        }
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
      }
    }
  });

  test('after a buy with its friends list open, Cancel leaves the link free', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'below 900 px Cancel stands above the list');
    await signedIn(page, [], [], null, [], { gold: 500, fellowship: friends() });
    await page.goto('/market');
    const tarboosh = ware(page, 'Red tarboosh');
    await tarboosh.getByRole('button', { name: 'Give to a friend' }).tap();
    const cancel = tarboosh.getByRole('button', { name: 'Cancel' });
    await expect(cancel).toBeVisible();
    // By key: a tap this soon after the list opened is dropped (#1305).
    await button(page, 'Buy Red tarboosh for 60 gold').press('Enter');
    const link = page.getByRole('link', { name: 'Try it on at your house' });
    await expect(link).toBeVisible();
    const [a, b] = await Promise.all([box(cancel), box(link)]);
    const apart =
      a.x + a.width <= b.x ||
      b.x + b.width <= a.x ||
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y;
    expect(apart, `Cancel ${JSON.stringify(a)} on the link ${JSON.stringify(b)}`).toBe(true);
  });

  test('on a short phone with large text the picture stays under the button', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'sets a phone size; one run is enough');
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/market');
    await page.addStyleTag({ content: ':root { font-size: 338% !important }' });
    await button(page, 'Try it on: Red tarboosh').tap();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(dialog.getByRole('img')).toBeVisible();
    // Polled: the dialog pops in.
    await expect
      .poll(() =>
        back(dialog).evaluate((el) => {
          const at = el.getBoundingClientRect();
          const top = document.elementFromPoint(at.x + at.width / 2, at.y + 4);
          return el.contains(top) ? 'the button' : top?.closest('[class]')?.getAttribute('class');
        }),
      )
      .toBe('the button');
  });

  test('a press that doesn’t focus, as in Safari, still gets the focus back', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the same at any size');
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.goto('/market');
    const opener = button(page, 'Try it on: Red tarboosh');
    await opener.dispatchEvent('click');
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(back(dialog)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
  });

  test('a double press opens the picture and leaves it open', async ({ page, isMobile }) => {
    await signedIn(page, [], [], null, [], { gold: 10 });
    await page.goto('/market');
    const opener = button(page, 'Try it on: Red tarboosh');
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    const middle = async (of: Locator) => {
      const at = await box(of);
      return [at.x + at.width / 2, at.y + at.height / 2] as const;
    };
    const press = ([x, y]: readonly [number, number]) =>
      isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
    // Without the pop, its button is in place from the first moment.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Opened once to learn where its button comes: the second press is aimed there.
    await opener.click();
    await expect(dialog.getByRole('img')).toBeVisible();
    const way = await middle(back(dialog));
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    const first = await middle(opener);
    await press(first);
    await press(way);
    await expect(page.getByRole('dialog', { name: 'Red tarboosh' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(1);
  });

  test('on a page opened at the Market the picture waits for the ware, and offers to try again', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the same at any size');
    await page.clock.install();
    await signedIn(page, [], [], null, [], { gold: 10 });
    let come = () => {};
    const held = new Promise<void>((done) => (come = done));
    await page.route(/tarboosh[^/]*\.json/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/market');
    await page.clock.runFor(1000);
    await button(page, 'Try it on: Red tarboosh').click();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(dialog.getByText('Getting it ready…')).toBeVisible();
    // Never you without the ware.
    await expect(dialog.getByRole('img')).toHaveCount(0);
    await page.clock.runFor(10_000);
    await expect(dialog.getByRole('button', { name: 'Try again' })).toBeVisible();
    come();
    await expect(
      dialog.getByRole('img', { name: 'Your traveler wearing: Red tarboosh' }),
    ).toBeVisible();
  });
});
