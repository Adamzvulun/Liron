import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, fadesDone, test } from './fixtures.ts';
import { lessonWord, signedIn } from './fake-supabase.ts';

// Four volume sliders in Settings (#1531). Loudness is read where it sounds: the peak of what
// reaches the speakers, and a recording's `volume`. The YouTube player's is in youtube.test.ts.

// Chromium's fake microphone, for the player's own recordings.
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

const KINDS = ['Voices', 'Morse', 'Clicks and chimes', 'Sounds of each place'] as const;
type Kind = (typeof KINDS)[number];
const FIRST: Record<Kind, number> = {
  Voices: 100,
  Morse: 100,
  'Clicks and chimes': 100,
  'Sounds of each place': 0,
};
const SILENT = 'Lessons will be silent.';
const LOCKED = 'Voices: use your phone’s volume buttons.';
const said = (v: number) => (v === 0 ? 'Off' : `${v}%`);

const slider = (page: Page, name: Kind) => page.getByRole('slider', { name, exact: true });
const row = (page: Page, name: Kind) => page.locator('.settings__row', { has: slider(page, name) });

async function shows(page: Page, values: Record<Kind, number>) {
  for (const name of KINDS) {
    await expect(slider(page, name), name).toHaveValue(String(values[name]));
    await expect(slider(page, name), name).toHaveAttribute('aria-valuetext', said(values[name]));
  }
}

/** Sets sliders in Settings, as a player would have before going elsewhere. */
async function choose(page: Page, values: Partial<Record<Kind, number>>) {
  await page.goto('/settings');
  for (const [name, v] of Object.entries(values) as [Kind, number][]) {
    await slider(page, name).fill(String(v));
    await expect(slider(page, name)).toHaveAttribute('aria-valuetext', said(v));
  }
}

interface Ears {
  /** The loudest sample sent to the speakers since `listen`. */
  peak: number;
  /** Tones and noises started. */
  starts: number;
  plays: HTMLMediaElement[];
  bed?: { context: BaseAudioContext; at: number };
}
type Win = Window & { ears: Ears };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const ears: Ears = { peak: 0, starts: 0, plays: [] };
    (window as unknown as Win).ears = ears;
    // Whatever is led to the speakers passes a meter on the way, wherever its gain is set.
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: unknown) => void;
    const taps = new WeakMap<BaseAudioContext, GainNode>();
    const meters: ScriptProcessorNode[] = []; // held, or they are collected and go deaf
    AudioNode.prototype.connect = function (this: AudioNode, to: unknown, ...rest: number[]) {
      if (!(to instanceof AudioDestinationNode)) {
        (connect as (...a: unknown[]) => void).call(this, to, ...rest);
        return to;
      }
      let tap = taps.get(this.context);
      if (!tap) {
        tap = this.context.createGain();
        const meter = this.context.createScriptProcessor(1024, 1, 1);
        meter.onaudioprocess = (e) => {
          for (const v of e.inputBuffer.getChannelData(0))
            ears.peak = Math.max(ears.peak, Math.abs(v));
        };
        meters.push(meter);
        connect.call(tap, meter);
        connect.call(meter, to);
        connect.call(tap, to);
        taps.set(this.context, tap);
      }
      connect.call(this, tap);
      return to;
    } as typeof AudioNode.prototype.connect;
    const osc = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (this: OscillatorNode, when?: number) {
      // The slow swell of a bed and the radio's fading are held still, so a level can be compared.
      if (this.frequency.value < 1) this.disconnect();
      else ears.starts++;
      osc.call(this, when);
    };
    const buffer = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      this: AudioBufferSourceNode,
      ...a: [number?, number?, number?]
    ) {
      ears.starts++;
      // A bed: when it began, on the audio's own clock.
      const { context } = this;
      if (this.loop) ears.bed = { context, at: context.currentTime };
      buffer.apply(this, a);
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      ears.plays.push(this);
      return play.call(this);
    };
  });
});

const ears = (page: Page) =>
  page.evaluate(() => {
    const { peak, starts } = (window as unknown as Win).ears;
    return { peak, starts };
  });
const forget = (page: Page) =>
  page.evaluate(() => {
    const e = (window as unknown as Win).ears;
    e.peak = 0;
    e.starts = 0;
    e.plays = [];
  });
/** How loud each recording played since `forget` is. */
const volumes = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as Win).ears.plays.map((a) => (a.muted ? 0 : Number(a.volume.toFixed(3)))),
  );

/** Waits until nothing is sounding. */
const quiet = (page: Page) =>
  expect
    .poll(
      async () => {
        await forget(page);
        await page.waitForTimeout(400);
        return (await ears(page)).peak;
      },
      { timeout: 15_000 },
    )
    .toBeLessThan(0.0005);

