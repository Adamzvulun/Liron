import type { Page } from '@playwright/test';
import { expect, pastDoubleTap } from './fixtures.ts';
import { deckWord } from './fake-supabase.ts';
import pack from '../../content/arabic/hear-sentences.json' with { type: 'json' };

// Hear it’s made-up round (#504), for the specs that play it.
// Made-up deck-like sentences under the ids of the first four
// sentences of the list (content/arabic/hear-sentences.json), not the deck's own.
export const IDS = (pack.items[0]?.data.sentences ?? [])
  .filter((s) => s.chapter <= 3)
  .map((s) => s.deck);
export const TEXT = ['أنا جاهز اليوم', 'لا مش هلأ والله', 'وين رايح هلق', 'شو بدك تاكل'];
export const ENGLISH = [
  'I am ready today',
  'not now by God',
  'where are you going',
  'what do you eat',
];
export const ROWS = IDS.map((id, i) => ({
  ...deckWord(i + 1, TEXT[i] ?? '', ENGLISH[i] ?? ''),
  item_id: id,
}));

/** A whole round from the echo well to its result, the first meaning picked each time. */
export async function playHear(page: Page) {
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Hear sentences' }).click();
  for (let i = 0; i < 4; i++) {
    await expect(page.getByText(`Hear it · ${i + 1} of 4`)).toBeVisible();
    const meanings = page.getByRole('group', { name: 'Meanings' });
    await expect(meanings.getByRole('button').first()).toBeEnabled();
    await pastDoubleTap(page);
    await meanings.getByRole('button').first().click();
    const said = (await meanings.locator('.is-right').textContent()) ?? '';
    const bank = page.getByRole('group', { name: 'Words' });
    for (const w of (TEXT[ENGLISH.indexOf(said)] ?? '').split(' '))
      await bank.getByRole('button', { name: w, exact: true }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Hear it · done')).toBeVisible();
}
