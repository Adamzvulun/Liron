import type { Locator, Page } from '@playwright/test';
import { DYES } from '../../src/core/avatar/looks.ts';
import { ground, ratio } from './contrast.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';
import { lastTwoTaps, taps, watchTaps } from './second-tap.ts';

const withFriend = (name = 'Basma') => ({
  fellowship: { friends: [friendCard('00000000-0000-0000-0000-0000000000f1', name)] },
});

/** A wearable is the thing alone, no person in it, whole in its frame and large enough to see. */
async function expectThing(page: Page, id: string) {
  const svg = page.locator(`.market__thing[data-ware="${id}"] svg`);
  await expect(svg.locator(`[data-wear="${id}"]`).first()).toBeAttached();
  const drawn = await svg.evaluate((el, id) => {
    const frame = el.getBoundingClientRect();
    const boxes = [...el.querySelectorAll(`[data-wear="${id}"]`)].map((g) =>
      g.getBoundingClientRect(),
    );
    const width = Math.max(...boxes.map((b) => b.right)) - Math.min(...boxes.map((b) => b.left));
    const height = Math.max(...boxes.map((b) => b.bottom)) - Math.min(...boxes.map((b) => b.top));
    return {
      // Past the frame's edges, in pixels.
      cut: Math.max(
        0,
        ...boxes.flatMap((b) => [
          frame.left - b.left,
          frame.top - b.top,
          b.right - frame.right,
          b.bottom - frame.bottom,
        ]),
      ),
      fills: Math.max(width / frame.width, height / frame.height),
      size: Math.max(width, height),
    };
  }, id);
  expect(drawn.cut, `${id} is cut off`).toBeLessThanOrEqual(2);
  expect(drawn.fills, `${id} is small in its frame`).toBeGreaterThan(0.5);
  expect(drawn.size, `${id} is too small to see`).toBeGreaterThan(40);
}

/** Where it stands on the screen. */
const boxOf = async (of: Locator) => {
  const box = await of.boundingBox();
  if (!box) throw new Error('not on the screen');
  return box;
};

/** A real touch on the phone, a mouse click on the computer. */
const tapAt = (page: Page, isMobile: boolean, x: number, y: number) =>
  isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

/** No press lands for a moment after a list opens or closes, or a gift: a second tap would. */
const pastFirstMoment = (page: Page) => page.waitForTimeout(450);

/**
 * For a press that must fall inside that moment, on any machine: stops the page's clock, which
 * `performance.now` and `event.timeStamp` both read, so only `page.clock.runFor` moves it on.
 * `page.clock.install()` comes before the page loads.
 */
const holdClock = async (page: Page) =>
  // The jump fires what comes due: kept well under LATE_AFTER_MS, or a slow read counts as failed.
  page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000);

