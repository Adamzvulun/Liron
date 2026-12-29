import type { Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { lessonWord, signedIn } from './fake-supabase.ts';

/*
 * A station with a round under way asks before the round is dropped (#1416, 59 and 98), in the
 * words Your House and the wardrobe use: go back again to leave. Both ways back ask: the one on
 * the screen and the phone’s own. Answering by playing on keeps what was answered.
 */

const ASKS = /go back again to leave/i;

const wayBack = (page: Page, hall: string) => page.getByRole('button', { name: `← ${hall}` });
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });

test('a Morse copy run under way: Back asks first, the run goes on, Back again leaves', async ({
  page,
}) => {
  await signedIn(page, [], [], { unlocked: 3, met: ['K', 'M', 'U'] });
  await page.goto('/signal-tower');
  await page.getByRole('button', { name: /^Lessons\b/ }).click();
  await page.getByRole('button', { name: 'Begin' }).click();
  const listening = page.getByRole('heading', { name: 'Listening… copy what you hear' });
  await expect(listening).toBeVisible();
  const key = (letter: string) => page.getByRole('button', { name: letter, exact: true });
  const copied = page.getByTestId('copied');
  await key('K').click();
  await expect(copied).toHaveText('K');

  // The way back on the screen: a word about it, and the run is still there to play.
  await wayBack(page, 'Tower hall').click();
  await expect(page.getByText(ASKS)).toBeVisible();
  await expect(listening).toBeVisible();
  await key('M').click();
  await expect(copied).toHaveText('KM');

  // Meant this time: once to be asked, again to leave.
  await pastDoubleTap(page);
  await page.goBack();
  await expect(page.getByText(ASKS)).toBeVisible();
  await expect(copied).toHaveText('KM');
  await pastDoubleTap(page);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  await expect(listening).toHaveCount(0);
  await expect(page).toHaveURL(/\/signal-tower$/);
});

test('a round at the scribe’s table: the way back asks first, and a second press leaves', async ({
  page,
}) => {
  const rows = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map(
    (arabic, i) => lessonWord(i + 1, arabic, `word ${i + 1}`),
  );
  const met = ['alef', 'beh', 'teh', 'noon', 'yeh']
    .map((l) => `letter:${l}`)
    .concat('mark:fatha', 'mark:kasra', 'mark:damma');
  await signedIn(page, [], [], { lesson: 1, streak: 0, done: false, sessions: 1, met }, rows);
  await page.goto('/caravanserai');
  await page.getByRole('tab', { name: /^Courtyard/ }).click();
  await page.getByRole('button', { name: /^The scribe’s table\b/ }).click();
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeVisible();

  await wayBack(page, 'Caravanserai').click();
  await expect(page.getByText(ASKS)).toBeVisible();
  // The answered question is still there, and the round goes on from it.
  await next.click();
  await expect(page.getByText(/^Listen · 2 of \d+$/i)).toBeVisible();

  await pastDoubleTap(page);
  await wayBack(page, 'Caravanserai').click();
  await expect(page.getByText(ASKS)).toBeVisible();
  await pastDoubleTap(page);
  await wayBack(page, 'Caravanserai').click();
  await expect(rooms(page)).toBeVisible();
  await expect(wayBack(page, 'Caravanserai')).toHaveCount(0);
});
