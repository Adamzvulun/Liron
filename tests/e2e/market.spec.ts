import type { Page } from '@playwright/test';
import { DYES } from '../../src/core/avatar/looks.ts';
import { ground, ratio } from './contrast.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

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
    await expect(chair.locator('.market__room image')).toHaveCount(1);
    await chair.getByRole('button', { name: 'Buy Chair for 60 gold' }).click();
    await expect(page.getByText('Chair is yours.')).toBeVisible();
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
    await signedIn(page, [], [], null, [], { gold: 130 });
    await page.goto('/market');
    await expect(page.locator('.market__ware')).toHaveCount(5);
    // The lowest window that gets the big board, and the picture's own size.
    for (const height of [880, 1080]) {
      await page.setViewportSize({ width: 1920, height });
      const board = await page.getByRole('region', { name: 'Today’s wares' }).boundingBox();
      expect(board?.width).toBeGreaterThan(1520);
      expect(board?.width).toBeLessThan(1610);
      await expect(page.getByText('New wares at dawn tomorrow.')).toBeInViewport({ ratio: 1 });
    }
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
