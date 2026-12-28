import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { deckWord, signedIn } from './fake-supabase.ts';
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
  /** The address of every recording played. */
  played: string[];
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
      played: [],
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
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      mic.played.push(this.src);
      return play.call(this);
    };
  });
});

const read = (page: Page) =>
  page.evaluate(() => {
    const { asked, recorder, played, tracks, lost } = (window as unknown as MicWindow).mic;
    // Tracks the app holds open: the browser's “recording” light.
    const live = tracks.filter((t) => t.readyState === 'live').length;
    return { asked, recorder, played, lost, given: tracks.length, live };
  });
const asked = async (page: Page) => (await read(page)).asked;
const recorder = async (page: Page) => (await read(page)).recorder;
const played = async (page: Page) => (await read(page)).played;
const live = async (page: Page) => (await read(page)).live;
const given = async (page: Page) => (await read(page)).given;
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

const FIRST = (pack.items[0]?.data.words ?? []).filter((w) => w.sentence).slice(0, 2);
const SENTENCES = ['أيوه أنا جاهز', 'لا مش هلأ والله'];
const ECHO_ROWS = FIRST.flatMap((w, i) => [
  { ...deckWord(i + 1, 'كلمة', w.gloss), item_id: w.deck },
  {
    ...deckWord(i + 11, SENTENCES[i] ?? 'جملة قصيرة هون', `sentence ${i + 1}`),
    item_id: w.sentence ?? '',
  },
]);

/** The innkeeper’s table, a regular sat with: “Say your line” turns into “Stop”. */
async function atTable(page: Page) {
  await page.route('**/api/partner', (r) => r.fulfill({ json: { text: 'أهلا وسهلا!', left: 50 } }));
  await signedIn(page, [], [], {
    lesson: 8,
    done: true,
    guest: true,
    ranks: ['guest'],
    chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await expect(page.getByText('أهلا وسهلا!')).toBeVisible();
}

const SHADOW = /^● Shadow at/;
const UNPLAYABLE = /couldn’t (play|load)/i;
const shadowButton = (page: Page) => page.getByRole('button', { name: SHADOW });
const listenBack = (page: Page) => page.getByRole('group', { name: 'Listen back' });

async function atShadowing(page: Page) {
  await signedIn(page, [], [], { lesson: 2 }, ECHO_ROWS);
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Shadow sentences' }).click();
  await expect(shadowButton(page)).toBeVisible();
}

/** Shadow pressed, and the browser still asking. */
async function asking(page: Page) {
  await holdMic(page);
  await shadowButton(page).click();
  await expect(stopButton(page)).toBeVisible();
  await expect.poll(() => asked(page)).toBe(1);
  await pastDoubleTap(page);
}

/**
 * The browser's answer arrives, and what follows it has had its turn. The half second is for
 * what must not happen: a slow machine can only miss it, never fail by it.
 */
async function allowLate(page: Page) {
  await allow(page);
  await expect.poll(() => given(page)).toBe(1);
  await page.waitForTimeout(500);
}

test('the inn by keyboard: the focus keeps its place from “Say your line” to “Stop” and back, and the microphone is let go', async ({
  page,
}) => {
  await atTable(page);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/api/understood', async (r) => {
    await held;
    await r.fulfill({ json: { text: 'منيح', left: 29 } });
  });
  const record = page.getByRole('button', { name: '🎙 Say your line' });
  await holdMic(page);
  await pastDoubleTap(page);
  await record.focus();
  await watchFocus(page);

  await page.keyboard.down('Enter');
  await expect.poll(() => asked(page)).toBe(1);
  await drawn(page);
  expect.soft(await onBody(page), 'the focus while the browser asks').toBe(false);
  // Held on while the browser asks: the key repeats there too.
  for (let i = 0; i < 3; i++) await page.keyboard.down('Enter');
  await allow(page);
  await expect(stopButton(page)).toBeFocused();
  // Still held as the take begins: its repeats end nothing.
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await drawn(page);
  await expect(stopButton(page)).toBeVisible();
  expect(await recorder(page), 'the take goes on').toEqual(['start']);

  // And out again: the same key, pressed afresh, ends the take.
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
  await expect(page.getByLabel('Your line, in Arabic')).toHaveValue('منيح');
  await expect(record).toBeFocused();
  expect(await recorder(page)).toEqual(['start', 'stop', 'stopped']);
  expect(await live(page), 'the microphone is let go').toBe(0);
  expect((await read(page)).lost, 'the focus was never on the body').toBe(false);

  await test.step('a refused microphone is announced, with the focus kept', async () => {
    await failNext(page, 'NotAllowedError');
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('alert').filter({ hasText: 'The microphone is off for this site' }),
    ).toBeVisible();
    await expect(record).toBeFocused();
  });
});

