import type { Locator, Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { deckWord, GREETINGS, signedIn, type Extras } from './fake-supabase.ts';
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
  /** Every recording played, to see which still sound. */
  sounds: HTMLMediaElement[];
  /** A recording goes on until it is stopped, so a take stays on. */
  loop: boolean;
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
      sounds: [],
      loop: false,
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
      mic.sounds.push(this);
      if (mic.loop) this.loop = true;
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
const sounding = (page: Page) =>
  page.evaluate(() => (window as unknown as MicWindow).mic.sounds.filter((a) => !a.paused).length);
const asked = async (page: Page) => (await read(page)).asked;
const recorder = async (page: Page) => (await read(page)).recorder;
const played = async (page: Page) => (await read(page)).played;
const live = async (page: Page) => (await read(page)).live;
const given = async (page: Page) => (await read(page)).given;
const holdMic = (page: Page) =>
  page.evaluate(() => void ((window as unknown as MicWindow).mic.hold = true));
const loopSound = (page: Page) =>
  page.evaluate(() => void ((window as unknown as MicWindow).mic.loop = true));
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

const FIRST = (pack.items[0]?.data.words ?? []).filter((w) => w.sentence).slice(0, 2);
const SENTENCES = ['أيوه أنا جاهز', 'لا مش هلأ والله'];
const ECHO_ROWS = FIRST.flatMap((w, i) => [
  { ...deckWord(i + 1, 'كلمة', w.gloss), item_id: w.deck },
  {
    ...deckWord(i + 11, SENTENCES[i] ?? 'جملة قصيرة هون', `sentence ${i + 1}`),
    item_id: w.sentence ?? '',
  },
]);

const VIDEO = 'abcdefghijk';
/** A kept line of a made-up song, so “Sing back your kept lines” has one card. */
const KEPT: NonNullable<Extras['song']> = {
  songbook: [{ video_id: VIDEO, opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
  songbook_lines: [{ video_id: VIDEO, line: 0 }],
  songs: [
    {
      video_id: VIDEO,
      title: 'Made-up song',
      state: 'ready',
      source: 'lrclib',
      lines: [
        { start: 0, end: 4, ar: 'قمر وشمس', doubt: [1] },
        { start: 4, end: 8, ar: 'بيت كبير جدا' },
      ],
      explained: [],
      dialect: null,
    },
  ],
  song_fixes: [],
};
/** A YouTube player that is ready at once and plays nothing. */
const FAKE_YT = `
window.YT = { Player: class {
  constructor(el, o) { setTimeout(o.events.onReady, 0); }
  getCurrentTime() { return 0; }
  getDuration() { return 200; }
  seekTo() {} setVolume() {} playVideo() {} pauseVideo() {} destroy() {}
} };
window.onYouTubeIframeAPIReady();
`;

const heard = (page: Page, text: string) =>
  page.route('**/api/understood', (r) => r.fulfill({ json: { text, left: 29 } }));

/** The three screens whose record button turns into “Stop”. */
const SCREENS: {
  name: string;
  open: (page: Page) => Promise<void>;
  record: (page: Page) => Locator;
  /** What the listening answers. */
  heard?: string;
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
    heard: 'منيح',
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
  {
    name: 'the song review’s “Sing it”',
    heard: 'قمر وشمس',
    async open(page) {
      await page.route('**/iframe_api', (r) =>
        r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }),
      );
      await heard(page, 'قمر وشمس');
      const state = { ...GUEST, words: { chapter: 6, trials: [2, 3, 4, 5] } };
      await signedIn(page, [], [], state, [], { song: structuredClone(KEPT) });
      await page.goto('/caravanserai?open=song');
      await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
      await page.locator('.arabic__choice').filter({ hasText: 'قمر' }).click();
    },
    record: (page) => page.getByRole('button', { name: '🎙 Sing it' }),
    async stopped(page) {
      await expect(page.getByText('Heard it', { exact: true })).toBeVisible();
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

// And while the take is listened to: the button is off, the keyboard stays on it.
for (const at of [1, 2]) {
  const inn = SCREENS[at] as (typeof SCREENS)[number];
  test(`${inn.name}: Enter on “Stop” keeps the place, listening and after`, async ({ page }) => {
    await inn.open(page);
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/api/understood', async (r) => {
      await held;
      await r.fulfill({ json: { text: inn.heard, left: 29 } });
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

  // 9. A key pressed on “Listening…” and held until the answer comes.
  for (const key of ['Enter', 'Space'] as const)
    test(`${inn.name}: ${key} held on “Listening…” starts no new take`, async ({ page }) => {
      await inn.open(page);
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route('**/api/understood', async (r) => {
        await held;
        await r.fulfill({ json: { text: inn.heard, left: 29 } });
      });
      await pastDoubleTap(page);
      await inn.record(page).focus();
      await page.keyboard.press('Enter');
      await expect(stopButton(page)).toBeFocused();
      await pastDoubleTap(page);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: 'Listening…' })).toBeFocused();
      await pastDoubleTap(page);
      await page.keyboard.down(key);
      answer();
      await inn.stopped(page);
      // A held Enter repeats; a Space clicks when it is let go.
      if (key === 'Enter') for (let i = 0; i < 3; i++) await page.keyboard.down(key);
      await page.keyboard.up(key);
      await drawn(page);
      expect(await asked(page)).toBe(1);
    });
}

// 9. Space again just before the microphone opens, let go just after.
for (const screen of SCREENS)
  test(`${screen.name}: a second Space across the opening doesn’t end the take`, async ({
    page,
  }) => {
    await screen.open(page);
    await holdMic(page);
    await pastDoubleTap(page);
    await screen.record(page).focus();
    await page.keyboard.press('Space');
    await expect.poll(() => asked(page)).toBe(1);
    await pastDoubleTap(page);
    await page.keyboard.down('Space');
    await allow(page);
    await expect(stopButton(page)).toBeFocused();
    await page.keyboard.up('Space');
    await drawn(page);
    expect(await recorder(page), 'the take goes on').toEqual(['start']);
  });

// 8. A refused microphone is announced.
for (const screen of SCREENS.slice(1))
  test(`${screen.name}: a refused microphone is announced`, async ({ page }) => {
    await screen.open(page);
    await failNext(page, 'NotAllowedError');
    await pastDoubleTap(page);
    await screen.record(page).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'The microphone is off for this site' }),
    ).toBeVisible();
  });

