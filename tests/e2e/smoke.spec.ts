import { expect, test } from './fixtures.ts';

test('fonts load from our own site, not a third party', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (req) => {
    if (!req.url().startsWith('http://localhost')) external.push(req.url());
  });
  await page.goto('/login');
  // Wait for real text first: while the login state loads, nothing is rendered, so no font
  // is requested yet and document.fonts.ready would resolve too early.
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // Not fonts.check(): that is also true for a font nobody declared.
  expect(
    await page.evaluate(() =>
      [...document.fonts].some((f) => /Rakkas/.test(f.family) && f.status === 'loaded'),
    ),
  ).toBe(true);
  expect(external).toEqual([]);
});
