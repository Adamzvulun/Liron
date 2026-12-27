import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { ground, pixels, ratio } from './contrast.ts';
import { CONTRACTS, FAKE_SUPABASE_URL, signedIn } from './fake-supabase.ts';
import { openQuests } from './quests.ts';
import { MORSE_ROAD } from '../../src/subjects/morse/road.ts';

const onPhone = () => test.info().project.name === 'phone';
/** On the square the hourglass is the daily goal's one home (#965, #1010). */
const goal = (page: Page, done: number, of: number) =>
  page.getByLabel(`Daily goal: ${done} of ${of} min`);

test('a screen reader is given each amount: a plain span’s label is not read', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  for (const name of [/^Gold: \d/, /^Gems: \d/, /^Streak: \d/]) {
    await expect(page.getByRole('img', { name })).toBeVisible();
  }
});

test('the lobby shows your level, XP bar, gold and gems', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  // 65 XP: level 3 starts at 50 XP and level 4 at 90, so 15 of 40.
  await expect(page.getByText('Level 3')).toBeVisible();
  await expect(page.getByText('Wanderer')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Level 3 progress' })).toHaveAttribute(
    'aria-valuenow',
    '15',
  );
  await expect(page.getByRole('progressbar', { name: 'Level 3 progress' })).toHaveAttribute(
    'aria-valuetext',
    '15 of 40 XP',
  );
  await expect(page.getByLabel('Gold: 31')).toBeVisible();
  await expect(page.getByLabel('Gems: 2')).toBeVisible();
});

test('the HUD shows the streak and today’s goal, and the goal can change', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByLabel('Streak: 2 days')).toBeVisible();
  await expect(goal(page, 6, 15)).toBeVisible();
  // The goal chip opens its own panel, on the goal you have now.
  await page.getByRole('button', { name: 'Daily goal: 6 of 15 min' }).click();
  const panel = page.getByRole('group', { name: 'Daily goal' });
  await expect(panel.getByText('6 of 15 min today')).toBeVisible();
  await expect(panel.getByText('9 more minutes to open the daily chest.')).toBeVisible();
  await expect(panel.getByRole('button', { name: '15 minutes a day', exact: true })).toBeFocused();
  await expect(
    panel.getByRole('button', { name: '15 minutes a day', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: '20 minutes a day', exact: true }).click();
  await expect(goal(page, 6, 20)).toBeVisible();
  await expect(panel.getByText('Saved: 20 minutes a day')).toBeVisible();
  await expect(
    panel.getByRole('button', { name: '20 minutes a day', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Escape closes the panel and puts focus back on the chip.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Daily goal/ })).toBeFocused();
  // The hourglass is the goal's one home (ADR 0068): Settings has nothing to set it with.
  await page.getByRole('link', { name: 'Settings' }).click();
  const settings = page.getByRole('region', { name: 'Settings' });
  await expect(settings.getByRole('button', { name: 'Sign out' })).toBeVisible();
  // Only the privacy sentence may name it (#1639): all the region's text, hidden too, minus that.
  const words = ((await settings.textContent()) ?? '').replace(/\s+/g, ' ');
  const around = words.split(
    'Adam can also change your name, your daily goal and the stories you follow, give you gold or gems, and put you back at the start of a subject.',
  );
  expect(around).toHaveLength(2);
  expect(around.join(' ')).not.toMatch(/daily goal|minutes a day/i);
  await expect(settings.getByRole('button', { name: 'Change', exact: true })).toHaveCount(0);
});

test('reaching the daily goal opens the chest and grows the streak', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Daily goal/ }).click();
  await page.getByRole('button', { name: '5 minutes a day', exact: true }).click(); // 6 minutes done: reached
  const dialog = page.getByRole('dialog', { name: '3 days' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('+20 gold')).toBeVisible();
  await expect(page.getByLabel('Gold: 51')).toBeAttached();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Streak: 3 days')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Daily goal done/ })).toHaveText(
    /^(Goal )?done$/i,
    {
      useInnerText: true, // as seen: hidden words are not the chip's
    },
  );
  // The board says it in words, with the minutes.
  // Gone there inside the app, which keeps what was just saved.
  await openQuests(page);
  if (!onPhone()) await page.getByRole('link', { name: /Contracts/ }).click();
  await expect(page.getByText('Daily goal done! 6 min')).toBeVisible();
});