const SHADOW = /^● Shadow at/;
const RECORDING = 'Recording: speak along with the speaker.';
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

test('Shadowing: “Stop”, then “Shadow” again while the browser still asks, records one take', async ({
  page,
}) => {
  await atShadowing(page);
  await asking(page);
  await stopButton(page).click();
  await expect(shadowButton(page)).toBeVisible();
  await pastDoubleTap(page);
  await shadowButton(page).click();
  await expect(stopButton(page)).toBeVisible();
  // No speaker ahead of the microphone.
  await drawn(page);
  expect(await played(page)).toEqual([]);
  await allow(page);
  await expect(listenBack(page)).toBeVisible();
  expect((await recorder(page)).filter((e) => e === 'start')).toHaveLength(1);
  expect(await played(page)).toHaveLength(1);
  await expect.poll(() => live(page)).toBe(0);
});

test('Shadowing: “Stop” while the browser still asks also ends a “Hear it” that is playing', async ({
  page,
}) => {
  await atShadowing(page);
  await loopSound(page);
  await page.getByRole('button', { name: /^▶ Hear it/ }).click();
  await expect.poll(() => sounding(page)).toBe(1);
  await asking(page);
  await stopButton(page).click();
  await expect.poll(() => sounding(page)).toBe(0);

  await allowLate(page);
  expect(await sounding(page)).toBe(0);
  expect(await played(page), 'only “Hear it”').toHaveLength(1);
  await expect(listenBack(page)).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'How did it go?' })).toHaveCount(0);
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

