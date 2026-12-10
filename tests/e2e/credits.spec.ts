import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Maknuune's CC BY-SA 4.0 asks for the source, the license and the changes (#780, ADR 0065).
test('Settings credit Maknuune and its license', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  const credits = page.getByRole('region', { name: 'Credits' });
  await expect(credits.getByRole('link', { name: 'Maknuune' })).toBeVisible();
  await expect(credits.getByRole('link', { name: 'CC BY-SA 4.0' })).toBeVisible();
  await expect(credits).toContainText('filtered, ranked and reformatted');
});
