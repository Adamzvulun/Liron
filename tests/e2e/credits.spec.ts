import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Maknuune's CC BY-SA 4.0 asks for the source, the license and the changes (#780, ADR 0065).
test('Settings credit Maknuune and its license', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  const credits = page.getByRole('region', { name: 'Credits' });
  await expect(credits.getByRole('link', { name: 'Maknuune' })).toBeVisible();
  await expect(credits.getByRole('link', { name: 'CC BY-SA 4.0' })).toBeVisible();
  await expect(credits).toContainText('filtered, ranked and reformatted');
  await expect(page).toHaveTitle('Settings – Waymark');
  // #1001: WCAG 2.5.8 asks for 24 px to tap.
  for (const link of await credits.getByRole('link').all()) {
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(24);
  }
});
