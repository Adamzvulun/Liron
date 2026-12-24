import type { Page } from '@playwright/test';
import { test } from './fixtures.ts';

/** The bar's button on a computer (#1010): "Quests · n" (or "n quests"). */
export const QUESTS_BUTTON = /^(Quests\b\D*\d+|\d+ quests?)$/i;

/** The whole list: a phone's dock leads to the board, a computer's bar opens a panel. */
export async function openQuests(page: Page) {
  if (test.info().project.name === 'phone') {
    await page
      .getByRole('navigation', { name: 'Places' })
      .getByRole('link', { name: 'Quests' })
      .click();
  } else await page.getByRole('button', { name: QUESTS_BUTTON }).click();
}
