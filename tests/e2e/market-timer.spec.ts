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
  const server = { day: '2026-12-20', down: false, asked: 0 };
  await signedIn(page, [], [], null, [], { gold: 500, ...extras });
  // The session outlives any date a test sets the clock to.
  await page.addInitScript(() => {
    for (const key of Object.keys(localStorage).filter((k) => k.endsWith('-auth-token'))) {
      const session = JSON.parse(localStorage.getItem(key) as string) as { expires_at: number };
      localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 4_102_444_800 }));
    }
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/market_today`, (route) => {
    server.asked++;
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
const A_WHOLE_DAY = /^New wares in (23 h 59 min|24 h( 0 min)?)$/;
const pastMidnight = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => new Date().getDate()), { timeout: 30_000 }).toBe(21);
  // Time for the page to have acted on it.
  await page.waitForTimeout(2000);
};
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

  // The clock goes on an hour in March and back in November: the real time left is told.
  test('counts the real time on the days the clock changes', async ({ page }) => {
    await market(page);
    for (const [when, words] of [
      ['2027-03-14T00:30:00-05:00', 'New wares in 22 h 30 min'],
      ['2027-11-07T00:30:00-04:00', 'New wares in 24 h 30 min'],
    ] as const) {
      await page.clock.setFixedTime(new Date(when));
      await page.goto('/market');
      await expect(line(page), when).toHaveText(words);
    }
  });

  test('counts down while the page is open, and after leaving and coming back', async ({
    page,
  }) => {
    await market(page);
    await page.clock.install({ time: at(20, '23:40:30') });
    await page.goto('/market');
    await expect(line(page)).toHaveText(/^New wares in (19|20) min$/);
    const first = Number(/\d+/.exec(await line(page).innerText())?.[0]);
    await page.clock.runFor('05:00');
    await expect(line(page)).toHaveText(`New wares in ${first - 5} min`);
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.clock.runFor('02:00');
    await page.getByRole('link', { name: /^Market: / }).click();
    await expect(line(page)).toHaveText(`New wares in ${first - 7} min`);
  });

  // A real date, not a lesson’s time: the message form (#1555) doesn’t hold it.
  test('goes on counting under the message form', async ({ page }) => {
    await market(page);
    await page.clock.install({ time: at(20, '23:40:30') });
    await page.goto('/market');
    await expect(line(page)).toHaveText(/^New wares in (19|20) min$/);
    const first = Number(/\d+/.exec(await line(page).innerText())?.[0]);
    await page.locator('.message-icon').click();
    await expect(page.locator('.dialog.message')).toBeVisible();
    await page.clock.runFor('05:00');
    await expect(page.getByText(`New wares in ${first - 5} min`)).toBeAttached();
  });

  test('is right as soon as a sleeping phone is looked at again, over two midnights', async ({
    page,
  }) => {
    const server = await market(page);
    await page.clock.setFixedTime(at(20, '18:48:00'));
    await page.goto('/market');
    await expect(line(page)).toHaveText('New wares in 5 h 12 min');
    // The clock jumps, as over a sleep, and the tab is shown again.
    const wake = async (day: number, time: string) => {
      await page.clock.setFixedTime(at(day, time));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    };

    await wake(20, '22:48:00');
    await expect(line(page)).toHaveText('New wares in 1 h 12 min', { timeout: 3000 });

    server.day = '2026-12-21';
    await wake(21, '08:48:00');
    await expect(buy(page, 'Straw sun hat')).toBeVisible({ timeout: 5000 });
    await expect(buy(page, 'Red tarboosh')).toHaveCount(0);
    await expect(line(page)).toHaveText('New wares in 15 h 12 min');

    server.day = '2026-12-22';
    await wake(22, '20:48:00');
    await expect(buy(page, 'Red tarboosh')).toBeVisible({ timeout: 5000 });
    await expect(line(page)).toHaveText('New wares in 3 h 12 min');
  });

  test('the last minute is told as it starts', async ({ page }) => {
    await market(page);
    await page.clock.install({ time: at(20, '23:50:00') });
    await page.goto('/market');
    await expect(buy(page, 'Red tarboosh')).toBeVisible();
    await page.clock.pauseAt(at(20, '23:58:30'));
    await expect(line(page)).toHaveText('New wares in 2 min');
    await page.clock.runFor('01:00');
    await expect(line(page)).toHaveText('New wares in less than a minute');
  });

  test('yesterday’s words aren’t said over today’s wares', async ({ page }) => {
    const server = await market(page);
    await page.clock.setFixedTime(at(20, '18:48:00'));
    await page.goto('/market');
    await buy(page, 'Red tarboosh').click();
    const yours = page.getByText('Red tarboosh is yours.');
    await expect(yours).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2));
    server.day = '2026-12-21';
    await page.clock.setFixedTime(at(21, '08:48:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(buy(page, 'Straw sun hat')).toBeVisible();
    await expect(yours).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.activeElement?.matches('.market__said'))).toBe(false);
  });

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

  test('a ware being tried on at midnight breaks nothing', async ({ page }) => {
    const server = await market(page);
    await beforeMidnight(page);
    await page.getByRole('button', { name: 'Try it on: Red tarboosh' }).click();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(dialog).toBeVisible();
    server.day = '2026-12-21';
    await page.clock.resume();
    await pastMidnight(page);
    // Still open, or closed by the change: either way the player gets back to the new wares.
    if (await dialog.isVisible()) await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(buy(page, 'Straw sun hat')).toBeVisible({ timeout: 10_000 });
    expect(await onTheBody(page), 'focus was lost').toBe(false);
  });

  test('a friends list open at midnight breaks nothing', async ({ page }) => {
    const server = await market(page, {
      fellowship: { friends: [friendCard('00000000-0000-0000-0000-0000000000f1', 'Basma')] },
    });
    await beforeMidnight(page);
    const ware = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    await ware.getByRole('button', { name: 'Give to a friend' }).click();
    const friend = ware.getByRole('button', { name: 'Basma' });
    await friend.focus();
    server.day = '2026-12-21';
    await page.clock.resume();
    await pastMidnight(page);
    if (await friend.isVisible()) await page.keyboard.press('Escape');
    await expect(buy(page, 'Straw sun hat')).toBeVisible({ timeout: 10_000 });
    expect(await onTheBody(page), 'focus was lost').toBe(false);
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
    await expect(line(page)).toHaveText(/^New wares in 23 h 5\d min$/);
  });

  test('on the smallest phone the whole line stays on the board', async ({ page, isMobile }) => {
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
      if (text === 200) await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await expect(line(page)).toHaveText(said);
      await line(page).scrollIntoViewIfNeeded();
      await expect(line(page)).toBeInViewport({ ratio: 1 });
      const [words, on] = await Promise.all([line(page).boundingBox(), board(page).boundingBox()]);
      if (!words || !on) throw new Error('not on the page');
      expect(words.x).toBeGreaterThanOrEqual(on.x);
      expect(words.x + words.width).toBeLessThanOrEqual(on.x + on.width);
      expect(words.y + words.height).toBeLessThanOrEqual(on.y + on.height);
      expect(await line(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      );
    }
  });
});
