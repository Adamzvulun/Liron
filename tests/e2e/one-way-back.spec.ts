import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// One way back at a time, one step up (#996).
for (const [hall, station, name, inside] of [
  ['/signal-tower', 'koch', '← Tower hall', 'Signal Tower'],
  ['/caravanserai', 'lesson', '← Courtyard', 'Caravanserai'],
] as const)
  test(`${inside}: a lesson leads back to the hall, and the hall to the square`, async ({
    page,
  }) => {
    await signedIn(page);
    await page.goto(`${hall}?open=${station}`);
    const ways = page.getByRole('main').getByText(/^← /);
    await expect(ways).toHaveText([name]);
    expect((await ways.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name }).click();

    await expect(ways).toHaveText(['← Back to the square']);
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL('/');
  });
