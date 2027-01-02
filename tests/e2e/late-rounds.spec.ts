import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { levelProgress } from '../../src/core/progress/economy.ts';
import { expect, fadesDone, test, lineEndsSoon, pastDoubleTap } from './fixtures.ts';
import { movesNoButton, payContract } from './contract-paid.ts';
import {
  GREETINGS,
  KEEPER_ID,
  PASSWORD,
  signedIn,
  WALLET,
  listenForMorse,
} from './fake-supabase.ts';
import { playHear, ROWS as HEAR_ROWS } from './hear.ts';
import { openStation } from './inn.ts';
import { goOffline, goOnline, lateServer, waiting, type LateServer } from './late-server.ts';
import { go, playLesson } from './play-lesson.ts';
import { ADAM, besideKeeperInHall, playMorse, startArabic, who, WORDS } from './two-accounts.ts';
import { morseSeed, MORSE_ROAD } from '../../src/subjects/morse/road.ts';

// A round finished without a connection is kept on the device and reaches the server once, when
// it can (#1698): by itself, by “Try again”, or at the next visit, for its own account only.

const UNSAVED = 'Not saved yet. It’s kept on this device, and Waymark tries again by itself.';
const KEEP_OPEN = 'Not saved yet. Keep this page open: Waymark tries again by itself.';
const SAVED = 'It’s saved now.';
const KEY = `waymark-unsaved:${ADAM}`;
/** A player two letters in, one run behind them. */
const MORSE = { unlocked: 2, met: ['K', 'M'], runs: 1 };

// Offline, the app takes more than 5 s to say a save failed: the reads it needs are retried.
const SLOW = { timeout: 20_000 };
test.describe.configure({ timeout: 75_000 });

/** The alert after a save that failed, whatever its words: so the loss itself is what fails. */
const failed = (page: Page) => page.getByRole('alert').filter({ hasText: /saved/ });
const unsaved = (page: Page, text = UNSAVED) => page.getByRole('alert').filter({ hasText: text });
const saved = (page: Page) => page.getByRole('status').filter({ hasText: SAVED });
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Try again', exact: true });

/** A page as the player's device has it: signed in, talking to the test's one database. */
async function visit(page: Page, server: LateServer, me?: { id: string; name: string }) {
  await page.clock.install();
  await signedIn(page, [], [], null, WORDS, me ? { me } : {});
  await server.use(page);
}

/** The reads a save needs are retried for seven seconds offline: the clock is moved through them. */
async function shows(page: Page, what: Locator) {
  await expect(async () => {
    await page.clock.runFor(2000);
    await expect(what).toBeVisible({ timeout: 200 });
  }).toPass(SLOW);
}

/** The next visit: a new page of the same browser, opened on the square. */
async function comeBack(context: BrowserContext, server: LateServer) {
  const page = await context.newPage();
  await visit(page, server);
  await page.goto('/');
  return page;
}