/** The peak of what `act` sounds; with `silent`, what is heard in the two seconds after it. */
async function peakOf(page: Page, act: () => Promise<unknown>, silent = false) {
  await forget(page);
  await act();
  if (silent) await page.waitForTimeout(2000);
  else {
    await expect.poll(async () => (await ears(page)).peak).toBeGreaterThan(0.001);
    await page.waitForTimeout(900);
  }
  return (await ears(page)).peak;
}

/** The peak over the whole of a short sound: from `act` until it has ended by itself. */
async function wholeOf(page: Page, act: () => Promise<unknown>) {
  await forget(page);
  await act();
  await expect.poll(async () => (await ears(page)).peak).toBeGreaterThan(0.001);
  let max = 0;
  await expect
    .poll(
      async () => {
        await page.waitForTimeout(500);
        const { peak } = await ears(page);
        await forget(page);
        max = Math.max(max, peak);
        return peak;
      },
      { timeout: 15_000 },
    )
    .toBeLessThan(0.0005);
  return max;
}

/** `:volume-locked` on an audio element matches, as on an iPhone. */
const locks = (page: Page) =>
  page.addInitScript(() => {
    const matches = Element.prototype.matches;
    const answer = function (this: Element, selector: string) {
      if (selector !== ':volume-locked') return matches.call(this, selector);
      return this instanceof HTMLMediaElement;
    };
    Element.prototype.matches = answer as typeof Element.prototype.matches;
  });

