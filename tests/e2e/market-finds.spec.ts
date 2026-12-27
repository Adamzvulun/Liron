import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

// The small finds in the Market (#1418): 114 (gift and companion words, long names) and 120 (a
// ware whose picture can't load).

const friends = (...names: string[]) => ({
  fellowship: {
    friends: names.map((name, i) =>
      friendCard(`00000000-0000-0000-0000-0000000000f${i + 1}`, name),
    ),
  },
});

/** No press lands for a moment after a list opens or closes, or a gift: a second tap would. */
const pastFirstMoment = (page: Page) => page.waitForTimeout(450);

const wareOf = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

/** The words of `name` in there that are split over two lines, or leave the ware. */
const brokenOrOut = (of: Locator, name: string) =>
  of.evaluate((el, name) => {
    const ware = el.closest('li') as HTMLElement;
    const { left, right } = ware.getBoundingClientRect();
    const found: string[] = [];
    const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      for (const word of name.split(' ')) {
        const at = node.textContent?.indexOf(word) ?? -1;
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + word.length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 1);
        if (new Set(rects.map((r) => Math.round(r.top))).size > 1) found.push(`${word}: split`);
        if (rects.some((r) => r.left < left - 1 || r.right > right + 1)) found.push(`${word}: out`);
      }
    }
    return found;
  }, name);

