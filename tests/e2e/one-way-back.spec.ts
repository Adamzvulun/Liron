import { expect, test, pastDoubleTap } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// One way back at a time, one step up (#996).
for (const [hall, station, name, inside, out] of [
  ['/signal-tower', 'koch', '← Tower hall', 'Signal Tower', '← Square'],
  ['/caravanserai', 'lesson', '← Caravanserai', 'Caravanserai', '← Square'],
] as const)
  test(`${inside}: a lesson leads back to the hall, and the hall to the square`, async ({
    page,
  }) => {
    await signedIn(page);
    await page.goto(`${hall}?open=${station}`);
    const ways = page.getByRole('main').getByText(/^← /).filter({ visible: true });
    await expect(ways).toHaveText([name]);
    expect((await ways.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name }).click();

    await expect(ways).toHaveText([out]);
    // It lies where the step back was.
    await pastDoubleTap(page);
    await page.getByRole('link', { name: out }).click();
    await expect(page).toHaveURL('/');
  });