// 4. Nothing about the speaker while the browser asks: none plays yet.
for (const fail of [null, 'NotReadableError'])
  test(`Shadowing: “speak along” waits for the microphone’s answer (${fail ?? 'allowed'})`, async ({
    page,
  }) => {
    await atShadowing(page);
    await loopSound(page);
    if (fail) await failNext(page, fail);
    await asking(page);
    await drawn(page);
    await expect(page.getByText(/speak along with the speaker/i)).toHaveCount(0);
    // The line comes into a live region that is already there, so it is read out.
    const region = page.locator('.echo__shadow p[aria-live="polite"]');
    await expect(region).toBeAttached();
    await region.evaluate((p) => p.setAttribute('data-waited', ''));
    await allow(page);
    await expect(page.locator('p[data-waited]')).toHaveText(
      fail ? 'Speak along with the speaker.' : RECORDING,
    );
  });

// “Recording” only once it records.
test('Shadowing: “Recording” isn’t said until the microphone is on', async ({ page }) => {
  await atShadowing(page);
  await loopSound(page);
  await asking(page);
  await drawn(page);
  await expect(page.getByText(RECORDING)).toHaveCount(0);
  await allow(page);
  await expect(page.getByText(RECORDING)).toBeVisible();
  await expect.poll(() => recorder(page)).toEqual(['start']);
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

// 5. A take that wasn't counted is not offered back.
test('Shadowing: a take that failed offers no “Listen back” and no check', async ({ page }) => {
  await atShadowing(page);
  const speaker = await breakRecordings(page);
  await failedTake(page);
  await expect(page.getByRole('group', { name: 'How did it go?' })).toHaveCount(0);
  await expect.soft(listenBack(page)).toHaveCount(0);
  await expect.soft(page.getByRole('button', { name: 'What would they hear?' })).toHaveCount(0);

  // With the speaker back, a good take offers them all.
  speaker.broken = false;
  await pastDoubleTap(page);
  await shadowButton(page).click();
  await expect(listenBack(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'What would they hear?' })).toBeVisible();
});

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

// 6. “Together” with a speaker that can't load.
test('Shadowing: “Together” says so when the speaker can’t load, and the round goes on', async ({
  page,
}) => {
  await atShadowing(page);
  await shadowButton(page).click();
  await expect(listenBack(page)).toBeVisible();
  const speaker = await breakRecordings(page);
  await listenBack(page).getByRole('button', { name: '▶ Together' }).click();
  // Or the test proves nothing: the speaker was asked for and did not come.
  await expect.poll(() => speaker.hits).toBeGreaterThan(0);
  await expect(page.getByRole('alert').filter({ hasText: UNPLAYABLE })).toBeVisible();

  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'In step' }).click();
  await expect(page.getByText('Shadowing · 2 of 2')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: UNPLAYABLE })).toHaveCount(0);
});

// The keyboard on Shadowing’s own two buttons.
test('Shadowing: Enter held on “Shadow” leaves the focus on “Stop” and ends nothing', async ({
  page,
}) => {
  await atShadowing(page);
  await loopSound(page);
  await pastDoubleTap(page);
  await shadowButton(page).focus();
  await page.keyboard.down('Enter');
  await expect(page.getByText(RECORDING)).toBeVisible();
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await drawn(page);
  await expect(stopButton(page)).toBeFocused();
  expect(await recorder(page), 'the take goes on').toEqual(['start']);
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

test('Shadowing with no microphone announces it', async ({ page }) => {
  await atShadowing(page);
  await failNext(page, 'NotFoundError');
  await shadowButton(page).click();
  const line = 'No microphone, so no recording: speak along anyway, and judge it by feel.';
  await expect(page.getByText(line)).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: line })).toBeVisible();
});
