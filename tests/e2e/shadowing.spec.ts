import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { deckWord, signedIn, type SubjectCall } from './fake-supabase.ts';
import { doublePress, heldEnter, secondTap } from './second-tap.ts';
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
      return new Promise<void>((sounds, fails) => {
        w.sound = () => sounds();
        w.fail = () => fails(new DOMException('no', 'NotSupportedError'));
        w.end = () => void this.dispatchEvent(new Event('ended'));
      });
    return play.call(this);
  };
}
interface Speaker {
  played: string[];
  speaker?: 'broken' | 'slow';
  sound?: () => void;
  fail?: () => void;
  end: () => void;
  you?: HTMLMediaElement;
}
const played = (page: Page) => page.evaluate(() => (window as unknown as Speaker).played);

test('a recording that can’t play is said, is no take, Try again keeps the keyboard, and a double press by its notice sends no take @phone', async ({
  page,
  isMobile,
}) => {
  // It waits out one stall, 10 seconds.
  test.slow();
  // The screen decides what comes under the finger: a common laptop, and the phone’s own.
  if (!isMobile) await page.setViewportSize({ width: 1366, height: 768 });
  const uploads: string[] = [];
  await page.route('**/api/understood', (route) => {
    uploads.push(route.request().method());
    return route.fulfill({ status: 200, json: { text: SENTENCES[0], left: 99 } });
  });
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
  // The notice came by itself: a press just then is held back (#1943).
  await pastDoubleTap(page);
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
  // A take with something in it: an empty one may not play beside the speaker.
  await page.waitForTimeout(1000);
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
  const check = page.getByRole('button', { name: 'What would they hear?' });
  // Or a double press proved nothing: its second press has to land on the check.
  const onCheck = (at: { x: number; y: number }) =>
    check.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), at);
  // Pressed twice, low on the button (#1943): the notice goes at the first press and the card moves
  // up, so the second must not press “What would they hear?”, which sends the take.
  await page.evaluate(() => scrollTo(0, 0));
  const retry = page.getByRole('button', { name: 'Try again' });
  const second = await doublePress(page, retry, isMobile, { down: 0.8 });
  expect(uploads, 'a double press on “Try again” sent the take').toEqual([]);
  expect(await onCheck(second), 'the check lies under “Try again”’s spot').toBe(true);
  // The speaker alone is asked for first in either case: wait for both.
  await expect.poll(async () => (await played(page)).sort()).toEqual(['speaker at 0.75', 'you']);

  // “▶ Speaker” takes the notice away too: pressed twice it sends nothing either. Where its second
  // press finds the check: a laptop scrolled to the end, or high on the button on a phone.
  await page.evaluate(() => ((window as unknown as Speaker).speaker = 'broken'));
  await pastDoubleTap(page);
  await back.getByRole('button', { name: '▶ Speaker' }).click();
  await expect(alert.filter({ hasText: 'This recording couldn’t play.' })).toBeVisible();
  await page.evaluate(() => ((window as unknown as Speaker).speaker = undefined));
  await pastDoubleTap(page);
  await page.evaluate((y) => scrollTo(0, y), isMobile ? 0 : 9999);
  const third = await doublePress(page, back.getByRole('button', { name: '▶ Speaker' }), isMobile, {
    down: isMobile ? 0.1 : 0.5,
  });
  expect(uploads, 'a double press on “▶ Speaker” sent the take').toEqual([]);
  expect(await onCheck(third), 'the check lies under “▶ Speaker”’s spot').toBe(true);

  // A notice that comes or goes by itself moves the card too: a press just then sends nothing.
  await pastDoubleTap(page);
  const middle = async () => {
    await check.scrollIntoViewIfNeeded();
    const box = await check.boundingBox();
    if (!box) throw new Error('no check');
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  // The page stays put from here, and the check has room to move down.
  await page.evaluate(() => {
    document.body.style.paddingBottom = '100vh';
    (window as unknown as Speaker).speaker = 'slow';
  });
  await check.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const without = await middle();
  const speakerAgain = async () => {
    // Or the wait below is answered by the play before this one.
    await page.evaluate(() => ((window as unknown as Speaker).sound = undefined));
    await back.getByRole('button', { name: '▶ Speaker' }).click();
    await expect.poll(() => page.evaluate(() => !!(window as unknown as Speaker).sound)).toBe(true);
  };
  // A press the moment the notice comes or goes, made in the page: one sent from here could miss
  // the 400 ms on a loaded machine. `detail: 1` says a finger or mouse made it.
  const pressAs = async (
    there: boolean,
    [x, y]: readonly [number, number],
    then?: () => Promise<unknown>,
  ) => {
    await page.evaluate(
      ({ there, x, y }) => {
        const w = window as unknown as { pressed: Promise<boolean> };
        w.pressed = new Promise((resolve) => {
          const seen = new MutationObserver(() => {
            if (!!document.querySelector('.arabic__sound-note') !== there) return;
            seen.disconnect();
            const on = document.elementFromPoint(x, y);
            const onCheck = !!on?.closest('button')?.textContent?.includes('What would they hear?');
            const press = { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y };
            on?.dispatchEvent(new MouseEvent('click', press));
            resolve(onCheck);
          });
          seen.observe(document.body, { childList: true, subtree: true });
        });
      },
      { there, x, y },
    );
    await then?.();
    const onCheck = await page.evaluate(
      () => (window as unknown as { pressed: Promise<boolean> }).pressed,
    );
    expect(onCheck, 'the press landed on the check').toBe(true);
    await page.waitForTimeout(600);
  };
  const fail = () => page.evaluate(() => (window as unknown as Speaker).fail?.());
  // It fails late: the notice arrives.
  await speakerAgain();
  await page.waitForTimeout(600);
  await fail();
  await expect(alert.filter({ hasText: 'This recording couldn’t play.' })).toBeVisible();
  const withNotice = await middle();
  expect(withNotice[1] - without[1], 'the notice moves the check').toBeGreaterThan(40);
  await pastDoubleTap(page);
  await speakerAgain();
  await page.waitForTimeout(600);
  await pressAs(true, withNotice, fail);
  expect(uploads, 'a press as the notice came sent the take').toEqual([]);
  // Nothing for 10 seconds, then it sounds after all: the notice comes, and goes.
  await speakerAgain();
  await pressAs(true, withNotice);
  expect(uploads, 'a press as a slow notice came sent the take').toEqual([]);
  await pressAs(false, without, () =>
    page.evaluate(() => (window as unknown as Speaker).sound?.()),
  );
  expect(uploads, 'a press as the notice went sent the take').toEqual([]);
  await page.evaluate(() => {
    (window as unknown as Speaker).end();
    (window as unknown as Speaker).speaker = undefined;
    document.body.style.paddingBottom = '';
  });

  // Its own button, pressed later, sends the take once.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'What would they hear?' }).click();
  await expect(page.getByText('It heard:')).toBeVisible();
  await pastDoubleTap(page);
  expect(uploads).toEqual(['POST']);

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
  // A held Enter plays it once: the repeats don’t press “Hear it”, where the keyboard goes.
  await heldEnter(page, page.getByRole('button', { name: 'Try again' }));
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
