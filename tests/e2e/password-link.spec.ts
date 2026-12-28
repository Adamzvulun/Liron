import type { Page } from '@playwright/test';
import { expect, test, watchForCrashes } from './fixtures.ts';
import {
  emailLinkFragment,
  fakeSession,
  fakeSupabase,
  KEEPER_ID,
  PASSWORD,
  signedIn,
} from './fake-supabase.ts';

// An emailed invite or reset link ends with its password (#1797): a reload doesn't lose it, a
// link that failed doesn't ask later, and once set it isn't asked again.

const asks = (page: Page) => page.getByRole('heading', { name: 'Set your password' });
// Only a signed-in square has it.
const square = (page: Page) => page.getByRole('link', { name: 'Settings', exact: true });

/** The page has settled, and it asks for the password. */
async function isAsked(page: Page) {
  await expect(asks(page).or(square(page)).first()).toBeVisible();
  await expect(asks(page)).toBeVisible();
}

/** The page has settled, and it is the square. */
async function isNotAsked(page: Page) {
  await expect(asks(page).or(square(page)).first()).toBeVisible();
  await expect(asks(page)).toHaveCount(0);
  await expect(square(page)).toBeVisible();
}

async function save(page: Page) {
  await page.getByLabel('New password', { exact: true }).fill('a long new password');
  await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  await page.getByRole('button', { name: 'Save new password' }).click();
}

async function signIn(page: Page) {
  await page.getByLabel('Email').fill('adam@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** Another tab of the same browser: the same storage, the same fake services, nothing seeded. */
async function newTab(page: Page, passwordUpdates: unknown[] = []) {
  const tab = await page.context().newPage();
  watchForCrashes(tab);
  await fakeSupabase(tab, passwordUpdates);
  return tab;
}

test('a reload on “Set your password” still asks, in another tab too, until it is set', async ({
  page,
}) => {
  await fakeSupabase(page);
  // In this tab the save fails.
  await page.route('**/auth/v1/user', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 500, json: {} })
      : route.fallback(),
  );
  await page.goto(`/${emailLinkFragment('invite')}`);
  await expect(asks(page)).toBeVisible();

  await page.reload();
  await isAsked(page);
  await expect(page.getByText('Enter a new password for adam@example.com.')).toBeVisible();

  await save(page);
  await expect(page.getByText('Couldn’t save the password. Try again.')).toBeVisible();
  await page.reload();
  await isAsked(page);

  const updates: unknown[] = [];
  const other = await newTab(page, updates);
  // A place kept as a bookmark is no way past.
  await other.goto('/signal-tower');
  await expect(
    asks(other)
      .or(other.getByRole('tablist', { name: 'Rooms' }))
      .first(),
  ).toBeVisible();
  await expect(asks(other)).toBeVisible();
  await save(other);
  await expect(asks(other)).toHaveCount(0);
  expect(updates).toEqual([expect.objectContaining({ password: 'a long new password' })]);

  await page.reload();
  await isNotAsked(page);
});

test('another account’s link: a reload still asks for that account’s password, and no other’s', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  await isNotAsked(page);

  const link = await newTab(page);
  // Its own address, so the screen says whose password it wants.
  await link.route('**/auth/v1/user', (route) => {
    const token = route.request().headers().authorization?.split('.')[1] ?? '';
    const { sub } = JSON.parse(Buffer.from(token, 'base64url').toString()) as { sub?: string };
    return sub === KEEPER_ID
      ? route.fulfill({ json: { ...fakeSession(sub).user, email: 'keeper@example.com' } })
      : route.fallback();
  });
  const reloaded = page.waitForEvent('load'); // Adam's tab hears of it and starts afresh
  await link.goto(`/${emailLinkFragment('invite', KEEPER_ID)}`);
  await reloaded;
  await expect(asks(link)).toBeVisible();

  await link.reload();
  await isAsked(link);
  await expect(link.getByText('Enter a new password for keeper@example.com.')).toBeVisible();

  // That account is set aside, not signed out, and Adam signs in by hand.
  await isNotAsked(page);
  await square(page).click();
  await page.getByRole('button', { name: 'Another account' }).click();
  await page.getByRole('button', { name: 'Sign in to another account' }).click();
  await expect(page).toHaveURL(/\/login/);
  await signIn(page);
  await isNotAsked(page);
  await page.reload();
  await isNotAsked(page);
});

test('a link that failed: signing in by hand opens the square', async ({ page }) => {
  await fakeSupabase(page);
  const USER = '**/auth/v1/user';
  await page.route(USER, (route) =>
    route.fulfill({ status: 403, json: { code: 'bad_jwt', error_code: 'bad_jwt', msg: 'bad' } }),
  );
  await page.goto(`/${emailLinkFragment('recovery')}`);
  await signIn(page);
  await isNotAsked(page);
  // Nor the next time the app is opened, with the service well again.
  await page.unroute(USER);
  await page.goto('/');
  await isNotAsked(page);
});

test('once the password is set, Back and a reload don’t ask again; a new link does', async ({
  page,
}) => {
  await fakeSupabase(page);
  // A page to go back to, however the app treats the link's own entry.
  await page.goto('/welcome/');
  await page.goto(`/${emailLinkFragment('recovery')}`);
  await save(page);
  await isNotAsked(page);

  await page.goBack();
  await page.reload();
  // Wherever Back leads: the square, or the page from before the link.
  const before = page.getByRole('navigation', { name: 'Top' });
  await expect(asks(page).or(square(page)).or(before).first()).toBeVisible();
  await expect(asks(page)).toHaveCount(0);

  const next = await newTab(page);
  // Another token than the first link's.
  await next.goto(`/${emailLinkFragment('recovery').replace('.c2ln', '.bmV4dA')}`);
  await isAsked(next);
});
