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

/** Every address in the tab’s history, as the browser holds it. */
const entries = (page: Page) => page.evaluate(() => navigation.entries().map((e) => e.url ?? ''));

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
  // The first check of the link fails: it stays in the address, and a reload takes it in (#1894).
  let busy = true;
  await page.route('**/auth/v1/user', (route) => {
    if (!busy || route.request().method() !== 'GET') return route.fallback();
    busy = false;
    return route.fulfill({ status: 503, json: {} });
  });
  // A page before the link, so there is history to go back through.
  await page.goto('/welcome/');
  await page.goto(`/${emailLinkFragment('invite')}`);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveURL(/#access_token=/);
  await page.reload();
  await expect(asks(page)).toBeVisible();
  // Then no entry holds its token, and none was added (#1894).
  expect(await entries(page)).toEqual([
    expect.stringMatching(/\/welcome\/$/),
    expect.stringMatching(/\/#$/),
  ]);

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

  // Back passes the link by.
  await page.goBack();
  await expect(page).toHaveURL(/\/welcome\/$/);

  // A new link asks, and Sign out is the way out of it: no ask is left behind.
  const next = await newTab(page);
  await next.goto(`/${emailLinkFragment('recovery').replace('.c2ln', '.bmV4dA')}`);
  await isAsked(next);
  await next.getByRole('button', { name: 'Sign out' }).click();
  await expect(next).toHaveURL(/\/welcome\//);
  await next.goto('/');
  await expect(next).toHaveURL(/\/welcome\//);
});
