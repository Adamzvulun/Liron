import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { deckWord, signedIn, type SubjectCall } from './fake-supabase.ts';
import { secondTap } from './second-tap.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

// Shadowing at the echo well (#194), with Chromium's fake microphone (a beep) allowed without a
// prompt. Made-up deck-like rows under the ids of the first chapter's words and their sentences
// (content/arabic/core-words.json), not the deck's own.
test.use({
  permissions: ['microphone'],
  launchOptions: onChromium({
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--disable-best-effort-tasks', // as in playwright.config.ts, which this replaces
    ],
  }),
});

const FIRST = (pack.items[0]?.data.words ?? []).filter((w) => w.sentence).slice(0, 2);
const SENTENCES = ['أيوه أنا جاهز', 'لا مش هلأ والله'];
const ROWS = FIRST.flatMap((w, i) => [
  { ...deckWord(i + 1, 'كلمة', w.gloss), item_id: w.deck },
  {
    ...deckWord(i + 11, SENTENCES[i] ?? 'جملة قصيرة هون', `sentence ${i + 1}`),
    item_id: w.sentence ?? '',
  },
]);

test('shadow two sentences, listen back, judge them: saved, and a take goes to Groq only on a press', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  // Even after a yes to sending every recording (#1791): the speaker’s voice can get into this take.
  await signedIn(page, [], calls, { lesson: 2 }, ROWS, { recordings: { send_recordings: true } });
  const uploads: string[] = [];
  await page.route('**/api/understood', (route) => {
    uploads.push(route.request().method());
    return route.fulfill({ status: 200, json: { text: SENTENCES[0], left: 99 } });
  });
  await page.goto('/caravanserai?open=echo');
  // The start card says nothing flat that the check below would make untrue.
  await expect(page.getByRole('heading', { name: 'Speak along' })).toBeVisible();
  await expect(page.getByText(/recordings stay on this device\./i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Shadow sentences' }).click();

  for (let i = 0; i < 2; i++) {
    await expect(page.getByText(`Shadowing · ${i + 1} of 2`)).toBeVisible();
    await expect(page.getByText(`sentence ${i + 1}`, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '● Shadow at 75%' }).click();
    const judge = page.getByRole('group', { name: 'How did it go?' });
    await expect(judge).toBeVisible();
    // A double tap's second half judges nothing (#1217).
    await secondTap(page, judge.getByRole('button', { name: 'In step' }));
    await expect(judge).toBeVisible();
    // The take is kept in the tab: hear it, the speaker, and both together.
    const back = page.getByRole('group', { name: 'Listen back' });
    await expect(back.getByRole('button', { name: '▶ Together' })).toBeVisible();
    await back.getByRole('button', { name: '▶ Together' }).click();
    if (i === 0) {
      await pastDoubleTap(page); // long enough for a send by itself to have left
      expect(uploads).toEqual([]);
      await expect(page.getByText('Wear headphones when you shadow')).toBeVisible();
      await page.getByRole('button', { name: 'What would they hear?' }).click();
      // A hint, not a score: a take over the speaker may hold the speaker's voice too.
      await expect(page.getByText('It heard:')).toBeVisible();
      await expect(page.getByText('Understood ✓')).toBeHidden();
    }
    // The next take is at full speed.
    await expect(page.getByRole('button', { name: '● Shadow at full speed' })).toBeVisible();
    await judge.getByRole('button', { name: i === 0 ? 'In step' : 'Lost' }).press('Enter');
    // The keyboard goes on from the next line, or from the end card (#1412).
    if (i === 0) await expect(page.getByRole('button', { name: /^▶ Hear it/ })).toBeFocused();
  }
  await expect(page.getByText('Shadowing · done')).toBeVisible();
  await expect(page.getByRole('region', { name: 'The echo well' })).toBeFocused();
  await expect(page.getByText('+6 XP')).toBeVisible();

  await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
  const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
    p_state: { echo: { shadowed: number } };
  };
  expect(saved.p_state.echo.shadowed).toBe(2);
  const reviews = calls
    .filter((c) => c.rpc === 'record_review')
    .map((c) => (c.args as { p_item: string }).p_item);
  expect(reviews.sort()).toEqual(FIRST.map((w) => `shadow:${w.sentence}`).sort());
  // The one press is the one take that left the tab.
  expect(uploads).toEqual(['POST']);
});

/**
 * A stand-in for the speaker, never for your own take: it notes each play, and on `speaker` either
 * refuses to play or waits for the test to start and end it, as a slow connection would.
 */
