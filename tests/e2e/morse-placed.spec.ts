import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import {
  award,
  listenForMorse,
  morseRuns,
  signedIn,
  type SaveSessionArgs,
  type SubjectCall,
} from './fake-supabase.ts';
import { morseSeed } from '../../src/subjects/morse/road.ts';

// A player placed further on in the Signal Tower (#1548): the letters they knew count as known,
// the trials they skipped wait in Your journey, and there is a way back to lesson 1. Nobody can be
// placed through the app yet (#1549), so each test starts from a saved state.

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

test('placed at chapter 3: the hall stands there, the Codebook is open, no gate is shut', async ({
  page,
}) => {
  await signedIn(page, [], [], PLACED);
  await page.goto('/signal-tower');
  await expect(barChapter(page)).toHaveText(CH3);
  // = is open already, as for anyone who has just passed the Warden: the lessons add it, and the
  // next lamp to light is F.
  await expect(button(page, /Lessons.*Add the equals sign/)).toBeVisible();
  await expect(button(page, /^Face /)).toHaveCount(0);
  await press(page, barChapter(page));
  await expect(button(page, /Step 23 of 75\s*·\s*your journey$/)).toBeVisible();
  await expect(button(page, /^Next: Light the next lamp: learn F\b/)).toBeVisible();
  await press(page, button(page, 'Close'));
  await press(page, page.getByRole('tab', { name: /^Lamp room/ }));
  await button(page, /Codebook/).click();
  await expect(page.getByRole('heading', { name: 'The Codebook' })).toBeVisible();
  await expect(page.getByText(/Codebook is locked/)).toHaveCount(0);
});

test('Your journey claims nothing that wasn’t played, and offers one skipped trial', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  await signedIn(page, [], calls, PLACED);
  await page.goto('/signal-tower');
  await toJourney(page);
  await expect(journey(page)).toContainText('chapter 3 of');
  for (const [name, steps] of [
    [CH1, 10],
    [CH2, 11],
  ] as const) {
    const row = journey(page).getByRole('button', { name, exact: true });
    await expect(row).not.toHaveAccessibleDescription(
      new RegExp(`All ${steps} steps done|${steps} of ${steps}|✓`),
    );
    await openChapter(page, name);
  }
  for (const name of [
    'Play: Lamp U',
    'Visit: The Warm Key',
    'Visit: The Logbook’s Words',
    'Play: Lamp P',
  ])
    await expect(button(page, name)).toBeVisible();
  // Chapter 3, where they stand, is open: its first lamp is today’s lesson and was never played.
  await expect(journey(page).getByRole('button', { name: /again/i })).toHaveCount(0);
  await press(page, button(page, /^Play: Lamp for the equals sign/));
  await expect(page.getByText('Practice: your road stays where it is.')).toBeVisible();
  await press(page, button(page, '← Your journey'));
  // Folded away: of the two skipped chapters none says “again” either.
  await press(page, journey(page).getByRole('button', { name: CH3, exact: true }));
  await expect(journey(page).getByRole('button', { name: /again/i })).toHaveCount(0);
  await expect(button(page, FACE)).toHaveCount(1);
  await expect(button(page, FACE_1)).toBeVisible();
  await expect(button(page, /(Play|Visit)( again)?: .*(Gatekeeper|Warden)/)).toHaveCount(0);

  // A skipped step opens to be played, and leaves everything as it was.
  await press(page, button(page, 'Play: Lamp U'));
  await press(page, button(page, '← Your journey'));
  await expect(button(page, 'Play: Lamp U')).toBeFocused();
  expect(calls.filter((c) => c.rpc === 'save_subject_state')).toEqual([]);
});

