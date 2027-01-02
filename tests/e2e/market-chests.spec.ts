import type { Page } from '@playwright/test';
import chestData from '../../content/core/chests.json' with { type: 'json' };
import { enter, expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { doublePress, heldEnter, lastTwoTaps, watchTaps } from './second-tap.ts';

const chests = (page: Page) => page.getByRole('region', { name: 'Chests', exact: true });
const buyWooden = (page: Page) =>
  chests(page).getByRole('button', { name: /^Buy Wooden chest for 60 gold/ });
/** Every chest button that can be pressed. */
const onSale = (page: Page) => chests(page).getByRole('button', { name: /^Buy/, disabled: false });
const scene = (page: Page) => page.getByRole('dialog', { name: 'Wooden chest' });
const collect = (page: Page) => scene(page).getByRole('button', { name: 'Collect' });
/** The Market's purse, on the wares' board. */
const purse = (page: Page, gold: number) =>
  page.getByRole('region', { name: 'Today’s wares' }).getByText(`${gold} gold`, { exact: true });
/** What the board says, where a screen reader hears it. */
const said = (page: Page, words: RegExp) =>
  chests(page).getByRole('status').or(chests(page).getByRole('alert')).filter({ hasText: words });

/** "2 left today", "2 of 3 left" or "Two chests left". */
const left = (n: number, word: string) =>
  new RegExp(`\\b(${n}|${word})( of (3|three))?( chests?)? left\\b`, 'i');
const THREE_TOMORROW = /\b(3|three) more\b[^.]*\btomorrow\b/i;

/** The key each press to buy a chest was sent with. */
const sentKeys = (page: Page) => {
  const keys: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/buy_chest'))
      keys.push((r.postDataJSON() as { p_key: string }).p_key);
  });
  return keys;
};

/** The chest's gold and chances, as content/core/chests.json has them. */
const odds = (kind: string) =>
  chestData.items.find((i) => i.type === 'chest' && i.id === kind)?.data as {
    gold: number[];
    gemChance: number;
    gearChance: number;
    shieldChance: number;
  };
/** A percent beside its words, whichever comes first. */
const chance = (words: string, p: number) => {
  const percent = `(?<!\\d)${Math.round(p * 100)}\\s?%`;
  return new RegExp(`(${words})[^%]{0,60}${percent}|${percent}[^%]{0,60}(${words})`, 'i');
};

