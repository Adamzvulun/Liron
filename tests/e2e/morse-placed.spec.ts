import type { Locator, Page } from '@playwright/test';
import { expect, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import {
  award,
  listenForMorse,
  morseRuns,
  signedIn,
  type SaveSessionArgs,
  type SubjectCall,
} from './fake-supabase.ts';
import { onlyStrip } from './strip.ts';
import { lateServer } from './late-server.ts';
import { ADAM } from './two-accounts.ts';

// A player placed further on in the Signal Tower (#1548): the letters they knew count as known,
// the trials they skipped wait in Your journey, and there is a way back to lesson 1. Each test
// starts from a saved state. Both halls’ files ask Your journey and the way back’s question; the
// way through by keyboard alone and the 320 px scan are asked only in arabic-placed.spec.ts.

/** Knew chapters 1 and 2 (16 letters): starts in chapter 3, its first sign (=) open. */
const PLACED = { unlocked: 17, placed: 16, recent: [0.95] };

const DIT = 1.2 / 20; // seconds, at the lessons' 20 wpm character speed
const BY_CODE = new Map(characters.items.map((i) => [i.data.code, i.data.char]));

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' });
const journey = (page: Page) => page.getByRole('region', { name: 'Your journey' });
const trialHeading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const barChapter = (page: Page) => button(page, /^Chapter \d+: /);
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const rankButton = (page: Page) => button(page, /^Your rank:/);
const dial = (page: Page) => page.getByRole('group', { name: 'Letter speed in words per minute' });

const CH1 = 'Chapter 1: Embers';
const CH2 = 'Chapter 2: The Upper Stair';
const CH3 = 'Chapter 3: The Lantern Room';
const FACE = /^Face the trial: /;
const FACE_1 = /^Face the trial: .*The Gatekeeper$/;
const FACE_2 = /^Face the trial: .*The Warden of the Stair$/;
const BEGINNING = 'Start from the beginning';
const AGAIN = 'Start again from lesson 1';
const KEEP = 'Keep my place';

/** Every save the page sends, as the database receives it. */
function sessions(page: Page) {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
}
const kinds = (save: SaveSessionArgs | undefined) => (save?.p_events ?? []).map((e) => e.kind);
/** The saved states, oldest first. */
const states = (calls: SubjectCall[]) =>
  calls
    .filter((c) => c.rpc === 'save_subject_state')
    .map((c) => (c.args as { p_state: Record<string, unknown> }).p_state);

async function press(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  await to.click();
  await pastDoubleTap(page);
}

/** From the hall: the chapter's name, then the road line in its panel. */
async function toJourney(page: Page) {
  await press(page, barChapter(page));
  await button(page, /·\s*your journey$/).click();
  await expect(journey(page).getByText(/The Silent\s+Beacon/)).toBeVisible();
  await pastDoubleTap(page);
}

async function openChapter(page: Page, name: string) {
  const row = journey(page).getByRole('button', { name, exact: true });
  await expect(row).toBeVisible();
  if ((await row.getAttribute('aria-expanded')) !== 'true') await press(page, row);
}

/** The rank's panel, read: the speed dial is in it. */
async function openRank(page: Page) {
  await press(page, rankButton(page));
  await expect(dial(page)).toBeVisible();
}

/** Listens for what a run plays, and lets its line end soon. Before the page is opened. */
async function readyToRun(page: Page) {
  await page.clock.install();
  await listenForMorse(page);
  await lineEndsSoon(page, 1);
}

let held = 0;
/** Starts a run with the named button, copies all of it or none, and waits for its score. */
async function copy(
  page: Page,
  start: string,
  right: boolean,
  { byEnter = false, during = async () => {} } = {},
) {
  const before = (await morseRuns(page, DIT)).length;
  // Held from here: the pause after the line, when the last keys still count, ends when this says.
  await page.clock.pauseAt(Date.now() + 60_000 * ++held);
  await (byEnter ? button(page, start).press('Enter') : button(page, start).click());
  await expect(page.getByLabel('Run')).toBeVisible();
  await expect.poll(async () => (await morseRuns(page, DIT)).length).toBeGreaterThan(before);
  const codes = (await morseRuns(page, DIT)).at(-1) ?? [];
  await during();
  if (right) for (const code of codes) await page.keyboard.press(BY_CODE.get(code) ?? '?');
  await expect(async () => {
    await page.clock.runFor(1200);
    await expect(page.locator('.lesson__pct')).toHaveText(right ? '100%' : '0%', { timeout: 100 });
  }).toPass({ intervals: [100], timeout: 20_000 });
  await page.clock.resume();
  return codes.length;
}

test('the skipped trials, passed from the journey in order: each pays, the lessons stay put', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await readyToRun(page);
  // Every letter met: the practice lesson starts at “Begin”.
  await signedIn(page, [], calls, { ...PLACED, met: [...'KMURESNAPTLWI.JZ='] });
  await page.goto('/signal-tower');
  await toJourney(page);
  await openChapter(page, CH1);

  // A skipped step is practice, not a replay.
  await press(page, button(page, 'Play: Lamp U'));
  await expect(page.getByText('Practice: your road stays where it is.')).toBeVisible();
  // Played to its end, it was never done before (#1548): “once more”, not “again”.
  await press(page, button(page, 'Begin'));
  await expect(async () => {
    await page.clock.runFor(1200);
    await expect(page.getByText('Session done', { exact: true })).toBeVisible({ timeout: 100 });
  }).toPass({ intervals: [100], timeout: 20_000 });
  await expect(button(page, 'Play once more')).toBeVisible();
  await press(page, button(page, '← Your journey'));

  // A hurried double tap opens the trial and starts nothing.
  await expect(button(page, FACE_1)).toBeVisible();
  await button(page, FACE_1).dblclick();
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();
  await pastDoubleTap(page);
  await expect(button(page, 'Face the trial')).toBeVisible();
  await expect(page.getByLabel('Run')).toHaveCount(0);

  await page.reload();
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();
  await expect(journey(page)).toHaveCount(0);

  await copy(page, 'Face the trial', true);
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0])).toContain('trial-1');
  expect(kinds(sent[0])).not.toContain('trial-2');
  expect(sent[0]?.p_xp, 'the trial’s 50 and the run’s own 10').toBe(60);
  expect(states(calls).at(-1)).toMatchObject({ ...PLACED, trials: [1] });
  // Its chapter was behind them already: nothing new begins.
  await expect(page.locator('main')).not.toContainText(/new chapter begins/i);

  await pastDoubleTap(page);
  await press(page, button(page, '← Your journey'));
  await openChapter(page, CH1);
  await openChapter(page, CH2);
  await expect(button(page, FACE)).toHaveCount(1);
  await press(page, button(page, FACE_2));
  await expect(trialHeading(page, 'The Warden of the Stair')).toBeVisible();

  await copy(page, 'Face the trial', true);
  await expect.poll(() => sent.length).toBe(2);
  expect(kinds(sent[1])).toContain('trial-2');
  expect(sent[1]?.p_xp, 'the Warden’s 75 and the run’s own 10').toBe(85);
  expect(states(calls).at(-1)).toMatchObject({ ...PLACED, trials: [1, 2] });

  // Finished: no skipped trial is left, and one Back from the journey is the hall.
  await pastDoubleTap(page);
  await press(page, button(page, '← Your journey'));
  await openChapter(page, CH1);
  await openChapter(page, CH2);
  await expect(button(page, FACE)).toHaveCount(0);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  await expect(journey(page)).toHaveCount(0);
});

