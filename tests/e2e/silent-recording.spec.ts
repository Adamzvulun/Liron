import type { Page, Route } from '@playwright/test';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import { expect, test } from './fixtures.ts';
import { deckWord, lessonWord, signedIn, type SubjectCall } from './fake-supabase.ts';

// A recording that couldn't play (#1373): said, never graded, and it plays after "Try again".
const ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map((a, i) =>
  lessonWord(i + 1, a, `word ${i + 1}`),
);
const ROWS_AR = ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'];
const LINE = 'This recording couldn’t play. Check your connection.';

/** Recordings fail this way until `mend` is called. */
async function breakRecordings(page: Page, how: (route: Route) => Promise<void>) {
  let broken = true;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? how(route) : route.fallback(),
  );
  return () => void (broken = false);
}

for (const [name, how] of [
  ['a dropped connection', (r: Route) => r.abort('internetdisconnected')],
  ['an error from storage', (r: Route) => r.fulfill({ status: 500, body: 'no' })],
] as const) {
  test(`a round by ear after ${name}: skip one, hear the next after Try again`, async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
    const mend = await breakRecordings(page, how);
    await page.goto('/caravanserai?open=listen');
    await page.getByRole('button', { name: 'Begin' }).click();
    const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
    await expect(page.getByRole('alert')).toContainText(LINE);
    await expect(choices.first()).toBeDisabled();
    await page.getByRole('button', { name: 'Skip it' }).click();
    await expect(page.getByText(/^Listen · 2 of \d+$/)).toBeVisible();
    const kicker = await page.getByText(/^Listen · /).textContent();
    const count = Number(/of (\d+)/.exec(kicker ?? '')?.[1]);
    await expect(choices.first()).toBeDisabled();
    await expect(
      page.getByRole('heading', { name: 'Which letter does it start with?' }),
    ).toBeFocused();
    mend();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Play the word again' })).toBeFocused();
    for (let i = 2; i <= count; i++) {
      await expect(page.getByText(`Listen · ${i} of ${count}`)).toBeVisible();
      await choices.first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Session done')).toBeVisible();
    // All but one answered, all but one rated: the skipped one is nowhere.
    await expect.poll(() => calls.filter((c) => c.rpc === 'record_result').length).toBe(count - 1);
  });
}

test('a trial has no skip: nothing is graded until the recording plays', async ({ page }) => {
  const done = { lesson: 8, streak: 0, met: [], done: true, sessions: 20 };
  await signedIn(page, [], [], done, ROWS);
  const mend = await breakRecordings(page, (r) => r.abort('internetdisconnected'));
  await page.goto('/caravanserai?open=trial');
  await page.getByRole('button', { name: 'Read the sign' }).click();
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  await recordings.first().click();
  await expect(page.getByRole('alert')).toContainText(LINE);
  await expect(page.getByRole('button', { name: 'This one: 1' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Skip it' })).toHaveCount(0);
  mend();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'This one: 1' }).click();
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
});

test('a new word says its recording couldn’t play, and plays after Try again', async ({ page }) => {
  const words = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
    ...deckWord(i + 1, ROWS_AR[i] ?? '', w.gloss),
    item_id: w.deck,
  }));
  const state = { lesson: 8, done: true, guest: true, ranks: ['guest'] };
  await signedIn(page, [], [], { ...state, words: { cards: ['grammar:no-is'] } }, words);
  // Nothing from storage at all: not even the link.
  let broken = true;
  await page.route('**/storage/v1/**', (route) => (broken ? route.abort() : route.fallback()));
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await expect(page.getByText(/^New word · 1 of/)).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(LINE);
  await page.getByRole('button', { name: 'Play the word' }).click();
  await expect(page.getByRole('alert')).toBeInViewport();
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('an answer once given stands, when the right recording then can’t play', async ({ page }) => {
  const done = { lesson: 8, streak: 0, met: [], done: true, sessions: 20 };
  await signedIn(page, [], [], done, ROWS);
  let broken = false;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? route.abort() : route.fallback(),
  );
  await page.goto('/caravanserai?open=trial');
  await page.getByRole('button', { name: 'Read the sign' }).click();
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  const next = page.getByRole('button', { name: 'Next' });
  // Which pick is wrong isn't known beforehand: the first wrong one is the case.
  for (let i = 0; i < 8; i++) {
    broken = false;
    await recordings.first().click();
    const pick = page.getByRole('button', { name: 'This one: 1' });
    await expect(pick).toBeEnabled();
    broken = true;
    await pick.click();
    await expect(next).toBeVisible();
    const wrong = await page
      .getByRole('group', { name: 'Recordings' })
      .locator('.is-wrong')
      .count();
    if (wrong) break;
    await next.click();
  }
  await expect(page.getByRole('alert')).toContainText(LINE);
  await expect(next).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Recordings' }).locator('.is-wrong'),
  ).not.toHaveCount(0);
});

test('a recording still loading holds the choices, and is said after ten seconds', async ({
  page,
}) => {
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  let arrive = () => {};
  const arrived = new Promise<void>((done) => (arrive = done));
  await page.route('**/storage/v1/object/sign/private-media/**', async (route) => {
    if (route.request().method() === 'GET') await arrived;
    await route.fallback();
  });
  await page.clock.install();
  await page.goto('/caravanserai?open=listen');
  await page.getByRole('button', { name: 'Begin' }).click();
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  await expect(choices.first()).toBeDisabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.clock.runFor(10_000);
  await expect(page.getByRole('alert')).toContainText(LINE);
  await expect(page.getByRole('button', { name: 'Skip it' })).toBeVisible();
  arrive();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(choices.first()).toBeEnabled();
});