test('the HUD shows your name and today’s quests, which lead to their places', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByText('Adam', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Your portrait' })).toBeVisible();
  await openQuests(page);
  const quests = page.getByRole('region', { name: 'Quests' });
  await expect(quests).toBeVisible();
  // Two subjects, then the contracts: a summary on the square; on the Notice Board (where the
  // phone's Quests button leads) each contract, and the daily goal. There the goal and the habit
  // contract are words: a link would lead where the player already is (#1414). Each list ends
  // with the way to “Your stories” (#1487).
  await expect(quests.getByRole('link')).toHaveCount(onPhone() ? 5 : 4);
  if (onPhone()) {
    await expect(quests.getByText('Practice 15 minutes today')).toBeVisible();
    await expect(quests.locator('.hud__quest:not(a)')).toHaveText([
      /Daily goal/,
      /Habit contract.*0\/3/s,
    ]);
  }
  // A guild's line is its compass: the next step of its road, and a link straight to its door.
  await quests.getByRole('link', { name: /Hear your first two sounds, K and M/ }).click();
  await expect(page).toHaveURL(/\/signal-tower\?open=koch$/);
});

test('the compass says the next step of your road, and leads to its door', async ({ page }) => {
  // One run done and six lamps lit: the first step not done is the brass key (step 4).
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/');
  const next = page.getByRole('navigation', { name: 'Next on your road' });
  // One step on the bar; the other guild is in the full list.
  await expect(next).toContainText('Signal Tower');
  await expect(next).not.toContainText('Caravanserai');
  await openQuests(page);
  const quests = page.getByRole('region', { name: 'Quests' });
  const tower = quests.getByRole('link', { name: /Signal Tower(?! contract)/ });
  await expect(tower).toContainText(`Step 4 of ${MORSE_ROAD.length}`);
  // The guild with a step done comes first; the one not started is second.
  await expect(quests.getByRole('link').first()).toContainText('Signal Tower');
  await expect(quests.getByRole('link').nth(1)).toContainText('Caravanserai');
  await tower.click();
  await expect(page).toHaveURL(/\/signal-tower\?open=sending$/);
});

test('settings are a page of their own: change your name, and go back to the square', async ({
  page,
}) => {
  const updates: unknown[] = [];
  await signedIn(page, updates);
  await page.goto('/');
  const gear = page.getByRole('link', { name: 'Settings' });
  await gear.click();
  const name = page.getByLabel('Your name');
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeFocused();
  await page.getByRole('button', { name: 'Name', exact: true }).click();
  // Nothing of the square is drawn behind it: that is what a phone couldn't hold.
  await expect(page.locator('.city__view')).toHaveCount(0);
  await name.fill('  Adam   Z ');
  await name.press('Enter');
  await expect(page.getByText('Saved')).toBeVisible();
  expect(updates).toEqual([{ display_name: 'Adam Z' }]);
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await expect(page.getByLabel('Your name')).toHaveCount(0);
  await expect(page.locator('.city__view')).toBeVisible();
  await expect(page.getByText('Adam Z', { exact: true })).toBeVisible();
});

test('a long Settings page scrolls as a page and reaches Sign out', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the Notice Board lists today's contracts; the HUD says how many are done (#46)", async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  if (!onPhone()) {
    await openQuests(page);
    const summary = page
      .getByRole('region', { name: 'Quests' })
      .getByRole('link', { name: /Contracts/ });
    await expect(summary).toContainText('0 of 3 done today');
    await expect(summary).toContainText('45 gold left to earn');
  }
  await page.goto('/notice-board');
  const quests = page.getByRole('region', { name: 'Quests' });
  // The board hangs on the guildhall's painted wall (roadmap A4).
  await expect(page.locator('.hall-backdrop[data-hall="board"] img')).toHaveJSProperty(
    'complete',
    true,
  );
  const run = quests.getByRole('link', { name: /Signal Tower contract/ });
  await expect(run).toContainText('Pass a Koch run at 90%');
  await expect(run).toContainText('0/1');
  await expect(run).toContainText('20 gold');
  // The habit contract's place is this board: it shows its count and is no link (#1414).
  const habit = quests.locator('.hud__quest').filter({ hasText: 'Habit contract' });
  await expect(habit).toContainText('0/3');
  await expect(quests.getByRole('link', { name: /Habit contract/ })).toHaveCount(0);
  await run.click();
  await expect(page).toHaveURL(/\/signal-tower$/);
});

