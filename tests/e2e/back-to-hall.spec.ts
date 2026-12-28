import type { Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { lessonWord } from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';

// The browser's Back and a phone's Back gesture, in and out of a hall's stations (#1385).

const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const OPERATOR = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
};

/** Enough of a deck for the innkeeper’s table to open. */
const WORDS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'تبن', 'باب', 'بابا', 'بنّ'].map(
  (word, i) => lessonWord(i + 1, word, `word ${i + 1}`),
);

const HALLS = [
  {
    name: 'Signal Tower',
    path: '/signal-tower',
    wayBack: '← Tower hall',
    state: OPERATOR as object,
    room: 'Lamp room',
    sign: 'Sending',
    open: 'sending',
    // A station with a door straight to another.
    from: 'Radio Room',
    // With a call sign kept, the Radio Room shows its board and the way to the Far Station.
    nextState: { ...OPERATOR, radio: { call: 'MI2RK', name: 'ADAM', qth: 'HAIFA' } },
    next: 'The Far Station (trial)',
    heading: 'The Far Station',
  },
  {
    name: 'Caravanserai',
    path: '/caravanserai',
    wayBack: '← Caravanserai',
    state: arabicSeed(ARABIC_ROAD.length) as object,
    room: 'Common room',
    sign: 'The storyteller',
    open: 'read',
    from: 'The innkeeper’s table',
    nextState: arabicSeed(ARABIC_ROAD.length) as object,
    next: 'Sit and talk',
    heading: 'Who will you sit with?',
  },
];

for (const hall of HALLS.slice(0, 1))
  test.describe(`Back in the ${hall.name} (#1385)`, () => {
    const at = new RegExp(`${hall.path}$`);
    const wayBack = (page: Page) => page.getByRole('button', { name: hall.wayBack });
    const sign = (page: Page, title: string) =>
      page.getByRole('tabpanel').getByRole('button', { name: new RegExp(`^${title}\\b`) });
    const square = (page: Page) => expect(page).toHaveURL(/\/$/);

    async function inHall(page: Page, title = hall.sign) {
      await expect(page).toHaveURL(at);
      await expect(page.getByRole('tab', { name: new RegExp(`^${hall.room}`) })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(sign(page, title)).toBeFocused();
      await expect(wayBack(page)).toHaveCount(0);
    }

    /** From the square, in by its building, to the room the station is in. */
    async function walkIn(page: Page, state = hall.state) {
      await signedIn(page, [], [], state, WORDS);
      await page.goto('/');
      await page.getByRole('heading', { name: hall.name }).click();
      // The room’s tab may lie where the building was.
      await pastDoubleTap(page);
      await page.getByRole('tab', { name: new RegExp(`^${hall.room}`) }).click();
    }

    test('Back is the hall on the station’s sign, again the square; Forward goes in again', async ({
      page,
    }) => {
      await walkIn(page);
      await sign(page, hall.sign).click();
      await expect(wayBack(page)).toBeVisible();
      await page.goBack();
      await inHall(page);
      await page.goForward();
      await expect(wayBack(page)).toBeVisible();
      await page.goBack();
      await inHall(page);
      await page.goBack();
      await square(page);
      await page.goForward();
      await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
    });

    test(
      'opened by its address from outside, Back is the hall',
      { tag: '@phone' },
      async ({ page }) => {
        await signedIn(page, [], [], hall.state);
        await page.goto(`${hall.path}?open=${hall.open}`);
        await expect(wayBack(page)).toBeVisible();
        await page.goBack();
        await inHall(page);
        await page.goForward();
        await expect(wayBack(page)).toBeVisible();
        await wayBack(page).click();
        await inHall(page);
      },
    );
  });
