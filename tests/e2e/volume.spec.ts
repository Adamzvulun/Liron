import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import { at, ground, pixels, ratio, type Rgb } from './contrast.ts';
import { onChromium } from './engine.ts';
import { expect, fadesDone, test, pastDoubleTap } from './fixtures.ts';
import { deckWord, GREETINGS, lessonWord, signedIn, type Extras } from './fake-supabase.ts';
import { openStation } from './inn.ts';

// Four volume sliders in Settings (#1531). Loudness is read where it sounds: the peak of what
// reaches the speakers, a recording's `volume`, and the YouTube player's `setVolume`.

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
  /** Audio contexts made. */
  made: number;
  plays: HTMLMediaElement[];
}
type Win = Window & { ears: Ears };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const ears: Ears = { peak: 0, starts: 0, made: 0, plays: [] };
    (window as unknown as Win).ears = ears;
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        ears.made++;
      }
    };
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
    const { peak, starts, made } = (window as unknown as Win).ears;
    return { peak, starts, made };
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

test.describe('what is in Settings', () => {
  test.beforeEach(({ page }) => signedIn(page));

  test('a first visit shows four sliders that sound as today, and no sound switch', async ({
    page,
  }) => {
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
  });

  // What the two switches left on this device, and where each slider starts.
  const OLD: [string, number, number][] = [
    ['{"effects":true,"ambient":false}', 100, 0],
    ['{"effects":true,"ambient":true}', 100, 100],
    ['{"effects":false,"ambient":false}', 0, 0],
    ['{"effects":false,"ambient":true}', 0, 100],
    ['{"effects":false}', 0, 0],
    ['{"ambient":true}', 100, 100],
    ['{"effects":"no","ambient":true}', 100, 100],
    ['{oops', 100, 0],
    ['null', 100, 0],
  ];
  for (const [saved, clicks, places] of OLD)
    test(`the old choice ${saved} is carried over, and a new one then holds`, async ({ page }) => {
      await page.addInitScript((saved) => {
        if (sessionStorage.getItem('e2e-old')) return;
        localStorage.setItem('waymark:sound', saved);
        sessionStorage.setItem('e2e-old', '1');
      }, saved);
      await page.goto('/settings');
      const carried = { ...FIRST, 'Clicks and chimes': clicks, 'Sounds of each place': places };
      await shows(page, carried);
      await page.reload();
      await shows(page, carried);
      await slider(page, 'Clicks and chimes').fill('70');
      await page.reload();
      await shows(page, { ...carried, 'Clicks and chimes': 70 });
    });

  test('a choice stays after a reload, and on the way back from the square', async ({ page }) => {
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

  test('a saved value that got broken falls back to the start, with no crash', async ({ page }) => {
    await page.goto('/settings');
    await expect(slider(page, 'Morse')).toBeVisible();
    const stored = () => page.evaluate(() => ({ ...localStorage }) as Record<string, string>);
    const before = await stored();
    for (const name of KINDS) await slider(page, name).fill('40');
    const after = await stored();
    const written = Object.keys(after).filter(
      (k) => k.startsWith('waymark') && after[k] !== before[k],
    );
    expect(written.length).toBeGreaterThan(0);
    await page.evaluate((keys) => keys.forEach((k) => localStorage.setItem(k, '{oops')), written);
    await page.reload();
    await shows(page, FIRST);
  });

  test('where nothing can be saved, a choice holds until the page closes', async ({ page }) => {
    await page.addInitScript(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (this === localStorage && k.startsWith('waymark:'))
          throw new DOMException('full', 'QuotaExceededError');
        write.call(this, k, v);
      };
    });
    await page.goto('/settings');
    await slider(page, 'Morse').fill('30');
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(slider(page, 'Morse')).toHaveValue('30');
    await page.reload();
    await shows(page, FIRST);
  });

  test('by keyboard: each slider in turn, to Off and back, and only it moves', async ({ page }) => {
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

  test('by a tap on its track: each slider goes there, to both ends too', async ({
    page,
    hasTouch,
  }) => {
    await page.goto('/settings');
    for (const name of KINDS) {
      const it = slider(page, name);
      await it.scrollIntoViewIfNeeded();
      const tapAt = async (share: number) => {
        const box = await it.boundingBox();
        if (!box) throw new Error(`no ${name}`);
        expect(box.height, name).toBeGreaterThanOrEqual(hasTouch ? 44 : 24);
        const x = box.x + 1 + (box.width - 2) * share;
        const y = box.y + box.height / 2;
        await (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      };
      await tapAt(0);
      await expect(it).toHaveAttribute('aria-valuetext', 'Off');
      await tapAt(1);
      await expect(it).toHaveValue('100');
      await tapAt(0.3);
      await expect(it).toHaveValue(/^(20|30|40)$/);
      await tapAt(0.3); // a second tap on the same spot changes nothing
      await expect(it).toHaveValue(/^(20|30|40)$/);
    }
    // A tap on a slider scrolls and opens nothing else.
    await expect(page).toHaveURL(/\/settings$/);
  });

  test('at 320 px and 200% text every slider is whole, readable and works', async ({
    page,
    hasTouch,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/settings');
    await expect(slider(page, 'Voices')).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 225%; }' });
    await page.evaluate(() => document.fonts.ready);
    for (const name of KINDS) {
      const it = slider(page, name);
      await it.fill('0');
      await it.scrollIntoViewIfNeeded();
      const box = await it.boundingBox();
      if (!box) throw new Error(`no ${name}`);
      expect(box.x, name).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, name).toBeLessThanOrEqual(320);
      expect(box.width, name).toBeGreaterThanOrEqual(120);
      expect(box.height, name).toBeGreaterThanOrEqual(hasTouch ? 44 : 24);
      await expect(row(page, name).getByText('Off', { exact: true })).toBeVisible();
      // No word of the label is broken over two lines.
      const broken = await it.evaluate((input: HTMLInputElement) => {
        const bad: string[] = [];
        for (const label of input.labels ?? []) {
          const texts = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
          while (texts.nextNode()) {
            const text = texts.currentNode as Text;
            for (const word of text.data.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(text, word.index);
              range.setEnd(text, word.index + word[0].length);
              if (range.getClientRects().length > 1) bad.push(word[0]);
            }
          }
        }
        return { bad, labels: input.labels?.length ?? 0 };
      });
      expect(broken.bad, name).toEqual([]);
      expect(broken.labels, `${name} has a visible label`).toBeGreaterThan(0);
      const x = box.x + box.width - 2;
      const y = box.y + box.height / 2;
      await (hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      await expect(it).toHaveValue('100');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  });

  for (const [name, forced, scheme] of [
    ['the site’s colors', 'none', 'light'],
    ['forced colors, light', 'active', 'light'],
    ['forced colors, dark', 'active', 'dark'],
  ] as const)
    test(`${name}: track and thumb stand 3:1 from the row`, async ({ page }) => {
      test.setTimeout(90_000); // many screenshots: 39 s alone on the phone's engine
      await page.emulateMedia({ forcedColors: forced, colorScheme: scheme });
      await page.goto('/settings');
      for (const kind of KINDS) {
        const it = slider(page, kind);
        /** How many pixels, top to bottom, of one column stand out; and the column's middle. */
        const column = async (across: number, bg: Rgb) => {
          const { data, width, height } = await pixels(it);
          const x = Math.round(across * (width - 1));
          const out: number[] = [];
          for (let y = 0; y < height; y++) {
            const i = 4 * (y * width + x);
            if (ratio(data.slice(i, i + 3), bg) >= 3) out.push(y);
          }
          return out.length ? (out.at(-1) ?? 0) - (out[0] ?? 0) + 1 : 0;
        };
        await it.fill('0');
        await it.blur();
        await page.mouse.move(0, 0);
        const bg = await ground(row(page, kind));
        const track = await column(0.75, bg);
        expect(track, `${kind}: track, ${await at(it, 0.75)} on ${bg}`).toBeGreaterThan(0);
        await it.fill('50');
        await it.blur();
        expect(await column(0.5, bg), `${kind}: thumb`).toBeGreaterThanOrEqual(track + 4);
      }
    });

  test('axe finds nothing with every slider at Off', async ({ page }) => {
    await page.goto('/settings');
    for (const name of KINDS) await slider(page, name).fill('0');
    await expect(page.getByText(SILENT)).toHaveCount(2);
    await fadesDone(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
});

test.describe('a phone whose volume a page can’t set', () => {
  test.beforeEach(({ page }) => signedIn(page));

  /** `:volume-locked` on an audio element matches, or the browser doesn't know the selector. */
  const answers = (page: Page, how: 'matches' | 'throws') =>
    page.addInitScript((how) => {
      const matches = Element.prototype.matches;
      const answer = function (this: Element, selector: string) {
        if (selector !== ':volume-locked') return matches.call(this, selector);
        if (how === 'throws') throw new DOMException('unknown', 'SyntaxError');
        return this instanceof HTMLMediaElement;
      };
      Element.prototype.matches = answer as typeof Element.prototype.matches;
    }, how);

  test('a line stands where the Voices slider was, and the rest stay', async ({ page }) => {
    await answers(page, 'matches');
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

  test('a browser that doesn’t know the question shows the slider', async ({ page }) => {
    await answers(page, 'throws');
    await page.goto('/settings');
    await expect(slider(page, 'Voices')).toBeVisible();
    await expect(page.getByRole('slider')).toHaveCount(4);
    await expect(page.getByText(LOCKED)).toHaveCount(0);
  });
});

test.describe('letting go of a slider', () => {
  test.beforeEach(({ page }) => signedIn(page));

  for (const name of ['Morse', 'Clicks and chimes', 'Sounds of each place'] as const)
    test(`${name} plays a short sample at the new level`, async ({ page }) => {
      await page.goto('/settings');
      const it = slider(page, name);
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

  test('a drag sounds once, when it is let go', async ({ page, hasTouch }) => {
    test.skip(hasTouch, 'dragged by mouse');
    await page.goto('/settings');
    const it = slider(page, 'Morse');
    await it.scrollIntoViewIfNeeded();
    const box = await it.boundingBox();
    if (!box) throw new Error('no slider');
    const y = box.y + box.height / 2;
    await forget(page);
    await page.mouse.move(box.x + box.width - 3, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, y, { steps: 10 });
    await expect(it).toHaveValue('50');
    await page.waitForTimeout(600);
    expect((await ears(page)).starts).toBe(0);
    await page.mouse.up();
    await expect.poll(async () => (await ears(page)).starts).toBeGreaterThan(0);
  });

  test('Voices downloads nothing for a sample', async ({ page }) => {
    const fetched: string[] = [];
    page.on('request', (r) => {
      if (/private-media|\/api\/voice|youtube/.test(r.url())) fetched.push(r.url());
    });
    await page.goto('/settings');
    await slider(page, 'Voices').press('ArrowLeft');
    await expect(slider(page, 'Voices')).toHaveValue('90');
    await page.waitForTimeout(800);
    expect(fetched).toEqual([]);
  });

  test('with both city sliders at Off, no audio context is made for the city', async ({ page }) => {
    await choose(page, { 'Clicks and chimes': 0, 'Sounds of each place': 0 });
    await page.goto('/');
    await page.locator('a.city__place').first().waitFor();
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(slider(page, 'Clicks and chimes')).toHaveValue('0');
    await page.getByRole('button', { name: 'Credits', exact: true }).click();
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await page.keyboard.press('Shift');
    await page.waitForTimeout(500);
    expect((await ears(page)).made).toBe(0);
  });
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

  test('a swipe that starts on a track scrolls the page and changes nothing', async ({ page }) => {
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
    // The next change is taken as ever.
    await slider(page, 'Morse').press('ArrowLeft');
    await expect(slider(page, 'Morse')).toHaveValue('90');
    expect(await saved(page)).toBe('{"tones":90}');
    await expect.poll(async () => (await ears(page)).starts).toBeGreaterThan(0);
  });

  test('a touch taken away leaves the old level, and the next one is heard and saved', async ({
    page,
  }) => {
    await page.goto('/settings');
    const it = slider(page, 'Morse');
    const from = await on(page, 'Morse', 0.25);
    await forget(page);
    await finger(page, from, [], 'touchCancel');
    await page.waitForTimeout(400);
    await expect(it).toHaveValue('100');
    expect(await saved(page)).toBeNull();
    expect((await ears(page)).starts).toBe(0);
    // A tap on the track.
    await finger(page, await on(page, 'Morse', 0.5));
    await expect(it).toHaveValue('50');
    expect(await saved(page)).toBe('{"tones":50}');
    await expect.poll(async () => (await ears(page)).starts).toBeGreaterThan(0);
  });

  test('a thumb dragged sideways moves, and sounds once when lifted', async ({ page }) => {
    await page.goto('/settings');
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
      // Past the bed's fade in.
      await page.waitForTimeout(2500);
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

test.describe('each slider changes its own sound and no other', () => {
  test.beforeEach(({ page }) => signedIn(page));

  for (const { what, kind, sound } of TONES)
    test(`${what} follows ${kind} by the square of its share`, async ({ page }) => {
      test.setTimeout(90_000);
      const all = (v: number) => Object.fromEntries(KINDS.map((k) => [k, v]));
      await choose(page, all(100));
      const full = await sound(page, false);
      await choose(page, { [kind]: 50 });
      expect((await sound(page, false)) / full, 'at 50%').toBeCloseTo(0.25, 1);
      await choose(page, { ...all(0), [kind]: 100 });
      expect((await sound(page, false)) / full, 'the others at Off').toBeCloseTo(1, 1);
      await choose(page, { ...all(100), [kind]: 0 });
      expect(await sound(page, true), 'at Off').toBeLessThan(0.0005);
    });

  test('the radio and its noise are silent with Morse at Off', async ({ page }) => {
    const operator = {
      unlocked: 41,
      met: [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'],
      trials: [1, 2, 3, 4, 5],
      sending: { drills: 20, ditMs: 80 },
      rankTrials: ['lamp-signal', 'far-station'],
      ranks: ['listener', 'keyer', 'operator'],
      radio: { call: 'MI2RK', name: 'ADAM', qth: 'HAIFA', contacts: 0, cleanFast: false, log: [] },
    };
    await signedIn(page, [], [], operator);
    const answer = async (silent: boolean) => {
      await page.goto('/signal-tower?open=radio');
      const button = page.getByRole('button', { name: /^Answer / }).first();
      await expect(button).toBeVisible();
      return peakOf(page, () => button.click(), silent);
    };
    expect(await answer(false)).toBeGreaterThan(0.001);
    await choose(page, { Morse: 0 });
    expect(await answer(true)).toBeLessThan(0.0005);
    await expect(page.getByText(/Turn 1 of /)).toBeVisible();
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

test.describe('the Voices slider, at each player of a voice', () => {
  const FIRST_WORDS = (pack.items[0]?.data.words ?? []).filter((w) => w.sentence).slice(0, 2);
  const ECHO = FIRST_WORDS.flatMap((w, i) => [
    { ...deckWord(i + 1, 'كلمة', w.gloss), item_id: w.deck },
    { ...deckWord(i + 11, 'أيوه أنا جاهز', `sentence ${i + 1}`), item_id: w.sentence ?? '' },
  ]);

  test('a lesson’s recording', async ({ page }) => {
    const rows = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map(
      (a, i) => lessonWord(i + 1, a, `word ${i + 1}`),
    );
    await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, rows);
    for (const [set, volume] of VOICES) {
      await choose(page, set);
      await page.goto('/caravanserai?open=listen');
      await page.getByRole('button', { name: 'Begin' }).click();
      await all(page, 1, volume);
    }
  });

  test('the echo well: the speaker, your own take, and both together', async ({ page }) => {
    test.setTimeout(60_000);
    await signedIn(page, [], [], { lesson: 2 }, ECHO);
    await choose(page, { Voices: 40 });
    await page.goto('/caravanserai?open=echo');
    await page.getByRole('button', { name: 'Shadow sentences' }).click();
    await forget(page);
    await page.getByRole('button', { name: '● Shadow at 75%' }).click();
    const back = page.getByRole('group', { name: 'Listen back' });
    await expect(back).toBeVisible();
    await all(page, 1, 0.16);
    for (const [name, n] of [
      ['▶ You', 1],
      ['▶ Speaker', 1],
      ['▶ Together', 2],
    ] as const) {
      await forget(page);
      await back.getByRole('button', { name }).click();
      await all(page, n, 0.16);
    }
  });

  test('the coffee corner: your own recording and the speaker', async ({ page }) => {
    await signedIn(page, [], [], null, GREETINGS);
    await choose(page, { Voices: 40 });
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /Coffee corner/);
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    // Record comes where that button was: at once, it is a double tap (#1412).
    await pastDoubleTap(page);
    await page.getByRole('button', { name: '● Record yourself' }).click();
    await page.waitForTimeout(600); // something said, so there is a take to hear
    await page.getByRole('button', { name: '■ Stop' }).click();
    for (const name of ['▶ You', '▶ Speaker']) {
      await forget(page);
      await page.getByRole('button', { name }).click();
      await all(page, 1, 0.16);
    }
  });

  test('a regular’s spoken line, the first time and again', async ({ page }) => {
    await page.route('**/api/services', (route) =>
      route.fulfill({ json: { say: true, talk: true, radio: true, voice: true } }),
    );
    await page.route('**/api/voice', (route) =>
      route.fulfill({ body: 'x', contentType: 'audio/wav' }),
    );
    await page.route('**/api/partner', (route) => {
      const { turns } = route.request().postDataJSON() as { turns: unknown[] };
      return route.fulfill({ json: { text: turns.length ? 'منيح!' : 'أهلين يا آدم!', left: 50 } });
    });
    await signedIn(page, [], [], {
      lesson: 8,
      done: true,
      guest: true,
      ranks: ['guest'],
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await choose(page, { Voices: 40 });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلين يا آدم!')).toBeVisible();
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
    const hear = page.getByRole('button', { name: /^Hear it, said by Salim the carter/ });
    for (let i = 0; i < 2; i++) {
      await forget(page);
      await hear.click();
      await all(page, 1, 0.16);
    }
  });

  test('a song and a kept line, on YouTube’s player', async ({ page }) => {
    const ID = 'abcdefghijk';
    const ready = {
      video_id: ID,
      title: 'Made-up song',
      state: 'ready',
      source: 'lrclib',
      lines: [
        { start: 0, end: 4, ar: 'بيت كبير جدا' },
        { start: 4, end: 8, ar: 'قمر وشمس' },
      ],
      explained: [0, 1].map(() => ({
        en: 'A made-up line',
        latin: 'qamar',
        words: [{ ar: 'قمر', latin: 'qamar', en: 'moon' }],
      })),
      dialect: null,
    };
    const song: NonNullable<Extras['song']> = {
      songs: [ready],
      songbook: [{ video_id: ID, opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
      songbook_lines: [{ video_id: ID, line: 1 }],
      song_fixes: [],
    };
    await page.route('**/iframe_api', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: `window.__players = [];
window.YT = { Player: class {
  constructor(el, o) { window.__players.push(this); el.replaceWith(document.createElement('div')); setTimeout(o.events.onReady, 0); }
  setVolume(v) { this.volume = v; }
  getCurrentTime() { return 0; }
  getDuration() { return 200; }
  seekTo() {}
  playVideo() { this.played = true; }
  pauseVideo() {}
  destroy() {}
} };
window.onYouTubeIframeAPIReady();`,
      }),
    );
    await page.route('**/api/song', (r) => r.fulfill({ json: ready }));
    await signedIn(
      page,
      [],
      [],
      {
        lesson: 8,
        done: true,
        guest: true,
        ranks: ['guest'],
        words: { chapter: 6, trials: [2, 3, 4, 5] },
      },
      [lessonWord(1, 'بيت', 'house', 8)],
      { song },
    );
    /** The newest player's volume; a player never told plays as it did before: full. */
    const volume = () =>
      page.evaluate(
        () =>
          (window as unknown as { __players: { volume?: number }[] }).__players.at(-1)?.volume ??
          100,
      );
    const players = () =>
      page.evaluate(() => (window as unknown as { __players: unknown[] }).__players.length);
    const open = async () => {
      await page.goto('/caravanserai?open=song');
      await page.getByLabel('A YouTube link to a song in Arabic').fill(`https://youtu.be/${ID}`);
      await page.getByRole('button', { name: 'Sing it' }).click();
      await expect(page.getByText('بيت كبير جدا')).toBeVisible();
    };
    const review = async () => {
      const before = await players();
      await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
      await expect.poll(players).toBeGreaterThan(before);
    };
    // Voices never moved: YouTube keeps its own volume, so neither player is told one.
    const told = () =>
      page.evaluate(() =>
        (window as unknown as { __players: { volume?: number }[] }).__players.map((p) => p.volume),
      );
    await open();
    await review();
    // Playing comes after the point where a volume would be set.
    await page.waitForFunction(() =>
      Boolean(
        (window as unknown as { __players: { played?: boolean }[] }).__players.at(-1)?.played,
      ),
    );
    await expect.poll(told).toEqual([undefined, undefined]);
    for (const [set, share] of VOICES) {
      await choose(page, set);
      await open();
      await expect.poll(volume).toBe(share * 100);
      await review();
      await expect.poll(volume).toBe(share * 100);
    }
  });
});
