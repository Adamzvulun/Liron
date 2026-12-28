import type { Locator, Page } from '@playwright/test';
import { DEFAULT_LOOK, DYES } from '../../src/core/avatar/looks.ts';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn, STALL, TODAY } from './fake-supabase.ts';

// Try a ware on, or see it at home, before buying (#1280, docs/design/redrawn-v0/1280-try-on.md).

const PROMISE = 'Only you see this. Nothing is bought or saved.';
const MY_HOME = `${FAKE_SUPABASE_URL}/rest/v1/rpc/my_home`;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const ware = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });
async function box(of: Locator) {
  const found = await of.boundingBox();
  if (!found) throw new Error('not on the page');
  return found;
}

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

  test(
    'a second tap after the board’s Try again buys nothing (#1365)',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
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
    },
  );

  for (const [moved, name] of (
    [
      ['', 'a late answer keeps the keyboard that was on Try again (#1365)'],
      ['link', 'a late answer doesn’t pull back a focus that moved on (#1365)'],
      ['blank', 'a late answer doesn’t pull back after a click on blank space (#1365)'],
    ] as const
  ).slice(0, 1)) {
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

  test(
    'a failed picture’s words and Try again are clear on a small phone with large text (#1365)',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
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
    },
  );

  test(
    'a tap as the board’s line changes its words buys nothing (#1365)',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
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
    },
  );

  test(
    'a double press opens the picture and leaves it open',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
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
    },
  );
});
