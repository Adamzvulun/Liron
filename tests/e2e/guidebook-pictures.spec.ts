import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The Guidebook's pictures (the-guide.md §3.5; #976).
const TILES = [
  'Finding your way',
  'The Notice Board',
  'The Market',
  'Your House',
  'The Fellowship',
  'The Arena',
  'The Signal Tower',
  'The Caravanserai',
];

/** Waits until the picture is here: a lazy one only comes once it is on screen. */
async function loaded(img: Locator) {
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
}

test('every tile of the city and the guilds, and its page, has its picture', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.goto('/guidebook');
  const contents = page.getByRole('navigation', { name: 'Pages' });
  for (const name of TILES) {
    const tile = contents.getByRole('button', { name, exact: true }).locator('img');
    await expect(tile).toHaveAttribute('alt', '');
    await loaded(tile);
  }
  await contents.getByRole('button', { name: 'Your House' }).click();
  const shown = page.getByRole('article');
  await loaded(shown.locator('.guidebook__picture'));
  const parts = shown.locator('.guidebook__parts img');
  await expect(parts).toHaveCount(4);
  for (const part of await parts.all()) await loaded(part);
});
