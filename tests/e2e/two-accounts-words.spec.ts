import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { KEEPER_ID, signedIn } from './fake-supabase.ts';
import {
  besideKeeper,
  besideKeeperInHall,
  KEPT,
  keeperToken,
  playArabic,
  playMorse,
  slowSwitch,
  startArabic,
  startMorse,
  who,
} from './two-accounts.ts';

// Two accounts on one device: what the page says is true, stands where the player looks, is
// announced and says what to do next (#1146). The exact words are free: only their meaning is held.

/** Words a screen reader is told of as they appear. */
const announced = (page: Page, words: RegExp) =>
  page
    .getByRole('alert')
    .or(page.getByRole('status'))
    .or(page.getByRole('alertdialog'))
    .or(page.getByRole('dialog'))
    .filter({ hasText: words })
    .first();

const inSight = async (said: Locator) => {
  await expect(said).toBeVisible();
  await expect(said).toBeInViewport();
};

// A run or a session finished in a tab the device has left (the account was switched elsewhere).
for (const [hall, start, play] of [
  ['a Morse run', startMorse, playMorse],
  ['an Arabic session', startArabic, playArabic],
] as const) {
  test(`${hall} finished after a switch in another tab says it wasn’t saved`, async ({ page }) => {
    test.setTimeout(60_000);
    // The pauses between the letters are played on the page’s own clock.
    await page.clock.install();
    await besideKeeperInHall(page);
    await start(page);
    // The tab is slow to start afresh: the next page doesn't come (204 keeps this one up).
    let asked = false;
    await page.route(/:\d+\/$/, (route) => {
      asked = true;
      return route.fulfill({ status: 204 });
    });
    const other = await page.context().newPage();
    await besideKeeperInHall(other);
    await other.goto('/settings');
    await other.getByRole('button', { name: 'Switch to Keeper' }).click();
    await expect.poll(() => who(other)).toBe(KEEPER_ID);
    await page.bringToFront();
    const said = announced(page, /account/i);
    // It has heard: it tries to start afresh, or already says so.
    await expect.poll(async () => asked || (await said.isVisible())).toBe(true);
    if (!(await said.isVisible())) await play(page, () => page.clock.runFor(1200));

    await inSight(said);
    await expect(said).toContainText(
      /(not|n[’']t)( be| been)? saved|couldn[’']t be saved|didn[’']t save/i,
    );
    await expect(said).toContainText(/reload|square|switch back|start(ing)? (again|over|afresh)/i);
    await expect(
      page.getByText(
        /will be (kept|saved)|with the next|next (one|run|session) that|check your connection/i,
      ),
    ).toHaveCount(0);
    // No XP beside a round that wasn't saved.
    await expect(page.getByText(/\+\d+ XP/).filter({ visible: true })).toHaveCount(0);
  });
}

// The Lamp Signal shows its XP, which a lesson's Morse run doesn't.
test('a lamp trial finished after a switch in another tab shows no XP', async ({ page }) => {
  await besideKeeper(page);
  const letters = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
  await signedIn(page, [], [], {
    unlocked: 41,
    met: [...letters],
    trials: [1, 2, 3, 4, 5],
    ranks: ['listener'],
  });
  await page.goto('/signal-tower?open=lamp');
  await page.getByRole('button', { name: 'Work the lamp' }).click();
  await expect(page.getByText('Key this')).toBeVisible();
  await page.route(/:\d+\/$/, (route) => route.fulfill({ status: 204 }));
  const other = await page.context().newPage();
  await besideKeeperInHall(other);
  await other.goto('/settings');
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => who(other)).toBe(KEEPER_ID);
  await page.bringToFront();

  await page.getByRole('button', { name: /Morse key/ }).press('Space', { delay: 100 });
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByRole('heading', { name: 'The tower needs 9 words' })).toBeVisible();
  await inSight(announced(page, /wasn’t saved/));
  await expect(page.getByText('+10 XP')).toBeHidden();
});

// A switch refused after the player left Settings.
const refusesKeeper = (page: Page) =>
  page.route('**/auth/v1/user', (route) =>
    route.request().headers().authorization === `Bearer ${keeperToken}`
      ? route.fulfill({ status: 403, json: { code: 'bad_jwt', msg: 'refused' } })
      : route.fallback(),
  );
const SIGN_IN_AGAIN = /sign(ed)? ?in[^.]*again|again[^.]*sign ?in/i;

