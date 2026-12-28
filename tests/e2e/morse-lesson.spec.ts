import type { Page } from '@playwright/test';
import { expect, lineEndsSoon, test } from './fixtures.ts';
import { listenForMorse, signedIn, type SubjectCall } from './fake-supabase.ts';
import { hiddenKeys } from './phone-keys.ts';

test.describe('the Koch lesson in the Signal Tower (#31 concept)', () => {
  test('meet K and M, copy a short run, and see the result', async ({ page }) => {
    test.setTimeout(60_000);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls);
    // The pause after each answer is skipped on the page’s clock. The run’s sound is real.
    await page.clock.install();
    // run=short: a 4-second run instead of one minute, for tests.
    await page.goto('/signal-tower?open=koch&run=short');
    await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
    await page.getByRole('button', { name: 'Begin' }).click();

    // Meet each new letter: hear it, then ten "which was it?" choices.
    for (const letter of ['K', 'M']) {
      await expect(page.getByText(`This is ${letter}.`)).toBeVisible();
      await page.getByRole('button', { name: 'I’ve got it' }).click();
      for (let i = 1; i <= 10; i++) {
        await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
        await page.getByRole('button', { name: 'K', exact: true }).click();
        // Every answer is told in words, not only by colour (UX review H4).
        if (i === 1)
          await expect(page.getByText(/^(Right!|Not quite: it was [KM]\.)$/)).toBeVisible();
        // Past the longer pause, the one after a wrong answer.
        await page.clock.runFor(1200);
      }
    }

    // The run: tap letters on the pad; they appear in groups.
    const copied = page.getByTestId('copied');
    for (const c of 'KMKMKK')
      await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
    await expect(copied).toHaveText(/KMKMK\s*K/);

    // The result: a score, the gate lamps and each letter's accuracy.
    await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('img', { name: /of 2 runs at 90%/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Next run|Meet U/ })).toBeVisible();

    // Progress is saved: the letters met, then the run (state, then each letter's review and
    // rating). XP and minutes are only sent when there are any, so they may not appear here.
    await expect.poll(() => calls.filter((c) => c.rpc === 'record_result').length).toBe(2);
    const states = calls.filter((c) => c.rpc === 'save_subject_state');
    expect(states.at(-1)?.args).toMatchObject({
      p_subject: 'morse',
      p_state: { unlocked: 2, met: ['K', 'M'], runs: 1 },
    });
    expect(calls.filter((c) => c.rpc === 'record_review').map((c) => c.args)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ p_subject: 'morse', p_item: 'char:K' }),
        expect.objectContaining({ p_subject: 'morse', p_item: 'char:M' }),
      ]),
    );
  });
});

test('by keyboard, each new card of a Koch lesson takes the focus on its heading (#1413)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signedIn(page, []);
  // The pauses are skipped on the page’s clock, and each line of Morse ends soon.
  await page.clock.install();
  await lineEndsSoon(page, 0.5);
  await page.goto('/signal-tower?open=koch&run=short');
  const press = async (name: string | RegExp) => {
    await page.getByRole('button', { name }).first().focus();
    await page.keyboard.press('Enter');
  };
  const title = (name: RegExp) => expect(page.getByRole('heading', { name })).toBeFocused();
  await press('Begin');
  await title(/^New sound$/);
  for (const next of [/^New sound$/, /^Listening/]) {
    await press('I’ve got it');
    await title(/^Which one was it\? 1 /);
    for (let i = 1; i <= 10; i++) {
      await expect(
        page.getByRole('heading', { name: `Which one was it? ${i} / 10` }),
      ).toBeVisible();
      await expect(page.locator('.lesson__feedback')).toHaveText('');
      await page.locator('.lesson__choice').first().focus();
      await page.keyboard.press('Enter');
      // Past the longer pause, the one after a wrong answer.
      await page.clock.runFor(1200);
    }
    await title(next);
  }
  // The run is real time.
  await expect(page.getByRole('heading', { name: /of \d+ right/ })).toBeFocused({
    timeout: 30_000,
  });
});

// #1547: slower starting speed, a ceiling on it by letters unlocked, one-minute runs.
const DIT = 1.2 / 20; // seconds: letters stay at 20 wpm

// Silence between two letters at 6 wpm overall, letters at 20 wpm (timing.ts).
const LETTER_GAP_6 = 1.29;
// Between the three of “K K K”, which the introduction plays as words.
const WORD_GAP_6 = 3.0;

/** For each thing played so far: when it starts and ends, and its silences between letters. */
async function sounds(page: Page) {
  const keys = await page.evaluate(
    () => (window as unknown as { __keys: { ups: number[]; downs: number[] }[] }).__keys,
  );
  return keys.map(({ ups, downs }) => ({
    seconds: (downs[ups.length - 1] ?? 0) - (ups[0] ?? 0),
    // Longer than the silence inside a letter (one dit).
    silences: ups
      .slice(1)
      .map((up, i) => up - (downs[i] ?? up))
      .filter((gap) => gap > 2 * DIT),
  }));
}

