import type { Locator, Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { deckWord, GREETINGS, signedIn } from './fake-supabase.ts';
import { openStation } from './inn.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

// The microphone while the browser is still opening it, and after it failed (#1708). Chromium's
// fake microphone (a beep), with a stand-in in front that can hold the browser's answer back.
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
  /** While true, the browser is “still asking”: calls for the microphone wait for `allow`. */
  hold: boolean;
  waiting: (() => void)[];
  /** Errors for the next calls for the microphone, one each. */
  fails: string[];
  asked: number;
  /** Streams handed to the app. */
  tracks: MediaStreamTrack[];
  /** A recorder's `start`, `stop` (asked for) and `stopped` (its take is handed over). */
  recorder: string[];
  /** The focus was on the page's body at some frame since `watchFocus`. */
  lost: boolean;
}
type MicWindow = Window & { mic: Mic };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const mic: Mic = {
      hold: false,
      waiting: [],
      fails: [],
      asked: 0,
      tracks: [],
      recorder: [],
      lost: false,
    };
    (window as unknown as MicWindow).mic = mic;
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      mic.asked++;
      if (mic.hold) await new Promise<void>((done) => mic.waiting.push(done));
      const fail = mic.fails.shift();
      if (fail) throw new DOMException('a fake failure', fail);
      const stream = await ask(c);
      mic.tracks.push(...stream.getTracks());
      return stream;
    };
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (this: MediaRecorder, slice?: number) {
      start.call(this, slice);
      mic.recorder.push('start');
      this.addEventListener('stop', () => mic.recorder.push('stopped'), { once: true });
    };
    const stop = MediaRecorder.prototype.stop;
    MediaRecorder.prototype.stop = function (this: MediaRecorder) {
      mic.recorder.push('stop');
      stop.call(this);
    };
  });
});

const read = (page: Page) =>
  page.evaluate(() => {
    const { asked, recorder, tracks, lost } = (window as unknown as MicWindow).mic;
    // Tracks the app holds open: the browser's “recording” light.
    const live = tracks.filter((t) => t.readyState === 'live').length;
    return { asked, recorder, lost, live };
  });
const asked = async (page: Page) => (await read(page)).asked;
const recorder = async (page: Page) => (await read(page)).recorder;
const live = async (page: Page) => (await read(page)).live;
const holdMic = (page: Page) =>
  page.evaluate(() => void ((window as unknown as MicWindow).mic.hold = true));
const failNext = (page: Page, name: string) =>
  page.evaluate((n) => void (window as unknown as MicWindow).mic.fails.push(n), name);
/** The player answers the browser's question: allowed (or the next failure). */
const allow = (page: Page) =>
  page.evaluate(() => {
    const m = (window as unknown as MicWindow).mic;
    m.hold = false;
    m.waiting.splice(0).forEach((done) => done());
  });

/** Two frames and a task: what the last event changed is drawn, and a dropped focus has dropped. */
const drawn = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))),
      ),
  );
const onBody = (page: Page) => page.evaluate(() => document.activeElement === document.body);
/** Every frame from here on: was the focus ever on the body? */
const watchFocus = (page: Page) =>
  page.evaluate(() => {
    const look = () => {
      if (document.activeElement === document.body)
        (window as unknown as MicWindow).mic.lost = true;
      requestAnimationFrame(look);
    };
    look();
  });

const stopButton = (page: Page) => page.getByRole('button', { name: '■ Stop' });

