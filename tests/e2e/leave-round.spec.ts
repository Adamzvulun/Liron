import type { Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { lessonWord, signedIn } from './fake-supabase.ts';
import { morseSeed } from '../../src/subjects/morse/road.ts';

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
  // Typed with the focus still on the way back, where a click leaves it: that is playing on too.
  await page.keyboard.press('m');
  await expect(copied).toHaveText('KM');
  await expect(page.getByText(ASKS)).toHaveCount(0);

  // Space, with the focus left on the way back, is a skip, and playing on as well.
  await pastDoubleTap(page);
  await wayBack(page, 'Tower hall').click();
  await expect(page.getByText(ASKS)).toBeVisible();
  await page.keyboard.press(' ');
  await expect(copied).toContainText('–');
  await expect(page.getByText(ASKS)).toHaveCount(0);

  // Meant this time: once to be asked, again to leave.
  await pastDoubleTap(page);
  await page.goBack();
  await expect(page.getByText(ASKS)).toBeVisible();
  await expect(copied).toContainText('KM');
  await pastDoubleTap(page);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  await expect(listening).toHaveCount(0);
  await expect(page).toHaveURL(/\/signal-tower$/);

  // A reload in mid-round shows the hall, as in a station with nothing under way.
  await page.getByRole('button', { name: /^Lessons\b/ }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Begin' }).click();
  await key('K').click();
  await expect(copied).toHaveText('K');
  await page.reload();
  await expect(rooms(page)).toBeVisible();
  await expect(wayBack(page, 'Tower hall')).toHaveCount(0);
});

test('Sending, with the key and with the lamp: Back asks once you have keyed, and leaves at once before that and on the result', async ({
  page,
}) => {
  // Every letter met and every tower trial passed, so that the lamp is there to work.
  const all = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
  const listener = { unlocked: 41, met: all, trials: [1, 2, 3, 4, 5], ranks: ['listener'] };
  await signedIn(page, [], [], listener);
  await page.goto('/signal-tower');
  await page.getByRole('tab', { name: /^Lamp room/ }).click();
  const back = wayBack(page, 'Tower hall');
  const pad = page.getByRole('button', { name: /Morse key/ });
  const read = page.locator('.send__desk .send__read-text');
  const asks = page.getByText(ASKS);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const tap = async (name: string) => {
    await pastDoubleTap(page);
    await button(name).click();
  };
  /** From the hall to a desk with nothing keyed. */
  const sit = async (...way: string[]) => {
    await pastDoubleTap(page);
    await page.getByRole('button', { name: /^Sending\b/ }).click();
    for (const name of way) await tap(name);
    await expect(pad).toBeVisible();
    await pastDoubleTap(page);
  };
  const desk = () => sit('Sit at the key');
  const lamp = () => sit('Trial · The Lamp Signal', 'Work the lamp');
  const press = async () => {
    await page.keyboard.press('Space', { delay: 80 });
    await expect(read).toHaveText(/[A-Z0-9]/);
  };
  /** One press back, and the hall is there: no question on the way. */
  const leftAtOnce = async () => {
    await expect(rooms(page)).toBeVisible();
    await expect(asks).toHaveCount(0);
  };

  // Nothing keyed yet: both ways back leave at once.
  await desk();
  await back.click();
  await leftAtOnce();
  await lamp();
  await page.goBack();
  await leftAtOnce();

  // Keyed: the way back asks, and the line is still there.
  await desk();
  await press();
  await back.click();
  await expect(asks).toBeVisible();
  await expect(pad).toBeVisible();
  // Space with the focus left on the way back keys on, and takes the question back.
  await pastDoubleTap(page);
  await page.keyboard.press('Space', { delay: 80 });
  await expect(asks).toHaveCount(0);
  await expect(pad).toBeVisible();
  // Meant this time, with the browser’s Back: once to be asked, again to leave.
  await pastDoubleTap(page);
  await page.goBack();
  await expect(asks).toBeVisible();
  await expect(read).toHaveText(/[A-Z0-9]/);
  await pastDoubleTap(page);
  await page.goBack();
  await expect(rooms(page)).toBeVisible();
  await expect(pad).toHaveCount(0);

  // With the lamp, and the way back on the screen.
  await lamp();
  await press();
  await back.click();
  await expect(asks).toBeVisible();
  await expect(pad).toBeVisible();
  await pastDoubleTap(page);
  await back.click();
  await expect(rooms(page)).toBeVisible();
  await expect(pad).toHaveCount(0);

  // The result is saved: nothing to lose.
  await desk();
  await press();
  await button('Done').click();
  await expect(page.getByRole('heading', { name: 'Your fist' })).toBeVisible();
  await pastDoubleTap(page);
  await back.click();
  await leftAtOnce();
  await lamp();
  await press();
  await button('Done').click();
  await expect(page.getByRole('heading', { name: /^The tower needs/ })).toBeVisible();
  await pastDoubleTap(page);
  await page.goBack();
  await leftAtOnce();
});

