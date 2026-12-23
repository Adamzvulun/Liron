import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Maknuune's CC BY-SA 4.0 asks for the source, the license and the changes (#780, ADR 0065).
test('Settings credit Maknuune and its license', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Credits' }).click();
  const credits = page.getByRole('main');
  await expect(credits.getByRole('link', { name: 'Maknuune' })).toHaveAttribute(
    'href',
    'https://sites.google.com/nyu.edu/palestine-lexicon',
  );
  await expect(credits.getByRole('link', { name: 'CC BY-SA 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by-sa/4.0/',
  );
  await expect(credits).toContainText(
    'The Arabic word path after chapter 113 uses Maknuune, an open dictionary of Palestinian Arabic by Dibas, Khairallah, Habash, Sadi, Sairafy, Sarabta and Ardah (WANLP 2022), under CC BY-SA 4.0: filtered, ranked and reformatted (the ranking counts words in the Levanti dataset), and read by a made voice.',
  );
  await expect(credits).toContainText(
    'The fonts are Rakkas, Cinzel, Alegreya Sans, Noto Naskh Arabic and Noto Sans Hebrew, under the SIL Open Font License.',
  );
  await expect(page).toHaveTitle('Settings – Waymark');
  // #1001: WCAG 2.5.8 asks for 24 px to tap.
  for (const name of ['Maknuune', 'CC BY-SA 4.0']) {
    const box = await credits.getByRole('link', { name }).boundingBox();
    expect(box?.height, name).toBeGreaterThanOrEqual(24);
  }
});