/** The square is drawn with the player's records, and what it asked for has been answered. */
async function settled(page: Page) {
  await expect(page.getByRole('progressbar', { name: /Level \d+ progress/ })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/** Where the proof is that nothing is sent, there is no signal to wait for: time to send it. */
const quiet = (page: Page) => page.waitForTimeout(2000);

const openTower = (page: Page) => page.goto('/signal-tower?open=koch&run=short');

/** One short copy run, to its result; returns the XP it earns. `drop` happens while it plays. */
async function morseRun(page: Page, button = 'Begin', drop = async () => {}) {
  await page.getByRole('button', { name: button }).click();
  await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(2);
  await drop();
  // More than the run plays, both letters in turn: enough are right to earn XP.
  await page.keyboard.type('kmkmkmkmkmkmkmkm', { delay: 60 });
  await shows(page, page.locator('.lesson__pct'));
  const right = await page.getByRole('heading', { name: /of \d+ right/ }).innerText();
  return Math.round(parseInt(right, 10) / 5); // a run’s XP (lesson/progress.ts)
}

/** Script lesson 1, meet and practice, to its result. `drop` happens at the first question. */
async function arabicLesson(page: Page, drop: () => Promise<unknown>) {
  await startArabic(page);
  // A card at a time: a second press at once turns none (#1412).
  for (let i = 0; i < 7; i++) {
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Start practice' }).click();
  const choice = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
  await expect(choice).toBeVisible();
  await drop();
  return arabicRound(page);
}

/** A script practice from its first question to its result; returns the XP it shows. */
async function arabicRound(page: Page) {
  const choice = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
  await expect(choice).toBeVisible();
  for (let i = 0; i < 30; i++) {
    if (await page.getByText('Session done').isVisible()) break;
    await choice.click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Session done')).toBeVisible();
  return parseInt(await page.getByText(/^\+\d+ XP$/).innerText(), 10);
}

/** The HUD shows the wallet with `xp` more. */
async function showsXp(page: Page, xp: number) {
  const { level, into } = levelProgress(WALLET.xp + xp);
  await expect(page.getByRole('progressbar', { name: `Level ${level} progress` })).toHaveAttribute(
    'aria-valuenow',
    String(into),
  );
}

/** A Morse run finished offline, and the page closed before the connection is back. */
async function lostRun(page: Page, server: LateServer) {
  server.setState(ADAM, 'morse', MORSE);
  await visit(page, server);
  await openTower(page);
  const xp = await morseRun(page, 'Begin', () => goOffline(page, server));
  expect(xp, 'the run earned something').toBeGreaterThan(0);
  await shows(page, failed(page));
  const context = page.context();
  await page.close();
  server.offline = false;
  await context.setOffline(false);
  return { context, xp };
}

test('Arabic: lesson 1 finished offline and the page closed reaches the server at the next visit, once', async ({
  page,
  context,
}) => {
  const server = lateServer();
  // A fixed date fixes which questions are asked, so the first choices earn XP every time.
  await visit(page, server);
  await page.clock.setFixedTime('2026-11-02T12:00:00Z');
  const xp = await arabicLesson(page, () => goOffline(page, server));
  expect(xp, 'the round earned something').toBeGreaterThan(0);
  await shows(page, failed(page));
  await page.close();
  server.offline = false;
  await context.setOffline(false);
  expect(server.applied).toEqual([]);

  const next = await comeBack(context, server);
  await expect.poll(() => server.applied.length, 'the round reaches the server').toBe(1);
  await expect.poll(() => waiting(next)).toEqual([]);
  const [round] = server.applied;
  expect(round).toMatchObject({ by: ADAM, p_subject: 'arabic', p_xp: xp });
  expect(round?.p_state).toMatchObject({ sessions: 1 });
  expect(round?.p_reviews?.length).toBeGreaterThan(0);
  expect(round?.p_results?.length).toBeGreaterThan(0);
  await showsXp(next, xp);
  // The hall goes on from the round: no start from the beginning.
  await next.goto('/caravanserai');
  await openStation(next, 'Courtyard', /The scribe’s table/);
  await expect(next.getByRole('button', { name: /Practice|Meet/ }).first()).toBeVisible();
  await expect(next.getByRole('button', { name: 'Start from the beginning' })).toHaveCount(0);
  expect(server.applied).toHaveLength(1);
});

test('Morse: a run finished offline and the page closed reaches the server at the next visit, once', async ({
  page,
}) => {
  const server = lateServer();
  const { context, xp } = await lostRun(page, server);

  const next = await comeBack(context, server);
  await expect.poll(() => server.applied.length, 'the run reaches the server').toBe(1);
  await expect.poll(() => waiting(next)).toEqual([]);
  expect(server.applied[0]).toMatchObject({ by: ADAM, p_subject: 'morse', p_xp: xp });
  // Nobody touched the progress meanwhile: the state goes, though jsonb reorders its keys.
  expect(server.state(ADAM, 'morse')).toMatchObject({ runs: 2 });
  expect(server.applied[0]?.p_reviews?.length).toBeGreaterThan(0);
  await showsXp(next, xp);
  // And a visit after that sends nothing again.
  await next.close();
  const third = await comeBack(context, server);
  await settled(third);
  expect(server.applied).toHaveLength(1);
});

test('a whole first lesson offline, from the start card, keeps its letters at the next visit', async ({
  page,
}) => {
  const server = lateServer();
  await visit(page, server);
  await openTower(page);
  await expect(page.getByRole('button', { name: 'Begin' })).toBeVisible();
  await goOffline(page, server);
  await page.getByRole('button', { name: 'Begin' }).click();
  await playMorse(page, () => page.clock.runFor(1200));
  await shows(page, failed(page));
  const context = page.context();
  await page.close();
  server.offline = false;
  await context.setOffline(false);

  const next = await comeBack(context, server);
  await expect.poll(() => server.applied.length).toBe(1);
  await expect.poll(() => waiting(next)).toEqual([]);
  // The letters met offline never reached the server on their own: the round brings them.
  expect(server.state(ADAM, 'morse')).toMatchObject({ met: ['K', 'M'], runs: 1 });
});

/** Nothing on the screen still says something is unsaved. */
async function showsNoAlarm(page: Page) {
  await expect(page.getByText(/Not saved yet|couldn’t be saved/)).toHaveCount(0);
}

test('with the page open: it says so, “Try again” and the connection save it, once', async ({
  page,
}) => {
  // The tightest screen the message and its button must fit.
  await page.setViewportSize({ width: 320, height: 568 });
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  server.refuseSaves = true;
  await visit(page, server);
  await openTower(page);
  await morseRun(page);
  await shows(page, unsaved(page));
  await tryAgain(page).scrollIntoViewIfNeeded();
  await expect(tryAgain(page)).toBeInViewport({ ratio: 1 });
  await tryAgain(page).click({ trial: true }); // nothing lies over it
  expect((await tryAgain(page).boundingBox())?.height).toBeGreaterThanOrEqual(24);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await fadesDone(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Pressed while it still can't get through: it tries, and says the same.
  const before = server.attempts.length;
  await tryAgain(page).click();
  await expect.poll(() => server.attempts.length).toBeGreaterThan(before);
  await shows(page, unsaved(page));
  await expect(tryAgain(page)).toBeEnabled();
  await expect(saved(page)).toHaveCount(0);
  expect(await waiting(page)).toEqual([KEY]);

  server.refuseSaves = false;
  await tryAgain(page).dblclick();
  await expect(saved(page)).toBeVisible();
  await expect(tryAgain(page)).toHaveCount(0);
  await expect.poll(() => waiting(page)).toEqual([]);
  expect(server.applied).toHaveLength(1);
  await showsNoAlarm(page);

  await test.step('a connection that comes back saves the next run by itself', async () => {
    await morseRun(page, 'Next run', () => goOffline(page, server));
    await shows(page, unsaved(page));
    expect(await waiting(page)).toEqual([KEY]);
    await goOnline(page, server);
    await expect(saved(page)).toBeVisible();
    await expect(unsaved(page)).toHaveCount(0);
    await expect.poll(() => waiting(page)).toEqual([]);
    expect(server.applied).toHaveLength(2);
    await showsNoAlarm(page);
  });
});

test('a device that can’t keep it says to keep the page open, and it still saves', async ({
  page,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  await visit(page, server);
  await openTower(page);
  await morseRun(page, 'Begin', async () => {
    // Storage fills once the app is running: full from the start, nobody is signed in.
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (this === localStorage) throw new DOMException('full', 'QuotaExceededError');
        write.call(this, key, value);
      };
    });
    await goOffline(page, server);
  });
  await shows(page, unsaved(page, KEEP_OPEN));
  await expect(page.getByText(/kept on this device/)).toHaveCount(0);
  await expect(tryAgain(page)).toBeVisible();

  await goOnline(page, server);
  await expect(saved(page)).toBeVisible();
  await expect(unsaved(page, KEEP_OPEN)).toHaveCount(0);
  expect(server.applied).toHaveLength(1);
});

test('another account on the device never gets it, and its owner still has it', async ({
  page,
}) => {
  const server = lateServer();
  const { context } = await lostRun(page, server);
  const before = server.attempts.length;

  const other = await context.newPage();
  await visit(other, server, { id: KEEPER_ID, name: 'Keeper' });
  await other.goto('/');
  await settled(other);
  await expect(other.getByText(/Not saved yet/)).toHaveCount(0);
  await goOffline(other, server);
  await goOnline(other, server);
  await openTower(other);
  await expect(other.getByRole('button', { name: 'Begin' })).toBeVisible();
  await quiet(other);
  expect(server.attempts.slice(before)).toEqual([]);
  expect(await waiting(other)).toEqual([KEY]);
  await other.close();

  const back = await comeBack(context, server);
  await expect.poll(() => server.applied.length).toBe(1);
  expect(server.applied[0]?.by).toBe(ADAM);
  await expect.poll(() => waiting(back)).toEqual([]);
});

/** Presses a way out in Settings, and goes on if it asks first. */
async function leave(page: Page, press: string, anyway: string, left: () => Promise<boolean>) {
  await page.getByRole('button', { name: press, exact: true }).click();
  await expect
    .poll(async () => {
      const ask = page.getByRole('button', { name: anyway, exact: true });
      // The keyboard: a click this soon would be taken for a double tap's second one.
      if (await ask.isVisible().catch(() => false))
        await ask.press('Enter', { timeout: 1000 }).catch(() => {}); // the page may be going
      return left();
    })
    .toBe(true);
}

test('switching accounts sends nothing under the other one, and switching back sends it', async ({
  page,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  server.refuseSaves = true;
  await besideKeeperInHall(page);
  await server.use(page);
  await openTower(page);
  await morseRun(page);
  await shows(page, failed(page));

  await go(page, '/settings');
  await leave(
    page,
    'Switch to Keeper',
    'Switch anyway',
    async () => (await who(page)) === KEEPER_ID,
  );
  // The keeper’s page is still loading: cut off now, it would never draw.
  await settled(page);
  server.refuseSaves = false;
  const before = server.attempts.length;
  await goOffline(page, server);
  await goOnline(page, server);
  await settled(page);
  await quiet(page);
  expect(server.attempts.slice(before)).toEqual([]);
  expect(await waiting(page)).toEqual([KEY]);

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Switch to Adam' }).click();
  await expect.poll(() => server.applied.length).toBe(1);
  expect(server.applied[0]?.by).toBe(ADAM);
  await expect.poll(() => waiting(page)).toEqual([]);
});

test('two tabs open when the connection returns: it counts once', async ({ page, context }) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  await visit(page, server);
  await openTower(page);
  const other = await comeBack(context, server);
  await settled(other);
  await morseRun(page, 'Begin', () => goOffline(page, server));
  await shows(page, unsaved(page));
  expect(server.applied).toEqual([]);

  await goOnline(page, server);
  await expect(saved(page)).toBeVisible();
  await expect.poll(() => waiting(page)).toEqual([]);
  await quiet(other);
  expect(server.applied).toHaveLength(1);
});

test('signing out in another tab removes it from the device, and it stays removed', async ({
  page,
  context,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  server.refuseSaves = true;
  await visit(page, server);
  await openTower(page);
  await morseRun(page);
  await shows(page, unsaved(page));
  expect(await waiting(page)).toEqual([KEY]);

  const other = await comeBack(context, server);
  await settled(other);
  await go(other, '/settings');
  await leave(other, 'Sign out', 'Sign out anyway', async () => /\/welcome\//.test(other.url()));
  await expect.poll(() => waiting(other)).toEqual([]);

  // The tab that played may still try: nothing is sent, and nothing is written back.
  server.refuseSaves = false;
  await goOffline(other, server);
  await goOnline(other, server);
  await quiet(page);
  expect(server.applied).toEqual([]);
  expect(await waiting(other)).toEqual([]);
});

test('a round a closed tab left unsent: signing out in a tab opened before it asks first', async ({
  page,
  context,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  server.refuseSaves = true;
  await visit(page, server);
  await page.goto('/settings');

  const played = await context.newPage();
  await visit(played, server);
  await openTower(played);
  await morseRun(played);
  await shows(played, unsaved(played));
  await played.close();

  const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
  const anyway = page.getByRole('button', { name: 'Sign out anyway', exact: true });
  await signOut.click();
  await expect(anyway).toBeVisible();
  const why = page.getByText(
    'Your progress isn’t all saved yet, and signing out now would lose it. Reload this page while you’re online, and it saves by itself.',
  );
  await expect(why).toBeVisible();
  expect(await waiting(page)).toEqual([KEY]);

  // This tab never sends it, which is why the sentence says to reload.
  server.refuseSaves = false;
  await quiet(page);
  expect(server.applied).toEqual([]);
  await expect(why).toBeVisible();

  await page.reload();
  await expect.poll(() => waiting(page)).toEqual([]);
  expect(server.applied).toHaveLength(1);
  await signOut.click();
  await expect(page).toHaveURL(/\/welcome\//);
  expect(server.applied).toHaveLength(1);
});

test('deleting the account removes it from the device, with a second tab open', async ({
  page,
  context,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  server.refuseSaves = true;
  await visit(page, server);
  await page.route('**/rest/v1/rpc/delete_my_account', (route) => route.fulfill({ json: null }));
  await openTower(page);
  await morseRun(page);
  await shows(page, unsaved(page));
  expect(await waiting(page)).toEqual([KEY]);
  const other = await comeBack(context, server);
  await settled(other);

  await go(page, '/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await dialog.getByRole('button', { name: 'Delete my account for good' }).click();
  await expect(page.getByRole('heading', { name: 'Goodbye' })).toBeVisible();
  await expect.poll(() => waiting(page)).toEqual([]);

  server.refuseSaves = false;
  await goOffline(page, server);
  await goOnline(page, server);
  await quiet(other);
  expect(server.applied).toEqual([]);
  expect(await waiting(page)).toEqual([]);
});

const NEWEST = 'You played on another device meanwhile. This is your newest progress.';

test('a screen left open writes nothing over another device’s progress, and says so', async ({
  page,
}) => {
  const server = lateServer();
  const elsewhere = { unlocked: 4, met: ['K', 'M', 'U', 'R'], runs: 9 };
  server.setState(ADAM, 'morse', MORSE);
  await visit(page, server);
  await openTower(page);
  const xp = await morseRun(
    page,
    'Begin',
    async () => void server.setState(ADAM, 'morse', elsewhere),
  );
  await expect.poll(() => server.applied.length).toBe(1);
  expect(server.state(ADAM, 'morse')).toEqual(elsewhere);
  expect(server.applied[0]?.p_xp).toBe(xp);

  // Back in the hall, it shows the newest, and says so.
  await page.getByRole('button', { name: '← Tower hall' }).click();
  await expect(page.getByText(NEWEST)).toBeVisible();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByText(NEWEST)).toHaveCount(0);
  expect(server.state(ADAM, 'morse')).toEqual(elsewhere);
});

test('row 6, Morse: an open run screen writes no old progress over another device’s', async ({
  page,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  await visit(page, server);
  await openTower(page);
  await morseRun(page, 'Begin', () => goOffline(page, server));
  await shows(page, failed(page));
  const elsewhere = { unlocked: 4, met: ['K', 'M', 'U', 'R'], runs: 9 };
  server.setState(ADAM, 'morse', elsewhere);

  // The next run starts offline on the old progress; the connection returns during it.
  await morseRun(page, 'Next run', () => goOnline(page, server));
  await expect.poll(() => server.applied.length).toBe(2);
  // The run played on the old screen went without its state.
  expect(server.applied[1]?.p_state).toBeNull();
  expect(server.state(ADAM, 'morse')).toEqual(elsewhere);

  // “Next run” opens the station afresh, with the other device’s progress, and says so. The save
  // just answered may have brought “Next:” into place, which holds a press back (#1412).
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Next run' }).click();
  await expect(page.getByText(NEWEST)).toBeVisible();
  await expect(page.getByText('Lesson 3', { exact: true })).toBeVisible();
  await fadesDone(page);
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByText(NEWEST)).toHaveCount(0);
  expect(server.state(ADAM, 'morse')).toEqual(elsewhere);
});

test('row 6, Arabic: going back to the hall shows another device’s newer progress, untouched', async ({
  page,
}) => {
  const server = lateServer();
  await visit(page, server);
  await arabicLesson(page, () => goOffline(page, server));
  await shows(page, failed(page));
  const elsewhere = { lesson: 3, streak: 0, sessions: 9 };
  server.setState(ADAM, 'arabic', elsewhere);
  await goOnline(page, server);
  await expect(saved(page)).toBeVisible(SLOW);

  await page.getByRole('button', { name: '← Caravanserai' }).click();
  await expect(page.getByText(NEWEST)).toBeVisible();
  await fadesDone(page);
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('button', { name: /The scribe’s table.*Lesson 3/ })).toBeVisible();
  expect(server.state(ADAM, 'arabic')).toEqual(elsewhere);
});

// A screen that starts its next round itself opens afresh when the page is behind, so the round
// played after it is one the database keeps whole.

/** The newest progress is shown and said; the focus is left on the screen. */
async function openedAfresh(page: Page) {
  await expect(page.getByText(NEWEST)).toBeVisible();
  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByText(NEWEST)).toHaveCount(0);
  await expect(page.locator('body')).not.toBeFocused();
}

/** Past the letters a lesson has yet to show, if it has any, to the questions of a practice. */
async function toPractice(page: Page) {
  const choices = page.getByRole('group', { name: 'Choices' });
  const next = page.getByRole('button', { name: /^(Next|Start practice)$/ });
  for (let i = 0; i < 30; i++) {
    await expect(choices.or(next).first()).toBeVisible();
    if (await choices.isVisible()) break;
    await next.click();
  }
  await arabicRound(page);
}

/** The round just played went with its state, and the database has it. */
async function keptWhole(server: LateServer, subject: string, count: number) {
  await expect.poll(() => server.applied.length).toBe(count);
  const state = server.applied.at(-1)?.p_state;
  expect(state).not.toBeNull();
  expect(server.state(ADAM, subject)).toEqual(state);
}

test('Arabic: “Practice again” behind another device opens the newest, and that round is kept', async ({
  page,
}) => {
  const server = lateServer();
  await visit(page, server);
  await page.clock.setFixedTime('2026-11-02T12:00:00Z');
  await arabicLesson(page, async () => {});
  await expect.poll(() => server.applied.length).toBe(1);
  const elsewhere = { ...(server.state(ADAM, 'arabic') as object), sessions: 9 };
  server.setState(ADAM, 'arabic', elsewhere);
  const again = page.getByRole('button', { name: 'Practice again' });
  // By keyboard: under a fixed clock a click reads as a double tap’s second.
  await again.press('Enter');
  await toPractice(page);
  await expect.poll(() => server.applied.length).toBe(2);
  expect(server.state(ADAM, 'arabic')).toEqual(elsewhere);

  // By keyboard: under a fixed clock a click reads as a double tap’s second.
  await again.press('Enter');
  await openedAfresh(page);
  await page.getByRole('button', { name: /^(Practice|Start from the beginning)$/ }).click();
  await toPractice(page);
  await keptWhole(server, 'arabic', 3);
  expect(server.state(ADAM, 'arabic')).toMatchObject({ sessions: 10 });
});

test('Morse sending: “Key another” behind another device opens the newest, and that drill is kept', async ({
  page,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', MORSE);
  await visit(page, server);
  await page.goto('/signal-tower?open=sending');
  const drill = async (meanwhile = async () => {}) => {
    await page.getByRole('button', { name: 'Sit at the key' }).click();
    await expect(page.getByText('Key this')).toBeVisible();
    await meanwhile();
    await page.keyboard.press('Space', { delay: 100 });
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByRole('heading', { name: 'Your fist' })).toBeVisible();
  };
  await drill(async () => void server.setState(ADAM, 'morse', { ...MORSE, runs: 9 }));
  await expect.poll(() => server.applied.length).toBe(1);
  expect(server.state(ADAM, 'morse')).toMatchObject({ runs: 9 });

  await page.getByRole('button', { name: 'Key another' }).click();
  await openedAfresh(page);
  await drill();
  await keptWhole(server, 'morse', 2);
  expect(server.state(ADAM, 'morse')).toMatchObject({ runs: 9 });
});

test('Morse trial: “Try again” behind another device opens the newest, and that try is kept', async ({
  page,
}) => {
  const server = lateServer();
  const seed = morseSeed(MORSE_ROAD.findIndex((s) => s.id === 'trial:1')) as object;
  server.setState(ADAM, 'morse', seed);
  await listenForMorse(page);
  await lineEndsSoon(page, 1);
  await visit(page, server);
  await page.goto('/signal-tower?open=trial');
  /** Nothing typed: the gate holds. */
  const miss = async (meanwhile = async () => {}) => {
    await page.getByRole('button', { name: 'Face the trial' }).click();
    await expect(page.getByLabel('Run')).toBeVisible();
    await meanwhile();
    await expect(async () => {
      await page.clock.runFor(10_000);
      await expect(page.getByRole('heading', { name: 'The gate holds' })).toBeVisible({
        timeout: 100,
      });
    }).toPass({ intervals: [100], timeout: 30_000 });
  };
  await miss(async () => void server.setState(ADAM, 'morse', { ...seed, runs: 9 }));
  await expect.poll(() => server.applied.length).toBe(1);
  expect(server.state(ADAM, 'morse')).toMatchObject({ runs: 9 });

  // “Next:” may only now have pushed “Try again” along: a press at once is held back (#1412).
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await openedAfresh(page);
  await miss();
  await keptWhole(server, 'morse', 2);
});

/** What a player can press, and where on the screen it is. */
const pressable = async (page: Page) => {
  await fadesDone(page);
  return page.locator(':is(button, a[href], input, summary):visible').evaluateAll((all) =>
    all.map((e) => {
      const { x, y } = e.getBoundingClientRect();
      return `${e.textContent.trim()} at ${Math.round(x)},${Math.round(y)}`;
    }),
  );
};

test.describe('a result whose save is answered late, on a small phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  // “Practice again” stepped down for “Next:” to take its place; in the tower “Daily contract
  // done” pushed the red letters of the review down.
  test('“Next:” and “Daily contract done” move nothing under the finger (#1412)', async ({
    page,
  }) => {
    const paid = page.getByText('Daily contract done: +10 gold.');

    await test.step('a script lesson: the road’s button and the contract', async () => {
      // Lesson 1 with every card met, so the table opens on “Practice”.
      const met = ['alef', 'beh', 'teh', 'noon', 'yeh'].map((l) => `letter:${l}`);
      met.push('mark:fatha', 'mark:kasra', 'mark:damma');
      await signedIn(page, [], [], { lesson: 1, streak: 0, met, done: false, sessions: 1 }, WORDS);
      let answer = () => {};
      await payContract(page, new Promise<void>((done) => (answer = done)));
      await playLesson(page, () => page.goto('/caravanserai?open=lesson'));
      await expect(page.getByText('Session done')).toBeVisible();
      const before = await pressable(page);
      // Late: more than a second after the result came up.
      await page.waitForTimeout(1200);
      answer();
      await expect(page.locator('.road-next__go')).toBeVisible();
      await expect(paid).toBeVisible();
      await expect(page.getByRole('button', { name: 'Practice again' })).toBeVisible();
      expect(await pressable(page)).toEqual(expect.arrayContaining(before));
    });

    await test.step('a Koch run: the contract, over the letters of the review', async () => {
      // Every letter played is then K, and every one copied M: all missed, so all can be pressed.
      await page.addInitScript(() => (Math.random = () => 0));
      await signedIn(page, [], [], MORSE);
      let answer = () => {};
      await payContract(page, new Promise<void>((done) => (answer = done)));
      await openTower(page);
      await page.getByRole('button', { name: 'Begin' }).click();
      await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(2);
      await page.keyboard.type('mmmmmmmmmmmmmmmm', { delay: 60 });
      await expect(page.locator('.lesson__cell.is-miss').first()).toBeVisible(SLOW);
      const before = await pressable(page);
      // Late: more than a second after the result came up.
      await page.waitForTimeout(1200);
      answer();
      await expect(paid).toBeVisible();
      expect(await pressable(page)).toEqual(expect.arrayContaining(before));
    });
  });

  // With every letter right the review has nothing to press, and the score card is the last that
  // has: its contract line keeps its place, and “Next:” goes under the review.
  for (const late of [false, true])
    test(`a clean Koch run, ${late ? '“Next:” and then the contract' : 'the contract'} late: nothing moves (#1412)`, async ({
      page,
    }) => {
      // The road’s next step is the brass key, so the result offers it; else it is this screen.
      const warm = morseSeed(MORSE_ROAD.findIndex((s) => s.id === 'warm-key')) as object;
      await page.addInitScript(() => (Math.random = () => 0));
      await signedIn(page, [], [], late ? { ...warm, met: ['K', 'M', 'U', 'R'] } : MORSE);
      let answer = () => {};
      await payContract(page, new Promise<void>((done) => (answer = done)));
      await openTower(page);
      await page.getByRole('button', { name: 'Begin' }).click();
      await expect(page.locator('.lesson__pad .lesson__key').first()).toBeVisible();
      await page.keyboard.type(late ? 'kmurr' : 'mkkkk', { delay: 60 });
      await expect(page.locator('.lesson__pct')).toHaveText('100%', SLOW);
      await fadesDone(page);
      const review = page.locator('.lesson__review');
      const at = await review.boundingBox();
      // Past the second a result stands; or past what a read waits for the save.
      if (late) await expect(page.locator('.road-next__go')).toBeVisible(SLOW);
      else await page.waitForTimeout(1200);
      expect(await review.boundingBox()).toEqual(at);
      const before = await pressable(page);
      answer();
      await expect(page.getByText('Daily contract done: +10 gold.')).toBeVisible();
      expect(await review.boundingBox()).toEqual(at);
      expect(await pressable(page)).toEqual(expect.arrayContaining(before));
    });

  // The save is out for longer than a read waits for it, so “Next:” comes first and the contract’s
  // line after: in a row of buttons it stood above “Next:” and pushed it down.
  test('“Next:” late, then “Daily contract done”: “Next:” stays put (#1412)', async ({ page }) => {
    await page.clock.install();
    await listenForMorse(page);
    await lineEndsSoon(page, 1);
    const seed = morseSeed(MORSE_ROAD.findIndex((s) => s.id === 'trial:1')) as object;
    await signedIn(page, [], [], seed);
    let answer = () => {};
    await payContract(page, new Promise<void>((done) => (answer = done)));
    await page.goto('/signal-tower?open=trial');
    await page.getByRole('button', { name: 'Face the trial' }).click();
    await expect(page.getByLabel('Run')).toBeVisible();
    // Nothing typed: the gate holds, and its buttons stand in a row.
    await expect(async () => {
      await page.clock.runFor(10_000);
      await expect(page.getByRole('heading', { name: 'The gate holds' })).toBeVisible({
        timeout: 100,
      });
    }).toPass({ intervals: [100], timeout: 30_000 });
    await shows(page, page.locator('.road-late .road-next__go'));
    const before = await pressable(page);
    answer();
    const paid = page.getByText('Daily contract done: +10 gold.');
    await shows(page, paid);
    expect(await pressable(page)).toEqual(expect.arrayContaining(before));
    await movesNoButton(paid);
  });
});

// Chromium keeps a page that got shorter under a scrolled screen at its new end, so a late “Next:”
// brought the page down by its own height, and itself under the finger (#1412).
const coffee = {
  name: 'the coffee corner',
  again: 'Another round',
  there: 'Meet the phrases',
  async play(page: Page) {
    await signedIn(page, [], [], null, GREETINGS);
  },
  async round(page: Page) {
    await page.goto('/caravanserai?open=phrases');
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    for (let i = 1; i < 15; i++) await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Start practice' }).click();
    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`Understand · ${i + 1} of 15`)).toBeVisible();
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`Say it · ${i + 1} of 15`)).toBeVisible();
      await page.getByRole('button', { name: 'Close enough' }).click();
    }
    await expect(page.getByText('Coffee corner · done')).toBeVisible();
  },
};
const hear = {
  name: 'Hear it',
  again: 'Back to the well',
  there: 'Hear sentences',
  async play(page: Page) {
    await signedIn(page, [], [], { words: { chapter: 3 } }, HEAR_ROWS);
  },
  round: playHear,
};
for (const { result, width, height, text } of [
  { result: coffee, width: 844, height: 390, text: 100 },
  { result: hear, width: 844, height: 390, text: 100 },
  { result: hear, width: 375, height: 667, text: 200 },
])
  test.describe(`${result.name} at ${width}×${height}, text at ${text}%`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('a late “Next:” scrolls nothing: a tap does what it was meant for (#1412)', async ({
      page,
    }) => {
      await page.addInitScript((size) => {
        addEventListener('DOMContentLoaded', () => {
          if (size !== 100) document.documentElement.style.fontSize = `${size}%`;
        });
      }, text);
      await result.play(page);
      await page.route('**/rest/v1/rpc/save_session_on', async (route) => {
        // Longer than a result stands, shorter than a read waits for the save.
        await new Promise((done) => setTimeout(done, 2000));
        await route.fallback();
      });
      await result.round(page);
      await fadesDone(page);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const again = page.getByRole('button', { name: result.again });
      const at = await again.boundingBox();
      if (!at) throw new Error(`no ${result.again}`);
      const before = await pressable(page);
      await expect(page.locator('.road-next__go')).toBeVisible();
      expect(await pressable(page)).toEqual(expect.arrayContaining(before));
      await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
      await expect(page.getByRole('button', { name: result.there, exact: true })).toBeVisible();
    });
  });