// 2. Stop while the browser still asks.
test('Shadowing: “Stop” while the browser still asks ends it, with no sound and no microphone', async ({
  page,
}) => {
  await atShadowing(page);
  await asking(page);
  await stopButton(page).click();
  // Ended at the press: not only once the browser is answered, which may be never.
  await expect.soft(shadowButton(page), 'back at once').toBeVisible();

  await allowLate(page);
  await expect.poll(() => live(page)).toBe(0);
  await expect(shadowButton(page)).toBeVisible();
  expect(await played(page), 'no speaker').toEqual([]);
  await expect(listenBack(page)).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'How did it go?' })).toHaveCount(0);

  // The next press is a take like any other.
  await pastDoubleTap(page);
  await shadowButton(page).click();
  await expect(listenBack(page)).toBeVisible();
  expect(await played(page)).toHaveLength(1);
  await expect.poll(() => live(page)).toBe(0);
});

// 3. Leaving while the browser still asks.
test('Shadowing: leave for the hall while the browser asks, then allow: silence, microphone off', async ({
  page,
}) => {
  await atShadowing(page);
  await asking(page);
  await page.getByRole('button', { name: '← Caravanserai' }).click();
  await expect(page.getByRole('tab', { name: /^Courtyard/ })).toBeVisible();

  await allowLate(page);
  await expect.poll(() => live(page)).toBe(0);
  expect(await played(page), 'nothing plays in the hall').toEqual([]);
  expect(await recorder(page), 'nothing is recorded').toEqual([]);

  // And back: it records as usual.
  await pastDoubleTap(page);
  await openStation(page, 'Courtyard', /^The echo well/);
  await page.getByRole('button', { name: 'Shadow sentences' }).click();
  await shadowButton(page).click();
  await expect(listenBack(page)).toBeVisible();
  expect(await played(page)).toHaveLength(1);
});

/** Recordings can't be loaded until `mend`; `hits` counts the tries. */
async function breakRecordings(page: Page) {
  const state = { broken: true, hits: 0 };
  await page.route('**/storage/v1/object/sign/private-media/**', (route) => {
    if (!state.broken || route.request().method() !== 'GET') return route.fallback();
    state.hits++;
    return route.abort('internetdisconnected');
  });
  return state;
}

/** A take whose speaker couldn't play: its recorder is done, and the screen has caught up. */
async function failedTake(page: Page) {
  const before = (await recorder(page)).filter((e) => e === 'stopped').length;
  await shadowButton(page).click();
  await expect(page.getByRole('alert').filter({ hasText: UNPLAYABLE })).toBeVisible();
  await expect
    .poll(async () => (await recorder(page)).filter((e) => e === 'stopped').length)
    .toBe(before + 1);
  await expect(shadowButton(page)).toBeVisible();
  await drawn(page);
}

test('Shadowing: after a good take, a failed one is never what “You” plays', async ({ page }) => {
  await atShadowing(page);
  await shadowButton(page).click();
  await expect(listenBack(page)).toBeVisible();
  await listenBack(page).getByRole('button', { name: '▶ You' }).click();
  await expect.poll(async () => (await played(page)).at(-1)).toMatch(/^blob:/);
  const good = (await played(page)).at(-1);

  await breakRecordings(page);
  await pastDoubleTap(page);
  await failedTake(page);
  // Not offered at all, or still the take that counted.
  if (await listenBack(page).count()) {
    await listenBack(page).getByRole('button', { name: '▶ You' }).click();
    await expect.poll(async () => (await played(page)).at(-1)).toMatch(/^blob:/);
    expect((await played(page)).at(-1), '“You” is the take that counted').toBe(good);
  }
});