test('a passed skipped trial whose save gets no answer says so under its button, once (#1887)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const server = lateServer();
  server.setState(ADAM, 'morse', PLACED);
  await readyToRun(page);
  await signedIn(page, [], [], PLACED);
  await server.use(page);
  await page.goto('/signal-tower?open=skipped');
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();
  server.hangSaves = true;
  await copy(page, 'Face the trial', true);

  const back = button(page, 'Back to your journey');
  const before = await back.boundingBox();
  await page.clock.runFor(17_000);
  const alarm = page.getByRole('alert').filter({ hasText: /Not saved yet/ });
  await expect(alarm).toHaveText(/It’s kept on this device/);
  await expect(page.getByText(/Not saved yet/)).toHaveCount(1);
  expect(await back.boundingBox(), 'the button stayed put').toEqual(before);
  expect((await alarm.boundingBox())?.y, 'under the button').toBeGreaterThan(before?.y ?? 0);

  server.answer();
  await expect(page.getByRole('status').filter({ hasText: 'It’s saved now.' })).toBeVisible();
});

/** A round the keyboard player started: the focus is on its heading, and Space skips one. */
const listening = (page: Page) => async () => {
  await expect(trialHeading(page, 'Listening… copy what you hear')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('copied')).toHaveText('–');
  await page.keyboard.press('Backspace');
};

