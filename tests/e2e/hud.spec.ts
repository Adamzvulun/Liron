import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { endTrace, nativeDump, printTrace, processes, startTrace } from './freeze-trace.ts';
import { watchCalls, within } from './freeze-trace.ts';
import { CONTRACTS, signedIn } from './fake-supabase.ts';
import { MORSE_ROAD } from '../../src/subjects/morse/road.ts';

/** Phones show the daily goal as a chip; wider screens in the quest panel (#27). */
const onPhone = () => test.info().project.name === 'phone';
const goal = (page: Page, done: number, of: number) =>
  onPhone()
    ? page.getByLabel(`Daily goal: ${done}/${of} min`)
    : page.getByText(`${done} / ${of} min`);

test('the lobby shows your level, XP bar, gold and gems', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  // 65 XP: level 3 starts at 50 XP and level 4 at 90, so 15 of 40.
  await expect(page.getByText('Lv 3')).toBeVisible();
  await expect(page.getByText('Wanderer')).toBeVisible();
  await expect(page.getByText('15 / 40 XP')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Level 3 progress' })).toHaveAttribute(
    'aria-valuenow',
    '15',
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
  await page.getByRole('button', { name: 'Daily goal: 6/15 min' }).click();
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
  await expect(settings.getByText(/daily goal|minutes a day/i)).toHaveCount(0);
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
  await expect(
    onPhone()
      ? page.getByText('Goal done', { exact: true })
      : page.getByText('Daily goal done! 6 min'),
  ).toBeVisible();
});

test('the HUD shows your name and today’s quests, which lead to their places', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByText('Adam', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Your portrait' })).toBeVisible();
  if (onPhone()) {
    // On the phone the quests are behind the dock's Quests button (#27).
    await page
      .getByRole('navigation', { name: 'Places' })
      .getByRole('link', { name: 'Quests' })
      .click();
  }
  const quests = page.getByRole('region', { name: 'Quests' });
  await expect(quests).toBeVisible();
  // Two subjects and the daily goal, then the contracts: a summary in the HUD, each on the
  // Notice Board (where the phone's Quests button leads).
  await expect(quests.getByRole('link')).toHaveCount(onPhone() ? 6 : 4);
  // A guild's line is its compass: the next step of its road, and a link straight to its door.
  await quests.getByRole('link', { name: /Hear your first two sounds, K and M/ }).click();
  await expect(page).toHaveURL(/\/signal-tower\?open=koch$/);
});