test('Settings: four sliders, a choice that stays, a sample on letting go, and a line where the phone locks the volume', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signedIn(page);
  await page.goto('/settings');
  await shows(page, FIRST);
  for (const name of KINDS) {
    await expect(row(page, name).getByText(name, { exact: true })).toBeVisible();
    await expect(slider(page, name)).toHaveAttribute('type', 'range');
    await expect(slider(page, name)).toHaveAttribute('min', '0');
    await expect(slider(page, name)).toHaveAttribute('max', '100');
    await expect(slider(page, name)).toHaveAttribute('step', '10');
    await expect(page.getByRole('switch', { name })).toHaveCount(0);
  }
  await expect(row(page, 'Sounds of each place').getByText('Off', { exact: true })).toBeVisible();
  await expect(page.getByText('Lessons play their own sound either way')).toHaveCount(0);
  await expect(page.getByText(SILENT)).toHaveCount(0);
  await expect(page.getByText(LOCKED)).toHaveCount(0);

  await test.step('a choice stays after a reload, and on the way back from the square', async () => {
    const chosen = { Voices: 30, Morse: 0, 'Clicks and chimes': 70, 'Sounds of each place': 50 };
    await choose(page, chosen);
    await page.reload();
    await shows(page, chosen);
    await expect(row(page, 'Morse').getByText('Off', { exact: true })).toBeVisible();
    await expect(row(page, 'Morse').getByText(SILENT)).toBeVisible();
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await page.getByRole('link', { name: 'Settings' }).click();
    await shows(page, chosen);
  });

  await test.step('axe finds nothing with every slider at Off', async () => {
    for (const name of KINDS) await slider(page, name).fill('0');
    await expect(page.getByText(SILENT)).toHaveCount(2);
    await fadesDone(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  await test.step('letting go of a slider plays a short sample at the new level', async () => {
    const it = slider(page, 'Morse');
    /** At `from`, with all quiet, ready for one key press. */
    const ready = async (from: number) => {
      await it.fill(String(from));
      await quiet(page);
    };
    const sample = async (from: number, key: string) => {
      await ready(from);
      return wholeOf(page, () => it.press(key));
    };
    const full = await sample(90, 'End');
    expect(full).toBeGreaterThan(0.001);
    expect((await sample(60, 'ArrowLeft')) / full).toBeCloseTo(0.25, 1);
    await ready(10);
    expect(await peakOf(page, () => it.press('ArrowLeft'), true)).toBeLessThan(0.0005);
  });

  await test.step('where the phone locks the volume, a line stands for the Voices slider', async () => {
    await locks(page);
    await page.goto('/settings');
    await expect(page.getByText(LOCKED)).toBeVisible();
    await expect(slider(page, 'Voices')).toHaveCount(0);
    await expect(page.getByRole('slider')).toHaveCount(3);
    const line = await page.getByText(LOCKED).boundingBox();
    const morse = await slider(page, 'Morse').boundingBox();
    const heading = await page.getByRole('heading', { level: 2, name: /^Sound/ }).boundingBox();
    if (!line || !morse || !heading) throw new Error('not drawn');
    expect(line.y).toBeGreaterThan(heading.y);
    expect(line.y).toBeLessThan(morse.y);
    // It is a row like the others: nothing stands between it and the next one.
    const next = await row(page, 'Morse').boundingBox();
    if (!next) throw new Error('not drawn');
    expect(Math.abs(line.y + line.height - next.y)).toBeLessThan(1);
    await fadesDone(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
});

test('by keyboard: each slider in turn, to Off and back, and only it moves', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  await expect(slider(page, 'Voices')).toBeVisible();
  const values = { ...FIRST };
  await page.getByRole('heading', { level: 1 }).focus();
  const plain = await row(page, 'Voices').screenshot({ animations: 'disabled' });
  await page.keyboard.press('Tab');
  for (let i = 0; i < 12; i++) {
    if (await slider(page, 'Voices').evaluate((e) => e === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(slider(page, 'Voices')).toBeFocused();
  // A focus ring that can be seen.
  expect((await row(page, 'Voices').screenshot({ animations: 'disabled' })).equals(plain)).toBe(
    false,
  );
  for (const name of KINDS) {
    await expect(slider(page, name)).toBeFocused();
    const lessons = name === 'Voices' || name === 'Morse';
    for (const [key, v] of [
      ['Home', 0],
      ['ArrowRight', 10],
      ['ArrowRight', 20],
      ['End', 100],
      ['ArrowLeft', 90],
      ['Home', 0],
    ] as const) {
      await page.keyboard.press(key);
      values[name] = v;
      await shows(page, values);
      await expect(row(page, name).getByText('Off', { exact: true })).toHaveCount(v ? 0 : 1);
      await expect(row(page, name).getByText(SILENT)).toHaveCount(!v && lessons ? 1 : 0);
    }
    await page.keyboard.press('Tab');
  }
});

// Real fingers, which scroll the page: only Chromium can be driven that way. Playwright's own
// `tap` never pans, so it can't show what a swipe does.
test.describe('a finger on a slider', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 500 } });
  test.skip(({ browserName }) => browserName !== 'chromium', 'touch is sent over CDP');
  test.beforeEach(({ page }) => signedIn(page));

  type Point = { x: number; y: number };
  /** One finger down at `from`, moved along `path`, then lifted, or taken away as by a call. */
  async function finger(page: Page, from: Point, path: Point[] = [], end = 'touchEnd') {
    const cdp = await page.context().newCDPSession(page);
    const send = (type: string, at: Point[]) =>
      cdp.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints: at.map(({ x, y }) => ({ x, y })),
      });
    await send('touchStart', [from]);
    for (const to of path) {
      await page.waitForTimeout(16);
      await send('touchMove', [to]);
    }
    await send(end, []);
    await cdp.detach();
  }
  const line = (from: Point, dx: number, dy: number) =>
    Array.from({ length: 12 }, (_, i) => ({
      x: from.x + (dx * (i + 1)) / 12,
      y: from.y + (dy * (i + 1)) / 12,
    }));

  /** The slider in the middle of the screen, and the point `share` of the way along it. */
  async function on(page: Page, name: Kind, share: number) {
    await slider(page, name).evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const box = await slider(page, name).boundingBox();
    if (!box) throw new Error(`no ${name}`);
    return { x: box.x + 1 + (box.width - 2) * share, y: box.y + box.height / 2 };
  }
  const saved = (page: Page) => page.evaluate(() => localStorage.getItem('waymark:sound'));
  const scrolled = (page: Page) => page.evaluate(() => scrollY);
  test('a swipe on a track scrolls and changes nothing; a thumb dragged sideways moves, and sounds once', async ({
    page,
  }) => {
    await page.goto('/settings');
    await shows(page, FIRST);
    for (const name of KINDS)
      for (const dy of [-200, 200]) {
        const what = `${name}, ${dy < 0 ? 'up' : 'down'}`;
        const from = await on(page, name, 0.25);
        const before = await scrolled(page);
        await forget(page);
        // Down with an arc to the side, as a thumb swipes.
        await finger(page, from, line(from, dy < 0 ? 10 : 50, dy));
        await expect.poll(() => scrolled(page), what).not.toBe(before);
        await page.waitForTimeout(400);
        await shows(page, FIRST);
        expect(await saved(page), what).toBeNull();
        expect((await ears(page)).starts, what).toBe(0);
        await expect(page.getByText(SILENT)).toHaveCount(0);
      }
    // Then a drag, not quite level.
    const thumb = await on(page, 'Morse', 0.97);
    await forget(page);
    const half = await on(page, 'Morse', 0.5);
    // Not quite level, as a hand drags.
    await finger(page, thumb, line(thumb, half.x - thumb.x, 8));
    await expect(slider(page, 'Morse')).toHaveValue('50');
    expect(await saved(page)).toBe('{"tones":50}');
    // The keyed tone is one oscillator.
    await expect.poll(async () => (await ears(page)).starts).toBe(1);
  });
});

/** A sound that moves with one slider only, and how to hear it once. */
const TONES: {
  what: string;
  kind: Kind;
  sound: (page: Page, silent: boolean) => Promise<number>;
}[] = [
  {
    what: 'a press’s click',
    kind: 'Clicks and chimes',
    sound: async (page, silent) => {
      await page.goto('/settings');
      const credits = page.getByRole('button', { name: 'Credits', exact: true });
      await expect(credits).toBeVisible();
      // One press's peak is one of two values 7% apart, by where it falls on the audio clock
      // (measured with every slider the same): the loudest of several is steady.
      const presses = async () => {
        for (let i = 0; i < 8; i++) {
          await credits.click();
          await page.waitForTimeout(120);
        }
      };
      return peakOf(page, presses, silent);
    },
  },
  {
    what: 'the square’s bed',
    kind: 'Sounds of each place',
    sound: async (page, silent) => {
      await page.goto('/');
      await page.locator('a.city__place').first().waitFor();
      await page.keyboard.press('Shift'); // the first key: sound is allowed from here
      // Past the bed's 1.5 s fade in, counted from its start: the synthesizer loads after the
      // press, late on a busy machine. At Off no bed starts.
      if (silent) await page.waitForTimeout(2500);
      else
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const { bed } = (window as unknown as Win).ears;
                return bed ? bed.context.currentTime - bed.at : 0;
              }),
            { timeout: 15_000 },
          )
          .toBeGreaterThan(1.5);
      return peakOf(page, async () => {}, silent);
    },
  },
  {
    what: 'a Koch lesson’s first letter',
    kind: 'Morse',
    sound: async (page, silent) => {
      await page.goto('/signal-tower?open=koch&run=short');
      const begin = page.getByRole('button', { name: 'Begin' });
      await expect(begin).toBeVisible();
      return peakOf(page, () => begin.click(), silent);
    },
  },
  {
    what: 'the key’s own tone',
    kind: 'Morse',
    sound: async (page, silent) => {
      await page.goto('/signal-tower?open=sending');
      await page.getByRole('button', { name: 'Sit at the key' }).click();
      const pad = page.getByRole('button', { name: /Morse key/ });
      await pad.hover();
      await page.waitForTimeout(500);
      const peak = await peakOf(page, () => page.mouse.down(), silent);
      await page.mouse.up();
      return peak;
    },
  },
];