test.describe('the Market (#49)', () => {
  test('sells 5 wares; gold buys one, and it goes to the wardrobe', async ({ page, isMobile }) => {
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.goto('/market');
    const wares = page.getByRole('region', { name: 'Today’s wares' }).getByRole('listitem');
    await expect(wares).toHaveCount(5);
    await expect(page.getByText('Five wares a day. Gold only, earned by learning.')).toBeVisible();
    // A list on a phone, one row on a computer.
    const boxes = await wares.evaluateAll((all) => all.map((el) => el.getBoundingClientRect()));
    const [same, next] = isMobile ? (['x', 'y'] as const) : (['y', 'x'] as const);
    expect(new Set(boxes.map((b) => Math.round(b[same]))).size).toBe(1);
    expect(boxes.map((b) => b[next])).toEqual(boxes.map((b) => b[next]).sort((a, b) => a - b));
    expect(new Set(boxes.map((b) => Math.round(b[next]))).size).toBe(5);

    // Wares are things, not five travelers.
    await expectThing(page, 'tarboosh');
    await expectThing(page, 'robe');
    // No whole figure in any ware: a person's head is what the Avatar drew there.
    await expect(page.locator('.market__ware [data-part="head"]')).toHaveCount(0);
    const dye = page.locator('.market__thing[data-ware="indigo-dye"] svg');
    await expect(dye).toBeVisible();
    const fills = await dye.evaluate((el) =>
      [...el.querySelectorAll('*')].map((part) => getComputedStyle(part).fill),
    );
    const indigo = DYES.find((d) => d.id === 'indigo-dye') as (typeof DYES)[number];
    const shades = [indigo.light, indigo.mid, indigo.dark].map(
      (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`,
    );
    expect(
      fills.filter((f) => shades.includes(f)),
      'no cloth in the dye’s color',
    ).not.toEqual([]);

    // The robe costs 180: 50 more gold, said in light red under a price that can't be pressed.
    const robe = page.getByRole('button', { name: /Buy Scholar.s robe for 180 gold/ });
    await expect(robe).toBeDisabled();
    const short = page.getByText('50 more gold');
    await expect(short).toHaveCSS('color', 'rgb(244, 161, 132)');
    expect(ratio([244, 161, 132], await ground(short))).toBeGreaterThanOrEqual(4.5);
    const [price, lack] = await Promise.all([robe.boundingBox(), short.boundingBox()]);
    if (!price || !lack) throw new Error('the price or what is missing is not shown');
    expect(lack.y).toBeGreaterThanOrEqual(price.y + price.height - 1);
    expect(lack.x + lack.width / 2).toBeGreaterThan(price.x);
    expect(lack.x + lack.width / 2).toBeLessThan(price.x + price.width);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });

    await page.getByRole('button', { name: 'Buy Red tarboosh for 60 gold' }).click();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
    await expect(
      wares.filter({ hasText: 'Red tarboosh' }).getByText('Yours', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('70 gold', { exact: true })).toBeVisible();
    // 70 left: the shield (120) is out of reach now.
    await expect(page.getByRole('button', { name: /Buy Streak shield/ })).toBeDisabled();

    // The shop points you to the wardrobe to try it on.
    await pastFirstMoment(page);
    await page.getByRole('link', { name: 'Try it on at your house' }).click();
    await expect(page).toHaveURL(/\/house#wardrobe$/);
    await page.locator('label', { hasText: 'Red tarboosh' }).click();
    await expect(page.getByRole('radio', { name: 'Red tarboosh' })).toBeChecked();
  });

  test('on a 320 px phone the words keep room and nothing spills (#995)', async ({ page }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
    await page.setViewportSize({ width: 320, height: 640 });
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.goto('/market');
    await expect(page.getByRole('region', { name: 'Today’s wares' })).toBeVisible();
    const words = page.locator('.market__words');
    await expect(words).toHaveCount(5);
    for (const each of await words.all()) {
      const { width, spills } = await each.evaluate((el) => ({
        width: el.clientWidth,
        spills: el.scrollWidth > el.clientWidth,
      }));
      expect(width).toBeGreaterThan(110);
      expect(spills).toBe(false);
    }
    await expectThing(page, 'tarboosh');
    await expectThing(page, 'robe');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });

  test('from the square, the Market’s picture stands behind the board, and back', async ({
    page,
    isMobile,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.goto('/');
    const sign = page.getByRole('link', { name: /^Market: / });
    await sign.click();
    await expect(page).toHaveURL(/\/market$/);
    const backdrop = page.locator('.hall-backdrop[data-hall="market"]');
    const picture = backdrop.locator('picture img');
    await expect(picture).toHaveClass(/place-picture--in/);
    await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
    await expect(picture).toHaveCSS('filter', 'none');
    expect(await picture.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain(
      isMobile ? '/market-780' : '/market-1920',
    );

    const board = page.getByRole('region', { name: 'Today’s wares' });
    await expect(board.getByRole('listitem')).toHaveCount(5);
    const screen = () => page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    const box = async (of: typeof board) => {
      const found = await of.boundingBox();
      if (!found) throw new Error('not on the page');
      return found;
    };
    // The board leaves the stalls in sight.
    const { width, height } = await screen();
    const top = (await box(board)).y;
    expect(top).toBeGreaterThanOrEqual(Math.floor(height * (isMobile ? 0.4 : 0.31)));
    expect(top).toBeLessThan(height);
    // The picture is as large as the screen and stays put while the list scrolls.
    const held = async () => {
      const at = await box(picture);
      const now = await screen();
      expect(Math.abs(at.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(at.height - now.height)).toBeLessThanOrEqual(1);
      expect(at.width).toBeGreaterThanOrEqual(now.width - 1);
    };
    expect((await box(picture)).width).toBeLessThanOrEqual(width + 1);
    await held();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    if (isMobile) expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await held();

    // Back to the square, and in again.
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await sign.click();
    await expect(picture).toHaveClass(/place-picture--in/);
    await expect(board.getByRole('listitem')).toHaveCount(5);

    // A low window (a phone held sideways, a small laptop): the first ware and its price are near.
    await page.setViewportSize(
      isMobile ? { width: 844, height: 390 } : { width: 1280, height: 600 },
    );
    await page.evaluate(() => scrollTo(0, 0));
    const thing = page.locator('.market__thing[data-ware="tarboosh"]');
    const buy = page.getByRole('button', { name: 'Buy Red tarboosh for 60 gold' });
    const [first, price, low] = [await box(thing), await box(buy), await screen()];
    expect(first.y).toBeLessThan(low.height);
    expect(price.y + price.height - first.y).toBeLessThanOrEqual(low.height);
    await held();
  });

  test('sells a chair, shown in a room, which then goes in your room (#443)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.goto('/market');
    const chair = page
      .getByRole('region', { name: 'Today’s wares' })
      .getByRole('listitem')
      .filter({ hasText: 'Chair' });
    await expect(chair.getByText('Common · for your room')).toBeVisible();
    // The corner room's own chair (#1365).
    await expect(chair.locator('.market__room image[href*="home-chair.room"]')).toHaveCount(1);
    await chair.getByRole('button', { name: 'Buy Chair for 60 gold' }).click();
    await expect(page.getByText('Chair is yours.')).toBeVisible();
    await pastFirstMoment(page);
    await page.getByRole('link', { name: 'Place it in your room' }).click();
    await expect(page).toHaveURL(/\/house$/);
    await page.getByRole('button', { name: 'Decorate' }).click();
    await page.getByRole('button', { name: 'Pick up the chair' }).click();
    // Set down on the rug, in the middle of the room.
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Set down the chair.')).toBeVisible();
    const save = page.waitForRequest('**/rpc/save_home');
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    const { p_layout } = (await save).postDataJSON() as { p_layout: { pieces: { id: string }[] } };
    expect(p_layout.pieces.map((p) => p.id)).toContain('home-chair');
  });

  test('a ware whose drawing fails to load can still be bought', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.route(/\/assets\/tarboosh-[\w-]{8}\.json$/, (route) => route.abort());
    const failed = page.waitForEvent('requestfailed', (r) => r.url().includes('/tarboosh-'));
    await page.goto('/market');
    await failed;
    // The other drawings are not lost with it.
    await expectThing(page, 'robe');
    // The line saying so moves the wares: no press lands for a moment (#1418).
    await expect(page.getByText(/couldn’t be loaded/)).toBeVisible();
    await page.waitForTimeout(450);
    const tarboosh = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    await tarboosh.getByRole('button', { name: 'Buy Red tarboosh for 60 gold' }).click();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
  });

  test('the board doesn’t move when the first-visit card closes', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 130, guideSeen: [] });
    await page.goto('/market');
    const card = page.getByRole('region', { name: 'About The Market' });
    await expect(card).toBeVisible();
    await expect(page.locator('.market__ware')).toHaveCount(5);
    const price = page.getByRole('button', { name: 'Buy Red tarboosh for 60 gold' });
    const before = await price.boundingBox();
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    expect(await price.boundingBox()).toEqual(before);
  });

  test('on a big screen the board takes the approved picture’s width', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a phone has one layout');
    await page.setViewportSize({ width: 1920, height: 1080 });
    // A friend to give to, and too little gold for any ware: the tallest board (#1288).
    await signedIn(page, [], [], null, [], withFriend());
    // The last half minute: the longest the last line gets.
    await page.clock.setFixedTime(new Date(2026, 10, 2, 23, 59, 30));
    await page.goto('/market');
    await expect(page.locator('.market__ware')).toHaveCount(5);
    await expect(page.getByRole('button', { name: 'Give to a friend' })).toHaveCount(4);
    // The lowest window that gets the big board, the picture's own size, and the narrowest.
    for (const [width, height] of [
      [1920, 880],
      [1920, 1080],
      [1600, 880],
    ] as const) {
      await page.setViewportSize({ width, height });
      if (width === 1920) {
        const board = await page.getByRole('region', { name: 'Today’s wares' }).boundingBox();
        expect(board?.width).toBeGreaterThan(1520);
        expect(board?.width).toBeLessThan(1610);
      }
      await expect(page.getByText('New wares in less than a minute')).toBeInViewport({ ratio: 1 });
    }
  });

  test('a 25-letter friend name can be read whole, inside its ware’s column (#1288)', async ({
    page,
    isMobile,
  }) => {
    const name = 'Wolfeschlegelsteinhausenb';
    await signedIn(page, [], [], null, [], { gold: 130, ...withFriend(name) });
    // [width, height, text size in %].
    const screens = isMobile
      ? ([
          [320, 640, 100],
          [320, 640, 200],
        ] as const)
      : ([
          [1280, 800, 100],
          [1600, 880, 200],
        ] as const);
    for (const [width, height, text] of screens) {
      const on = `${width} x ${height}, text at ${text}%`;
      await page.setViewportSize({ width, height });
      await page.goto('/market');
      const opens = page.getByRole('button', { name: 'Give to a friend' });
      await expect(opens).toHaveCount(4);
      // 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
      if (text === 200) await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
      await ware.getByRole('button', { name: 'Give to a friend' }).click();
      await pastFirstMoment(page);
      const friend = ware.getByRole('button', { name });
      await expect(friend).toHaveText(name);
      // Each line with the list open: how far past the ware's column it goes, and whether it is cut.
      const fits = async (when: string) => {
        const seen = await ware.evaluate((li) => {
          const box = li.getBoundingClientRect();
          const s = getComputedStyle(li);
          const left = box.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
          const right = box.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
          const lines = '[role="group"] :is(p, button), [role="status"]:not(:empty)';
          return [...li.querySelectorAll(lines)].map((el) => {
            const at = el.getBoundingClientRect();
            return {
              words: el.textContent,
              past: Math.round(Math.max(0, left - at.left, at.right - right)),
              cut: el.scrollWidth > el.clientWidth + 1,
            };
          });
        });
        expect.soft(seen, when).toEqual(seen.map((each) => ({ ...each, past: 0, cut: false })));
        expect
          .soft(
            await page.evaluate(() => document.documentElement.scrollWidth),
            `${when}: sideways`,
          )
          .toBeLessThanOrEqual(width);
      };
      await fits(on);
      // The list stays open after a gift, and says the name once more.
      await friend.click();
      await expect(ware.getByText(`Red tarboosh is on its way to ${name}.`)).toBeVisible();
      await fits(`${on}, given`);
    }
  });

  test('the friends list takes the keyboard, and Cancel or Escape closes it (#1288)', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 500, ...withFriend() });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    const open = ware.getByRole('button', { name: 'Give to a friend' });
    const list = ware.getByRole('group', { name: 'Give Red tarboosh to a friend' });
    const cancel = ware.getByRole('button', { name: 'Cancel', exact: true });
    const openByKey = async () => {
      await page.keyboard.press('Enter');
      await expect(list).toBeVisible();
      await expect
        .poll(() => list.evaluate((el) => el.contains(document.activeElement)), {
          message: 'the keyboard is not in the friends list',
        })
        .toBe(true);
    };
    const closed = async () => {
      await expect(list).toHaveCount(0);
      await expect(open).toBeFocused();
      await expect(page).toHaveURL(/\/market$/);
    };

    await open.focus();
    await openByKey();
    await page.keyboard.press('Escape');
    await closed();

    await openByKey();
    await cancel.focus();
    await page.keyboard.press('Enter');
    await closed();

    // A click on the list's words keeps the keyboard in it.
    await open.click();
    await pastFirstMoment(page);
    await list.getByText('For 60 gold, to:').click();
    await page.keyboard.press('Escape');
    await closed();

    // By finger or mouse.
    await open.click();
    await pastFirstMoment(page);
    await cancel.click();
    await closed();

    // After a gift, with nobody left to pick, it still closes and opens.
    await openByKey();
    await list.getByRole('button', { name: 'Basma' }).focus();
    await page.keyboard.press('Enter');
    await expect(ware.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
    await page.keyboard.press('Escape');
    await closed();
    await openByKey();
    await page.keyboard.press('Escape');
    await closed();
  });

  test('Cancel comes back to “Give to a friend” when the gold ran short (#1288)', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 100, ...withFriend() });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    const open = ware.getByRole('button', { name: 'Give to a friend' });
    await open.click();
    await pastFirstMoment(page);
    await ware.getByRole('button', { name: 'Basma' }).click();
    await expect(ware.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
    await pastFirstMoment(page);
    await ware.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(open).toBeFocused();
    await expect(open).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Enter');
    await expect(ware.getByRole('group')).toHaveCount(0);
  });

  test('a repeated Enter gives nothing away (#1288)', async ({ page }) => {
    await signedIn(page, [], [], null, [], {
      gold: 500,
      fellowship: {
        friends: ['Basma', 'Karim'].map((n, i) =>
          friendCard(`00000000-0000-0000-0000-0000000000f${i + 1}`, n),
        ),
      },
    });
    let gifts = 0;
    page.on('request', (r) => void (r.url().endsWith('/rpc/give_item') && gifts++));
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    const list = ware.getByRole('group', { name: 'Give Red tarboosh to a friend' });
    await ware.getByRole('button', { name: 'Give to a friend' }).focus();
    // Held, or pressed twice: the second keydown lands on whatever took the focus.
    await page.keyboard.down('Enter');
    await expect(list).toBeFocused();
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(list).toBeFocused();
    expect(gifts).toBe(0);

    // Cancel comes first, then the friends.
    await page.keyboard.press('Tab');
    await expect(list.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(list.getByRole('button', { name: 'Basma' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(ware.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
    await expect(list).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(list.getByRole('button', { name: 'Karim' })).toBeEnabled();
    expect(gifts).toBe(1);
  });

  const threeFriends = {
    friends: ['Basma', 'Karim', 'Dana'].map((n, i) =>
      friendCard(`00000000-0000-0000-0000-0000000000f${i + 1}`, n),
    ),
  };

  /** The calls that spend gold. */
  const spending = (page: Page) => {
    const calls: string[] = [];
    page.on('request', (r) => {
      if (/\/rpc\/(give_item|buy_item)$/.test(r.url())) calls.push(r.url());
    });
    return calls;
  };

  test('a double press on “Give to a friend” gives nothing (#1288)', async ({ page, isMobile }) => {
    await page.setViewportSize(
      isMobile ? { width: 320, height: 568 } : { width: 1280, height: 720 },
    );
    await signedIn(page, [], [], null, [], { gold: 500, fellowship: threeFriends });
    const spent = spending(page);
    await page.clock.install();
    await watchTaps(page);
    // The middle, and the very bottom edge, which the open list's next line comes under.
    for (const down of [0.5, 0.95]) {
      await page.clock.resume();
      await page.goto('/market');
      const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
      const open = ware.getByRole('button', { name: 'Give to a friend' });
      await open.scrollIntoViewIfNeeded();
      const at = await boxOf(open);
      const y = await page.evaluate(() => scrollY);
      await holdClock(page);
      for (let tap = 0; tap < 2; tap++)
        await tapAt(page, isMobile, at.x + at.width / 2, at.y + at.height * down);
      // The second press may rest the focus on a button there, but presses nothing.
      await expect(ware.getByRole('group')).toBeVisible();
      await expect.poll(() => lastTwoTaps(page)).toEqual(['Give to a friend', 'Cancel']);
      expect(await page.evaluate(() => scrollY), 'the page moved under the pointer').toBe(y);
      expect(spent).toEqual([]);
    }
  });

  test('a double press on “Cancel” spends nothing and stays closed (#1288)', async ({
    page,
    isMobile,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 500, fellowship: threeFriends });
    const spent = spending(page);
    await page.clock.install();
    await watchTaps(page);
    const screens = isMobile ? [320, 390] : [1280];
    for (const width of screens) {
      await page.setViewportSize({ width, height: isMobile ? 844 : 720 });
      await page.clock.resume();
      await page.goto('/market');
      await expect(page.getByRole('button', { name: 'Give to a friend' }).first()).toBeVisible();
      await holdClock(page);
      // The first ware, and the last, at the page's end.
      for (const name of ['Red tarboosh', 'Chair']) {
        const ware = page.getByRole('listitem').filter({ hasText: name });
        const open = ware.getByRole('button', { name: 'Give to a friend' });
        await open.scrollIntoViewIfNeeded();
        const was = await boxOf(open);
        // The first moment of the list just closed holds for the whole board.
        await page.clock.runFor(450);
        await open.click();
        await page.clock.runFor(450);
        const cancel = ware.getByRole('button', { name: 'Cancel', exact: true });
        const at = await boxOf(cancel);
        const shared = {
          x: Math.min(was.x + was.width, at.x + at.width) - Math.max(was.x, at.x),
          y: Math.min(was.y + was.height, at.y + at.height) - Math.max(was.y, at.y),
        };
        expect(shared.x, `${width}: Cancel stands where the opener stood`).toBeGreaterThan(24);
        expect(shared.y, `${width}: Cancel stands where the opener stood`).toBeGreaterThan(24);
        for (let tap = 0; tap < 2; tap++)
          await tapAt(page, isMobile, at.x + at.width / 2, at.y + at.height / 2);
        await expect.poll(() => lastTwoTaps(page)).toEqual(['Cancel', 'Give to a friend']);
        await expect(ware.getByRole('group')).toHaveCount(0);
        await expect(open, `${width} ${name}`).toBeFocused();
        expect(spent).toEqual([]);
      }
    }
  });

  test('a friend can’t be pressed in the list’s first moment (#1288)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 500, ...withFriend() });
    const spent = spending(page);
    await page.clock.install();
    await watchTaps(page);
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    const open = ware.getByRole('button', { name: 'Give to a friend' });
    await expect(open).toBeVisible();
    await holdClock(page);
    await open.click();
    const friend = ware.getByRole('button', { name: 'Basma' });
    await friend.click();
    await expect.poll(() => lastTwoTaps(page)).toEqual(['Give to a friend', 'Basma']);
    await expect(friend).toBeEnabled();
    expect(spent).toEqual([]);
    // Once the moment is over, the same press gives.
    await page.clock.runFor(450);
    await friend.click();
    await expect(ware.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
    expect(spent).toHaveLength(1);
  });

  test('quick presses on “Cancel” at the page’s end buy nothing (#1288)', async ({
    page,
    isMobile,
  }) => {
    // Closing shortens the page: what is above comes down under the finger.
    await page.setViewportSize(
      isMobile ? { width: 320, height: 568 } : { width: 1280, height: 600 },
    );
    await signedIn(page, [], [], null, [], { gold: 500, ...withFriend() });
    const spent = spending(page);
    await page.clock.install();
    await watchTaps(page);
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Chair' });
    const open = ware.getByRole('button', { name: 'Give to a friend' });
    await expect(open).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await holdClock(page);
    await open.click();
    await page.clock.runFor(450);
    await page.evaluate(() => scrollBy(0, 50));
    const at = await boxOf(ware.getByRole('button', { name: 'Cancel', exact: true }));
    // Each less than the first moment after the one before it, the last well past it.
    for (let tap = 0; tap < 3; tap++) {
      if (tap) await page.clock.runFor(300);
      await tapAt(page, isMobile, at.x + at.width / 2, at.y + at.height / 2);
    }
    await expect
      .poll(async () => (await taps(page)).map((tap) => tap.on))
      .toEqual(['Give to a friend', 'Cancel', 'See it at home', 'See it at home']);
    await expect(ware.getByRole('group')).toHaveCount(0);
    // Nor opened: what comes under the finger is the button that shows the chair in a room.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(spent).toEqual([]);
    await expect(page.getByText('500 gold', { exact: true })).toBeVisible();
  });

  test('the page holds still as a tap opens the list, wherever it is scrolled (#1288)', async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize(
      isMobile ? { width: 320, height: 568 } : { width: 1280, height: 600 },
    );
    await signedIn(page, [], [], null, [], { gold: 1000, fellowship: threeFriends });
    const spent = spending(page);
    // [ware, how far from the screen's top its opener stands; null: the page's end].
    for (const [name, top] of [
      ['Indigo dye', null],
      ['Red tarboosh', 40],
      ['Scholar’s robe', 40],
    ] as const) {
      await page.goto('/market');
      const ware = page.getByRole('listitem').filter({ hasText: name.split('’')[0] });
      const open = ware.getByRole('button', { name: 'Give to a friend' });
      await expect(open).toBeVisible();
      if (top === null)
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      else await open.evaluate((el, to) => scrollBy(0, el.getBoundingClientRect().top - to), top);
      const was = await boxOf(open);
      const y = await page.evaluate(() => scrollY);
      const spot = [was.x + was.width / 2, was.y + was.height / 2] as const;
      await tapAt(page, isMobile, ...spot);
      await expect(ware.getByRole('group')).toBeVisible();
      await pastFirstMoment(page);
      expect(await page.evaluate(() => scrollY), `${name}: opened`).toBe(y);
      const cancel = ware.getByRole('button', { name: 'Cancel', exact: true });
      expect((await boxOf(cancel)).y, `${name}: Cancel where the opener was`).toBeCloseTo(was.y, 0);
      // The same spot again, at leisure: that is Cancel, not a friend.
      await tapAt(page, isMobile, ...spot);
      await expect(ware.getByRole('group')).toHaveCount(0);
      expect(await page.evaluate(() => scrollY), `${name}: closed`).toBe(y);
      expect((await boxOf(open)).y, `${name}: the opener is back`).toBeCloseTo(was.y, 0);
      expect(spent).toEqual([]);
      await expect(page.getByText('1,000 gold', { exact: true })).toBeVisible();
    }
  });

  test('the page holds still as a tap on “Cancel” near its top closes the list (#1288)', async ({
    page,
    isMobile,
  }) => {
    // In one column, where the page stays long enough to hold its place.
    await page.setViewportSize({ width: 320, height: 568 });
    const names = Array.from({ length: 18 }, (_, i) => `Friend ${i + 1}`);
    for (const many of [18, 3]) {
      await signedIn(page, [], [], null, [], {
        gold: 1000,
        fellowship: {
          friends: names
            .slice(0, many)
            .map((n, i) => friendCard(`00000000-0000-0000-0000-${String(i).padStart(12, '0')}`, n)),
        },
      });
      const spent = spending(page);
      await page.goto('/market');
      const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
      const open = ware.getByRole('button', { name: 'Give to a friend' });
      await open.click();
      await pastFirstMoment(page);
      const cancel = ware.getByRole('button', { name: 'Cancel', exact: true });
      await cancel.evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - 8));
      const was = await boxOf(cancel);
      const y = await page.evaluate(() => scrollY);
      await tapAt(page, isMobile, was.x + was.width / 2, was.y + was.height / 2);
      await expect(ware.getByRole('group')).toHaveCount(0);
      expect(await page.evaluate(() => scrollY), `${many} friends`).toBe(y);
      expect((await boxOf(open)).y, `${many} friends`).toBeCloseTo(was.y, 0);
      expect(spent).toEqual([]);
      await expect(page.getByText('1,000 gold', { exact: true })).toBeVisible();
    }
  });

  test('a second tap on a friend gives nothing more, however late the answer (#1288)', async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize(
      isMobile ? { width: 320, height: 568 } : { width: 1280, height: 600 },
    );
    const spent = spending(page);
    // The server's wait, and the second tap's: during the answer's wait, and just after a slow one.
    for (const [server, again] of [
      [120, 200],
      [600, 0],
    ]) {
      // 190 gold: after one Indigo dye a “more gold” line comes above and slides the list.
      await signedIn(page, [], [], null, [], { gold: 190, fellowship: threeFriends });
      await page.route('**/rest/v1/rpc/give_item', async (route) => {
        await new Promise((later) => setTimeout(later, server));
        await route.fallback();
      });
      await page.goto('/market');
      const ware = page.getByRole('listitem').filter({ hasText: 'Indigo dye' });
      await ware.getByRole('button', { name: 'Give to a friend' }).click();
      await pastFirstMoment(page);
      const karim = ware.getByRole('button', { name: 'Karim' });
      await karim.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const at = await boxOf(karim);
      const spot = [at.x + at.width / 2, at.y + at.height * 0.2] as const;
      spent.length = 0;
      await tapAt(page, isMobile, ...spot);
      if (again) await page.waitForTimeout(again);
      else await expect(ware.getByText('Indigo dye is on its way to Karim.')).toBeVisible();
      await tapAt(page, isMobile, ...spot);
      // No answer is still on its way.
      await expect(ware.getByRole('button', { name: 'Close', exact: true })).toBeEnabled();
      expect(spent, `answered after ${server} ms`).toHaveLength(1);
      await expect(page.getByText('130 gold', { exact: true })).toBeVisible();
      await expect(ware.getByText('Indigo dye is on its way to Karim.')).toBeVisible();
    }
  });

  test('Escape far down the list brings its opener back into sight (#1288)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await signedIn(page, [], [], null, [], { gold: 500, ...withFriend() });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    const open = ware.getByRole('button', { name: 'Give to a friend' });
    await open.focus();
    await page.keyboard.press('Enter');
    await expect(ware.getByRole('group')).toBeFocused();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    await expect(open).toBeInViewport({ ratio: 1 });
  });

  test('while a gift is on its way, the list stays open (#1288)', async ({ page }) => {
    // A short window, so the ware can be scrolled out of sight.
    await page.setViewportSize({ width: 390, height: 500 });
    await signedIn(page, [], [], null, [], { gold: 500, ...withFriend() });
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/give_item', async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    const list = ware.getByRole('group', { name: 'Give Red tarboosh to a friend' });
    await ware.getByRole('button', { name: 'Give to a friend' }).click();
    await pastFirstMoment(page);
    await list.getByRole('button', { name: 'Basma' }).click();
    await page.keyboard.press('Escape');
    await expect(list).toBeVisible();
    await list.getByRole('button', { name: 'Cancel', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(list).toBeVisible();
    // Back on the friend, whose button the answer turns off.
    await list.getByRole('button', { name: 'Basma' }).focus();
    // Gone elsewhere on the page meanwhile: what is read there stays where it is on screen.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const read = page.getByText(/^New wares in /);
    const was = (await boxOf(read)).y;
    answer();
    await expect(ware.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
    await expect(list).toBeFocused();
    // Drawn, with its letters: the browser has made up for the new line above by then.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
    });
    // A pixel for rounding.
    expect(Math.abs((await boxOf(read)).y - was)).toBeLessThanOrEqual(1);
  });

  test('after a buy by keyboard, you are still on that ware (#1288)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 240 });
    await page.goto('/market');
    const buy = async (name: string) => {
      const ware = page.getByRole('listitem').filter({ hasText: name });
      await ware.getByRole('button', { name: new RegExp(`^Buy ${name} for`) }).focus();
      await page.keyboard.press('Enter');
      await expect(ware.getByText(`${name} is yours.`)).toBeVisible();
      await expect
        .poll(() => ware.evaluate((li) => li.contains(document.activeElement)), {
          message: `the keyboard left the ${name}`,
        })
        .toBe(true);
    };

    await buy('Indigo dye');
    // Tab goes on from there, not from the top of the page.
    const was = await page.evaluateHandle(() => document.activeElement as Element);
    await page.keyboard.press('Tab');
    const onward = await was.evaluate(
      (el) =>
        !!(
          el.compareDocumentPosition(document.activeElement as Element) &
          Node.DOCUMENT_POSITION_FOLLOWING
        ),
    );
    expect(onward).toBe(true);
    // And again for the next one.
    await buy('Chair');
    // The shield's button stays, turned off once the gold is gone.
    await buy('Streak shield');
    await expect(page.locator('[data-price="streak-shield"]')).toBeFocused();
    await expect(page.getByRole('button', { name: /^Buy Streak shield/ })).toBeDisabled();
  });

  test('with no connection a buy says so in plain words, and works once it is back (#1288)', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Indigo dye' });
    const buy = ware.getByRole('button', { name: 'Buy Indigo dye for 60 gold' });
    await page.route('**/rest/v1/rpc/buy_item', (route) => route.abort('internetdisconnected'));
    await buy.focus();
    await page.keyboard.press('Enter');
    // Not “no gold was spent”: the answer may be what was lost.
    await expect(ware.getByRole('status')).toHaveText(
      'We couldn’t reach the Market. Check your connection and try again.',
    );
    expect(await ware.evaluate((li) => li.contains(document.activeElement))).toBe(true);

    await page.unroute('**/rest/v1/rpc/buy_item');
    await expect(buy).toBeEnabled();
    await buy.click();
    await expect(ware.getByText('Indigo dye is yours.')).toBeVisible();
    await expect(page.getByText('70 gold', { exact: true })).toBeVisible();
  });

  test('a buy whose answer is lost shows what happened, paid once (#1305)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 500, lose: ['buy_item'] });
    const spent = spending(page);
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Streak shield' });
    await ware.getByRole('button', { name: 'Buy Streak shield for 120 gold' }).click();
    await expect(ware.getByRole('status')).toHaveText('Streak shield is yours.');
    await expect(page.getByText('380 gold', { exact: true })).toBeVisible();
    expect(spent).toHaveLength(1);
  });

  test('a gift whose answer is lost isn’t called unsent (#1305)', async ({ page }) => {
    await signedIn(page, [], [], null, [], {
      gold: 500,
      lose: ['give_item'],
      fellowship: threeFriends,
    });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    await ware.getByRole('button', { name: 'Give to a friend' }).click();
    await pastFirstMoment(page);
    await ware.getByRole('button', { name: 'Basma' }).click();
    await expect(
      ware.getByText('No answer came. The gold in your purse shows whether it was paid.'),
    ).toBeVisible();
    // The purse was read again before another try is offered.
    await expect(page.getByText('440 gold', { exact: true })).toBeVisible();
  });

  // One test per width: the fake keeps what was bought, and a second shield can’t be bought twice.
  for (const width of [320, 1280]) {
    test(`a double tap on the shield’s price buys one, ${width} px (#1305)`, async ({
      page,
      isMobile,
    }) => {
      await signedIn(page, [], [], null, [], { gold: 500 });
      const spent = spending(page);
      await page.setViewportSize({ width, height: 720 });
      await page.clock.install();
      await watchTaps(page);
      await page.goto('/market');
      const buy = page.getByRole('button', { name: /^Buy Streak shield/ });
      await buy.scrollIntoViewIfNeeded();
      const at = await boxOf(buy);
      const tap = () => tapAt(page, isMobile, at.x + at.width / 2, at.y + at.height / 2);
      await holdClock(page);
      await tap();
      await expect(page.getByText('Streak shield is yours.')).toBeVisible();
      // The player's own gap between two taps.
      await page.clock.runFor(200);
      await tap();
      await expect.poll(() => lastTwoTaps(page)).toEqual(['120', '120']);
      await expect(page.getByText('Streak shield is yours.')).toBeVisible();
      expect(spent).toHaveLength(1);
    });
  }

  test('a held Enter on the shield’s price buys one (#1305)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 500 });
    const spent = spending(page);
    await page.goto('/market');
    await page.getByRole('button', { name: /^Buy Streak shield/ }).focus();
    await page.keyboard.down('Enter');
    await expect(page.getByText('Streak shield is yours.')).toBeVisible();
    // The key is still down: it repeats onto the button that stayed.
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(page.getByRole('button', { name: /^Buy Streak shield/ })).toBeFocused();
    expect(spent).toHaveLength(1);
  });

  test('with no connection at all, the Market says so (#1288, #1305)', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 500 });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Streak shield' });
    await expect(ware.getByRole('button')).toBeEnabled();
    await page.route('**/rest/v1/**', (route) => route.abort('internetdisconnected'));
    await ware.getByRole('button').click();
    await expect(ware.getByRole('status')).toHaveText(
      'We couldn’t reach the Market. Check your connection and try again.',
    );
    await expect(page.getByText('500 gold', { exact: true })).toBeVisible();
  });

  test('a buy with no answer says so after 10 s, and a late answer counts (#1418)', async ({
    page,
  }) => {
    await page.clock.install();
    await signedIn(page, [], [], null, [], { gold: 500 });
    const spent = spending(page);
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/buy_item', async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    const other = page.getByRole('button', { name: 'Buy Indigo dye for 60 gold' });
    await ware.getByRole('button', { name: /^Buy/ }).click();
    await expect(other).toBeDisabled();
    await page.clock.fastForward(10_000);
    await expect(ware.getByRole('status')).toHaveText(
      'No answer came. It may still have gone through.',
    );
    await expect(other).toBeEnabled();
    // A second press joins the first: one buy, and the words come again.
    await page.clock.fastForward(500);
    await ware.getByRole('button', { name: /^Buy/ }).click();
    await expect(other).toBeDisabled();
    await page.clock.fastForward(10_000);
    await expect(other).toBeEnabled();
    answer();
    await expect(ware.getByText('Red tarboosh is yours.')).toBeVisible();
    await expect(ware.getByText('In the Wardrobe, look under Gear, then Head.')).toBeVisible();
    expect(spent).toHaveLength(1);
  });

  test('a gift with no answer says so after 10 s, and the list can close (#1418)', async ({
    page,
  }) => {
    await page.clock.install();
    await signedIn(page, [], [], null, [], { gold: 500, ...withFriend() });
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/give_item', async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto('/market');
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    await ware.getByRole('button', { name: 'Give to a friend' }).click();
    await page.clock.fastForward(500);
    await ware.getByRole('button', { name: 'Basma' }).click();
    await page.clock.fastForward(10_000);
    await expect(ware.getByText('No answer came. It may still have gone through.')).toBeVisible();
    await page.clock.fastForward(500);
    await ware.getByRole('button', { name: 'Cancel' }).click();
    await expect(ware.getByRole('group')).toHaveCount(0);
    answer();
    await expect(ware.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
    await expect(page.getByText('440 gold', { exact: true })).toBeVisible();
  });

  test('when the stall has changed, the new wares come and the words stay (#1418)', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 500 });
    let gone = false;
    await page.route('**/rest/v1/rpc/buy_item', (route) => {
      gone = true;
      return route.fulfill({ status: 400, json: { message: 'not for sale today' } });
    });
    await page.route('**/rest/v1/rpc/market_today', async (route) => {
      if (!gone) return route.fallback();
      return route.fulfill({
        json: {
          day: '2026-11-10',
          wares: [
            {
              id: 'indigo',
              kind: 'color',
              slot: null,
              rarity: 'common',
              price: 60,
              owned: false,
              affordable: true,
            },
          ],
        },
      });
    });
    await page.goto('/market');
    await page.getByRole('button', { name: 'Buy Red tarboosh for 60 gold' }).focus();
    await page.keyboard.press('Enter');
    const words = page.getByText('That’s gone; the stall has new wares today.');
    await expect(words).toBeVisible();
    await expect(words).toBeFocused();
    await expect(page.getByRole('listitem').filter({ hasText: 'Red tarboosh' })).toHaveCount(0);
  });

  test('what you own says so instead of a price', async ({ page }) => {
    await signedIn(page, [], [], null, [], {
      gold: 500,
      owned: ['robe'],
      today: { streak_shields: 2 },
    });
    await page.goto('/market');
    await expect(page.getByText('Yours', { exact: true })).toBeVisible();
    await expect(page.getByText('You hold 2')).toBeVisible();
    await expect(page.getByRole('button', { name: /Buy Scholar/ })).toHaveCount(0);
  });
});
