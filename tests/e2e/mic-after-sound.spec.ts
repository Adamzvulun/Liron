import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { deckWord, signedIn, type Extras } from './fake-supabase.ts';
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
  /** “Together” has made its own sound. */
  together: boolean;
}
type MicWindow = Window & { mic: Mic };

async function fakeSafari(page: Page, { audioSession = true } = {}) {
  await page.addInitScript((audioSession) => {
    const mic: Mic = { log: [], fails: [], hang: false, together: false };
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
      value: audioSession ? session : undefined,
    });
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const refuse = (name: string, why: string) => {
        mic.log.push(`refused ${name}`);
        throw new DOMException(why, name);
      };
      // Safari's rule, checked before any permission prompt.
      if (audioSession && type !== 'auto' && type !== 'play-and-record')
        refuse('InvalidStateError', 'AudioSession category is not compatible with audio capture');
      const fail = mic.fails.shift();
      if (fail) refuse(fail, 'a fake failure');
      return ask(c);
    };
    const now = () => (audioSession ? type : 'none');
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
    const Panner = window.StereoPannerNode;
    window.StereoPannerNode = class extends Panner {
      constructor(c: BaseAudioContext, o?: StereoPannerOptions) {
        super(c, o);
        mic.together = true;
      }
    };
  }, audioSession);
}