test.describe('the Market’s small finds (#1418)', () => {
  test('114a: once a gift is sent, closing the list isn’t called “Cancel”', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 500, ...friends('Basma', 'Chen') });
    await page.goto('/market');
    const ware = wareOf(page, 'Red tarboosh');
    const opener = ware.getByRole('button', { name: 'Give to a friend' });
    const list = ware.getByRole('group', { name: 'Give Red tarboosh to a friend' });
    const cancel = ware.getByRole('button', { name: 'Cancel', exact: true });
    await opener.click();
    await pastFirstMoment(page);
    await expect(cancel).toBeVisible();

    // A gift that is refused: nothing was sent, so there is still something to cancel.
    const give = '**/rest/v1/rpc/give_item';
    await page.route(give, (r) => r.fulfill({ status: 400, json: { message: 'too little gold' } }));
    const refused = page.waitForResponse(give);
    await list.getByRole('button', { name: 'Basma' }).click();
    await refused;
    await expect(ware.getByRole('status').filter({ hasText: /\S/ })).toBeVisible();
    await expect(cancel).toBeVisible();
    await page.unroute(give);
    await pastFirstMoment(page);

    // Sent: the gift can't be called back, so nothing says “Cancel”, after one gift or two.
    for (const name of ['Basma', 'Chen']) {
      await list.getByRole('button', { name }).click();
      await expect(ware.getByText(`Red tarboosh is on its way to ${name}.`)).toBeVisible();
      await expect(cancel).toHaveCount(0);
      await pastFirstMoment(page);
    }
    // There is still one way to close the list, and it leads back to “Give to a friend”.
    const close = list.getByRole('button').filter({ hasNotText: /Basma|Chen/ });
    await expect(close).toHaveCount(1);
    await close.click();
    await expect(list).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('114b: a companion you bought isn’t offered to “Try on”', async ({ page }) => {
    // Today’s fake stall has no companion, so this one sells the fennec fox.
    await signedIn(page, [], [], null, [], { gold: 130, owned: ['fennec'] });
    const fox = { id: 'fennec', kind: 'gear', slot: 'pet', rarity: 'rare', price: 60 };
    await page.route('**/rest/v1/rpc/market_today', (r) =>
      r.fulfill({
        json: { day: '2026-12-26', wares: [{ ...fox, owned: false, affordable: true }] },
      }),
    );
    await page.route('**/rest/v1/rpc/buy_item', (r) =>
      r.fulfill({
        json: { item: 'fennec', wallet: { gold: 70, gems: 2, streak_shields: 0 } },
      }),
    );
    await page.goto('/market');
    const ware = wareOf(page, 'Fennec fox');
    await ware.getByRole('button', { name: 'Buy Fennec fox for 60 gold' }).click();
    await expect(ware.getByText('Fennec fox is yours.')).toBeVisible();

    // The way to the Wardrobe is there, in words that fit a companion.
    const link = ware.getByRole('link');
    await expect(link).toHaveAttribute('href', '/house#wardrobe');
    await expect(link).not.toContainText(/try (it )?on|wear/i);
    await pastFirstMoment(page);
    await link.click();
    await expect(page).toHaveURL(/\/house#wardrobe$/);
    await page.locator('label', { hasText: 'Fennec fox' }).click();
    await expect(page.getByRole('radio', { name: 'Fennec fox' })).toBeChecked();
  });

  test('114c: with text at 200%, a friend’s long name breaks only between words', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'the phone’s widths; one run is enough');
    const name = 'Christopher Montgomery';
    await signedIn(page, [], [], null, [], { gold: 500, ...friends(name) });
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/market');
      const ware = wareOf(page, 'Red tarboosh');
      const opener = ware.getByRole('button', { name: 'Give to a friend' });
      await expect(opener).toBeVisible();
      // 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await opener.click();
      await pastFirstMoment(page);
      const friend = ware.getByRole('button', { name });
      await expect(friend).toHaveText(name);
      await page.evaluate(() => document.fonts.ready);
      expect.soft(await brokenOrOut(friend, name), `${width} px, to pick`).toEqual([]);

      await friend.click();
      const sent = ware.getByText(`Red tarboosh is on its way to ${name}.`);
      await expect(sent).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect.soft(await brokenOrOut(sent, name), `${width} px, sent`).toEqual([]);
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `${width} px: sideways`,
        )
        .toBeLessThanOrEqual(width);
    }
  });

  test('with text at 200%, a ware’s long name stays on the board, its words whole', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'the phone’s widths; one run is enough');
    const long = {
      coat: 'Guildmaster’s coat',
      vest: 'Embroidered vest',
      'story-cloak': 'Storyteller’s cloak',
    };
    await signedIn(page, [], [], null, [], { gold: 500, ...friends('Basma') });
    await page.route('**/rest/v1/rpc/market_today', (r) =>
      r.fulfill({
        json: {
          day: '2026-12-26',
          wares: Object.keys(long).map((id) => ({
            ...{ id, kind: 'gear', slot: 'torso', rarity: 'rare', price: 60 },
            ...{ owned: false, affordable: true },
          })),
        },
      }),
    );
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/market');
      await expect(wareOf(page, long.coat)).toBeVisible();
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      for (const name of Object.values(long))
        expect.soft(await brokenOrOut(wareOf(page, name), name), `${width} px`).toEqual([]);
    }
  });

  test('120: a ware whose picture can’t load says so, and “Try again” brings it', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { gold: 130 });
    const file = /\/assets\/tarboosh-[\w-]{8}\.json$/;
    await page.route(file, (route) => route.abort());
    const failed = page.waitForEvent('requestfailed', (r) => file.test(r.url()));
    await page.goto('/market');
    await failed;
    const board = page.getByRole('region', { name: 'Today’s wares' });
    const says = board.getByText(/couldn’t be loaded\. Check your connection\./);
    const again = board.getByRole('button', { name: 'Try again' });
    const drawing = page.locator('.market__thing[data-ware="tarboosh"] [data-wear="tarboosh"]');
    await expect(says).toBeVisible();

    // Still no connection: it goes on saying so.
    const asked = page.waitForEvent('requestfailed', (r) => file.test(r.url()));
    await again.click();
    await asked;
    await expect(says).toBeVisible();
    await expect(drawing).toHaveCount(0);

    // Back again, by keyboard: the picture is drawn, the words go and the focus is on that ware.
    await page.unroute(file);
    await again.focus();
    await page.keyboard.press('Enter');
    await expect(drawing.first()).toBeAttached();
    await expect(says).toHaveCount(0);
    await expect(again).toHaveCount(0);
    await expect(page.locator('.market__price[data-price="tarboosh"]')).toBeFocused();
  });

  test('120: a lost picture and an unread room are said in one line', async ({ page }) => {
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.route(/\/assets\/tarboosh-[\w-]{8}\.json$/, (route) => route.abort());
    await page.route('**/rest/v1/rpc/my_home', (r) =>
      r.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto('/market');
    await expect(page.locator('.market__lost')).toContainText(
      /pictures couldn’t be loaded\. Your room couldn’t be read, .*Check your connection\./,
    );
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(1);
  });

  test('on the smallest phones, ordinary text keeps the picture beside the words', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'a phone’s width; one run is enough');
    await page.setViewportSize({ width: 320, height: 640 });
    await signedIn(page, [], [], null, [], { gold: 500 });
    await page.goto('/market');
    const ware = wareOf(page, 'Red tarboosh');
    const boxOf = async (of: string) => {
      const box = await ware.locator(of).boundingBox();
      if (!box) throw new Error(`no ${of}`);
      return box;
    };
    await expect(ware.locator('[data-wear="tarboosh"]').first()).toBeAttached();
    const [picture, name, words, price] = [
      await boxOf('.market__thing'),
      await boxOf('.market__name'),
      await boxOf('.market__words'),
      await boxOf('.market__price'),
    ];
    expect(picture.x + picture.width, 'the picture, left of the name').toBeLessThanOrEqual(name.x);
    // The price is under the words, in their column.
    expect(Math.abs(price.x - words.x)).toBeLessThan(1);
    expect(price.y).toBeGreaterThanOrEqual(words.y + words.height);
  });
});