const lastSound = async (page: Page) => (await sounds(page)).at(-1) ?? { seconds: 0, silences: [] };

const savedState = (calls: SubjectCall[]) =>
  (
    calls.filter((c) => c.rpc === 'save_subject_state').at(-1)?.args as
      { p_state: { unlocked: number; effWpm: number } } | undefined
  )?.p_state;

/** All of it on the screen, and nothing to scroll sideways: the phone run is the one that counts. */
async function fits(page: Page, words: import('@playwright/test').Locator) {
  await expect(words).toBeInViewport({ ratio: 1 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
}

test('a new player hears the new letters and the first run at 6 wpm, and a poor run goes down to 5', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // The smallest phone: the speeds have to fit there.
  await page.setViewportSize({ width: 320, height: 568 });
  const calls: SubjectCall[] = [];
  await page.clock.install();
  await listenForMorse(page);
  await lineEndsSoon(page, 1);
  await signedIn(page, [], calls);
  await page.goto('/signal-tower?open=koch&run=short');
  const speed = page.getByText('20 wpm letters · 6 wpm overall');
  await expect(speed).toBeVisible();
  await fits(page, speed);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Begin' }).click();

  for (const [n, letter] of ['K', 'M'].entries()) {
    await expect(page.getByText(`This is ${letter}.`)).toBeVisible();
    // “K K K”, then “M M M”: the only things with two silences.
    const repeats = async () => (await sounds(page)).filter((s) => s.silences.length === 2);
    await expect.poll(async () => (await repeats()).length).toBe(n + 1);
    for (const gap of (await repeats()).at(-1)?.silences ?? [])
      expect(gap).toBeCloseTo(WORD_GAP_6, 1);
    await page.getByRole('button', { name: 'I’ve got it' }).click();
    for (let i = 1; i <= 10; i++) {
      await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
      await page.getByRole('button', { name: 'K', exact: true }).click();
      await page.clock.runFor(1200);
    }
  }

  // The second letter’s last answer has started the run.
  await expect(page.getByLabel('Run')).toBeVisible();
  await expect.poll(async () => (await lastSound(page)).silences.length).toBeGreaterThan(2);
  expect(Math.min(...(await lastSound(page)).silences)).toBeCloseTo(LETTER_GAP_6, 1);

  // Nothing copied: 5 is saved, and still there when they come back.
  await expect(page.locator('.lesson__pct')).toHaveText('0%', { timeout: 20_000 });
  await expect.poll(() => savedState(calls)?.effWpm).toBe(5);
  await page.reload();
  await expect(page.getByText('20 wpm letters · 5 wpm overall')).toBeVisible();

  await test.step('a full run is about one minute of sound', async () => {
    await page.clock.resume();
    await page.goto('/signal-tower?open=koch');
    await page
      .getByRole('button', { name: /^(Begin|Start)/ })
      .first()
      .click();
    // The whole run is scheduled at once: nobody has to sit through it.
    await expect.poll(async () => (await sounds(page)).length).toBe(1);
    const { seconds } = await lastSound(page);
    expect(seconds).toBeGreaterThan(55);
    // One minute, and no more than the group of five that crosses it.
    expect(seconds).toBeLessThan(75);
  });
});

test.describe('a Koch run with every letter, on the smallest phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test('the keys, a long copy, Skip and Delete are in view (#1374)', async ({ page }) => {
    const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
    await signedIn(page, [], [], { unlocked: met.length, met, runs: 9 });
    await page.goto('/signal-tower?open=koch');
    await page
      .getByRole('button', { name: /^(Begin|Start)/ })
      .first()
      .click();
    await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(met.length);
    // Out of sight at most: a screen reader still gets the speeds.
    await expect(page.locator('.lesson__speed')).toBeVisible();
    for (let i = 0; i < 50; i++) await page.keyboard.press('k');
    await expect(page.getByTestId('copied')).toHaveText(/^K{50}$/);
    expect(await hiddenKeys(page, ['.lesson__copied', '.lesson__aux'])).toEqual([]);
    // The newest letters show, and no row is cut in half.
    const cut = await page.getByTestId('copied').evaluate((box) => {
      const at = box.getBoundingClientRect();
      const rows = [...box.children].map((row) => row.getBoundingClientRect());
      const last = rows.at(-1);
      return {
        newest: !last || last.bottom > at.bottom + 1 || last.top < at.top - 1,
        half: rows.some((row) => row.top < at.top && row.bottom > at.top + 4),
      };
    });
    expect(cut).toEqual({ newest: false, half: false });
  });
});