test('200% text on a small phone: the question stays in sight, and no key moves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 500 });
  await signedIn(page, [], [], { unlocked: 3, met: ['K', 'M', 'U'] });
  await page.goto('/signal-tower?open=koch');
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await page.getByRole('button', { name: 'Begin' }).click();
  const k = page.getByRole('button', { name: 'K', exact: true });
  await k.click();
  await page.evaluate(() => window.scrollTo(0, 178));
  const top = async () => (await k.boundingBox())?.y;
  const before = await top();
  const asks = page.getByText(ASKS);
  await pastDoubleTap(page);
  await page.goBack();
  await page.waitForTimeout(600);
  await expect(asks).toBeInViewport({ ratio: 1 });
  expect(await top()).toBe(before);

  // Tab onto a key under the box, already on screen so nothing scrolls: the box leaves it.
  const m = page.getByRole('button', { name: 'M', exact: true });
  const mAt = (y: number) =>
    m.evaluate((el, to) => window.scrollBy(0, el.getBoundingClientRect().top - to), y);
  const apart = async () => {
    const [a, b] = [await asks.boundingBox(), await m.boundingBox()];
    return a && b ? Math.max(a.y - (b.y + b.height), b.y - (a.y + a.height)) : -1;
  };
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  // Room to scroll the key up to where the box is.
  await page.addStyleTag({ content: 'body { padding-bottom: 400px }' });
  await mAt(130);
  await expect.poll(apart).toBeLessThan(0);
  await page.keyboard.press('Tab');
  await expect(m).toBeFocused();
  await expect(m).toBeInViewport({ ratio: 1 });
  await expect.poll(apart).toBeGreaterThanOrEqual(0);
  // Only clipped by the box at the top, and wholly under it at the bottom: it stays at the top.
  await mAt(240);
  await expect.poll(async () => (await asks.boundingBox())?.y).toBeLessThan(100);

  // Played on, then asked by the way back on the screen: it stays clear of that button.
  await page.keyboard.press('m');
  await expect(asks).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  const back = wayBack(page, 'Tower hall');
  await pastDoubleTap(page);
  await back.click();
  await expect(asks).toBeVisible();
  const under = await back.evaluate((b) => b.getBoundingClientRect().bottom);
  expect((await asks.boundingBox())?.y).toBeGreaterThanOrEqual(under);
  expect((await asks.boundingBox())?.y).toBeLessThan(under + 20);
});

test('a room visited from the journey: left or reloaded mid-round, the journey shows', async ({
  page,
}) => {
  await signedIn(page, [], [], morseSeed(7) as object);
  await page.goto('/signal-tower');
  await page.locator('.hall-next__chapter').click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: /your journey/ }).click();
  const journey = page.getByRole('heading', { level: 2, name: 'Your journey' });
  const visit = page.locator('[data-step="lamp-fades"] button');
  const play = async () => {
    await pastDoubleTap(page);
    await visit.click();
    await page.getByRole('button', { name: 'Start round' }).click();
    await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
    const k = page.getByRole('button', { name: 'K', exact: true });
    await k.click();
    await pastDoubleTap(page);
    await k.click();
  };

  await play();
  await wayBack(page, 'Your journey').click();
  await expect(page.getByText(ASKS)).toBeVisible();
  await pastDoubleTap(page);
  await wayBack(page, 'Your journey').click();
  await expect(journey).toBeVisible();
  // It stays there: one press, one step.
  await page.waitForTimeout(500);
  await expect(journey).toBeVisible();

  await play();
  await page.reload();
  await expect(journey).toBeVisible();
  await expect(page.getByText('Which letter?')).toHaveCount(0);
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

  // By keyboard, with nothing played in between: Enter asks, Enter again leaves.
  await pastDoubleTap(page);
  await wayBack(page, 'Caravanserai').press('Enter');
  await expect(page.getByText(ASKS)).toBeVisible();
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  await expect(rooms(page)).toBeVisible();
  await expect(wayBack(page, 'Caravanserai')).toHaveCount(0);
});

// An Android on-screen keyboard names its keys `Unidentified`: only the text says you played on.
test('text that comes in with no usable key plays on, and the next Back asks again', async ({
  page,
}) => {
  const far = { unlocked: 41, trials: [1, 2, 3, 4, 5], ranks: ['listener'] };
  const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
  await signedIn(page, [], [], { ...far, met, rankTrials: ['lamp-signal'] });
  await page.goto('/signal-tower?open=far');
  await page.getByRole('button', { name: 'Tune in' }).click();
  const call = page.getByLabel('Their call');
  await call.fill('Q');
  const asks = page.getByText(ASKS);
  await pastDoubleTap(page);
  await page.goBack();
  await expect(asks).toBeVisible();

  await page.keyboard.insertText('M');
  await expect(call).toHaveValue('QM');
  await expect(asks).toHaveCount(0);

  await pastDoubleTap(page);
  await page.goBack();
  await expect(asks).toBeVisible();
  await expect(call).toHaveValue('QM');
});
