import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { deckWord, signedIn } from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { doublePress, heldEnter, lastTwoTaps, watchTaps } from './second-tap.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

// Recording after the app has asked iPhone Safari for “playback” sound (#1585), and what each
// screen says when the microphone fails. Chromium has no audio session: a fake one stands in,
// with Safari's rule, over Chromium's fake microphone.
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

interface Mic {
  /** `set <type>`, `start <type>`, `stop <type>` (a recorder's), `refused <error>`. */
  log: string[];
  /** Errors for the next calls for the microphone, one each. */
  fails: string[];
  /** A recording asked to play now never does, so a take stays on. */
  hang: boolean;
  /** Streams handed to the app. */
  tracks: MediaStreamTrack[];
}
type MicWindow = Window & { mic: Mic };

async function fakeSafari(page: Page) {
  await page.addInitScript(() => {
    const mic: Mic = { log: [], fails: [], hang: false, tracks: [] };
    (window as unknown as MicWindow).mic = mic;
    let type = 'auto';
    const session = {
      get type() {
        return type;
      },
      set type(next: string) {
        type = next;
        mic.log.push(`set ${next}`);
      },
    };
    Object.defineProperty(navigator, 'audioSession', {
      value: session,
    });
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const refuse = (name: string, why: string) => {
        mic.log.push(`refused ${name}`);
        throw new DOMException(why, name);
      };
      // Safari's rule, checked before any permission prompt.
      if (type !== 'auto' && type !== 'play-and-record')
        refuse('InvalidStateError', 'AudioSession category is not compatible with audio capture');
      const fail = mic.fails.shift();
      if (fail) refuse(fail, 'a fake failure');
      const stream = await ask(c);
      mic.tracks.push(...stream.getTracks());
      return stream;
    };
    const now = () => type;
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (this: MediaRecorder, slice?: number) {
      start.call(this, slice);
      mic.log.push(`start ${now()}`);
    };
    const stop = MediaRecorder.prototype.stop;
    MediaRecorder.prototype.stop = function (this: MediaRecorder) {
      mic.log.push(`stop ${now()}`);
      stop.call(this);
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      return mic.hang ? new Promise<void>(() => {}) : play.call(this);
    };
  });
}

const log = (page: Page) => page.evaluate(() => (window as unknown as MicWindow).mic.log);
/** What happened at the microphone and the recorder, without the session's own changes. */
const takes = async (page: Page) => (await log(page)).filter((e) => !e.startsWith('set '));
const sessionType = (page: Page) =>
  page.evaluate(
    () => (navigator as unknown as { audioSession?: { type: string } }).audioSession?.type,
  );
/** Tracks the app still holds open: the browser’s “recording” light. */
const live = (page: Page) =>
  page.evaluate(
    () => (window as unknown as MicWindow).mic.tracks.filter((t) => t.readyState === 'live').length,
  );
const failNext = (page: Page, name: string) =>
  page.evaluate((n) => void (window as unknown as MicWindow).mic.fails.push(n), name);
const hang = (page: Page, on: boolean) =>
  page.evaluate((v) => void ((window as unknown as MicWindow).mic.hang = v), on);

const FIRST = (pack.items[0]?.data.words ?? []).filter((w) => w.sentence).slice(0, 2);
const SENTENCES = ['أيوه أنا جاهز', 'لا مش هلأ والله'];
const ROWS = FIRST.flatMap((w, i) => [
  { ...deckWord(i + 1, 'كلمة', w.gloss), item_id: w.deck },
  {
    ...deckWord(i + 11, SENTENCES[i] ?? 'جملة قصيرة هون', `sentence ${i + 1}`),
    item_id: w.sentence ?? '',
  },
]);

const DIDNT_START = 'The microphone didn’t start. Try again.';
const SHADOW_REFUSED = 'No microphone, so no recording: speak along anyway, and judge it by feel.';

const shadowButton = (page: Page) => page.getByRole('button', { name: /^● Shadow at/ });
const listenBack = (page: Page) => page.getByRole('group', { name: 'Listen back' });

