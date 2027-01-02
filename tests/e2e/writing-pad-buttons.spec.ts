import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { doublePress, heldEnter, lastTwoTaps, watchTaps } from './second-tap.ts';
import { drawWord, inkOn, readBook, speck, storyteller } from './writing-pad.ts';

// The writing pad's buttons (#1916), on the slate and for the stranger's name in the finale.

/** Two letters met: each is traced, then written from memory. */
const twoLetters = {
  lesson: 1,
  streak: 0,
  met: ['letter:alef', 'letter:beh'],
  done: false,
  sessions: 1,
};

// When “Check” goes, “Clear” slides over its left part, a little higher or not at all, so this is
// where on “Check” a second press finds it.
const SPOT = { across: 0.2, down: 0.3 };

const buttons = (page: Page) => ({
  check: page.getByRole('button', { name: 'Check' }),
  clear: page.getByRole('button', { name: 'Clear' }),
  next: page.getByRole('button', { name: 'Next' }),
  tryAgain: page.getByRole('button', { name: 'Try again' }),
});

/**
 * Draws, then double presses “Check”: the verdict and every bit of ink are still there. Where they
 * aren't, the check is made once more, so the journey's later rounds are still played and told.
 */
async function doubleCheck(
  page: Page,
  what: string,
  draw: () => Promise<void>,
  right: boolean,
  touch: boolean,
) {
  const pad = page.locator('.arabic__pad');
  const { check } = buttons(page);
  const verdict = page.locator(right ? '.arabic__good' : '.arabic__bad');
  await draw();
  const ink = await inkOn(pad);
  expect(ink, `${what}: something is drawn`).toBeGreaterThan(0);
  await doublePress(page, check, touch, SPOT);
  const on = `${what}: the presses landed on ${(await lastTwoTaps(page)).join(', then ')}`;
  await expect.soft(verdict, `${on}; the verdict stays`).toBeVisible();
  expect.soft(await inkOn(pad), `${on}; the ink stays`).toBe(ink);
  return async () => {
    if (await verdict.isVisible()) return;
    await draw();
    await check.click();
  };
}

async function toName(page: Page) {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await signedIn(page, [], [], storyteller);
  await page.goto('/caravanserai?open=gate');
  await page.getByRole('button', { name: 'Go to the gate' }).click();
  await readBook(page);
}

test(
  'the slate: a double press on “Check” keeps the ink and the verdict',
  { tag: '@phone' },
  async ({ page, hasTouch }) => {
    test.setTimeout(60_000);
    await watchTaps(page);
    await signedIn(page, [], [], twoLetters);
    await page.goto('/caravanserai?open=write');
    const { next } = buttons(page);
    const trace = page.getByLabel('Trace the letter here');
    const memory = page.getByLabel('Write the letter here');

    // Each letter is traced and written from memory, one of the two right and one wrong.
    for (const [i, rightTraced] of [true, false].entries()) {
      await expect(page.getByText(`letter ${i + 1} of 2 · trace it`)).toBeVisible();
      const letter = (await page.locator('.arabic__slate-model').innerText()).trim();
      for (const [pad, right, step] of [
        [trace, rightTraced, 'traced'],
        [memory, !rightTraced, 'from memory'],
      ] as const) {
        await expect(pad).toBeVisible();
        const goOn = await doubleCheck(
          page,
          `${letter} ${step}, ${right ? 'right' : 'a miss'}`,
          () => (right ? drawWord(page, pad, letter) : speck(pad)),
          right,
          !!hasTouch,
        );
        await goOn();
        await next.click();
      }
    }
    await expect(page.getByText('The slate · done')).toBeVisible();
  },
);

test(
  'the finale: a double press on “Check” keeps the ink, the verdict and the try',
  { tag: '@phone' },
  async ({ page, hasTouch, isMobile }) => {
    test.setTimeout(60_000);
    // A small phone: there “Try again” is what comes under the finger after a miss.
    if (isMobile) await page.setViewportSize({ width: 360, height: 640 });
    await watchTaps(page);
    await toName(page);
    const { clear, tryAgain } = buttons(page);
    const pad = page.getByLabel('Write the letter here');
    const tries = (n: number) => page.getByText(`Try ${n} of 3.`, { exact: false });
    await expect(tries(1)).toBeVisible();

    const afterMiss = await doubleCheck(page, 'a miss', () => speck(pad), false, !!hasTouch);
    await expect.soft(tries(1), 'the double press used no try').toBeVisible();
    await afterMiss();
    await tryAgain.click();

    await expect(pad).toBeVisible();
    await expect.poll(() => inkOn(pad), 'a clean pad for the next try').toBe(0);
    const afterRight = await doubleCheck(
      page,
      'the right name',
      () => drawWord(page, pad, 'نور'),
      true,
      !!hasTouch,
    );
    await afterRight();
    await expect(page.getByRole('button', { name: 'Write it in the book' })).toBeVisible();
    await expect.soft(clear, 'once a try is judged, “Clear” is gone').toHaveCount(0);
  },
);