test('the keyboard’s ring stands out around every quest on the Notice Board (#1228)', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/notice-board');
  const quests = page.locator('a.hud__quest');
  await expect(quests.filter({ hasText: 'contract' })).toHaveCount(2);
  // Two guilds and two contracts are links; “Daily goal” and the habit contract, whose place is
  // this board, are words (#1414).
  await expect(quests).toHaveCount(4);
  const words = page.locator('.hud__quest:not(a)');
  await expect(words).toHaveText([/Daily goal/, /Habit contract/]);
  // One contract paid, so a done card is on the board too.
  await page.evaluate(
    (url) =>
      fetch(`${url}/rest/v1/rpc/save_session_on`, {
        method: 'POST',
        body: JSON.stringify({
          p_session: 'ring',
          p_subject: 'arabic',
          p_events: [{ kind: 'coffee', count: 1 }],
        }),
      }),
    FAKE_SUPABASE_URL,
  );
  await page.reload();
  await expect(page.locator('.hud__quest.is-done')).toHaveCount(1);
  await expect(page.locator('.hud__quest.is-quiet')).toHaveCount(1);
  // Tabbed to, as a keyboard player does.
  const first = quests.first();
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused({ timeout: 0 });
  }).toPass();
  const faint: string[] = [];
  for (const [i, quest] of (await quests.all()).entries()) {
    if (i) await page.keyboard.press('Tab');
    await expect(quest).toBeFocused();
    await quest.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = await quest.boundingBox();
    if (!box) throw new Error('no quest');
    // The ring lies 3 to 6 px out. A thin strip across each side (clear of the pin), from the
    // card's edge outward, read small: a whole card takes seconds on a phone.
    const across = box.x + box.width / 4;
    const down = box.y + box.height / 2;
    const strips = {
      left: { x: box.x - 9, y: down, width: 9, height: 1 },
      right: { x: box.x + box.width, y: down, width: 9, height: 1 },
      top: { x: across, y: box.y - 9, width: 1, height: 9 },
      bottom: { x: across, y: box.y + box.height, width: 1, height: 9 },
    };
    for (const [side, strip] of Object.entries(strips)) {
      const { data, width, height } = await pixels(quest, strip);
      /** The color `d` px out from the card. */
      const out = (d: number) => {
        const from = side === 'left' || side === 'top' ? 9 - d : d;
        const along = Math.floor(
          (from / 9) * (side === 'left' || side === 'right' ? width : height),
        );
        const at = 4 * (side === 'left' || side === 'right' ? along : along * width);
        return data.slice(at, at + 3);
      };
      const worst = Math.min(ratio(out(4.5), out(8)), ratio(out(4.5), out(1.5)));
      if (worst < 3) faint.push(`quest ${i + 1}, ${side}: ${worst.toFixed(2)}`);
    }
  }
  expect(faint).toEqual([]);
});

test('the streak shows the shields you hold, and says when one saved it (ADR 0034)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], { today: { streak_shields: 2, shielded_days: 1 } });
  await page.goto('/');
  await expect(page.getByLabel('Streak: 2 days, 2 streak shields')).toBeVisible();
  await page.goto('/notice-board');
  await expect(page.getByText('A streak shield saved your 2-day streak')).toBeVisible();
});

test('chests wait on the Notice Board and open once, paying what they held (ADR 0033)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }],
  });
  await page.goto('/');
  // The city's errand (the-road.md §7): a line after the guilds', on both sizes.
  await openQuests(page);
  await expect(
    page.getByRole('region', { name: 'Quests' }).getByRole('link', { name: /Notice Board/ }),
  ).toContainText('A chest is waiting at the Notice Board.');
  await page.goto('/notice-board');
  const shelf = page.getByRole('region', { name: 'Chests' });
  await expect(shelf).toContainText('Brass chest');
  await expect(shelf).toContainText('For a 7-day streak');
  // Today's contract chest stays locked until all three are done.
  await expect(shelf).toContainText('Finish all three of today’s contracts to open it');
  await expect(shelf).toContainText('0 of 3 done');

  await shelf.getByRole('button', { name: 'Open' }).click();
  const opened = page.getByRole('dialog', { name: 'Brass chest' });
  await expect(opened).toContainText('+30 gold');
  await expect(opened).toContainText('+1 gem');
  await expect(opened).toContainText('Copper-toe boots, new to wear');
  await expect(opened).toContainText('A streak shield');
  await opened.getByRole('button', { name: 'Collect' }).click();
  await expect(opened).toBeHidden();
  await expect(shelf.getByRole('button', { name: 'Open' })).toHaveCount(0);
  await expect(shelf).not.toContainText('Brass chest');
});

