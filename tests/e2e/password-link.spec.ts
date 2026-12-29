import type { Page } from '@playwright/test';
import { expect, test, watchForCrashes } from './fixtures.ts';
import { emailLinkFragment, fakeSupabase } from './fake-supabase.ts';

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

/** Another tab of the same browser: the same storage, the same fake services, nothing seeded. */
async function newTab(page: Page, passwordUpdates: unknown[] = []) {
  const tab = await page.context().newPage();
  watchForCrashes(tab);
  await fakeSupabase(tab, passwordUpdates);
  return tab;
}

// History and a second tab are the browser’s own; the other rules are unit tests (src/core/auth).
test('“Set your password” stays through a reload and a new tab, and is gone once set, Back too', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the screen decides none of it');
  await fakeSupabase(page);
  // In this tab the save fails.
  await page.route('**/auth/v1/user', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 500, json: {} })
      : route.fallback(),
  );
  // A page before the link, so there is history to go back through.
  await page.goto('/welcome/');
  await page.goto(`/${emailLinkFragment('invite')}`);
  await expect(asks(page)).toBeVisible();

  await page.reload();
  await isAsked(page);
  await expect(page.getByText('Enter a new password for adam@example.com.')).toBeVisible();

  await save(page);
  await expect(page.getByText('Couldn’t save the password. Try again.')).toBeVisible();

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

  // Back to the link's own entry, which auth-js takes in again.
  await page.goBack();
  await expect(page).toHaveURL(/#access_token=/);
  await page.reload();
  await isNotAsked(page);

  // A new link asks, and Sign out is the way out of it: no ask is left behind.
  const next = await newTab(page);
  await next.goto(`/${emailLinkFragment('recovery').replace('.c2ln', '.bmV4dA')}`);
  await isAsked(next);
  await next.getByRole('button', { name: 'Sign out' }).click();
  await expect(next).toHaveURL(/\/welcome\//);
  await next.goto('/');
  await expect(next).toHaveURL(/\/welcome\//);
});
