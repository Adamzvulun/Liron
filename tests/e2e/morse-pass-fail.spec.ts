import type { Page } from '@playwright/test';
import { expect, lineEndsSoon, test } from './fixtures.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { listenForMorse, morseRuns, signedIn, type SubjectCall } from './fake-supabase.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';

// Review item 7, Morse half: copy each run right or wrong on purpose, reading what played from
// the tones the page schedules, and check the gate (two runs in a row at 90%) end to end.

const DIT = 1.2 / 20; // seconds, at the lessons' 20 wpm character speed
const BY_CODE = new Map(characters.items.map((i) => [i.data.code, i.data.char]));
/** Lesson 1 with K and M met, so Begin goes straight to a run (never a warm-up at lesson 1). */
const LESSON_1 = { unlocked: 2, met: ['K', 'M'] };

/**
 * Starts a short run with the named button and copies every character right, or copies nothing.
 * (Swapping K and M isn't a clean fail: the scorer aligns copies, so some swaps still line up.)
 */
async function run(
  page: Page,
  start: 'Begin' | 'Next run',
  right: boolean,
  letters: readonly string[] = LESSON_1.met,
) {
  const before = (await morseRuns(page, DIT)).length;
  // Held from here: the pause after the line, when the last keys still count, ends when this says.
  await page.clock.pauseAt(Date.now() + 60_000 * (before + 1));
  await page.getByRole('button', { name: start }).click();
  await expect(page.getByLabel('Run')).toBeVisible();
  await expect.poll(async () => (await morseRuns(page, DIT)).length).toBeGreaterThan(before);
  const codes = (await morseRuns(page, DIT)).at(-1) ?? [];
  const played = codes.map((c) => BY_CODE.get(c) ?? `?${c}`);
  expect(
    played.every((c) => letters.includes(c)),
    played.join(' '),
  ).toBe(true);
  if (right)
    for (const c of played)
      await page
        .locator('.lesson__key', { hasText: new RegExp(`^${c.replace(/[.?/]/, '\\$&')}$`) })
        .click();
  // The line’s end is real; the 1.2 s after it is played on the page’s clock, once it has begun.
  await expect(async () => {
    await page.clock.runFor(1200);
    await expect(page.locator('.lesson__pct')).toHaveText(right ? '100%' : '0%', { timeout: 100 });
  }).toPass({ intervals: [100], timeout: 20_000 });
  await page.clock.resume();
}

/** Listens for what a run schedules, and lets its line end soon. Before the page is opened. */
async function readyToRun(page: Page) {
  await page.clock.install();
  await listenForMorse(page);
  await lineEndsSoon(page, 1);
}

/** The last saved state, or undefined until the first save arrives (polls wait for it). */
function lastState(calls: SubjectCall[]) {
  const saves = calls.filter((c) => c.rpc === 'save_subject_state');
  const last = saves.at(-1)?.args as
    { p_state: { unlocked: number; recent: number[] } } | undefined;
  return last?.p_state;
}

test.describe('the Koch gate: passing and failing (review item 7)', () => {
  test.setTimeout(90_000);

  test('two runs in a row at 90% light the next lamp', async ({ page }) => {
    const calls: SubjectCall[] = [];
    await readyToRun(page);
    await signedIn(page, [], calls, LESSON_1);
    await page.goto('/signal-tower?open=koch&run=short');

    await run(page, 'Begin', true);
    await expect(page.getByLabel('1 of 2 runs at 90%')).toBeVisible();
    await expect(page.getByText('One more run at 90% lights the next lamp.')).toBeVisible();
    await expect.poll(() => lastState(calls)?.recent).toEqual([1]);

    await run(page, 'Next run', true);
    await expect(page.getByText('Two in a row! U is next.')).toBeVisible();
    await expect.poll(() => lastState(calls)?.unlocked).toBe(3);
    expect(lastState(calls)?.recent).toEqual([]);

    // Now the letter is really open, and its button leads to it.
    await page.getByRole('button', { name: 'Meet U' }).click();
    await expect(page.getByRole('heading', { name: 'Add U' })).toBeVisible();

    // Reloaded, the lesson opens on the new letter.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Add U' })).toBeVisible();
  });

  test('a bad run in between restarts the count', async ({ page }) => {
    const calls: SubjectCall[] = [];
    await readyToRun(page);
    await signedIn(page, [], calls, LESSON_1);
    await page.goto('/signal-tower?open=koch&run=short');

    await run(page, 'Begin', true);
    await run(page, 'Next run', false);
    await expect(page.getByLabel('0 of 2 runs at 90%')).toBeVisible();
    await expect(page.getByText('Keep going: two runs in a row at 90% light')).toBeVisible();

    // A good run now is only one in a row: no lamp yet.
    await run(page, 'Next run', true);
    await expect(page.getByLabel('1 of 2 runs at 90%')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Meet / })).toHaveCount(0);
    await expect.poll(() => lastState(calls)?.recent).toEqual([1, 0, 1]);
    expect(lastState(calls)?.unlocked).toBe(2);
  });
});

