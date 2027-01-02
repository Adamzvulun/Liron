import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// A place’s picture that never comes (#1686): the screen is still read, used and left.
test('with every picture lost, the square’s signs name the buildings, and a hall opens and is left', async ({
  page,
}) => {
  let lost = 0;
  await page.route(/\/assets\/[^?]+\.avif$/, (route) => {
    lost++;
    return route.abort();
  });
  await signedIn(page);
  await page.goto('/');
  const tower = page.getByRole('link', { name: 'Signal Tower: Morse code by sound and light' });
  for (const name of ['Signal Tower', 'Caravanserai', 'Notice Board', 'Your House', 'Market'])
    await expect(page.getByText(name).filter({ visible: true }).first()).toBeVisible();
  await tower.click();
  await expect(page.getByRole('tab', { name: 'Ground floor' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lessons/ })).toBeVisible();
  await pastDoubleTap(page);
  await page.getByRole('link', { name: /Square/ }).click();
  await expect(tower).toBeVisible();
  expect(lost, 'no picture was asked for').toBeGreaterThan(0);
});