const log = (page: Page) => page.evaluate(() => (window as unknown as MicWindow).mic.log);
/** What happened at the microphone and the recorder, without the session's own changes. */
const takes = async (page: Page) => (await log(page)).filter((e) => !e.startsWith('set '));
const sessionType = (page: Page) =>
  page.evaluate(
    () => (navigator as unknown as { audioSession?: { type: string } }).audioSession?.type,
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

async function atShadowing(page: Page) {
  await signedIn(page, [], [], { lesson: 2 }, ROWS);
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Shadow sentences' }).click();
}

test('on a phone: after Morse, the Caravanserai records in the same visit, and sound plays through the silent switch again', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone', 'the whole way once, on a phone');
  await fakeSafari(page);
  await signedIn(page, [], [], { lesson: 2 }, ROWS);

  // Send some Morse: the app asks for sound that plays with the silent switch on.
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  await page.getByRole('button', { name: /Morse key/ }).click();
  await expect.poll(() => sessionType(page)).toBe('playback');

  // Walk to the echo well with no reload.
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

  // Leave while it records.
  await hang(page, true);
  await pastDoubleTap(page);
  await shadowButton(page).click();
  await expect.poll(async () => (await takes(page)).at(-1)).toBe('start play-and-record');
  await page.getByRole('button', { name: '← Caravanserai' }).click();
  await expect.poll(() => sessionType(page)).toBe('playback');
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

// No Morse here: “Together” asks for playback sound too.
for (const audioSession of [true, false])
  test(
    audioSession
      ? 'after “Together”, Shadow records again'
      : 'in a browser with no audio session, Shadow records again after “Together”, as before',
    async ({ page }) => {
      await fakeSafari(page, { audioSession });
      await atShadowing(page);
      const kinds = async () => (await takes(page)).map((e) => e.replace(/^(start|stop) .*/, '$1'));

      await shadowButton(page).click();
      await expect.poll(kinds).toEqual(['start', 'stop']);
      await listenBack(page).getByRole('button', { name: '▶ Together' }).click();
      await page.waitForFunction(() => (window as unknown as MicWindow).mic.together);
      if (audioSession) expect(await sessionType(page)).toBe('playback');

      await shadowButton(page).click();
      await expect.poll(kinds).toEqual(['start', 'stop', 'start', 'stop']);
      await expect(listenBack(page)).toBeVisible();
      await expect(page.getByText(SHADOW_REFUSED)).toHaveCount(0);
      expect(await sessionType(page)).toBe(audioSession ? 'playback' : undefined);
    },
  );

const WORDS = (pack.items[0]?.data.words ?? []).slice(0, 4);
const WORD_ROWS = WORDS.map((w, i) => ({
  ...deckWord(i + 1, ['نعم', 'لا', 'شكرا', 'عفوا'][i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };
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

async function sayItHeard(page: Page, text: string) {
  await page.route('**/api/understood', (r) => r.fulfill({ json: { text, left: 29 } }));
}

// Stop takes the record button’s place: a player’s pause, or it is a double tap (#1412).
const stopTake = async (page: Page) => {
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
};

/** The four screens with a microphone button, and what each said of a refusal before #1585. */
const SCREENS = [
  {
    name: 'Say it yourself',
    refused: 'No microphone, so no recording: say it aloud and compare by ear.',
    async open(page: Page) {
      await signedIn(
        page,
        [],
        [],
        {
          ...GUEST,
          words: { chapter: 1, cards: ['grammar:no-is'], met: WORDS.map((w) => w.deck) },
        },
        WORD_ROWS,
      );
      await page.goto('/caravanserai?open=words&run=short');
      await page.getByRole('button', { name: 'Start a session' }).click();
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Say it yourself' }).click();
    },
    mic: (page: Page) => page.getByRole('button', { name: '● Record yourself' }),
    async records(page: Page) {
      await stopTake(page);
      await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
    },
  },
  {
    name: 'a kept song line',
    refused: 'The microphone is off for this site.',
    async open(page: Page) {
      await page.route('**/iframe_api', (r) =>
        r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }),
      );
      await sayItHeard(page, 'قمر وشمس');
      const state = { ...GUEST, words: { chapter: 6, trials: [2, 3, 4, 5] } };
      await signedIn(page, [], [], state, [], { song: structuredClone(KEPT) });
      await page.goto('/caravanserai?open=song');
      await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
      await page.locator('.arabic__choice').filter({ hasText: 'قمر' }).click();
    },
    mic: (page: Page) => page.getByRole('button', { name: '🎙 Sing it' }),
    async records(page: Page) {
      await stopTake(page);
      await expect(page.getByText('Heard it', { exact: true })).toBeVisible();
    },
  },
  {
    name: 'the innkeeper’s table',
    refused: 'The microphone is off for this site. Type your line instead.',
    async open(page: Page) {
      await page.route('**/api/partner', (r) =>
        r.fulfill({ json: { text: 'أهلا وسهلا!', left: 50 } }),
      );
      await sayItHeard(page, 'منيح');
      await signedIn(page, [], [], {
        ...GUEST,
        chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
      });
      await page.goto('/caravanserai?open=chat');
      await page.getByRole('button', { name: /Salim the carter/ }).click();
      await expect(page.getByText('أهلا وسهلا!')).toBeVisible();
    },
    mic: (page: Page) => page.getByRole('button', { name: '🎙 Say your line' }),
    async records(page: Page) {
      await stopTake(page);
      await expect(page.getByLabel('Your line, in Arabic')).toHaveValue('منيح');
    },
  },
  {
    name: 'Shadowing',
    refused: SHADOW_REFUSED,
    open: atShadowing,
    mic: shadowButton,
    // The take ends with the speaker.
    async records(page: Page) {
      await expect(listenBack(page)).toBeVisible();
    },
  },
];

for (const screen of SCREENS) {
  test(`${screen.name}: a microphone that didn’t start says so, and the next try records`, async ({
    page,
  }) => {
    await fakeSafari(page);
    await screen.open(page);
    await failNext(page, 'NotReadableError');
    await screen.mic(page).click();
    await expect(page.getByText(DIDNT_START, { exact: true })).toBeVisible();
    await expect(page.getByText(screen.refused, { exact: true })).toHaveCount(0);

    // Shadowing's button swaps even when the microphone fails: a second tap, not a double one.
    if (screen.name === 'Shadowing') await pastDoubleTap(page);
    await screen.mic(page).click();
    await screen.records(page);
    await expect(page.getByText(DIDNT_START)).toHaveCount(0);
    expect((await takes(page)).map((e) => e.split(' ')[0])).toEqual(['refused', 'start', 'stop']);
  });

  test(`${screen.name}: a refused microphone says what it said before`, async ({ page }) => {
    await fakeSafari(page);
    await screen.open(page);
    await failNext(page, 'NotAllowedError');
    await screen.mic(page).click();
    await expect(page.getByText(screen.refused, { exact: true })).toBeVisible();
    await expect(page.getByText(DIDNT_START)).toHaveCount(0);
    expect(await takes(page)).toEqual(['refused NotAllowedError']);
  });
}

test('Shadowing doesn’t say it’s recording while the speaker plays on without a microphone', async ({
  page,
}) => {
  await fakeSafari(page);
  await atShadowing(page);
  await hang(page, true);
  // Any other failure: not only the one above.
  await failNext(page, 'AbortError');
  await shadowButton(page).click();
  await expect(page.getByText(DIDNT_START, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  await expect(page.getByText('Recording: speak along with the speaker.')).toHaveCount(0);
});

test('a take the microphone missed leaves “Listen back” at the last recording’s speed', async ({
  page,
}) => {
  await fakeSafari(page);
  await atShadowing(page);
  await shadowButton(page).click();
  await expect(listenBack(page)).toBeVisible();
  await failNext(page, 'NotReadableError');
  await pastDoubleTap(page);
  await shadowButton(page).click();
  await expect(page.getByText(DIDNT_START, { exact: true })).toBeVisible();
  await expect(listenBack(page)).toBeVisible();
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      document.body.dataset.rate = String(this.playbackRate);
      return play.call(this);
    };
  });
  await listenBack(page).getByRole('button', { name: '▶ Speaker' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-rate', '0.75');
});

const NO_MIC: Record<string, string> = {
  'a kept song line': 'No microphone found.',
  'the innkeeper’s table': 'No microphone found. Type your line instead.',
};

for (const screen of SCREENS)
  test(`${screen.name}: with no microphone it says so, and a press asks again`, async ({
    page,
  }) => {
    await fakeSafari(page);
    await screen.open(page);
    await failNext(page, 'NotFoundError');
    await screen.mic(page).click();
    // Say it yourself and Shadowing keep the line they had for no microphone.
    const said = NO_MIC[screen.name] ?? screen.refused;
    await expect(page.getByText(said, { exact: true })).toBeVisible();
    await expect(page.getByText(DIDNT_START)).toHaveCount(0);
    await expect.poll(() => sessionType(page)).not.toBe('play-and-record');

    // Shadowing's button swaps even when the microphone fails: a second tap, not a double one.
    if (screen.name === 'Shadowing') await pastDoubleTap(page);
    await screen.mic(page).click();
    await screen.records(page);
    await expect(page.getByText(said, { exact: true })).toHaveCount(0);
    expect((await takes(page)).map((e) => e.split(' ')[0])).toEqual(['refused', 'start', 'stop']);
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

  test.beforeEach(async ({ page }) => {
    await fakeSafari(page);
    await longSpeaker(page);
    await watchTaps(page);
  });

  for (const [name, again] of [
    ['Say it yourself', /^● Record again$/],
    // A sentence’s first take.
    ['Shadowing', /^● Shadow at/],
  ] as const)
    test(`${name}: on Stop, it leaves the recording stopped and the take kept`, async ({
      page,
    }) => {
      const screen = SCREENS.find((s) => s.name === name);
      if (!screen) throw new Error(`no screen ${name}`);
      await screen.open(page);
      // The mic button may lie where the last press was.
      await pastDoubleTap(page);
      await screen.mic(page).tap();
      await expect.poll(() => recorded(page)).toEqual(['start']);
      await pastDoubleTap(page);

      const { x, y } = await doublePress(page, stopButton(page), true, { gap: 250 });
      // Or the test proves nothing: the second tap met the button that records.
      expect(await lastTwoTaps(page)).toEqual(['■ Stop', expect.stringMatching(again)]);
      expect(await recorded(page), 'the microphone stayed off').toEqual(['start', 'stop']);
      await expect(stopButton(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();

      // A tap meant for it records again.
      await page.touchscreen.tap(x, y);
      await expect.poll(() => recorded(page)).toEqual(['start', 'stop', 'start']);
      await expect(stopButton(page)).toBeVisible();
    });

  for (const screen of SCREENS)
    test(`${screen.name}: on the mic button, it starts one take that goes on recording`, async ({
      page,
    }) => {
      await screen.open(page);
      await pastDoubleTap(page);
      const { x, y } = await doublePress(page, screen.mic(page), true, { gap: 250 });
      // Or the test proves nothing: the second tap met Stop.
      expect((await lastTwoTaps(page))[1]).toBe('■ Stop');
      expect(await recorded(page), 'the take goes on').toEqual(['start']);
      await expect(stopButton(page)).toBeVisible();

      // A tap meant for Stop ends it.
      await page.touchscreen.tap(x, y);
      await expect.poll(() => recorded(page)).toEqual(['start', 'stop']);
      await expect(stopButton(page)).toHaveCount(0);
    });
});

// The button under a held Enter turns into another one (#1412).
test.describe('a held Enter at the microphone', () => {
  test.beforeEach(async ({ page }) => {
    await fakeSafari(page);
    await longSpeaker(page);
  });

  const sayIt = () => {
    const screen = SCREENS.find((s) => s.name === 'Say it yourself');
    if (!screen) throw new Error('no Say it yourself');
    return screen;
  };

  test('on “Record yourself”, it starts one take that goes on recording', async ({ page }) => {
    await sayIt().open(page);
    await heldEnter(page, sayIt().mic(page));
    expect(await recorded(page), 'the take goes on').toEqual(['start']);
    await expect(stopButton(page)).toBeVisible();
  });

  // The focus is put there by hand: a key still held must end nothing wherever it came from.
  test('a key still held as “Record yourself” turns to “Stop” doesn’t end the take', async ({
    page,
  }) => {
    await sayIt().open(page);
    await sayIt().mic(page).focus();
    await page.keyboard.down('Enter');
    await stopButton(page).focus();
    // Down again with no release: a held key’s repeat.
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    expect(await recorded(page), 'the take goes on').toEqual(['start']);
  });

  test('on “Stop”, it ends the take and starts no other', async ({ page }) => {
    await sayIt().open(page);
    await sayIt().mic(page).click();
    await expect.poll(() => recorded(page)).toEqual(['start']);
    await heldEnter(page, stopButton(page));
    expect(await recorded(page), 'the microphone stayed off').toEqual(['start', 'stop']);
    await expect(page.getByRole('button', { name: '● Record again' })).toBeVisible();
  });

  test('on “Shadow” with the microphone refused, the take isn’t stopped by it', async ({
    page,
  }) => {
    // Counts the presses that get through on the button that is now “Shadow”, now “Stop”.
    await page.addInitScript(() =>
      addEventListener(
        'click',
        (e) => {
          if (!(e.target as Element).closest('.arabic__rec')) return;
          document.body.dataset.presses = String(Number(document.body.dataset.presses ?? 0) + 1);
        },
        true,
      ),
    );
    await atShadowing(page);
    await failNext(page, 'NotAllowedError');
    await shadowButton(page).click();
    await stopTake(page);
    await expect(page.getByText(SHADOW_REFUSED)).toBeVisible();
    await pastDoubleTap(page);
    await heldEnter(page, shadowButton(page));
    await expect(page.locator('body')).toHaveAttribute('data-presses', '3');
    await expect(stopButton(page)).toBeVisible();
  });
});