test('the compass says the next step of your road, and leads to its door', async ({ page }) => {
  // One run done and six lamps lit: the first step not done is the brass key (step 4).
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/');
  if (onPhone()) {
    // On a phone it is one line under the top bar, with the other guild behind a small count.
    const compass = page.getByRole('navigation', { name: 'Next on your road' });
    await expect(compass.getByRole('link')).toHaveCount(1);
    await expect(compass.getByRole('link')).toContainText('Signal Tower: ');
    await compass.getByRole('button', { name: /^Show the other (1 line|\d+ lines)$/ }).click();
    await expect(compass.getByRole('link')).toHaveCount(2);
    await expect(compass.getByRole('link').nth(1)).toContainText('Caravanserai: ');
    await compass.getByRole('link').first().click();
  } else {
    const quests = page.getByRole('region', { name: 'Quests' });
    const tower = quests.getByRole('link', { name: /Signal Tower/ });
    await expect(tower).toContainText(`Step 4 of ${MORSE_ROAD.length}`);
    // The guild with a step done comes first; the one not started is second.
    await expect(quests.getByRole('link').first()).toContainText('Signal Tower');
    await tower.click();
  }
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

// DRAFT ONLY, never merged: the same path many times, one suspect taken out at a time, to name
// what the frozen page waits for (#1174).
const VARIANTS = ['base', 'no-sound', 'no-paint', 'no-board'] as const;
for (let go = 1; go <= 150; go++)
  for (const variant of VARIANTS)
    test(`loop ${variant} go ${go}`, async ({ page }, testInfo) => {
      const calls = variant === 'base' ? await watchCalls(page) : [];
      if (variant === 'no-sound')
        await page.addInitScript(() =>
          localStorage.setItem('waymark:sound', '{"effects":false,"ambient":false}'),
        );
      if (variant === 'no-paint')
        await page.addInitScript(() =>
          document.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = 'svg *{filter:none!important}';
            document.head.append(style);
          }),
        );
      await signedIn(page);
      await page.goto('/');
      const summary = page
        .getByRole('region', { name: 'Quests' })
        .getByRole('link', { name: /Contracts/ });
      await expect(summary).toContainText('0 of 3 done today');
      await expect(summary).toContainText('45 gold left to earn');
      await page.goto('/notice-board');
      const quests = page.getByRole('region', { name: 'Quests' });
      await expect(page.locator('.hall-backdrop[data-hall="board"] img')).toHaveJSProperty(
        'complete',
        true,
      );
      const run = quests.getByRole('link', { name: /Signal Tower contract/ });
      await expect(run).toContainText('Pass a Koch run at 90%');
      await expect(run).toContainText('0/1');
      await expect(run).toContainText('20 gold');
      await expect(quests.getByRole('link', { name: /Habit contract/ })).toContainText('0/3');
      if (variant === 'no-board')
        await page.addStyleTag({ content: '.hall-backdrop{display:none}' });

      const browser = await page.context().browser()!.newBrowserCDPSession();
      await startTrace(browser);
      // Two frames: the page answers and the compositor takes what it draws.
      const frames = () =>
        page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
      await page.evaluate(() => console.timeStamp('freeze-click'));
      const started = Date.now();
      const path = (async () => {
        await run.click();
        await expect(page).toHaveURL(/\/signal-tower$/);
        await frames();
        await page.waitForTimeout(500);
        await frames();
      })().then(
        () => null,
        (error: unknown) => ({ error }),
      );
      // 6 s: gdb must be on the page before Chrome's own 10 s audio wait gives up.
      const done = await within(6000, path);
      if (done && !done.value) {
        await endTrace(browser, false);
        console.log(`GO ${variant} ${go} ok`);
        return;
      }
      // Asked before anything touches the page, so it says when the page came back.
      let came = false;
      const back = page
        .evaluate(() => 1)
        .then(
          () => {
            came = true;
            console.log(`CAME BACK ${Date.now() - started} ms after the click`);
          },
          (error: unknown) => console.log(`COULD NOT ANSWER: ${String(error)}`),
        );
      await within(1000, back);
      const answers = came;
      const drew =
        answers &&
        !!(await within(
          3000,
          frames().catch(() => 0),
        ));
      if (drew && done) {
        await endTrace(browser, false);
        throw done.value!.error;
      }
      testInfo.setTimeout(400_000);
      console.log(
        `GO ${variant} ${go} FROZE after ${Date.now() - started} ms; answers=${answers} draws=${drew}`,
      );
      console.log(`CALLS\n${calls.slice(-40).join('\n')}`);
      const pids = await processes(browser);
      console.log(`PROCESSES ${JSON.stringify([...pids])}`);
      // Kernel and stacks first, the renderer before the rest.
      const order = [...pids].sort(
        ([, a], [, b]) => Number(b === 'renderer') - Number(a === 'renderer'),
      );
      for (const [pid, label] of order) await nativeDump(pid, label);
      await within(Math.max(1000, started + 60_000 - Date.now()), back);
      if (!came) console.log('NEVER CAME BACK (60 s after the click)');
      printTrace(await endTrace(browser, true), pids);
      throw new Error(`froze (${variant})`);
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
  if (onPhone()) {
    const compass = page.getByRole('navigation', { name: 'Next on your road' });
    await compass.getByRole('button', { name: /^Show the other (1 line|\d+ lines)$/ }).click();
    await expect(compass.getByRole('link').last()).toContainText('A chest is waiting');
  } else {
    await expect(
      page.getByRole('region', { name: 'Quests' }).getByRole('link', { name: /Notice Board/ }),
    ).toContainText('A chest is waiting at the Notice Board.');
  }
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
    expect((await chip.boundingBox())?.height).toBeLessThan(40);
  }
});

test('on the narrowest phone, a long-time player’s purse wraps and keeps the gear on screen (review, 2026-11-17)', async ({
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
