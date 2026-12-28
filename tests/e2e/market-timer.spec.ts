import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, signedIn, STALL } from './fake-supabase.ts';

// The Market's last line counts down to the new wares, at midnight where the player is (#1545).

// Not UTC: midnight is the player's own.
test.use({ timezoneId: 'America/New_York' });

/** Tomorrow's stall: nothing on it is on today's but the shield. */
const NEXT = [
  { id: 'sunhat', kind: 'gear', slot: 'head', rarity: 'common', price: 60 },
  { id: 'vest', kind: 'gear', slot: 'torso', rarity: 'rare', price: 180 },
  STALL[3],
  { id: 'home-bench', kind: 'furniture', slot: null, rarity: 'common', price: 60 },
] as const;

/** A signed-in player and a stall whose day the test turns. */
async function market(page: Page, extras: Parameters<typeof signedIn>[5] = {}) {
  // `held`: a read waits for it before it is answered.
  const server = { day: '2026-12-20', down: false, asked: 0, held: Promise.resolve() };
  await signedIn(page, [], [], null, [], { gold: 500, ...extras });
  // The session outlives any date a test sets the clock to.
  await page.addInitScript(() => {
    for (const key of Object.keys(localStorage).filter((k) => k.endsWith('-auth-token'))) {
      const session = JSON.parse(localStorage.getItem(key) as string) as { expires_at: number };
      localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 4_102_444_800 }));
    }
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/market_today`, async (route) => {
    server.asked++;
    await server.held;
    if (server.down) return route.abort('internetdisconnected');
    const wares = server.day === '2026-12-21' ? NEXT : STALL;
    return route.fulfill({
      json: {
        day: server.day,
        wares: wares.map((w) => ({ ...w, owned: false, affordable: true })),
      },
    });
  });
  return server;
}

/** A moment in December in New York. */
const at = (day: number, time: string) => new Date(`2026-12-${day}T${time}-05:00`);

const board = (page: Page) => page.getByRole('region', { name: 'Today’s wares' });
const line = (page: Page) => board(page).getByText(/^New wares in /);
const buy = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^Buy ${name} for`) });
/** Just after midnight: the rest of the day, however its first minute is rounded. */
const A_WHOLE_DAY = /^New wares in (23\sh 59\smin|24\sh( 0\smin)?)$/;
/**
 * The Market open, then the clock stopped just short of midnight: however slowly the page loaded,
 * midnight hasn’t passed, and no time goes by until the journey lets it.
 */
async function beforeMidnight(page: Page, time = '23:59:50') {
  await page.clock.install({ time: at(20, '23:50:00') });
  await page.goto('/market');
  await expect(buy(page, 'Red tarboosh')).toBeVisible();
  await page.clock.pauseAt(at(20, time));
  await expect(line(page)).toHaveText('New wares in less than a minute');
}
const onTheBody = (page: Page) => page.evaluate(() => document.activeElement === document.body);