test('a dialog takes the focus, closes on Escape and gives the focus back (#995)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }],
  });
  await page.goto('/notice-board');
  const open = page.getByRole('region', { name: 'Chests' }).getByRole('button', { name: 'Open' });
  await open.focus();
  await page.keyboard.press('Enter');
  const opened = page.getByRole('dialog', { name: 'Brass chest' });
  await expect(opened.getByRole('button', { name: 'Collect' })).toBeFocused();
  // A click on the words doesn't lose the keyboard.
  await opened.getByText('Chest opened').click();
  await page.keyboard.press('Escape');
  await expect(opened).toHaveCount(0);
  // The button that opened it went with its chest, so the page's title has the focus.
  await expect(open).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Notice Board', level: 1 })).toBeFocused();
});

test('on a 320 px phone a chest’s words keep room beside its picture (#995)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }],
  });
  await page.goto('/notice-board');
  const words = page.locator('.chests__text', { hasText: 'Brass chest' });
  await expect(words).toBeVisible();
  expect(await words.evaluate((el) => el.clientWidth)).toBeGreaterThan(110);
});

test('opening the last chest on the shelf still shows what it held (review, 2026-11-15)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'wooden', source: 'contracts', source_key: '2026-11-02' }],
  });
  // All three of today's contracts done, so no locked chest stays on the shelf.
  await page.route('**/rest/v1/rpc/todays_contracts', (route) =>
    route.fulfill({
      json: {
        day: '2026-11-02',
        // The kind is the fake's own bookkeeping; the database never sends it.
        contracts: CONTRACTS.map((c) => ({
          ...c,
          kind: undefined,
          progress: c.target,
          paid: true,
        })),
        paid_now: [],
        gold: 76,
      },
    }),
  );
  await page.goto('/notice-board');
  const shelf = page.getByRole('region', { name: 'Chests' });
  await shelf.getByRole('button', { name: 'Open' }).click();
  const opened = page.getByRole('dialog', { name: 'Wooden chest' });
  await expect(opened).toContainText('+30 gold');
  await opened.getByRole('button', { name: 'Collect' }).click();
  await expect(opened).toBeHidden();
  await expect(shelf).toHaveCount(0);
});

test("a chest that won't open says so on the shelf and keeps the top bar (review, 2026-11-15)", async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'wooden', source: 'contracts', source_key: '2026-11-02' }],
  });
  await page.route('**/rest/v1/rpc/open_chest', (route) =>
    route.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/notice-board');
  const shelf = page.getByRole('region', { name: 'Chests' });
  await shelf.getByRole('button', { name: 'Open' }).click();
  await expect(shelf.getByRole('alert')).toHaveText(/wouldn’t open/);
  await expect(shelf.getByRole('button', { name: 'Open' })).toBeEnabled();
  // Back on the square, without a reload, the top bar is still there.
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
});

test('closing a celebration from the keyboard puts focus back where it was (review, 2026-11-15)', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Daily goal/ }).click();
  const minutes = page.getByRole('button', { name: '5 minutes a day', exact: true });
  await minutes.focus(); // as a keyboard player would be
  await page.keyboard.press('Enter'); // 6 minutes done: goal reached
  const onward = page
    .getByRole('dialog', { name: '3 days' })
    .getByRole('button', { name: 'Continue' });
  await expect(onward).toBeFocused();
  await page.waitForTimeout(400); // in a dialog’s first moment a key presses nothing (#1194)
  // Tab stays inside the dialog: the page behind it can't take focus while it's open.
  await page.keyboard.press('Tab');
  await expect(onward).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(onward).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(minutes).toBeFocused();
});

