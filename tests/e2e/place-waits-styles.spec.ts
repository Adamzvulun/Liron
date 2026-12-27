import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { fromTheSquare } from './opening.ts';

// A place's styles that never come hold it back as its code does (#1204).
test('a place whose stylesheet is late says so, and still opens', async ({ page }) => {
  let come = () => {};
  const held = new Promise<void>((done) => (come = done));
  await page.route('**/assets/placeViews*.css', async (route) => {
    await held;
    await route.continue();
  });
  await signedIn(page);
  await page.clock.install();
  const asked = page.waitForRequest('**/assets/placeViews*.css');
  await fromTheSquare(page, '/arena');
  await asked;
  const line = page.getByRole('status').filter({ hasText: 'Opening the gates…' });
  await expect(line).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(line).toContainText('This is taking longer than it should.');
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).not.toBeFocused();
  await again.focus();
  come();
  await expect(page.getByText(/Friends challenge each other here/)).toBeVisible();
  await expect(again).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'The Arena' })).toBeFocused();
});
