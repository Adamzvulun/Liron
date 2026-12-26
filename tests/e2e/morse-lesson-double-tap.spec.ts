import type { Page } from '@playwright/test';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { listenForMorse, morseRuns, signedIn } from './fake-supabase.ts';
import { doublePress } from './second-tap.ts';

// A Morse lesson’s Begin and Next run bring a new card under the finger: the second of a double
// tap pressed what came there (#1586).

const PIXEL = { width: 412, height: 839 };
const SMALL = { width: 320, height: 568 };
/** Every letter of these is met, so Begin starts a run. */
const SIX = { unlocked: 6, met: [...'KMURES'] };
/** One run behind them: a first run’s result has a step’s words over “Next run”. */
const TWO = { unlocked: 2, met: ['K', 'M'], runs: 1, recent: [0] };
/** The first letter played to those six with `Math.random` at 0. */
const FIRST = 'K';

type Tap = { on: string; at: number };

/** Notes what each tap lands on, as it lands: before the app can hold it back. */
const watchTaps = (page: Page) =>
  page.addInitScript(() => {
    const taps: Tap[] = [];
    (window as unknown as { __taps: Tap[] }).__taps = taps;
    addEventListener(
      'pointerdown',
      (e) => {
        const button = (e.target as Element).closest('button');
        const key = button?.classList.contains('lesson__key') ? 'key ' : '';
        taps.push({
          on: button ? key + button.textContent : 'no button',
          at: e.timeStamp,
        });
      },
      true,
    );
  });

/** The last two taps, and that they were a double tap’s: or the test proves nothing. */
async function doubleTap(page: Page) {
  const taps = await page.evaluate(() => (window as unknown as { __taps: Tap[] }).__taps);
  const [first, second] = taps.slice(-2);
  if (!first || !second) throw new Error('fewer than two taps');
  expect(second.at - first.at, 'ms between the two taps').toBeLessThan(400);
  return [first.on, second.on];
}

const copied = (page: Page) => page.getByTestId('copied');
const listening = (page: Page) =>
  page.getByRole('heading', { name: 'Listening… copy what you hear' });

test.use({ hasTouch: true, isMobile: true });

test('a double tap on Begin types no letter into the new run', async ({ page }) => {
  await page.setViewportSize(PIXEL);
  await signedIn(page, [], [], SIX);
  await watchTaps(page);
  await page.goto('/signal-tower?open=koch');
  await doublePress(page, page.getByRole('button', { name: 'Begin' }), true);
  expect(await doubleTap(page)).toEqual(['Begin', expect.stringMatching(/^key [A-Z]$/)]);
  await expect(listening(page)).toBeVisible();
  await expect(copied(page)).toHaveText('Your copy appears here');
});

test('a double tap on Next run types no letter into the new run', async ({ page }) => {
  await page.setViewportSize(PIXEL);
  await signedIn(page, [], [], TWO);
  await watchTaps(page);
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).tap();
  await expect(page.getByRole('heading', { name: /of \d+ right/ })).toBeVisible({
    timeout: 30_000,
  });
  const again = page.getByRole('button', { name: 'Next run' });
  await expect(again).toBeVisible();
  // The road’s own button, where there is one, comes a moment later and moves this one.
  await page.waitForTimeout(600);
  // Left of its middle, where the letter M comes; the middle falls between two keys.
  await doublePress(page, again, true, { across: 0.3 });
  expect(await doubleTap(page)).toEqual(['Next run', 'key M']);
  await expect(listening(page)).toBeVisible();
  await expect(copied(page)).toHaveText('Your copy appears here');
});

test('a double tap on Begin leaves a new letter’s card there', async ({ page }) => {
  await page.setViewportSize(SMALL);
  await signedIn(page, []);
  await watchTaps(page);
  await page.goto('/signal-tower?open=koch');
  await doublePress(page, page.getByRole('button', { name: 'Begin' }), true);
  expect(await doubleTap(page)).toEqual(['Begin', 'I’ve got it']);
  await expect(page.getByText('This is K.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Which one was it/ })).toHaveCount(0);
});

// What the guard must not take: a quick player’s right first letter.
test.describe('the first letter of a run is still taken', () => {
  /** A run of six letters whose first is `FIRST`. Returns Begin’s spot, once Begin is tapped. */
  async function begin(page: Page) {
    await page.setViewportSize(PIXEL);
    await signedIn(page, [], [], SIX);
    await listenForMorse(page);
    await page.addInitScript(() => (Math.random = () => 0));
    await watchTaps(page);
    await page.goto('/signal-tower?open=koch');
    const button = page.getByRole('button', { name: 'Begin' });
    const box = await button.boundingBox();
    if (!box) throw new Error('no Begin');
    const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await page.touchscreen.tap(...spot);
    return spot;
  }

  /** `FIRST` was the right one: the run’s sound began with its code. */
  async function wasPlayed(page: Page) {
    const wpm = parseInt(await page.locator('.lesson__speed').innerText(), 10);
    const code = characters.items.find((c) => c.data.char === FIRST)?.data.code;
    await expect.poll(async () => (await morseRuns(page, 1.2 / wpm))[0]?.[0]).toBe(code);
  }

  test('by finger, half a second after Begin, where Begin was too', async ({ page }) => {
    const spot = await begin(page);
    await pastDoubleTap(page);
    await page.locator('.lesson__pad').getByRole('button', { name: FIRST, exact: true }).tap();
    await expect(copied(page)).toHaveText(FIRST);
    // The spot itself is free again: a letter lies there.
    await pastDoubleTap(page);
    await page.touchscreen.tap(...spot);
    const taps = await page.evaluate(() => (window as unknown as { __taps: Tap[] }).__taps);
    const under = taps.at(-1)?.on ?? '';
    expect(under).toMatch(/^key [A-Z]$/);
    await expect(copied(page)).toHaveText(FIRST + under.slice(4));
    await wasPlayed(page);
  });

  test('by key, at once', async ({ page }) => {
    await begin(page);
    await page.keyboard.press(FIRST);
    await expect(copied(page)).toHaveText(FIRST);
    await wasPlayed(page);
  });
});
