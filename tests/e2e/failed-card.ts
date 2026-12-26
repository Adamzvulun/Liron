import type { Page } from '@playwright/test';
import { expect } from './fixtures.ts';

/** The way on from a screen that couldn’t load what it needs (#1311). */
export const tryAgain = (page: Page) =>
  page.getByRole('button', { name: 'Try again', exact: true });

/** That screen's card, announced: what it couldn't do, “Try again”, and no word of reloading. */
export async function expectFailedCard(page: Page, sentence: string) {
  // First the screen did fail, then what it offers.
  await expect(page.getByText(sentence)).toBeVisible();
  await expect(tryAgain(page)).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: sentence })).toContainText(
    new RegExp(`${sentence}\\s*Check your connection\\.`),
  );
  await expect(page.getByText(/reload the page/)).toHaveCount(0);
}