test('a failed skipped trial changes nothing; tried again with Enter, the focus is kept and the paid contract said (#1621, #1414)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await readyToRun(page);
  await signedIn(page, [], calls, PLACED);
  await page.goto('/signal-tower?open=skipped');
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();

  const round = { byEnter: true, during: listening(page) };
  await copy(page, 'Face the trial', false, round);
  await expect(trialHeading(page, 'Not this time')).toBeFocused();
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0]).filter((k) => k.startsWith('trial-'))).toEqual([]);
  expect(sent[0]?.p_xp).toBe(0);
  expect(states(calls).at(-1)).toMatchObject(PLACED);
  expect(states(calls).at(-1)?.['trials']).toEqual([]);
  const result = page.getByRole('region', { name: /^Trial: / });
  await expect(button(page, 'Try again')).toBeVisible();
  await expect(result).not.toContainText(/\bgate\b|new chapter/i);

  await page.route('**/rest/v1/rpc/save_session_on', (route) =>
    route.fulfill({
      json: {
        duplicate: false,
        award: award(0, 1),
        contracts_paid: ['habit-sessions'],
        state_kept: true,
        save_id: route.request().postDataJSON().p_session,
      },
    }),
  );
  await pastDoubleTap(page);
  // A 100% score: every letter typed counted, from the first.
  await copy(page, 'Try again', true, round);
  await expect(trialHeading(page, 'Trial passed')).toBeFocused();
  await expect(page.getByText('Daily contract done: +10 gold.')).toBeVisible();
});

test('a gate waits while two trials are skipped: each has its own door, and the chest is later', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await readyToRun(page);
  // Placed at chapter 3, and every lamp of it lit since: the Lens’s keeper holds the gate.
  await signedIn(page, [], calls, { unlocked: 24, placed: 16 });
  await page.goto('/signal-tower?open=skipped');
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();

  await page.goto('/signal-tower');
  await press(page, button(page, /Face the Keeper of the Lens/));
  await expect(trialHeading(page, 'The Keeper of the Lens')).toBeVisible();
  await copy(page, 'Face the trial', true);
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0])).toContain('trial-3');
  expect(sent[0]?.p_xp, 'the keeper’s 100 and the run’s own 10').toBe(110);
  expect(states(calls).at(-1)).toMatchObject({ unlocked: 25, placed: 16, trials: [3] });
  const result = page.getByRole('region', { name: /^Trial: / });
  await expect(result).toContainText(
    'This trial’s chest comes once you pass the earlier trials too. They’re in Your journey.',
  );
});

test('the first run after being placed earns its own and no trial or step', async ({ page }) => {
  test.setTimeout(90_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await readyToRun(page);
  await signedIn(page, [], calls, { ...PLACED, recent: [], met: ['='] });
  await page.goto('/signal-tower?open=koch&run=short');

  const played = await copy(page, 'Begin', true);
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0])).toEqual(['run', 'run-90']);
  expect(sent[0]?.p_xp).toBe(Math.round(played / 5));
  expect(states(calls).at(-1)).toMatchObject({ unlocked: 17, placed: 16 });
  // The road is read once the save is in; a step it then claimed would be on the screen by now.
  await page.waitForTimeout(1000);
  await expect(page.getByText('A step of your road')).toHaveCount(0);
  await expect(page.locator('.lesson__score .btn--main')).toHaveText(['Next run']);
});