test('each of four sounds follows its own slider, by the square of its share', async ({ page }) => {
  test.setTimeout(300_000);
  await signedIn(page);
  const all = (v: number) => Object.fromEntries(KINDS.map((k) => [k, v]));
  for (const { what, kind, sound } of TONES)
    await test.step(`${what} follows ${kind}`, async () => {
      await choose(page, all(100));
      const full = await sound(page, false);
      // In one hearing: the square of its own share, and no part of the others’.
      await choose(page, { ...all(0), [kind]: 50 });
      expect((await sound(page, false)) / full, 'at 50%, the others at Off').toBeCloseTo(0.25, 1);
      await choose(page, { ...all(100), [kind]: 0 });
      expect(await sound(page, true), 'at Off').toBeLessThan(0.0005);
    });
});

/** What Voices makes of a recording at each setting, the other three out of the way. */
const VOICES: [Partial<Record<Kind, number>>, number][] = [
  [{ Voices: 100, Morse: 0, 'Clicks and chimes': 0, 'Sounds of each place': 0 }, 1],
  [{ Voices: 40, Morse: 100, 'Clicks and chimes': 100, 'Sounds of each place': 100 }, 0.16],
  [{ Voices: 0 }, 0],
];
const all = (page: Page, n: number, v: number) =>
  expect.poll(() => volumes(page)).toEqual(Array<number>(n).fill(v));

test('a lesson’s recording follows the Voices slider', async ({ page }) => {
  const rows = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map((a, i) =>
    lessonWord(i + 1, a, `word ${i + 1}`),
  );
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, rows);
  for (const [set, volume] of VOICES) {
    await choose(page, set);
    await page.goto('/caravanserai?open=listen');
    await page.getByRole('button', { name: 'Begin' }).click();
    await all(page, 1, volume);
  }
});
