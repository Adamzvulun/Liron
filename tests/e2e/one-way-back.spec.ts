import { expect, test, pastDoubleTap } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// One way back at a time, one step up (#996).
test('Signal Tower: a lesson leads back to the hall, and the hall to the square', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/signal-tower?open=koch');
  const ways = page.getByRole('main').getByText(/^← /).filter({ visible: true });
  await expect(ways).toHaveText(['← Tower hall']);
  expect((await ways.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await page.getByRole('button', { name: '← Tower hall' }).click();

  await expect(ways).toHaveText(['← Square']);
  // It lies where the step back was.
  await pastDoubleTap(page);
  await page.getByRole('link', { name: '← Square' }).click();
  await expect(page).toHaveURL('/');
});