/** A placed player with something of everything behind them. */
const PLAYED = {
  ...PLACED,
  trials: [1],
  effWpm: 9,
  override: 18,
  runs: 12,
  met: [...'KMURESNAPTLWI.JZ='],
  lastRunAt: '2026-12-20T10:00:00.000Z',
  recognition: { best: 14, rounds: 3, avgMs: { K: 500 } },
  sending: { drills: 5, ditMs: 100, fastest: 90 },
  words: { rounds: 2, best: 7 },
  rush: { runs: 1, best: 6, topWpm: 20 },
};

test('back to the beginning: asked once more; refused it moves nothing, then lesson 1 with everything earned kept', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await signedIn(page, [], calls, PLAYED);
  await page.goto('/signal-tower');
  await openRank(page);

  // A double tap asks the question and answers nothing.
  await expect(button(page, BEGINNING)).toBeVisible();
  await button(page, BEGINNING).dblclick();
  await pastDoubleTap(page);
  await expect(button(page, AGAIN)).toBeVisible();
  const asking = page.getByRole('dialog');
  await expect(asking).toContainText(/K\s+and\s+M/);
  await expect(asking).toContainText(/trials|ranks|records|earned/i);
  expect(states(calls)).toEqual([]);

  await press(page, button(page, KEEP));
  await expect(button(page, AGAIN)).toHaveCount(0);
  await expect(button(page, BEGINNING)).toBeVisible();
  expect(states(calls)).toEqual([]);

  const saves = /\/rpc\/(save_session_on|save_state_on)$/;
  let refused = 0;
  let release = () => {};
  const slow = new Promise<void>((done) => (release = done));
  await page.route(saves, async (route) => {
    // The second is the old place being written back: held, so nothing is offered before it ends.
    if (++refused === 2) await slow;
    return route.fulfill({ status: 500, json: { message: 'offline' } });
  });
  await press(page, button(page, BEGINNING));
  await press(page, button(page, AGAIN));
  await expect.poll(() => refused).toBe(2);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(button(page, BEGINNING)).toHaveCount(0);
  release();
  await expect(page.getByRole('alert')).toContainText(/couldn’t|not saved|try again|connection/i);
  await page.keyboard.press('Escape');
  await expect(barChapter(page)).toHaveText(CH3);
  // The next door reads the old place too.
  await pastDoubleTap(page);
  await press(page, button(page, /Lessons.*Add the equals sign/));
  await expect(page.locator('.lesson__badge')).toHaveText('Lesson 16');
  await press(page, button(page, '← Tower hall'));
  await expect(barChapter(page)).toHaveText(CH3);
  await page.unroute(saves);
  // And so does the next save.
  await openRank(page);
  await press(page, button(page, 'Auto'));
  await expect
    .poll(() => states(calls).at(-1))
    .toMatchObject({ unlocked: 17, placed: 16, recent: [0.95] });
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);

  await openRank(page);
  await press(page, button(page, BEGINNING));
  await press(page, button(page, AGAIN));
  await expect
    .poll(() => states(calls).at(-1))
    .toMatchObject({ ...PLAYED, override: null, unlocked: 2, placed: 0, recent: [] });
  // Going back pays and costs nothing.
  for (const save of sent) expect([save.p_xp, kinds(save)]).toEqual([0, []]);
  await expect(button(page, BEGINNING)).toHaveCount(0);

  await page.reload();
  await expect(barChapter(page)).toHaveText(CH1);
  await expect(button(page, /Lessons.*Hear K and M/)).toBeVisible();
  await openRank(page);
  await expect(button(page, BEGINNING)).toHaveCount(0);
});

test('sideways, a skipped trial’s failed save hides no button (#1887)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 844, height: 390 });
  const server = lateServer();
  server.setState(ADAM, 'morse', PLACED);
  await readyToRun(page);
  await signedIn(page, [], [], PLACED);
  await server.use(page);
  await page.goto('/signal-tower?open=skipped');
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();
  server.refuseSaves = true;
  await copy(page, 'Face the trial', true);
  await expect(page.getByRole('alert')).toContainText('Not saved yet');
  await onlyStrip(page);
  // The keyboard brings all of it into view (WCAG 2.4.11).
  await button(page, 'Back to your journey').focus();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Save now')).toBeFocused();
  await expect(page.locator('.not-saved--late:not(p)')).toBeInViewport({ ratio: 1 });
});