test('a second day at 90% opens the 22 wpm rung, which the next lessons play at (#508)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const calls: SubjectCall[] = [];
  await readyToRun(page);
  // Forty Winters comes after the top rank, so whoever passed it has every letter open.
  const all = characters.items.map((i) => i.data.char);
  await signedIn(page, [], calls, {
    unlocked: all.length,
    met: all,
    trials: [1, 2, 3, 4, 5],
    rankTrials: ['forty-winters'],
    effWpm: 20,
    ladderDays: ['2020-01-01'],
  });
  await page.goto('/signal-tower?open=koch&run=short');
  await run(page, 'Begin', true, all);
  await expect(page.getByText(/A new rung opens: 22 wpm!/)).toBeVisible();
  await expect
    .poll(
      () =>
        (
          calls.filter((c) => c.rpc === 'save_subject_state').at(-1)?.args as {
            p_state: { rungs: number[]; charWpm: number };
          }
        )?.p_state,
    )
    .toMatchObject({ rungs: [22], charWpm: 22 });
  // The dial now offers 22, and the next run plays at it (a dah at 22 wpm is shorter than at 20).
  await page.getByRole('button', { name: 'Next run' }).click();
  await expect(page.getByText('22 wpm letters', { exact: false })).toBeVisible();
});

// #1404: while the next lamp is shut the road’s step is this very run, so a second button for it
// (“Next: Light the next lamp: learn U”) promised a letter it didn’t teach.
for (const right of [false, true])
  test(`a first run ${right ? 'passed' : 'failed'}: one gold button, “Next run”, and it starts one`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await readyToRun(page);
    await signedIn(page, [], [], LESSON_1);
    await page.goto('/signal-tower?open=koch&run=short');
    await run(page, 'Begin', right);
    // The first run finishes a step: its announcement says the road has been read.
    await expect(page.getByText('A step of your road').first()).toBeVisible();
    const gold = page.locator('.lesson__score .btn--main');
    await expect(gold).toHaveText(['Next run']);
    await expect(page.getByRole('button', { name: /learn U/ })).toHaveCount(0);
    await gold.click();
    await expect(page.getByLabel('Run')).toBeVisible();
    // The new card’s heading, not a ring round the whole lesson (#1413).
    await expect(page.getByRole('heading', { name: /^Listening/ })).toBeFocused();
  });

test('the road’s step behind another door: “Next:” in gold first, “Next run” under it', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const trial = MORSE_ROAD.findIndex((s) => s.id === 'trial:1');
  const met = characters.items.map((i) => i.data.char);
  await signedIn(page, [], [], { ...(morseSeed(trial) as object), met });
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  const buttons = page.locator('.lesson__score .btn--main');
  await expect(buttons).toHaveText([/^Next: Face /, 'Next run'], { timeout: 30_000 });
});

test('a passed trial tells its story once (#1413)', async ({ page }) => {
  test.setTimeout(90_000);
  await readyToRun(page);
  await signedIn(
    page,
    [],
    [],
    morseSeed(MORSE_ROAD.findIndex((s) => s.id === 'trial:1')) as object,
  );
  await page.goto('/signal-tower?open=trial');
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.getByRole('button', { name: 'Face the trial' }).click();
  await expect(page.getByLabel('Run')).toBeVisible();
  await expect.poll(async () => (await morseRuns(page, DIT)).length).toBeGreaterThan(0);
  const codes = (await morseRuns(page, DIT)).at(-1) ?? [];
  for (const code of codes) await page.keyboard.press(BY_CODE.get(code) ?? '?');
  await expect(async () => {
    await page.clock.runFor(1200);
    await expect(page.getByRole('heading', { name: 'The gate opens' })).toBeVisible({
      timeout: 100,
    });
  }).toPass({ intervals: [100], timeout: 20_000 });
  await page.clock.resume();
  await expect(page.getByText('A step of your road').first()).toBeVisible();
  await expect(page.getByText(/The gate swings open onto the upper stair/)).toHaveCount(1);
});