test.describe('chests to buy at the Market (#1898)', () => {
  test(
    'three chests with their chances; one is bought, opened and collected',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      await signedIn(page, [], [], null, [], { gold: 200, chestShop: { left: 3 } });
      const sent = sentKeys(page);
      // By the Market’s sign, so that Back returns to the square without a load.
      await page.goto('/');
      await enter(page, 'Market');

      const board = chests(page);
      await expect(board.getByRole('heading', { name: 'Chests' })).toBeVisible();
      const wares = await page.getByRole('region', { name: 'Today’s wares' }).boundingBox();
      const under = await board.boundingBox();
      if (!wares || !under) throw new Error('a board is not on the screen');
      expect(under.y, 'under today’s wares').toBeGreaterThanOrEqual(wares.y + wares.height);

      const each = board
        .getByRole('listitem')
        .filter({ has: page.getByRole('button', { name: /^Buy/ }) });
      await expect(each).toHaveCount(3);
      for (const [i, [kind, name, price]] of [
        ['wooden', 'Wooden chest', '60 gold'],
        ['brass', 'Brass chest', '180 gold'],
        ['jeweled', 'Jeweled chest', '5 gems'],
      ].entries()) {
        const chest = each.nth(i);
        await expect(chest).toContainText(name);
        await expect(chest.locator(`svg.chest--${kind}`)).toBeVisible();
        const button = chest.getByRole('button', { name: new RegExp(`^Buy ${name} for ${price}`) });
        await expect(button).toContainText(price.split(' ')[0]);
        const { gold, gemChance, gearChance, shieldChance } = odds(kind);
        await expect(chest).toContainText(
          new RegExp(`(?<!\\d)${gold[0]}\\D{1,8}${gold[1]}(?!\\d)`),
        );
        // The jeweled chest always holds a gem: said as 100%, "always" or how many.
        await expect(chest).toContainText(
          gemChance < 1
            ? chance('gem', gemChance)
            : /(100\s?%|always)[^%]{0,60}gem|gem[^%]{0,60}(100\s?%|always)|1\s?(–|-|to|or)\s?2 gems/i,
        );
        await expect(chest).toContainText(chance('wear|room', gearChance));
        await expect(chest).toContainText(chance('shield', shieldChance));
      }
      await expect(board).toContainText(/already (own|have)/i);
      await expect(board).toContainText(/less gold/i);
      await expect(board).toContainText(left(3, 'three'));
      // 2 gems held: the jeweled one is off, and says what is missing.
      await expect(each.nth(2).getByRole('button')).toBeDisabled();
      await expect(each.nth(2)).toContainText('3 more gems');

      // Come by a press, no price takes a tap for the first second (`tapGuard.ts`).
      await page.waitForTimeout(1000);
      // A double press, as a hurried player makes it: one chest, and it stays open to be seen.
      await doublePress(page, buyWooden(page), isMobile);
      const inside = scene(page);
      await expect(inside).toContainText('+25 gold');
      await expect(inside).toContainText('+1 gem');
      await expect(inside).toContainText('Copper-toe boots, new to wear');
      await expect(inside).toContainText('A streak shield');
      await expect(collect(page)).toBeFocused();
      // A tap in the scene's first moment does nothing (`settle`).
      await pastDoubleTap(page);
      await collect(page).click();
      await expect(inside).toHaveCount(0);

      await expect(buyWooden(page)).toBeFocused();
      // 200 gold, less 60, and 25 out of the chest.
      await expect(purse(page, 165)).toBeVisible();
      await expect(board).toContainText(left(2, 'two'));
      // The other chests follow the purse: brass is out of reach now, and a gem nearer.
      await expect(each.nth(1).getByRole('button')).toBeDisabled();
      await expect(each.nth(1)).toContainText('15 more gold');
      await expect(each.nth(2)).toContainText('2 more gems');
      expect(sent).toHaveLength(1);

      // Another: Back closes its scene and stays at the Market, the keyboard on its chest.
      // The message form is opened while the answer is on its way: the chest waits for it to close.
      let answer = () => {};
      const held = new Promise<void>((res) => (answer = res));
      await page.route('**/rpc/buy_chest', async (route) => {
        await held;
        await route.fallback();
      });
      await pastDoubleTap(page);
      await buyWooden(page).click();
      await page.getByRole('button', { name: 'Report a problem or send an idea' }).click();
      const form = page.getByRole('dialog', { name: 'Report a problem or send an idea' });
      const words = form.getByRole('textbox', { name: 'Your message' });
      await words.fill('Half a thought');
      const added = page.waitForResponse('**/rpc/bought_chest');
      answer();
      await added;
      // The count is the chest's: the app has it.
      await expect(board).toContainText(left(1, 'one'));
      await expect(inside).toHaveCount(0);
      await expect(words).toHaveValue('Half a thought');
      await page.goBack();
      await expect(form).toHaveCount(0);
      await expect(collect(page)).toBeFocused();
      await page.goBack();
      await expect(inside).toHaveCount(0);
      await expect(page).toHaveURL(/\/market$/);
      await expect(buyWooden(page)).toBeFocused();
      expect(sent).toHaveLength(2);

      // Neither “Collect” nor that Back left a step behind: one more leaves. The top bar has the
      // gold, the gems and the shields, with no reload.
      await page.goBack();
      await expect(page).not.toHaveURL(/market/);
      await expect(page.getByRole('img', { name: 'Gold: 130' })).toBeVisible();
      await expect(page.getByRole('img', { name: 'Gems: 4' })).toBeVisible();
      await expect(
        page
          .getByRole('button', { name: /^Streak: 2 days, 2 streak shields/ })
          .or(page.getByRole('img', { name: 'Streak: 2 days, 2 streak shields' })),
      ).toBeVisible();
    },
  );

  test('a held Enter buys one chest, and neither it nor a double press on Collect buys more', async ({
    page,
    isMobile,
  }) => {
    await watchTaps(page);
    await signedIn(page, [], [], null, [], { gold: 500, chestShop: { left: 3 } });
    const sent = sentKeys(page);
    await page.goto('/market');

    await heldEnter(page, buyWooden(page));
    await expect(scene(page)).toBeVisible();
    await expect(collect(page)).toBeFocused();
    expect(sent).toHaveLength(1);

    await heldEnter(page, collect(page));
    await expect(scene(page)).toHaveCount(0);
    await expect(buyWooden(page)).toBeFocused();
    await expect(purse(page, 465)).toBeVisible();
    await expect(chests(page)).toContainText(left(2, 'two'));
    expect(sent).toHaveLength(1);

    // Again, and closed by a double press: its second lands on a chest that could be bought.
    await pastDoubleTap(page);
    await buyWooden(page).click();
    await expect(scene(page)).toBeVisible();
    await pastDoubleTap(page);
    await doublePress(page, collect(page), isMobile);
    await expect(scene(page)).toHaveCount(0);
    expect((await lastTwoTaps(page))[1], 'or the double press proved nothing').toContain('180');
    await expect(chests(page).getByRole('button', { name: /^Buy Brass/ })).toBeEnabled();
    expect(sent).toHaveLength(2);
  });

  // The purchase answers nothing and the chest is read after it: here that second answer is lost.
  test('a lost answer: pressing again opens that chest, paid once', async ({ page }) => {
    // All the gold for it, and the last chest of the day: the press must still be there.
    await signedIn(page, [], [], null, [], {
      gold: 60,
      chestShop: { left: 1 },
      lose: ['bought_chest'],
    });
    const sent = sentKeys(page);
    await page.goto('/market');

    await buyWooden(page).click();
    await expect(said(page, /\b(won’t|will not|never|not)\b[^.]{0,40}\btwice\b/i)).toBeVisible();
    await expect(scene(page)).toHaveCount(0);
    await expect(buyWooden(page)).toBeEnabled();

    await pastDoubleTap(page);
    await buyWooden(page).click();
    await expect(scene(page)).toContainText('+25 gold');
    expect(sent).toHaveLength(2);
    expect(sent[1], 'the same press keeps its key').toBe(sent[0]);

    await pastDoubleTap(page);
    await collect(page).click();
    // None left: the button is off, so the keyboard is on the board's heading.
    await expect(chests(page).getByRole('heading', { name: 'Chests' })).toBeFocused();
    await expect(onSale(page)).toHaveCount(0);
    // 60 gold, less 60 once, and 25 out of the chest.
    await expect(purse(page, 25)).toBeVisible();
    await expect(chests(page)).toContainText(THREE_TOMORROW);
  });

  test('no answer at all: the press comes back, and the late answers open one chest', async ({
    page,
  }) => {
    await page.clock.install();
    await signedIn(page, [], [], null, [], { gold: 60, chestShop: { left: 1 } });
    let answer = () => {};
    const held = new Promise<void>((res) => (answer = res));
    await page.route('**/rpc/buy_chest', async (route) => {
      await held;
      await route.fallback();
    });
    const sent = sentKeys(page);
    await page.goto('/market');

    await buyWooden(page).click();
    // Past LATE_AFTER_MS (src/core/ui/PlaceWait.tsx).
    await page.clock.fastForward(11_000);
    await expect(said(page, /\b(won’t|will not|never|not)\b[^.]{0,40}\btwice\b/i)).toBeVisible();
    await expect(buyWooden(page)).not.toHaveAttribute('aria-disabled', 'true');

    await pastDoubleTap(page);
    await buyWooden(page).click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1], 'the same press keeps its key').toBe(sent[0]);
    // A ware is being tried on as the answers come: the chest opens over it, not under.
    const tryOn = page.getByRole('dialog', { name: 'Red tarboosh' });
    await page.getByRole('button', { name: 'Try it on: Red tarboosh' }).click();
    await expect(tryOn).toBeVisible();
    answer();

    await expect(scene(page)).toContainText('+25 gold');
    await expect(collect(page)).toBeFocused();
    await pastDoubleTap(page);
    await collect(page).click();
    await expect(scene(page)).toHaveCount(0);
    // Still there, with the keyboard in it.
    await expect(tryOn.getByRole('button', { name: 'Back to the wares' })).toBeFocused();
    // It lies where “Collect” did: a press there right away counts as the same double press.
    await pastDoubleTap(page);
    await tryOn.getByRole('button', { name: 'Back to the wares' }).click();
    // One scene, and 60 gold taken once, with 25 out of the chest.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(purse(page, 25)).toBeVisible();
    await expect(chests(page)).toContainText(THREE_TOMORROW);
  });

  test('another tab bought the last one: plain words, and none left', async ({ page }) => {
    const chestShop = { left: 1 };
    await signedIn(page, [], [], null, [], { gold: 500, chestShop });
    const sent = sentKeys(page);
    await page.goto('/market');
    await expect(chests(page)).toContainText(left(1, 'one'));

    chestShop.left = 0;
    await buyWooden(page).press('Enter');
    await expect(said(page, /tomorrow|today|none|no more|last/i).first()).toBeVisible();
    // The pressed button went off: the keyboard stays on its chest.
    await expect(chests(page).locator('[data-chest="wooden"]')).toBeFocused();
    await expect(chests(page)).toContainText(THREE_TOMORROW);
    await expect(chests(page)).not.toContainText(left(1, 'one'));
    await expect(chests(page)).not.toContainText(/enough for today|couldn’t do that/i);
    await expect(onSale(page)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(purse(page, 500)).toBeVisible();
    expect(sent).toHaveLength(1);
  });

  test(
    'on a 320 px phone nothing of the chests is cut or spills',
    { tag: '@phone' },
    async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
      await page.setViewportSize({ width: 320, height: 640 });
      // Short of all three, so each also says how much is missing.
      await signedIn(page, [], [], null, [], { gold: 30, chestShop: { left: 3 } });
      await page.goto('/market');
      const buttons = chests(page).getByRole('button', { name: /^Buy/ });
      await expect(buttons).toHaveCount(3);
      for (const button of await buttons.all()) {
        const box = await button.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      const cut = await chests(page).evaluate((board) =>
        [...board.querySelectorAll<HTMLElement>('*')]
          .filter((el) => {
            const { left, right, width } = el.getBoundingClientRect();
            // A pixel-wide box is words for a screen reader alone.
            const spills = el.clientWidth > 1 && el.scrollWidth > el.clientWidth;
            return width > 1 && (left < 0 || right > innerWidth || spills);
          })
          .map((el) => `${el.className.toString()}: ${el.textContent}`),
      );
      expect(cut).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      );
    },
  );
});
