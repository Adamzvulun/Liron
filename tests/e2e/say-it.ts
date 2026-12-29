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

/** From the coffee corner to its first Say it card, hearing on the way that only that card checks. */
export async function toSayIt(page: Page) {
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  // Meeting a phrase has the recorder but no check.
  // Record comes where “Meet the phrases” was, on a phone: a player’s pause (#1412).
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record yourself' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
  // Long enough for a take sent by itself to have left, before the card goes.
  await pastDoubleTap(page);
  await expect(page.getByRole('button', { name: 'Would they understand me?' })).toBeHidden();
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