const WORDS = (pack.items[0]?.data.words ?? []).slice(0, 4);
const WORD_ROWS = WORDS.map((w, i) => ({
  ...deckWord(i + 1, ['نعم', 'لا', 'شكرا', 'عفوا'][i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };

const heard = (page: Page, text: string) =>
  page.route('**/api/understood', (r) => r.fulfill({ json: { text, left: 29 } }));

/** The two screens whose record button turns into “Stop”. */
const SCREENS: {
  name: string;
  open: (page: Page) => Promise<void>;
  record: (page: Page) => Locator;
  /** What the player sees once they stopped. */
  stopped: (page: Page) => Promise<void>;
}[] = [
  {
    name: 'the coffee corner’s “Record yourself”',
    async open(page) {
      await signedIn(page, [], [], null, GREETINGS);
      await page.goto('/caravanserai');
      await openStation(page, 'Common room', /Coffee corner/);
      await page.getByRole('button', { name: 'Meet the phrases' }).click();
    },
    record: (page) => page.getByRole('button', { name: /^● Record (yourself|again)$/ }),
    async stopped(page) {
      await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
    },
  },
  {
    name: 'the inn’s “Say your line”',
    async open(page) {
      await page.route('**/api/partner', (r) =>
        r.fulfill({ json: { text: 'أهلا وسهلا!', left: 50 } }),
      );
      await heard(page, 'منيح');
      await signedIn(page, [], [], {
        ...GUEST,
        chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
      });
      await page.goto('/caravanserai?open=chat');
      await page.getByRole('button', { name: /Salim the carter/ }).click();
      await expect(page.getByText('أهلا وسهلا!')).toBeVisible();
    },
    record: (page) => page.getByRole('button', { name: '🎙 Say your line' }),
    async stopped(page) {
      await expect(page.getByLabel('Your line, in Arabic')).toHaveValue('منيح');
    },
  },
];

// The keyboard keeps its place while the browser opens the microphone.
for (const screen of SCREENS) {
  for (const key of ['Enter', 'Space'] as const)
    test(`${screen.name}: after ${key}, the focus is on “Stop” once it records`, async ({
      page,
    }) => {
      await screen.open(page);
      await holdMic(page);
      await pastDoubleTap(page);
      await screen.record(page).focus();
      await watchFocus(page);

      await page.keyboard.down(key);
      if (key === 'Space') await page.keyboard.up(key);
      await expect.poll(() => asked(page)).toBe(1);
      await drawn(page);
      expect.soft(await onBody(page), 'the focus while the browser asks').toBe(false);
      // Held on while the browser asks: the key repeats there too.
      if (key === 'Enter') for (let i = 0; i < 3; i++) await page.keyboard.down(key);

      await allow(page);
      await expect(stopButton(page)).toBeFocused();
      if (key === 'Enter') {
        // Still held as the take begins: its repeats end nothing.
        for (let i = 0; i < 5; i++) await page.keyboard.down(key);
        await page.keyboard.up(key);
      }
      await drawn(page);
      await expect(stopButton(page)).toBeVisible();
      expect(await recorder(page), 'the take goes on').toEqual(['start']);
      expect((await read(page)).lost, 'the focus was never on the body').toBe(false);

      // And out again: the same key, pressed afresh, ends the take.
      await pastDoubleTap(page);
      await page.keyboard.press(key);
      await screen.stopped(page);
      expect(await recorder(page)).toEqual(['start', 'stop', 'stopped']);
      expect(await live(page)).toBe(0);
    });

  test(`${screen.name}: a microphone that didn’t start leaves the keyboard on the button`, async ({
    page,
  }) => {
    await screen.open(page);
    await holdMic(page);
    await failNext(page, 'NotReadableError');
    await pastDoubleTap(page);
    await screen.record(page).focus();
    await page.keyboard.down('Enter');
    await expect.poll(() => asked(page)).toBe(1);
    await allow(page);
    await expect(page.getByText('The microphone didn’t start. Try again.')).toBeVisible();
    await expect(screen.record(page)).toBeFocused();
    // Still held on the button that came back: its repeats ask for nothing.
    for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
    await drawn(page);
    expect(await asked(page), 'a held key asks once').toBe(1);
    await page.keyboard.up('Enter');

    // The next try records, from where the keyboard is.
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(stopButton(page)).toBeFocused();
    await expect.poll(() => recorder(page)).toEqual(['start']);
  });
}

// And while the inn listens to the take: the button is off, the keyboard stays on it.
test('the inn’s “Say your line”: Enter on “Stop” keeps the place, listening and after', async ({
  page,
}) => {
  const inn = SCREENS[1] as (typeof SCREENS)[number];
  await inn.open(page);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/api/understood', async (r) => {
    await held;
    await r.fulfill({ json: { text: 'منيح', left: 29 } });
  });
  await pastDoubleTap(page);
  await inn.record(page).focus();
  await page.keyboard.press('Enter');
  await expect(stopButton(page)).toBeFocused();
  await watchFocus(page);
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  const listening = page.getByRole('button', { name: 'Listening…' });
  await expect(listening).toBeVisible();
  await drawn(page);
  await expect(listening).toBeFocused();
  // Pressed again while it listens: no second take.
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  await drawn(page);
  expect(await asked(page)).toBe(1);

  answer();
  await inn.stopped(page);
  await expect(inn.record(page)).toBeFocused();
  expect((await read(page)).lost, 'the focus was never on the body').toBe(false);
});

// No microphone: the line is announced.
test('“Say it yourself” with no microphone announces it', async ({ page }) => {
  const words = { chapter: 1, cards: ['grammar:no-is'], met: WORDS.map((w) => w.deck) };
  await signedIn(page, [], [], { ...GUEST, words }, WORD_ROWS);
  await page.goto('/caravanserai?open=words&run=short');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Say it yourself' }).click();
  await failNext(page, 'NotFoundError');
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record yourself' }).click();
  const line = 'No microphone, so no recording: say it aloud and compare by ear.';
  await expect(page.getByText(line)).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: line })).toBeVisible();
});