test.describe('the time left until new wares (#1545)', () => {
  test('says how long, to the minute, and is read once', async ({ page }) => {
    await market(page);
    for (const [time, words] of [
      ['18:48:00', 'New wares in 5 h 12 min'],
      ['23:48:00', 'New wares in 12 min'],
      ['23:59:30', 'New wares in less than a minute'],
      ['00:01:00', 'New wares in 23 h 59 min'],
    ] as const) {
      await page.clock.setFixedTime(at(20, time));
      await page.goto('/market');
      await expect(line(page), time).toHaveText(words);
    }
    await expect(page.getByText(/at dawn/)).toHaveCount(0);
    // A screen reader reads it with the board, and isn't told of it each minute.
    expect(await board(page).ariaSnapshot()).toContain('New wares in 23 h 59 min');
    const told = await line(page).evaluate(
      (el) =>
        !!el.closest(
          '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"], output, [aria-hidden="true"]',
        ),
    );
    expect(told).toBe(false);
  });

  test('at midnight the new wares come by themselves and it starts again', async ({ page }) => {
    const server = await market(page);
    await beforeMidnight(page);
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));
    server.day = '2026-12-21';
    await page.clock.resume();
    await expect(buy(page, 'Straw sun hat')).toBeVisible({ timeout: 30_000 });
    await expect(buy(page, 'Red tarboosh')).toHaveCount(0);
    await expect(line(page)).toHaveText(A_WHOLE_DAY);
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  });

  test('a tap right as the wares change buys nothing', async ({ page }) => {
    const server = await market(page);
    const bought: string[] = [];
    page.on('request', (r) => r.url().includes('/rpc/buy_item') && bought.push(r.url()));
    await beforeMidnight(page);
    // A tap's click on the first price, the very moment the new wares are on the board.
    await page.evaluate(() => {
      const seen = new MutationObserver(() => {
        const first = document.querySelector<HTMLButtonElement>('.market__buy');
        if (!first?.ariaLabel?.includes('Straw sun hat')) return;
        seen.disconnect();
        first.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        Object.assign(window, { tapped: true });
      });
      seen.observe(document.body, { childList: true, subtree: true, attributes: true });
    });
    server.day = '2026-12-21';
    await page.clock.resume();
    await page.waitForFunction(() => 'tapped' in window, null, { timeout: 30_000 });
    await page.waitForTimeout(450);
    expect(bought).toEqual([]);
    // A moment later a press is a buy again.
    await buy(page, 'Straw sun hat').click();
    await expect.poll(() => bought.length).toBe(1);
  });

  test('a buy under way at midnight is finished first', async ({ page }) => {
    const server = await market(page);
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/buy_item', async (route) => {
      await held;
      await route.fallback();
    });
    await beforeMidnight(page, '23:59:58');
    await buy(page, 'Red tarboosh').click();
    server.day = '2026-12-21';
    const asked = server.asked;
    // Past midnight, and short of the 10 s after which an unanswered buy says so. In two steps: a
    // read set off at midnight is a timer of its own.
    await page.clock.runFor('00:03');
    await page.clock.runFor('00:02');
    expect(await page.evaluate(() => new Date().getDate())).toBe(21);
    // Time for the page to have acted on it; the app’s clock stands still meanwhile.
    await page.waitForTimeout(2000);
    await expect(buy(page, 'Red tarboosh')).toHaveText('Buying…');
    await expect(buy(page, 'Straw sun hat')).toHaveCount(0);
    expect(server.asked).toBe(asked);
    answer();
    await expect(page.getByText('Red tarboosh is yours.')).toBeVisible();
    await page.clock.resume();
    await expect(buy(page, 'Straw sun hat')).toBeVisible({ timeout: 10_000 });
    await expect(line(page)).toHaveText(A_WHOLE_DAY);
  });

  test('new wares that can’t be read are said, and can be tried again', async ({ page }) => {
    const server = await market(page);
    await beforeMidnight(page);
    server.down = true;
    await page.clock.resume();
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible({ timeout: 30_000 });
    // No time below nothing, then or later.
    const sane = () => expect(page.locator('main')).not.toContainText(/-\d|−\d|NaN/);
    await sane();
    await page.clock.runFor('03:00');
    await sane();
    await expect(again).toBeVisible();
    server.down = false;
    server.day = '2026-12-21';
    await again.click();
    await expect(buy(page, 'Straw sun hat')).toBeVisible();
    await expect(again).toHaveCount(0);
    expect(await onTheBody(page), 'focus was lost').toBe(false);
    await expect(line(page)).toHaveText(/^New wares in 23\sh 5\d\smin$/);
  });

  test('“no answer came” from a buy across midnight is still said', async ({ page }) => {
    const server = await market(page);
    await page.route('**/rest/v1/rpc/buy_item', () => {});
    await beforeMidnight(page, '23:59:58');
    await buy(page, 'Red tarboosh').click();
    server.day = '2026-12-21';
    await page.clock.runFor('00:11');
    await page.clock.resume();
    await expect(buy(page, 'Straw sun hat')).toBeVisible();
    await expect(page.getByText('No answer came.')).toBeVisible();
  });

  const BASMA = { friends: [friendCard('00000000-0000-0000-0000-0000000000f1', 'Basma')] };
  const wareOf = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });
  /** Gives a ware to Basma with the clock held: a moment passes after the list opens. */
  const give = async (page: Page, name: string) => {
    await wareOf(page, name).getByRole('button', { name: 'Give to a friend' }).click();
    await page.clock.runFor('00:01');
    await wareOf(page, name).getByRole('button', { name: 'Basma' }).click();
  };

  test('a gift on its way at midnight is still answered: its ware leaves the stall', async ({
    page,
  }) => {
    const server = await market(page, { fellowship: BASMA });
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/give_item', async (route) => {
      await held;
      await route.fallback();
    });
    await beforeMidnight(page, '23:59:58');
    await give(page, 'Red tarboosh');
    server.day = '2026-12-21';
    const asked = server.asked;
    await page.clock.runFor('00:03');
    await page.clock.runFor('00:02');
    await expect.poll(() => server.asked).toBeGreaterThan(asked);
    // Time for the page to have shown them; the app’s clock stands still meanwhile.
    await page.waitForTimeout(1000);
    answer();
    await expect(page.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
  });

  test('a tap as midnight clears the old words buys nothing', async ({ page }) => {
    await market(page);
    const bought: string[] = [];
    page.on('request', (r) => r.url().includes('/rpc/buy_item') && bought.push(r.url()));
    await beforeMidnight(page);
    await buy(page, 'Red tarboosh').click();
    const yours = page.getByText('Red tarboosh is yours.');
    await expect(yours).toBeVisible();
    // The server is still on the old day, so only the words move the wares.
    // A tenth of a second past midnight.
    await page.clock.runFor(10_100);
    await expect(yours).toHaveCount(0);
    await buy(page, 'Indigo dye').dispatchEvent('click', { detail: 1 });
    await page.waitForTimeout(500);
    expect(bought).toHaveLength(1);
  });

  test(
    'on the smallest phone the whole line stays on the board',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'sets a phone size; one run is enough');
      await page.setViewportSize({ width: 320, height: 568 });
      await market(page);
      for (const [time, said, text] of [
        ['00:01:00', 'New wares in 23 h 59 min', 100],
        ['00:01:00', 'New wares in 23 h 59 min', 200],
        ['23:59:30', 'New wares in less than a minute', 100],
        ['23:59:30', 'New wares in less than a minute', 200],
      ] as const) {
        await page.clock.setFixedTime(at(20, time));
        await page.goto('/market');
        // 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
        if (text === 200)
          await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
        await expect(line(page)).toHaveText(said);
        await line(page).scrollIntoViewIfNeeded();
        await expect(line(page)).toBeInViewport({ ratio: 1 });
        const [words, on] = await Promise.all([
          line(page).boundingBox(),
          board(page).boundingBox(),
        ]);
        if (!words || !on) throw new Error('not on the page');
        expect(words.x).toBeGreaterThanOrEqual(on.x);
        expect(words.x + words.width).toBeLessThanOrEqual(on.x + on.width);
        expect(words.y + words.height).toBeLessThanOrEqual(on.y + on.height);
        expect(await line(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          320,
        );
      }
    },
  );

  test('a stall read by a refused buy is no longer one that couldn’t be', async ({ page }) => {
    const server = await market(page);
    await page.route('**/rest/v1/rpc/buy_item', (route) =>
      route.fulfill({ status: 400, json: { message: 'not for sale today' } }),
    );
    await beforeMidnight(page);
    server.down = true;
    await page.clock.resume();
    const unread = page.getByText('The stall couldn’t be read again.');
    await expect(unread).toBeVisible({ timeout: 30_000 });
    // Past the last read of its own.
    await page.clock.runFor('04:00');
    await expect(unread).toBeVisible();
    server.down = false;
    server.day = '2026-12-21';
    await buy(page, 'Red tarboosh').click();
    await expect(page.getByText('That’s gone; the stall has new wares today.')).toBeVisible();
    await expect(buy(page, 'Straw sun hat')).toBeVisible();
    await expect(unread).toHaveCount(0);
  });

  test('a phone a little ahead of the server still gets the new wares', async ({ page }) => {
    const server = await market(page);
    await beforeMidnight(page);
    const before = server.asked;
    await page.clock.resume();
    // It asks at its own midnight, and the server is still on the old day.
    await expect.poll(() => server.asked, { timeout: 30_000 }).toBeGreaterThan(before);
    server.day = '2026-12-21';
    await page.clock.runFor('05:00');
    await expect(buy(page, 'Straw sun hat')).toBeVisible();
  });

  test('yesterday’s gift words and friends list go with the new day', async ({ page }) => {
    const server = await market(page, { fellowship: BASMA });
    await beforeMidnight(page, '23:59:30');
    await give(page, 'Red tarboosh');
    const sent = page.getByText('Red tarboosh is on its way to Basma.');
    await expect(sent).toBeVisible();
    await page.clock.runFor('00:01');
    await wareOf(page, 'Indigo dye').getByRole('button', { name: 'Give to a friend' }).click();
    const list = page.getByRole('group', { name: 'Give Indigo dye to a friend' });
    await expect(list).toBeFocused();
    // The same wares, a day later.
    server.day = '2026-12-22';
    await page.clock.runFor('00:40');
    await page.clock.resume();
    await expect.poll(() => server.asked).toBeGreaterThan(1);
    await expect(sent).toHaveCount(0);
    await expect(list).toHaveCount(0);
    await expect(buy(page, 'Red tarboosh')).toBeVisible();
    // The keyboard stays by its ware, on the list’s way back in.
    await expect(
      wareOf(page, 'Indigo dye').getByRole('button', { name: 'Give to a friend' }),
    ).toBeFocused();
  });

  test('“couldn’t reach” doesn’t stay over the new wares', async ({ page }) => {
    const server = await market(page);
    await page.route('**/rest/v1/rpc/buy_item', (route) => route.abort('internetdisconnected'));
    await beforeMidnight(page);
    server.down = true;
    // In two steps: a read set off at midnight is a timer of its own.
    await page.clock.runFor('00:12');
    await page.clock.runFor('00:03');
    await expect(page.getByText('The stall couldn’t be read again.')).toBeVisible();
    // Past the moment in which a tap on moved wares is ignored.
    await page.clock.runFor('00:01');
    await buy(page, 'Red tarboosh').click();
    const unreached = page.getByText('We couldn’t reach the Market.');
    await expect(unreached).toBeVisible();
    server.down = false;
    server.day = '2026-12-21';
    await page.clock.resume();
    await expect(buy(page, 'Straw sun hat')).toBeVisible({ timeout: 30_000 });
    await expect(unreached).toHaveCount(0);
    expect(await onTheBody(page), 'focus was lost').toBe(false);
  });
});
