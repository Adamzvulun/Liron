import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures.ts';

/**
 * From a focused room, facing a piece, with the clock installed: Enter or Space doubled on the
 * panel’s way back leaves the player in the room, and a press a little later opens it (#1194).
 */
export async function doubledOnBack(page: Page, room: Locator, panel: Locator) {
  const back = panel.getByRole('button', { name: 'Back to the room' });
  // Stopped, so a slow runner can’t part the two presses; `runFor` is the pause between others.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  for (const key of ['Enter', 'Space']) {
    await page.clock.runFor(400);
    await page.keyboard.press(key);
    await expect(back).toBeFocused();
    await page.clock.runFor(400);
    await page.keyboard.press(key);
    await page.keyboard.press(key);
    await expect(room).toBeFocused();
    await expect(panel).toHaveCount(0);
  }
  await page.clock.resume();
}