// Settings opens with the word already waiting: it is seen without scrolling.
test('a switch refused while the player is on the square is still explained, with 200% text', async ({
  page,
}) => {
  // The tightest screen. The root is 112.5% of the browser’s size, so twice that is 225% (#1217).
  await page.setViewportSize({ width: 320, height: 568 });
  await besideKeeper(page);
  await refusesKeeper(page);
  await page.goto('/');
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  const answer = await slowSwitch(page);
  await page.getByRole('link', { name: 'Back to the square' }).click();
  answer();
  // Over once the refused account is off the device.
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), KEPT)).toBeNull();
  const said = announced(page, SIGN_IN_AGAIN);
  // Told on the square, or else on Settings the next time it is opened.
  if (!(await said.isVisible())) {
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  }
  await inSight(said);
});

// These results print their XP another way than the lamp's.
test('a words round finished after a switch in another tab shows no XP', async ({ page }) => {
  test.setTimeout(60_000);
  await besideKeeper(page);
  await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
  await page.goto('/signal-tower?run=short');
  await page.getByRole('tab', { name: 'Lamp room' }).click();
  await page
    .getByRole('button', { name: /Codebook/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Start a round' }).click();
  await expect(page.getByText('Word 1 of 3 · type what you heard')).toBeVisible({
    timeout: 10_000,
  });
  await page.route(/:\d+\/$/, (route) => route.fulfill({ status: 204 }));
  const other = await page.context().newPage();
  await besideKeeperInHall(other);
  await other.goto('/settings');
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => who(other)).toBe(KEEPER_ID);
  await page.bringToFront();

  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(`Word ${i} of 3 · type what you heard`)).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('a');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^Right\.|You copied A\./)).toBeVisible();
    await page.keyboard.press('Enter');
  }

  await expect(page.getByText('Round finished')).toBeVisible();
  await inSight(announced(page, /wasn’t saved/));
  await expect(page.getByText(/\+\d+ XP/).filter({ visible: true })).toHaveCount(0);
});

// The inn: our own function doesn't go through the database client (#1146).
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'], chat: { hebrew: false } };
const TIP = { said: 'شكرا', better: 'شكرًا كتير', why: 'Warmer.' };

/** A chat with one line of yours, and who each ask of the partner was signed for. */
const talkAtTheInn = async (page: Page) => {
  const asks: { kind: string; auth: string }[] = [];
  await page.route('**/api/partner', (route) => {
    const { kind } = route.request().postDataJSON() as { kind: string };
    asks.push({ kind, auth: route.request().headers().authorization ?? '' });
    const text = kind === 'inn-coach' ? JSON.stringify({ tips: [TIP] }) : 'أهلا وسهلا!';
    return route.fulfill({ json: { text, left: 40 } });
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByLabel('The name they know you by').fill('Adam');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await page.getByLabel('Your line, in Arabic').fill('شكرا');
  await page.getByRole('button', { name: 'Say it' }).click();
  await expect.poll(() => asks.length).toBe(2);
  await expect(page.locator('.arabic__typing')).toHaveCount(0);
  return asks;
};

test('the Coach asked on a page left behind gets no line signed for the other account', async ({
  page,
}) => {
  await besideKeeperInHall(page, [], GUEST);
  const asks = await talkAtTheInn(page);
  await page.route(/:\d+\/$/, (route) => route.fulfill({ status: 204 }));
  const other = await page.context().newPage();
  await besideKeeperInHall(other);
  await other.goto('/settings');
  const heard = page.waitForRequest(/:\d+\/$/);
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => who(other)).toBe(KEEPER_ID);
  await heard;
  await page.bringToFront();
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await inSight(announced(page, /wasn’t saved/));

  await page.getByRole('button', { name: 'Ask the Coach' }).click();
  await expect(page.getByRole('button', { name: /Ask the Coach|reading/ })).toHaveCount(0);
  await expect(
    page.getByText('This device switched to another account. Reload the page to go on.'),
  ).toBeVisible();

  expect(asks.filter((a) => a.kind === 'inn-coach')).toEqual([]);
  await expect(page.getByText('Kept for practice')).toBeHidden();
  await inSight(announced(page, /wasn’t saved/));
});

test('a Coach’s tip whose save fails is not said to be kept', async ({ page }) => {
  await signedIn(page, [], [], GUEST);
  await talkAtTheInn(page);
  await page.getByRole('button', { name: 'Leave the table' }).click();
  await page.route('**/rpc/save_session_on', (route) => route.abort());
  await page.getByRole('button', { name: 'Ask the Coach' }).click();

  await inSight(announced(page, /Not saved yet/));
  await expect(page.getByLabel('The Coach').getByText(TIP.better)).toBeVisible();
  await expect(page.getByText('Kept for practice')).toBeHidden();
});