test('the finale: every checked miss uses one of the 3 tries, and the third ends it', async ({
  page,
}) => {
  await toName(page);
  const { check, clear, tryAgain } = buttons(page);
  const pad = page.getByLabel('Write the letter here');
  const miss = page.locator('.arabic__bad');

  for (const n of [1, 2, 3]) {
    await expect(
      page.getByText(`Try ${n} of 3.`, { exact: false }),
      `${n - 1} checked misses have used ${n - 1} tries`,
    ).toBeVisible();
    if (n > 1)
      await expect
        .soft(page.getByText(`Try ${n} of 3.`, { exact: false }), 'the focus says which try')
        .toBeFocused();
    await expect.poll(() => inkOn(pad), 'each try starts on a clean pad').toBe(0);
    await speck(pad);
    if (n === 1) {
      // Before “Check”, “Clear” wipes the pad and costs nothing.
      await clear.click();
      await expect.poll(() => inkOn(pad)).toBe(0);
      await expect(check).toBeDisabled();
      await expect(page.getByText('Try 1 of 3.', { exact: false })).toBeVisible();
      await speck(pad);
    }
    await check.click();
    await expect(miss).toBeVisible();
    await expect.soft(clear, 'once a try is judged, “Clear” is gone').toHaveCount(0);
    // The player wipes the pad with whatever the screen offers: “Clear”, where it still stands.
    await ((await clear.isVisible()) ? clear : tryAgain).click();
  }

  await expect(page.getByRole('heading', { name: 'Not tonight' })).toBeVisible();
  await expect(page.getByText('The name didn’t come out right in 3 tries.')).toBeVisible();
});

test('the slate: “Clear” pressed on its own still wipes the pad and the verdict, by mouse and by keyboard', async ({
  page,
}) => {
  await signedIn(page, [], [], twoLetters);
  await page.goto('/caravanserai?open=write');
  const { check, clear, next } = buttons(page);
  const pad = page.getByLabel('Trace the letter here');
  const verdict = page.locator('.arabic__feedback');
  const wiped = async () => {
    await expect(verdict).toHaveCount(0);
    await expect.poll(() => inkOn(pad)).toBe(0);
    await expect(check).toBeDisabled();
  };

  await speck(pad);
  await check.click();
  await expect(verdict).toBeVisible();
  // A press of its own, not the second half of a double press.
  await page.waitForTimeout(600);
  await clear.click();
  await wiped();

  await speck(pad);
  await check.press('Enter');
  await expect(next).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(clear).toBeFocused();
  await page.keyboard.press('Enter');
  await wiped();
});

/** One key pressed twice on `on`, as a hurried hand does. */
async function twice(page: Page, on: Locator, key: 'Enter' | 'Space') {
  await on.focus();
  await page.keyboard.press(key);
  await page.waitForTimeout(120);
  await page.keyboard.press(key);
}

// What a keyboard player does on “Check” that must stop at the verdict (#1945).
const hurried = [
  { how: 'Enter held', press: (page: Page, on: Locator) => heldEnter(page, on) },
  { how: 'Enter twice', press: (page: Page, on: Locator) => twice(page, on, 'Enter') },
  { how: 'Space twice', press: (page: Page, on: Locator) => twice(page, on, 'Space') },
];

/**
 * Draws a miss, makes the hurried press on “Check” and expects to still be `here`, then goes on
 * with an Enter of its own. Where the press went past, the later rounds are still played and told.
 */
async function hurriedMiss(page: Page, { how, press }: (typeof hurried)[number], here: Locator) {
  await expect(here).toBeVisible();
  const pad = page.locator('.arabic__pad');
  await expect.poll(() => inkOn(pad), 'a clean pad').toBe(0);
  await speck(pad);
  await press(page, buttons(page).check);
  const miss = page.locator('.arabic__bad');
  await expect.soft(miss, `${how}: the verdict stays`).toBeInViewport({ ratio: 1 });
  await expect.soft(here, `${how}: nothing has moved on`).toBeVisible();
  if (!(await miss.isVisible())) return;
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
}

test('the slate: a held or doubled key on “Check” stops at the verdict, and a fresh Enter goes on', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signedIn(page, [], [], twoLetters);
  await page.goto('/caravanserai?open=write');
  const steps = ['1 of 2 · trace it', '1 of 2 · from memory', '2 of 2 · trace it'];
  for (const [i, keys] of hurried.entries())
    await hurriedMiss(page, keys, page.getByText(`letter ${steps[i]}`));
  await expect(page.getByText('letter 2 of 2 · from memory')).toBeVisible();
});

test('the finale: a held or doubled key on “Check” stops at the verdict, and a fresh Enter opens the next try', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await toName(page);
  for (const [i, keys] of hurried.entries())
    await hurriedMiss(page, keys, page.getByText(`Try ${i + 1} of 3.`, { exact: false }));
  await expect(page.getByRole('heading', { name: 'Not tonight' })).toBeVisible();
});
