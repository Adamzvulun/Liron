import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, pastDoubleTap } from './fixtures.ts';

// The coffee corner's Say it cards, for the specs that record there.

/** Chromium's fake microphone (a beep), allowed without a prompt: `test.use(fakeMic)`. */
export const fakeMic = {
  permissions: ['microphone'],
  launchOptions: onChromium({
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--disable-best-effort-tasks', // as in playwright.config.ts, which this replaces
    ],
  }),
};

/**
 * What the microphone hears from here on, until the page is loaded again: a made voice (a tone in
 * bursts), or nothing at all after `hush`. Chromium's fake beeps only now and then, so most short
 * takes of it hold no sound and the silence check (#1793) would rightly send nothing.
 */
export const voice = (page: Page) =>
  page.evaluate(() => {
    let context: AudioContext | undefined;
    navigator.mediaDevices.getUserMedia = async () => {
      context ??= new AudioContext();
      await context.resume();
      const tone = context.createOscillator();
      const loud = context.createGain();
      const out = context.createMediaStreamDestination();
      loud.gain.value = 0;
      if (!(window as { quiet?: boolean }).quiet)
        for (let i = 0; i < 240; i++)
          loud.gain.setValueAtTime(i % 2 ? 0 : 0.3, context.currentTime + i / 8);
      tone.connect(loud).connect(out);
      tone.start();
      return out.stream;
    };
  });

/** Nobody speaks into the takes started from now on; `hush(page, false)` speaks again. */
export const hush = (page: Page, quiet = true) =>
  page.evaluate((q) => void Object.assign(window, { quiet: q }), quiet);

/** What a check shows (#1793): a line above the words, the words one by one, what was written. */
// A lesson’s one word names its list “Your word” (#1794).
export const marks = (page: Page) =>
  page.getByRole('list', { name: /^Your (word|phrase, word by word)$/ });
export const understood = (page: Page) => page.getByText(/^\W*Understood\W*$/);
export const notQuite = (page: Page) => page.getByText(/^\W*Not quite yet\W*$/);
export const wrote = (page: Page) => page.getByText(/Groq wrote: /);

/**
 * From the coffee corner to its first Say it card. The take made on the way, while meeting a
 * phrase, is silent: nothing of it is sent, and no question comes of it (#1793).
 */
export async function toSayIt(page: Page) {
  await voice(page);
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  await hush(page);
  // Record comes where “Meet the phrases” was, on a phone: a player’s pause (#1412).
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record yourself' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
  // Long enough for a take sent by itself to have left, before the card goes.
  await pastDoubleTap(page);
  await hush(page, false);
  for (let i = 0; i < 14; i++) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  for (let i = 0; i < 15; i++) {
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Say it · 1 of 15')).toBeVisible();
}

/** One take: Record (or Record again), a player's pause, Stop. */
export async function record(page: Page, name = '● Record yourself') {
  // A second take starts where Stop just was.
  await pastDoubleTap(page);
  await page.getByRole('button', { name }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
}
