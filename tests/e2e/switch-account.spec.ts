import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { fakeSession, KEEPER_ID, signedIn } from './fake-supabase.ts';

// Switching between the learning account and the keeper's account in one tap (#925).
const keeperToken = fakeSession(KEEPER_ID).access_token;

const KEPT = 'waymark-other-account';
const CURRENT = 'sb-127-auth-token';

test('switches to the other account and back, and forgetting removes it', async ({ page }) => {
  await signedIn(page);
  await page.addInitScript(
    ([key, token, id]) => {
      if (!sessionStorage.getItem('kept-seeded')) {
        localStorage.setItem(
          key,
          JSON.stringify({
            userId: id,
            name: 'Keeper',
            access_token: token,
            refresh_token: 'r-keeper',
          }),
        );
        sessionStorage.setItem('kept-seeded', '1');
      }
    },
    [KEPT, keeperToken, KEEPER_ID] as const,
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  const toKeeper = page.getByRole('button', { name: 'Switch to Keeper' });
  await expect(toKeeper).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // Null while the page is reloading.
  const who = () =>
    page
      .evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.user?.id, CURRENT)
      .catch(() => null);

  // Held, so the row can be read while the switch runs.
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/auth/v1/user', async (route) => {
    await held;
    await route.fallback();
  });
  await toKeeper.click();
  await expect(toKeeper).toHaveAccessibleDescription('Switching…');
  answer();
  // The page starts afresh as the keeper; Adam is now the one kept.
  await expect.poll(who).toBe(KEEPER_ID);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const back = page.getByRole('button', { name: 'Switch to Adam' });
  await expect(back).toBeVisible();

  await back.click();
  await expect.poll(who).toBe(fakeSession().user.id);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  // The fake database names every player Adam, so the keeper kept on the way back has his name.
  await expect(page.getByRole('button', { name: 'Switch to Adam' })).toBeVisible();
  await page.getByRole('button', { name: 'Forget Adam' }).click();
  // The keyboard goes on from the row that took its place.
  await expect(page.getByRole('button', { name: 'Another account' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Switch to Adam' })).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEPT)).toBeNull();
});

test('a refused switch says why on the row in its place, which takes the keyboard', async ({
  page,
}) => {
  await signedIn(page);
  await page.addInitScript(
    ([key, token, id]) => {
      localStorage.setItem(
        key,
        JSON.stringify({ userId: id, name: 'Keeper', access_token: token, refresh_token: 'r' }),
      );
    },
    [KEPT, keeperToken, KEEPER_ID] as const,
  );
  await page.route('**/auth/v1/user', (route) =>
    route.request().headers().authorization === `Bearer ${keeperToken}`
      ? route.fulfill({ status: 403, json: { code: 'bad_jwt', msg: 'refused' } })
      : route.fallback(),
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  const row = page.getByRole('button', { name: 'Another account' });
  await expect(page.getByText('That account needs you to sign in again.')).toBeVisible();
  // Focus reads the line out: it is the row's description.
  await expect(row).toBeFocused();
  await expect(row).toHaveAccessibleDescription('That account needs you to sign in again.');
});

test('signing out leaves the other account kept', async ({ page }) => {
  await signedIn(page);
  await page.addInitScript(
    ([key, token, id]) => {
      localStorage.setItem(
        key,
        JSON.stringify({ userId: id, name: 'Keeper', access_token: token, refresh_token: 'r' }),
      );
    },
    [KEPT, keeperToken, KEEPER_ID] as const,
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/welcome\//);
  expect(
    await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.userId, KEPT),
  ).toBe(KEEPER_ID);
});

test('"Sign in to another account" keeps this one and opens sign-in', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Another account' }).click();
  await page.getByRole('button', { name: 'Sign in to another account' }).click();
  await expect(page).toHaveURL(/\/login/);
  const [current, kept] = await page.evaluate(
    ([c, k]) => [localStorage.getItem(c), localStorage.getItem(k)],
    [CURRENT, KEPT],
  );
  expect(current).toBeNull();
  expect(JSON.parse(kept ?? 'null')).toMatchObject({
    userId: fakeSession().user.id,
    refresh_token: fakeSession().refresh_token,
  });
});
