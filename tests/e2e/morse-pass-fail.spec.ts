import type { Page } from '@playwright/test';
import { expect, lineEndsSoon, test } from './fixtures.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { listenForMorse, morseRuns, signedIn, type SubjectCall } from './fake-supabase.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';

// Review item 7, Morse half: copy each run right on purpose, reading what played from
// the tones the page schedules, and check the gate (two runs in a row at 90%) end to end.

const DIT = 1.2 / 20; // seconds, at the lessons' 20 wpm character speed
const BY_CODE = new Map(characters.items.map((i) => [i.data.code, i.data.char]));
/** Lesson 1 with K and M met, so Begin goes straight to a run (never a warm-up at lesson 1). */
const LESSON_1 = { unlocked: 2, met: ['K', 'M'] };

/** Starts a short run with the named button and copies every character right. */
async function run(page: Page, start: 'Begin' | 'Next run') {
  const before = (await morseRuns(page, DIT)).length;
  // Held from here: the pause after the line, when the last keys still count, ends when this says.
  await page.clock.pauseAt(Date.now() + 60_000 * (before + 1));
  await page.getByRole('button', { name: start }).click();
  await expect(page.getByLabel('Run', { exact: true })).toBeVisible();
  await expect.poll(async () => (await morseRuns(page, DIT)).length).toBeGreaterThan(before);
  const codes = (await morseRuns(page, DIT)).at(-1) ?? [];
  const played = codes.map((c) => BY_CODE.get(c) ?? `?${c}`);
  expect(
    played.every((c) => LESSON_1.met.includes(c)),
    played.join(' '),
  ).toBe(true);
  for (const c of played)
    await page
      .locator('.lesson__key', { hasText: new RegExp(`^${c.replace(/[.?/]/, '\\$&')}$`) })
      .click();
  // The line’s end is real; the 1.2 s after it is played on the page’s clock, once it has begun.
  await expect(async () => {
    await page.clock.runFor(1200);
    await expect(page.locator('.lesson__pct')).toHaveText('100%', { timeout: 100 });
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

test.describe('the Koch gate (review item 7)', () => {
  test.setTimeout(90_000);

  test('two runs in a row at 90% light the next lamp', async ({ page }) => {
    const calls: SubjectCall[] = [];
    await readyToRun(page);
    await signedIn(page, [], calls, LESSON_1);
    await page.goto('/signal-tower?open=koch&run=short');

    await run(page, 'Begin');
    await expect(page.getByLabel('1 of 2 runs at 90%')).toBeVisible();
    await expect(page.getByText('One more run at 90% lights the next lamp.')).toBeVisible();
    await expect.poll(() => lastState(calls)?.recent).toEqual([1]);
    // The road’s late words hold taps for a moment (#1412): they come before the clock is held
    // again, or the moment never passes and “Next run” is swallowed (#1394).
    await expect(page.getByText('The First Two Sounds')).toBeVisible();

    await run(page, 'Next run');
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
});

test('a trial passed is saved, and tells its story once (#1413)', async ({ page }) => {
  test.setTimeout(90_000);
  await readyToRun(page);
  const calls: SubjectCall[] = [];
  await signedIn(
    page,
    [],
    calls,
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
  await expect
    .poll(
      () =>
        (
          calls.filter((c) => c.rpc === 'save_subject_state').at(-1)?.args as
            { p_state: { trials: number[] } } | undefined
        )?.p_state.trials,
    )
    .toEqual([1]);
});