test("a goal that can't be saved says so and keeps the old one (review, 2026-11-15)", async ({
  page,
}) => {
  await signedIn(page);
  await page.route('**/rest/v1/rpc/set_daily_goal', (route) =>
    route.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: /^Daily goal/ }).click();
  await page.getByRole('button', { name: '20 minutes a day', exact: true }).click();
  await expect(page.getByText('Couldn’t save your goal. Try again.')).toBeVisible();
  await expect(page.getByRole('button', { name: '15 minutes a day', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Streak: 2 days')).toBeVisible();
});

test('coming back to the tab on a new day reads the day again (review, 2026-11-15)', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-11-02T23:50:00') });
  await signedIn(page);
  let reads = 0;
  page.on('request', (r) => {
    if (r.url().includes('/rest/v1/rpc/today_status')) reads += 1;
  });
  await page.goto('/');
  await expect(page.getByLabel('Streak: 2 days')).toBeVisible();
  await expect.poll(() => reads).toBe(1);
  // Same day: nothing is read again.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.clock.setSystemTime(new Date('2026-11-03T00:10:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => reads).toBe(2);
});

test('a phone held sideways sees the square, not the quests over it (2026-11-15)', async ({
  page,
}) => {
  test.skip(onPhone(), 'the sideways size is set here; one run is enough');
  await page.setViewportSize({ width: 844, height: 390 });
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByRole('progressbar', { name: 'Level 3 progress' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Quests' })).toBeHidden();
  await expect(page.getByRole('link', { name: /Notice Board/ })).toBeVisible();
});

test('on the narrowest phone, the top bar and the dock fit: chips on one line, the gear and Market on screen', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'the slim top bar is the phone’s');
  await page.setViewportSize({ width: 320, height: 640 });
  await signedIn(page);
  await page.goto('/');
  // The units go; the labels keep them.
  const streak = page.getByLabel('Streak: 2 days');
  await expect(streak.locator('.hud__unit')).toBeHidden();
  // The dock below fits too: all five places, none cut off.
  const dock = page.getByRole('navigation', { name: 'Places' });
  await expect(dock.getByRole('link')).toHaveCount(5);
  expect(await dock.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  const bar = await page.locator('.lobby__top').boundingBox();
  expect((bar?.x ?? 999) + (bar?.width ?? 0)).toBeLessThanOrEqual(320);
  const gear = await page.getByRole('link', { name: 'Settings' }).boundingBox();
  expect((gear?.x ?? 999) + (gear?.width ?? 0)).toBeLessThanOrEqual(320);
  // A whole thumb, even here (WCAG 2.5.5).
  expect(gear?.width).toBeGreaterThanOrEqual(44);
  expect(gear?.height).toBeGreaterThanOrEqual(44);
  for (const chip of await page.locator('.hud__chip').all()) {
    expect((await chip.boundingBox())?.height).toBeLessThanOrEqual(40);
  }
});

test('on the narrowest phone, a long-time player’s purse fits and keeps the gear on screen (review, 2026-11-17)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'the slim top bar is the phone’s');
  await page.setViewportSize({ width: 320, height: 640 });
  await signedIn(page, [], [], null, [], {
    gold: 99999,
    today: { streak: 365, streak_shields: 2, minutes: 120, goal_minutes: 60, goal_reached: true },
  });
  await page.goto('/');
  await expect(page.getByLabel('Gold: 99999')).toBeVisible();
  const gear = await page.getByRole('link', { name: 'Settings' }).boundingBox();
  expect((gear?.x ?? 999) + (gear?.width ?? 0)).toBeLessThanOrEqual(320);
  for (const chip of await page.locator('.hud__chip').all()) {
    const box = await chip.boundingBox();
    expect((box?.x ?? 999) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

for (const width of [360, 375]) {
  test(`a long title stays on the name’s line, cut short at ${width} px (#1216)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 760 });
    await signedIn(page, undefined, [], null, [], { title: 'Keeper of the Beacon (Sample)' });
    await page.goto('/');
    await expect(page.locator('.hud__level')).toHaveText(/\d$/);
    await expect(page.locator('.hud__level')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'Settings' })).toBeInViewport({ ratio: 1 });
    expect((await page.locator('.hud__who').boundingBox())?.height).toBeLessThan(24);
    await expect(page.locator('.hud__who')).toHaveCSS('text-overflow', 'ellipsis');
  });
}

test('a phone held sideways keeps the level inside a long name’s plate (#1011)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  const name = 'Bartholomew-Maximilian Featherstonehaugh';
  await signedIn(page, undefined, [], null, [], { name, gold: 999999 });
  await page.goto('/');
  await expect(page.locator('.hud__level')).toHaveText(/\d$/);
  const over = await page
    .locator('.hud__player')
    .evaluate((plate) => plate.scrollWidth - plate.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

// #1013: the gear is drawn in cream, and a light contrast theme takes its dark wood away.
test('the gear stands out in Windows high contrast', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'light' });
  await signedIn(page);
  await page.goto('/');
  const gear = page.getByRole('link', { name: 'Settings' }).locator('svg');
  await expect(gear).toBeVisible();
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  const around = await ground(gear);
  const { data } = await pixels(gear);
  const marks = [];
  for (let i = 0; i < data.length; i += 4) marks.push(ratio(data.slice(i, i + 3), around));
  expect(ratio(around, [255, 255, 255]), 'on the system’s own ground').toBeCloseTo(1, 1);
  expect(Math.max(...marks)).toBeGreaterThanOrEqual(3);
});