function standInSpeaker() {
  const w = window as unknown as Speaker;
  w.played = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    const mine = this.src.startsWith('blob:');
    w.played.push(mine ? 'you' : `speaker at ${this.playbackRate}`);
    if (mine) w.you = this;
    if (!mine && w.speaker === 'broken')
      return Promise.reject(new DOMException('no', 'NotSupportedError'));
    if (!mine && w.speaker === 'slow')
      return new Promise<void>((sounds) => {
        w.sound = () => sounds();
        w.end = () => void this.dispatchEvent(new Event('ended'));
      });
    return play.call(this);
  };
}
interface Speaker {
  played: string[];
  speaker?: 'broken' | 'slow';
  sound?: () => void;
  end: () => void;
  you?: HTMLMediaElement;
}
const played = (page: Page) => page.evaluate(() => (window as unknown as Speaker).played);

test('a recording that can’t play is said, is no take, and Try again keeps the keyboard', async ({
  page,
}) => {
  await page.addInitScript(standInSpeaker);
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  let broken = true;
  await page.route('**/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? route.abort() : route.fallback(),
  );
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Shadow sentences' })
    .click();
  await page.getByRole('button', { name: /^● Shadow at/ }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('This recording couldn’t play.');
  await expect(page.getByRole('button', { name: /^● Shadow at/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'How did it go?' })).toHaveCount(0);
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^▶ Hear it/ })).toBeFocused();

  // On a slow connection nothing says to speak along until the speaker sounds (#1412).
  await page.evaluate(() => {
    const w = window as unknown as Speaker;
    w.speaker = 'slow';
    w.played = [];
  });
  await pastDoubleTap(page);
  await page.getByRole('button', { name: /^● Shadow at/ }).click();
  await expect.poll(() => played(page)).toEqual(['speaker at 0.75']);
  await expect(page.getByText('Recording: waiting for the speaker…')).toBeVisible();
  const speakAlong = page.getByText('Recording: speak along with the speaker.');
  await expect(speakAlong).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Speaker).sound?.());
  await expect(speakAlong).toBeVisible();
  await page.evaluate(() => (window as unknown as Speaker).end());
  const back = page.getByRole('group', { name: 'Listen back' });
  await expect(back).toBeVisible();

  // “Try again” after a failed “Together” plays what failed: both, at the take’s speed (#1412).
  await page.evaluate(() => ((window as unknown as Speaker).speaker = 'broken'));
  await pastDoubleTap(page);
  await back.getByRole('button', { name: '▶ Together' }).click();
  await expect(alert.filter({ hasText: 'This recording couldn’t play.' })).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as Speaker;
    w.speaker = undefined;
    w.played = [];
  });
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  // The speaker alone is asked for first in either case: wait for both.
  await expect.poll(async () => (await played(page)).sort()).toEqual(['speaker at 0.75', 'you']);

  // After a failed “Speaker” it plays the take’s speed again, not the next take’s.
  await page.evaluate(() => ((window as unknown as Speaker).speaker = 'broken'));
  await pastDoubleTap(page);
  await back.getByRole('button', { name: '▶ Speaker' }).click();
  await expect(alert.filter({ hasText: 'This recording couldn’t play.' })).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as Speaker;
    w.speaker = undefined;
    w.played = [];
  });
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => played(page)).toEqual(['speaker at 0.75']);
});

test('“Together” starts your take where the speaker came in, however late it did', async ({
  page,
}) => {
  await page.addInitScript(standInSpeaker);
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Shadow sentences' }).click();
  const speaker = (what: 'sound' | 'end') =>
    page.evaluate((w) => (window as unknown as Speaker)[w]?.(), what);
  const you = () =>
    page.evaluate(() => {
      const a = (window as unknown as Speaker).you;
      return a && { muted: a.muted, at: a.currentTime };
    });
  await page.evaluate(() => ((window as unknown as Speaker).speaker = 'slow'));
  await page.getByRole('button', { name: /^● Shadow at/ }).click();
  await expect(page.getByText('Recording: waiting for the speaker…')).toBeVisible();
  // A second and a half of the take goes by before the speaker sounds.
  await page.waitForTimeout(1500);
  await speaker('sound');
  await page.waitForTimeout(1500);
  await speaker('end');

  // The speaker is slow again: your own voice waits for it, unheard.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '▶ Together' }).click();
  await expect.poll(you).toMatchObject({ muted: true });
  await speaker('sound');
  await expect.poll(you).toMatchObject({ muted: false });
  const at = (await you())?.at ?? 0;
  expect(at).toBeGreaterThan(1.4);
  expect(at).toBeLessThan(2.4);

  // By itself your take is whole.
  await speaker('end');
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '▶ You' }).click();
  await expect.poll(async () => (await you())?.at ?? 9).toBeLessThan(1);

  // A held Enter judges once: on the next line it presses nothing (#1412).
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'In step' }).focus();
  await page.evaluate(() => ((window as unknown as Speaker).played = []));
  for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page.getByRole('button', { name: /^▶ Hear it/ })).toBeFocused();
  await pastDoubleTap(page); // a play starts after an await
  expect(await played(page)).toEqual([]);
});