test('a skipped lesson played to its end offers “Play once more”, never “again”', async ({
  page,
}) => {
  await readyToRun(page);
  await signedIn(page, [], [], { ...PLACED, met: [...'KMURESNAPTLWI.JZ='] });
  await page.goto('/signal-tower');
  await toJourney(page);
  await openChapter(page, CH1);
  await press(page, button(page, 'Play: Lamp U'));
  await press(page, button(page, 'Begin'));
  await expect(async () => {
    await page.clock.runFor(1200);
    await expect(page.getByText('Session done', { exact: true })).toBeVisible({ timeout: 100 });
  }).toPass({ intervals: [100], timeout: 20_000 });
  await expect(button(page, 'Play once more')).toBeVisible();
  await expect(button(page, 'Play again')).toHaveCount(0);
});

test('the skipped trials, passed from the journey in order: each pays, the lessons stay put', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await readyToRun(page);
  await signedIn(page, [], calls, PLACED);
  await page.goto('/signal-tower');
  await toJourney(page);
  await openChapter(page, CH1);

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

test('a failed skipped trial changes nothing, says nothing of a gate, and can be tried again', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const calls: SubjectCall[] = [];
  const sent = sessions(page);
  await readyToRun(page);
  await signedIn(page, [], calls, PLACED);
  await page.goto('/signal-tower?open=skipped');
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();

  await copy(page, 'Face the trial', false);
  await expect.poll(() => sent.length).toBe(1);
  expect(kinds(sent[0]).filter((k) => k.startsWith('trial-'))).toEqual([]);
  expect(sent[0]?.p_xp).toBe(0);
  expect(states(calls).at(-1)).toMatchObject(PLACED);
  expect(states(calls).at(-1)?.['trials']).toEqual([]);
  const result = page.getByRole('region', { name: /^Trial: / });
  await expect(button(page, 'Try again')).toBeVisible();
  await expect(result).not.toContainText(/\bgate\b|new chapter/i);

  await pastDoubleTap(page);
  await button(page, 'Try again').click();
  await expect(page.getByLabel('Run')).toBeVisible();
});

/** A round the keyboard player started: the focus is on its heading, and Space skips one. */
const listening = (page: Page) => async () => {
  await expect(trialHeading(page, 'Listening… copy what you hear')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('copied')).toHaveText('–');
  await page.keyboard.press('Backspace');
};

test('a trial started with Enter keeps the focus on each card’s heading', async ({ page }) => {
  test.setTimeout(90_000);
  await readyToRun(page);
  await signedIn(page, [], [], PLACED);
  await page.goto('/signal-tower?open=skipped');
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();

  const round = { byEnter: true, during: listening(page) };
  await copy(page, 'Face the trial', false, round);
  await expect(trialHeading(page, 'Not this time')).toBeFocused();
  await pastDoubleTap(page);
  // A 100% score: every letter typed counted, from the first.
  await copy(page, 'Try again', true, round);
  await expect(trialHeading(page, 'Trial passed')).toBeFocused();
});

