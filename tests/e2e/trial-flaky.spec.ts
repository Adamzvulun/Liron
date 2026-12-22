// A trial, never to be merged: shows that `browser (changed specs)` catches a flaky test (#1087).
import { expect, test } from './fixtures.ts';

test('the welcome page opens, except on its fourth repeat', async ({ page }, testInfo) => {
  await page.goto('/welcome/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'One city, every skill you’re after.',
  );
  // Stands in for a flaky test: once in five, and never in a run that doesn't repeat.
  expect(testInfo.repeatEachIndex).not.toBe(3);
});