const WORDS = (pack.items[0]?.data.words ?? []).slice(0, 4);
const WORD_ROWS = WORDS.map((w, i) => ({
  ...deckWord(i + 1, ['نعم', 'لا', 'شكرا', 'عفوا'][i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };
async function sayItHeard(page: Page, text: string) {
  await page.route('**/api/understood', (r) => r.fulfill({ json: { text, left: 29 } }));
}
/** To an answered word of a lesson, where “Say it yourself” is. */
async function toSayButton(page: Page) {
  await signedIn(
    page,
    [],
    [],
    { ...GUEST, words: { chapter: 1, cards: ['grammar:no-is'], met: WORDS.map((w) => w.deck) } },
    WORD_ROWS,
    // Already answered: the question about recordings (#1791) would scroll the card under a tap.
    { recordings: { send_recordings: false } },
  );
  await page.goto('/caravanserai?open=words&run=short');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
}
const sayItButton = (page: Page) => page.getByRole('button', { name: 'Say it yourself' });
const recordYourself = (page: Page) => page.getByRole('button', { name: '● Record yourself' });

async function openInn(page: Page) {
  await page.route('**/api/partner', (r) => r.fulfill({ json: { text: 'أهلا وسهلا!', left: 50 } }));
  await sayItHeard(page, 'منيح');
  await signedIn(page, [], [], {
    ...GUEST,
    chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await expect(page.getByText('أهلا وسهلا!')).toBeVisible();
}

test('after Morse, the Caravanserai records in the same visit, and sound plays through the silent switch again', async ({
  page,
}) => {
  await fakeSafari(page);
  await signedIn(page, [], [], { lesson: 2 }, ROWS);

  // Send some Morse: the app asks for sound that plays with the silent switch on.
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  await page.getByRole('button', { name: /Morse key/ }).click();
  await expect.poll(() => sessionType(page)).toBe('playback');

  // Walk to the echo well with no reload.
  await page.getByRole('button', { name: '← Tower hall' }).click();
  // Something is keyed, so the way back asks first (#1413): a second press leaves.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '← Tower hall' }).click();
  // Each next button may lie where the last one was: a player's pause between them.
  await pastDoubleTap(page);
  await page.getByRole('link', { name: '← Square' }).click();
  await page.getByRole('heading', { name: 'Caravanserai' }).click();
  await pastDoubleTap(page);
  await openStation(page, 'Courtyard', /^The echo well/);
  await page.getByRole('button', { name: 'Shadow sentences' }).click();
  expect(await sessionType(page)).toBe('playback');

  // It records while the speaker plays, and the session is for both all that time.
  await shadowButton(page).click();
  await expect.poll(() => takes(page)).toEqual(['start play-and-record', 'stop play-and-record']);
  const all = await log(page);
  const during = all.slice(
    all.indexOf('start play-and-record'),
    all.indexOf('stop play-and-record'),
  );
  expect(during.filter((e) => e.startsWith('set ') && e !== 'set play-and-record')).toEqual([]);
  await expect(listenBack(page)).toBeVisible();
  await expect.poll(() => sessionType(page)).toBe('playback');
  expect(await live(page), 'the microphone is let go').toBe(0);

  // Leave while it records.
  await hang(page, true);
  await pastDoubleTap(page);
  await shadowButton(page).click();
  await expect.poll(async () => (await takes(page)).at(-1)).toBe('start play-and-record');
  await page.getByRole('button', { name: '← Caravanserai' }).click();
  // A take is dropped here, so the way back asks first (#1416): a second press leaves.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '← Caravanserai' }).click();
  await expect.poll(() => sessionType(page)).toBe('playback');
  await expect.poll(() => live(page), 'leaving lets the microphone go').toBe(0);
  await hang(page, false);

  // Come back and say no to the microphone.
  await pastDoubleTap(page);
  await openStation(page, 'Courtyard', /^The echo well/);
  await page.getByRole('button', { name: 'Shadow sentences' }).click();
  await failNext(page, 'NotAllowedError');
  await shadowButton(page).click();
  await expect(page.getByText(SHADOW_REFUSED)).toBeVisible();
  expect((await takes(page)).at(-1)).toBe('refused NotAllowedError');
  await expect.poll(() => sessionType(page)).toBe('playback');
});

test('the innkeeper’s table: a microphone that fails says which way it did, and the next try records', async ({
  page,
}) => {
  await fakeSafari(page);
  await openInn(page);
  const sayLine = page.getByRole('button', { name: '🎙 Say your line' });
  const said = [
    ['NotReadableError', DIDNT_START],
    ['NotAllowedError', 'The microphone is off for this site. Type your line instead.'],
    ['NotFoundError', 'No microphone found. Type your line instead.'],
  ] as const;
  for (const [error, line] of said) {
    await failNext(page, error);
    await sayLine.click();
    await expect(page.getByText(line, { exact: true })).toBeVisible();
    for (const [, other] of said)
      if (other !== line) await expect(page.getByText(other, { exact: true })).toHaveCount(0);
    await expect.poll(() => sessionType(page)).not.toBe('play-and-record');
  }
  await sayLine.click();
  // Stop takes the record button’s place: a player’s pause, or it is a double tap (#1412).
  await pastDoubleTap(page);
  await stopButton(page).click();
  await expect(page.getByLabel('Your line, in Arabic')).toHaveValue('منيح');
  await expect(page.getByText(said[2][1], { exact: true })).toHaveCount(0);
  expect((await takes(page)).map((e) => e.split(' ')[0])).toEqual([
    'refused',
    'refused',
    'refused',
    'start',
    'stop',
  ]);
});

/** The speaker goes on until it is stopped, so a take that ends with it ends at a press only. */
const longSpeaker = (page: Page) =>
  page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      this.loop = true;
      return play.call(this);
    };
  });

/** What the recorder did: each `start` and `stop`, in order. */
const recorded = async (page: Page) => (await takes(page)).map((e) => e.split(' ')[0]);
const stopButton = (page: Page) => page.getByRole('button', { name: '■ Stop' });

// A microphone button turns into another one under the finger (#1412).
test.describe('a double tap on a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('Say it yourself: it records nothing; on Stop, it leaves the recording stopped and the take kept', async ({
    page,
  }) => {
    await fakeSafari(page);
    await longSpeaker(page);
    await watchTaps(page);
    await toSayButton(page);
    await pastDoubleTap(page);
    await doublePress(page, sayItButton(page), true, { gap: 250 });
    // The second tap met the button that records, and nothing was recorded.
    expect(await lastTwoTaps(page)).toEqual(['Say it yourself', '● Record yourself']);
    expect(await recorded(page)).toEqual([]);
    await recordYourself(page).tap();
    await expect.poll(() => recorded(page)).toEqual(['start']);
    await pastDoubleTap(page);

    const { x, y } = await doublePress(page, stopButton(page), true, { gap: 250 });
    // Or the test proves nothing: the second tap met the button that records.
    expect(await lastTwoTaps(page)).toEqual(['■ Stop', expect.stringMatching(/^● Record again$/)]);
    expect(await recorded(page), 'the microphone stayed off').toEqual(['start', 'stop']);
    await expect(stopButton(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();

    // A tap meant for it records again.
    await page.touchscreen.tap(x, y);
    await expect.poll(() => recorded(page)).toEqual(['start', 'stop', 'start']);
    await expect(stopButton(page)).toBeVisible();
  });
});

// The button under a held Enter turns into another one (#1412).
test('a held Enter records nothing on “Say it yourself”, and on “Stop” ends the take and starts no other', async ({
  page,
}) => {
  await fakeSafari(page);
  await longSpeaker(page);
  await toSayButton(page);
  await pastDoubleTap(page);
  await heldEnter(page, sayItButton(page));
  await expect(recordYourself(page)).toBeFocused();
  expect(await recorded(page), 'nothing was recorded').toEqual([]);
  await recordYourself(page).click();
  await expect.poll(() => recorded(page)).toEqual(['start']);
  await heldEnter(page, stopButton(page));
  expect(await recorded(page), 'the microphone stayed off').toEqual(['start', 'stop']);
  await expect(page.getByRole('button', { name: '● Record again' })).toBeVisible();
});