test('the gate’s own trial keeps the focus too', async ({ page }) => {
  test.setTimeout(90_000);
  await readyToRun(page);
  await signedIn(page, [], [], { unlocked: 24, placed: 16 });
  await page.goto('/signal-tower?open=trial');
  await expect(trialHeading(page, 'The Keeper of the Lens')).toBeVisible();

  await copy(page, 'Face the trial', true, { byEnter: true, during: listening(page) });
  await expect(trialHeading(page, 'The gate opens')).toBeFocused();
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
  await press(page, button(page, /Face The Keeper of the Lens/));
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

test('one earlier trial skipped: the chest waits for “it”', async ({ page }) => {
  test.setTimeout(90_000);
  await readyToRun(page);
  // Placed at chapter 2, and every lamp of it lit since: only the first trial was skipped.
  await signedIn(page, [], [], { unlocked: 16, placed: 8 });
  await page.goto('/signal-tower');
  await press(page, button(page, /Face The Warden of the Stair/));
  await copy(page, 'Face the trial', true);
  await expect(page.getByRole('region', { name: /^Trial: / })).toContainText(
    'This trial’s chest comes once you pass the earlier trial too. It’s in Your journey.',
  );
});

test('a message sent from a skipped trial says so', async ({ page }) => {
  await signedIn(page, [], [], PLACED);
  await page.goto('/signal-tower?open=skipped');
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();
  await press(page, button(page, 'Report a problem or send an idea'));
  await expect(page.getByRole('dialog').locator('strong')).toHaveText(
    'Signal Tower, chapter 3, A skipped trial',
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

test('back to the beginning: asked once more, then lesson 1, with everything earned kept', async ({
  page,
}) => {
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

  await press(page, button(page, BEGINNING));
  await press(page, button(page, AGAIN));
  await expect.poll(() => states(calls).length).toBe(1);
  expect(states(calls)[0]).toMatchObject({ ...PLAYED, unlocked: 2, placed: 0, recent: [] });
  // Going back pays and costs nothing.
  for (const save of sent) expect([save.p_xp, kinds(save)]).toEqual([0, []]);
  await expect(button(page, BEGINNING)).toHaveCount(0);

  for (const reload of [false, true]) {
    if (reload) await page.reload();
    else await page.keyboard.press('Escape');
    await expect(barChapter(page)).toHaveText(CH1);
    await expect(button(page, /Lessons.*Hear K and M/)).toBeVisible();
  }
  await openRank(page);
  await expect(button(page, BEGINNING)).toHaveCount(0);
});

test('a way back that can’t be saved says so and moves nothing; then it works', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  // A word round played, no trial passed: the Codebook is theirs by the round alone.
  await signedIn(page, [], calls, { ...PLAYED, trials: [] });
  await page.goto('/signal-tower');
  await openRank(page);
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
  await expect(button(page, /Lessons.*Add the equals sign/)).toBeVisible();

  // The next door reads the old place too, while saves are refused and once they work.
  const throughLessons = async () => {
    await pastDoubleTap(page);
    await press(page, button(page, /Lessons.*Add the equals sign/));
    await expect(page.locator('.lesson__badge')).toHaveText('Lesson 16');
    await press(page, button(page, '← Tower hall'));
    await expect(barChapter(page)).toHaveText(CH3);
  };
  await throughLessons();
  await page.unroute(saves);
  await throughLessons();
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
  await expect.poll(() => states(calls).at(-1)).toMatchObject({ unlocked: 2, placed: 0 });
  await page.keyboard.press('Escape');
  await expect(button(page, /Lessons.*Hear K and M/)).toBeVisible();
  await pastDoubleTap(page);
  await press(page, page.getByRole('tab', { name: /^Lamp room/ }));
  await button(page, /Codebook/).click();
  await expect(page.getByRole('heading', { name: 'The Codebook' })).toBeVisible();
  await expect(page.getByText(/Codebook is locked/)).toHaveCount(0);
  await expect(page.getByText(/words? open/)).toHaveText(/^1 word open · a round is 1 word\b/);
});

test('a player who was never placed sees no way back, and the journey as before', async ({
  page,
}) => {
  // Played to the third chapter: both trials passed.
  await signedIn(page, [], [], morseSeed(21) as object);
  await page.goto('/signal-tower');
  await openRank(page);
  await expect(button(page, BEGINNING)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);
  await toJourney(page);
  for (const [name, steps] of [
    [CH1, 10],
    [CH2, 11],
  ] as const) {
    await expect(
      journey(page).getByRole('button', { name, exact: true }),
    ).toHaveAccessibleDescription(new RegExp(`All ${steps} steps done`));
    await openChapter(page, name);
  }
  for (const name of [
    'Play again: Lamp U',
    'Visit again: The Warm Key',
    'Play again: Trial: The Gatekeeper',
    'Play again: Lamp P',
  ])
    await expect(button(page, name)).toBeVisible();
  await expect(button(page, FACE)).toHaveCount(0);
  await expect(button(page, /^(Play|Visit): /)).toHaveCount(0);
});

/** Tab until the focus is on it. */
async function tabTo(page: Page, to: Locator) {
  await expect(to).toBeVisible();
  for (let i = 0; i < 40; i++) {
    if (await to.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(to).toBeFocused();
}
async function enter(page: Page, to: Locator) {
  await tabTo(page, to);
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
}
/** On something that can be seen, not dropped on the page. */
const focusKept = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const at = document.activeElement;
        return !!at && at !== document.body && at.getBoundingClientRect().width > 1;
      }),
    )
    .toBe(true);

test('by keyboard alone: face a skipped trial and come back, then go to the beginning', async ({
  page,
}) => {
  await signedIn(page, [], [], PLACED);
  await page.goto('/signal-tower');
  await enter(page, barChapter(page));
  await enter(page, button(page, /·\s*your journey$/));
  await expect(journey(page).getByText(/The Silent\s+Beacon/)).toBeVisible();
  await enter(page, journey(page).getByRole('button', { name: CH1, exact: true }));
  await enter(page, button(page, FACE_1));
  await expect(trialHeading(page, 'The Gatekeeper')).toBeVisible();
  await focusKept(page);
  await enter(page, button(page, '← Your journey'));
  await expect(button(page, FACE_1)).toBeFocused();
  await enter(page, button(page, '← Tower hall'));
  await expect(rooms(page)).toBeVisible();

  await enter(page, rankButton(page));
  await enter(page, button(page, BEGINNING));
  await expect(button(page, AGAIN)).toBeVisible();
  await focusKept(page);
  // Not already on the answer that moves them: a second Enter must not be enough.
  await expect(button(page, AGAIN)).not.toBeFocused();
  await enter(page, button(page, KEEP));
  await expect(button(page, BEGINNING)).toBeFocused();
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  await enter(page, button(page, AGAIN));
  await expect(button(page, BEGINNING)).toHaveCount(0);
  await focusKept(page);
});

// As accessibility.spec.ts (ADR 0051): on a release and locally.
test('the question and the skipped chapters pass an accessibility scan and fit 320 px', async ({
  page,
}) => {
  test.skip(!!process.env.CI && process.env.PHONE_ALL !== '1', 'on a release, and locally');
  await page.setViewportSize({ width: 320, height: 640 });
  const problems = async (within?: string) => {
    await fadesDone(page);
    const scan = new AxeBuilder({ page }).withTags([
      'wcag2a',
      'wcag2aa',
      'wcag21a',
      'wcag21aa',
      'wcag22aa',
    ]);
    const { violations } = await (within ? scan.include(within) : scan).analyze();
    return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
  };
  const sideways = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
  await signedIn(page, [], [], PLACED);
  await page.goto('/signal-tower');
  await openRank(page);
  await press(page, button(page, BEGINNING));
  for (const name of [AGAIN, KEEP]) {
    const answer = button(page, name);
    await answer.scrollIntoViewIfNeeded();
    await expect(answer).toBeInViewport({ ratio: 1 });
    expect((await answer.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  // The panel alone: at 320 px axe also reads the hall's Go button, dimmed behind it.
  expect(await problems('[role="dialog"]')).toEqual([]);
  expect(await sideways()).toBeLessThanOrEqual(0);
  await press(page, button(page, KEEP));
  await page.keyboard.press('Escape');
  await pastDoubleTap(page);
  await toJourney(page);
  await openChapter(page, CH1);
  await openChapter(page, CH2);
  await expect(button(page, FACE_1)).toBeVisible();
  expect(await problems()).toEqual([]);
  expect(await sideways()).toBeLessThanOrEqual(0);
});

test('a skipped trial’s result says the contract its save paid (#1414, 99)', async ({ page }) => {
  test.setTimeout(90_000);
  await readyToRun(page);
  await signedIn(page, [], [], PLACED);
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
  await page.goto('/signal-tower?open=skipped');
  await copy(page, 'Face the trial', false);
  await expect(page.getByText('Daily contract done: +10 gold.')).toBeVisible();
});
