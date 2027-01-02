import type { Page, Route } from '@playwright/test';
import { expect, test, watchForCrashes } from './fixtures.ts';
import { emailLinkFragment, fakeSupabase, PASSWORD } from './fake-supabase.ts';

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

  // A link that can't be checked, and the password instead: its token leaves the address and
  // Back (#1917). A page before it, as above.
  const last = await newTab(page);
  await last.route('**/auth/v1/user', (route) => route.fulfill({ status: 503, json: {} }));
  await last.goto('/welcome/');
  await last.goto(`/${emailLinkFragment('recovery').replace('.c2ln', '.bGFzdA')}`);
  // Until the player signs in, a reload can still take the link in (#1894).
  await expect(last.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(last).toHaveURL(/#access_token=/);
  await last.getByLabel('Email').fill('adam@example.com');
  await last.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await last.getByRole('button', { name: 'Sign in', exact: true }).click();
  await isNotAsked(last);
  await expect(last).not.toHaveURL(/access_token/);
  expect((await entries(last)).filter((url) => url.includes('access_token'))).toEqual([]);
});

// Said on the sign-in page and tried again from there; no answer and 429 are unit tests (#1917).
test('signed out, a link that couldn’t be checked says so, and “Try again” leads on', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'phone', 'the screen decides none of it');
  await fakeSupabase(page);
  // A token the service refuses: said, out of the address, and no “Try again” (#1686).
  const refuse = (route: Route) => route.fulfill({ status: 403, json: { code: 'bad_jwt' } });
  await page.route('**/auth/v1/user', refuse);
  await page.goto(`/${emailLinkFragment('recovery')}`);
  await expect(page.getByText('That email link has expired. Ask for a new one.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page).not.toHaveURL(/access_token/);
  await page.unroute('**/auth/v1/user', refuse);
  await page.goto('/welcome/');
  // First no connection, then a busy service, then it answers.
  let service: 'unreachable' | 'busy' | 'up' = 'unreachable';
  await page.route('**/auth/v1/user', (route) => {
    if (service === 'unreachable') return route.abort();
    if (service === 'busy') return route.fulfill({ status: 503, json: {} });
    return route.fallback();
  });
  await page.goto(`/${emailLinkFragment('recovery')}`);
  // Announced: in a live region. Of the words, only that they speak of the link.
  const said = page
    .getByRole('alert')
    .or(page.getByRole('status'))
    .filter({ hasText: /\blink\b/i });
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(said).toBeVisible();

  service = 'busy';
  await again.focus();
  const answered = page.waitForResponse('**/auth/v1/user');
  await page.keyboard.press('Enter');
  await answered;
  await expect(said).toBeVisible();
  await expect(again).toBeFocused();

  service = 'up';
  // Enter alone, nothing focused anew: only a keyboard still on “Try again” gets on. Repeated,
  // since a press while the last check is still being read does nothing.
  await expect(async () => {
    await page.keyboard.press('Enter');
    await expect(asks(page)).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await expect(page.getByText('Enter a new password for adam@example.com.')).toBeVisible();
});
