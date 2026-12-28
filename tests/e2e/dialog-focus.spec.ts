import type { Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import { safari } from './engine.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY, WALLET } from './fake-supabase.ts';

// A dialog's focus and keys (#1194, #1209 point 2).

/** A level-up over the Caravanserai's due Guest rank, as when a round's save answers late. */
async function levelUpOverRank(page: Page) {
  let saves = 0;
  // Kept from before the clock, which makes an event's `timeStamp` the time it is first read.
  await page.addInitScript(() => {
    const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp');
    Object.assign(window, { stamp });
  });
  await page.clock.install();
  await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session_on`, (route) => {
    saves++;
    return route.fulfill({
      json: {
        duplicate: false,
        award: {
          ...WALLET,
          xp: 140,
          xp_earned: 12,
          gold_earned: 26,
          gems_earned: 1,
          level_before: 4,
          level: 5,
          today: TODAY,
        },
      },
    });
  });
  const go = (to: string) =>
    page.evaluate((path) => {
      history.pushState(null, '', path);
      dispatchEvent(new Event('wm:navigate'));
    }, to);
  await page.goto('/signal-tower?run=short');
  // Real again, before any dialog: a press says when it was made, and a dialog when it opened.
  await page.evaluate(() =>
    Object.defineProperty(
      Event.prototype,
      'timeStamp',
      (window as unknown as { stamp: PropertyDescriptor }).stamp,
    ),
  );
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page
    .getByRole('group', { name: 'Letter keys' })
    .or(page.getByLabel('Letter keys'))
    .getByRole('button', { name: 'K', exact: true })
    .click();
  await roundOver(page);
  const up = page.getByRole('dialog', { name: 'Level 5' });
  await expect(up).toBeVisible({ timeout: 20_000 });
  await go('/caravanserai');
  const rank = page.getByRole('dialog', { name: 'Guest' });
  await expect(rank).toBeVisible();
  await expect(up.getByRole('button', { name: 'Continue' })).toBeFocused();
  await settle(page); // past the moment after it opened, when a key presses nothing
  const before = saves;
  return { up, rank, taken: () => saves - before };
}

/** Long enough for a save that had been sent to be counted. */
const settle = (page: Page) => page.waitForTimeout(500);

test('a doubled Enter on a level-up leaves the rank card waiting', async ({ page }) => {
  test.setTimeout(60_000);
  const { up, rank, taken } = await levelUpOverRank(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(up).toHaveCount(0);
  await settle(page);
  expect(taken()).toBe(0);
  const take = rank.getByRole('button', { name: 'Take the rank' });
  await expect(take).toBeFocused();
  // A press of its own takes it.
  await page.keyboard.press('Enter');
  await expect(rank).toHaveCount(0);
  expect(taken()).toBe(1);
});

/** "Delete your account?", filled in with a password that will be refused. */
async function deleteWindow(page: Page) {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  return page.getByRole('dialog', { name: 'Delete your account?' });
}

test('the delete window: a click on its backdrop keeps the field, a refusal keeps the button, Escape closes', async ({
  page,
}) => {
  const dialog = await deleteWindow(page);
  const password = dialog.getByLabel('Your password', { exact: true });
  await password.pressSequentially('half');
  await page.keyboard.press('ArrowLeft');
  await page.mouse.click(2, 2);
  await expect(password).toBeFocused();
  await page.keyboard.type('X');
  await expect(password).toHaveValue('halXf');
  await password.fill('not the one');
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  const go = dialog.getByRole('button', { name: 'Delete my account for good' });
  await go.click();
  await expect(dialog.getByRole('alert')).toHaveText('That password isn’t right.');
  await expect(go).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('after “Save my look” by key disables it, Escape still closes the room’s panel', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/house#wardrobe');
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('button', { name: 'Back to the room' })).toBeFocused();
  await settle(page); // past the moment after it opened, when a key presses nothing
  await panel.locator('label', { hasText: 'Curls' }).click();
  const button = panel.getByRole('button', { name: 'Save my look' });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toBeDisabled();
  await settle(page);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('after a click on its words, the Keeper’s room still hears Escape and Tab', async ({
  page,
}) => {
  await signedIn(page);
  for (const rpc of ['is_admin', 'admin_listed'])
    await page.route(`**/rest/v1/rpc/${rpc}`, (route) => route.fulfill({ json: true }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  const title = sheet.getByRole('heading', { name: 'Keeper’s room' });
  for (const key of ['Tab', 'Shift+Tab']) {
    await title.click();
    await page.keyboard.press(key);
    await expect(sheet.locator(':focus')).toHaveCount(1);
  }
  await title.click();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

// A screen left by key takes the focus somewhere that can be seen (#1194).
test('back to the square by key leaves the focus on a way in', async ({ page }) => {
  await signedIn(page);
  await page.goto('/market');
  const back = page.getByRole('link', { name: '← Back to the square', exact: true });
  await back.focus();
  await page.keyboard.press('Enter');
  const way = page.locator('.city__place[href="/market"]');
  await expect(way).toBeFocused();
  await expect(way.locator('.city__plaque')).toBeInViewport();
});

// With gold for the price under the finger, the button is live. CDP stamps the presses, and the guard
// reads the stamp: the second comes 400 ms (then 700 ms) on, however slow the machine (#1080).
test(
  'a double tap on the Market’s sign buys nothing, a later tap on the price does',
  { tag: '@phone' },
  async ({ page, hasTouch }) => {
    test.skip(safari, 'stamped through Chromium’s own protocol');
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page, [], [], null, [], { gold: 900 });
    let buys = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/rpc/buy_item')) buys++;
    });
    const cdp = await page.context().newCDPSession(page);
    // `guarded`: stopped by the sign’s guard. `taken`: the price takes it.
    for (const [gap, guarded, taken] of [
      [400, true, false],
      // Past the sign’s half second, but in the stall’s first second (#1695).
      [700, false, false],
      [2000, false, true],
    ] as const) {
      await page.goto('/');
      const link = page.locator('a.city__place--market .city__plaque');
      await link.scrollIntoViewIfNeeded();
      await link.click({ trial: true });
      const box = await link.boundingBox();
      if (!box) throw new Error('no link');
      // Left on the sign's board, where the first price comes to lie: a mouse, unlike a finger, isn’t
      // drawn to a button it just misses. The air above the board, beside the badge, is no part of
      // the sign (#1594).
      const spot = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.45 };
      await page.evaluate(() => {
        const clicks: [boolean, boolean][] = [];
        Object.assign(window, { clicks });
        // Heard after the guard, which cancels what it stops.
        addEventListener(
          'click',
          (e) => clicks.push([!!(e.target as Element).closest('.market__buy'), e.defaultPrevented]),
          true,
        );
      });
      const clicks = () =>
        page.evaluate(() => (window as unknown as { clicks: [boolean, boolean][] }).clicks);
      const tap = (at: number) => {
        const timestamp = at / 1000;
        const mouse = { ...spot, button: 'left', clickCount: 1, timestamp } as const;
        // The finger’s two are sent together: a stalled page mustn’t make a long press of them.
        return hasTouch
          ? Promise.all([
              cdp.send('Input.dispatchTouchEvent', {
                type: 'touchStart',
                touchPoints: [spot],
                timestamp,
              }),
              cdp.send('Input.dispatchTouchEvent', {
                type: 'touchEnd',
                touchPoints: [],
                timestamp,
              }),
            ])
          : cdp
              .send('Input.dispatchMouseEvent', { type: 'mousePressed', ...mouse })
              .then(() =>
                cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...mouse }),
              );
      };
      const first = Date.now();
      await tap(first);
      await expect(page.locator('.market__buy').first()).toBeEnabled();
      await tap(first + gap);
      // The second click was on a price, and the sign’s guard stopped it or let it be.
      await expect.poll(async () => (await clicks())[1]).toEqual([true, guarded]);
      if (taken) {
        await expect.poll(() => buys).toBe(1);
      } else {
        // Long enough for a purchase to be asked for.
        await page.waitForTimeout(600);
        expect(buys).toBe(0);
        await expect(page.getByText('900 gold', { exact: true })).toBeVisible();
      }
    }
  },
);
