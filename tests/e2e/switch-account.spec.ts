import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { emailLinkFragment, fakeSession, KEEPER_ID, PASSWORD, signedIn } from './fake-supabase.ts';
import {
  ADAM,
  besideKeeper,
  CURRENT,
  held,
  KEPT,
  keeperToken,
  REFRESH,
  runOut,
  slowSwitch,
} from './two-accounts.ts';

// Switching between the learning account and the keeper's account in one tap (#925).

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

test('signing out leaves the other account kept, and the next sign-in works', async ({ page }) => {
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
  await page.goto('/login');
  await signsIn(page, KEEPER_ID);
  expect(await held(page)).toEqual([KEEPER_ID, null]);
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
  // Signed back into the account kept: a third person isn’t offered it.
  await signsIn(page, ADAM);
  await page.evaluate((k) => localStorage.removeItem(k), CURRENT);
  await page.goto('/login');
  await signsIn(page, NOAM);
  await expect(page.getByRole('button', { name: /^Switch to/ })).toHaveCount(0);
  await openAnother(page);
  await expect(page.getByRole('button', { name: 'Sign in to another account' })).toBeVisible();
});

// The rarer ways to lose an account or leave one behind (#1111). The third one, Back out of the
// browser's memory, is in switch-account-back.spec.ts.
/** The next password typed on this page signs in the account `id`. */
const signsIn = async (page: Page, id: string) => {
  await page.route(/\/auth\/v1\/token\?grant_type=password/, (route) =>
    route.fulfill({ json: fakeSession(id) }),
  );
  await page.getByLabel('Email').fill('keeper@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
};

/** Sign-in to another account is inside the "Another account" row. */
const openAnother = (tab: Page) => tab.getByRole('button', { name: 'Another account' }).click();
const addAnother = async (tab: Page) => {
  await openAnother(tab);
  await tab.getByRole('button', { name: 'Sign in to another account' }).click();
};

/** A second tab, opened on the square before anything happens in the first. */
const secondTab = async (page: Page, seed: (p: Page) => Promise<unknown>) => {
  const other = await page.context().newPage();
  await seed(other);
  await other.goto('/');
  await expect(other.getByRole('link', { name: 'Settings' })).toBeVisible();
  return other;
};

/** The player turns to that tab and opens Settings, if it still shows the square. */
const opensSettings = async (tab: Page) => {
  await tab.bringToFront();
  const signOut = tab.getByRole('button', { name: 'Sign out' });
  // Pressed again if it misses, as it can on a loaded machine, until Settings is drawn or the tab
  // has left for the signed-out pages.
  await expect(async () => {
    if (/\/(welcome|login)/.test(tab.url())) return;
    if (!(await signOut.isVisible()))
      await tab.getByRole('link', { name: 'Settings' }).click({ timeout: 3000 });
    await expect(signOut).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 15_000 });
};

/** The account changed under that tab, so it has started afresh on the square (#1142): Settings again. */
const looksAgain = async (tab: Page) => {
  await tab.bringToFront();
  await expect(tab).toHaveURL(/:\d+\/$/);
  await opensSettings(tab);
};

test('a second tab doesn’t delete the account this one kept to sign in to another', async ({
  page,
}) => {
  await signedIn(page);
  const other = await secondTab(page, signedIn);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await addAnother(page);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await opensSettings(other);
  expect(await held(page), 'the second tab left the kept account alone').toEqual([null, ADAM]);
  await page.bringToFront();
  await signsIn(page, KEEPER_ID);
  await expect(page.getByRole('button', { name: 'Switch to Adam' })).toBeVisible();
  expect(await held(page)).toEqual([KEEPER_ID, ADAM]);
});

test('after Sign out in a second tab, the next person isn’t offered that account', async ({
  page,
}) => {
  await signedIn(page);
  const other = await secondTab(page, signedIn);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await addAnother(page);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await opensSettings(other);
  await other.getByRole('button', { name: 'Sign out' }).click();
  await expect(other).toHaveURL(/\/welcome\//);
  await page.bringToFront();
  await signsIn(page, NOAM);
  await expect(page.getByRole('button', { name: /^Switch to/ })).toHaveCount(0);
  await openAnother(page);
  await expect(page.getByRole('button', { name: 'Sign in to another account' })).toBeVisible();
});

test('account actions wait while a switch runs', async ({ page }) => {
  await besideKeeper(page);
  await page.goto('/');
  // A password form left open is still there under the switch.
  const password = page.getByRole('button', { name: 'Password', exact: true });
  const answer = await slowSwitch(page, () => password.click());
  await expect(page.getByRole('button', { name: 'Save new password' })).toBeDisabled();
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await expect(signOut).toBeDisabled();
  // Also on a Settings drawn anew.
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(signOut).toBeDisabled();
  await password.click(); // drawn anew, the form is closed
  await expect(page.getByRole('button', { name: 'Save new password' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Forget Keeper' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Delete my account' })).toBeDisabled();
  // Nor is a password sent when the form goes off by some other way than its button.
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes('/auth/v1/user')) sent.push(r.url());
  });
  await page.getByLabel('New password', { exact: true }).fill('a long new password');
  await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  await page.getByLabel('Confirm password', { exact: true }).press('Enter');
  await page.locator('form.settings__form').evaluate((f: HTMLFormElement) => f.requestSubmit());
  await page.waitForTimeout(500); // a save would be on its way by now
  expect(sent).toEqual([]);
  answer();
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
});

// The second tab's Settings was drawn before the first acted: it must not stay what was true then.
test('a second tab left on Settings doesn’t overwrite the kept account', async ({ page }) => {
  await signedIn(page);
  const other = await secondTab(page, signedIn);
  await page.goto('/');
  await opensSettings(other);
  await page.bringToFront();
  await page.getByRole('link', { name: 'Settings' }).click();
  await addAnother(page);
  await signsIn(page, KEEPER_ID);
  await looksAgain(other);
  await expect(other.getByRole('button', { name: 'Another account' })).toHaveCount(0);
  await other.getByRole('button', { name: 'Switch to Adam' }).click();
  await expect.poll(() => held(other).catch(() => null)).toEqual([ADAM, KEEPER_ID]);
});

// What a switch or an add from that tab keeps is the name it shows: never the last account's (#1111).
test('a second tab keeps no other account’s name when its profile fails to load', async ({
  page,
}) => {
  await besideKeeper(page);
  const other = await secondTab(page, besideKeeper);
  await other.route('**/rest/v1/profiles*', async (route) => {
    const token = route.request().headers().authorization?.split('.')[1] ?? '';
    if (JSON.parse(Buffer.from(token, 'base64url').toString() || '{}').sub !== KEEPER_ID)
      return route.fallback();
    await route.abort();
  });
  await page.goto('/');
  await opensSettings(other);
  await page.bringToFront();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
  await looksAgain(other);
  await other.waitForTimeout(1000); // its profile is read: no screen shows it in every case
  await other.getByRole('button', { name: 'Switch to Adam' }).click();
  await expect.poll(() => held(other).catch(() => null)).toEqual([ADAM, KEEPER_ID]);
  const keptName = () =>
    other.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').name, KEPT).catch(() => null);
  await expect.poll(keptName).toBe(''); // the page is reloading
});

test('Sign out in a tab that hasn’t heard of a switch leaves the other account signed in', async ({
  page,
}) => {
  await besideKeeper(page);
  const other = await secondTab(page, besideKeeper);
  // This tab hears of nothing from other tabs.
  await page.addInitScript(() => Reflect.deleteProperty(window, 'BroadcastChannel'));
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await expect(signOut).toBeVisible();
  await opensSettings(other);
  await other.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => held(other).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
  const fresh = page.waitForEvent('load');
  await signOut.click();
  await fresh;
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  expect(await held(page)).toEqual([KEEPER_ID, ADAM]);
});

// Another account’s emailed link, opened where Adam is signed in (#1142).
test('another account’s link asks for its password beside Adam’s open tab, also when that speaks first', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  const link = await page.context().newPage();
  await signedIn(link);
  const saved: (string | undefined)[] = [];
  link.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes('/auth/v1/user'))
      saved.push(r.headers().authorization?.split(' ')[1]);
  });
  let answer = () => {};
  const waits = new Promise<void>((done) => (answer = done));
  let asked = false;
  await link.route('**/auth/v1/user', async (route) => {
    asked = true;
    await waits;
    await route.fallback();
  });
  const reloaded = page.waitForEvent('load'); // Adam’s tab hears of it and starts afresh
  await link.goto(`/${emailLinkFragment('recovery', KEEPER_ID)}`);
  await expect.poll(() => asked).toBe(true);
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await page.waitForTimeout(500); // nothing on the screen shows that it was heard
  await link.bringToFront();
  // Nobody is shown until the link has answered: Adam must not be asked for a password.
  await expect(link.getByRole('heading', { name: 'Set your password' })).toHaveCount(0);
  answer();
  await reloaded;
  await expect.poll(() => held(link).catch(() => null)).toEqual([KEEPER_ID, null]);
  await link.waitForTimeout(500); // a page that started afresh would have dropped the step
  await expect(link.getByRole('heading', { name: 'Set your password' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Set your password' })).toHaveCount(0);
  await link.getByLabel('New password', { exact: true }).fill('a long new password');
  await link.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  await link.getByRole('button', { name: 'Save new password' }).click();
  await expect(link.getByRole('link', { name: 'Settings' })).toBeVisible();
  const subs = saved.map((t) =>
    JSON.parse(Buffer.from(t?.split('.')[1] ?? '', 'base64url').toString()),
  );
  expect(subs).toEqual([expect.objectContaining({ sub: KEEPER_ID })]);
});

// An invite link tells the other tabs nothing of its own, unlike a reset link. Played without Web
// Locks, where auth-js takes the link in as the page opens (#1431).
test('another account’s invite link asks for its password beside Adam’s open tab, without Web Locks', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  const link = await page.context().newPage();
  await signedIn(link);
  await link.addInitScript(() => void Reflect.deleteProperty(Navigator.prototype, 'locks'));
  const saved: (string | undefined)[] = [];
  link.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes('/auth/v1/user'))
      saved.push(r.headers().authorization?.split(' ')[1]);
  });
  const reloaded = page.waitForEvent('load'); // Adam’s tab hears of it and starts afresh
  await link.goto(`/${emailLinkFragment('invite', KEEPER_ID)}`);
  await reloaded;
  await expect(link.getByRole('heading', { name: 'Set your password' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Set your password' })).toHaveCount(0);
  await link.getByLabel('New password', { exact: true }).fill('a long new password');
  await link.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  await link.getByRole('button', { name: 'Save new password' }).click();
  await expect(link.getByRole('link', { name: 'Settings' })).toBeVisible();
  const subs = saved.map((t) =>
    JSON.parse(Buffer.from(t?.split('.')[1] ?? '', 'base64url').toString()),
  );
  expect(subs).toEqual([expect.objectContaining({ sub: KEEPER_ID })]);
});

test('a name typed in a second tab is not saved into the account switched to', async ({ page }) => {
  await besideKeeper(page);
  const other = await secondTab(page, besideKeeper);
  await page.goto('/');
  await opensSettings(other);
  const saved: unknown[] = [];
  other.on('request', (r) => {
    if (r.method() === 'PATCH' && r.url().includes('/rest/v1/profiles'))
      saved.push(r.postDataJSON());
  });
  const name = other.getByRole('button', { name: 'Name', exact: true });
  await name.click();
  const field = other.getByLabel('Your name');
  await field.fill('Typed for Adam');
  await page.bringToFront();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
  await looksAgain(other);
  await other.getByRole('heading', { name: 'Settings' }).click(); // leaving a field saves it
  await other.waitForTimeout(500); // a save would be on its way by now
  expect(saved).toEqual([]);
  await name.click(); // the page is drawn anew for the new account, its rows closed
  await expect(field).not.toHaveValue('Typed for Adam');
});

test('a kept session the service no longer knows is dropped, and Adam stays', async ({ page }) => {
  await besideKeeper(page);
  const other = await secondTab(page, besideKeeper);
  await page.goto('/');
  // The refusal ends Adam's session too, for as long as putting it back takes: held here.
  let asked = false;
  let putBack = () => {};
  const slow = new Promise<void>((done) => (putBack = done));
  let left = 0;
  other.on('framenavigated', () => left++);
  await page.route('**/auth/v1/user', async (route) => {
    const token = route.request().headers().authorization?.split('.')[1] ?? '';
    if (JSON.parse(Buffer.from(token, 'base64url').toString() || '{}').sub !== KEEPER_ID) {
      asked = true;
      await slow;
      return route.fallback();
    }
    await route.fulfill({
      status: 403,
      json: { error_code: 'session_not_found', msg: 'Session not found' },
    });
  });
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => asked).toBe(true);
  await other.waitForTimeout(1000); // the other tab has heard: it must not take it for a sign-out
  putBack();
  await expect(
    page.getByText('Keeper needs to sign in again. Choose Another account to sign in.'),
  ).toBeVisible();
  // Focus reads the line out: it is the row’s description.
  const row = page.getByRole('button', { name: 'Another account' });
  await expect(row).toBeFocused();
  await expect(row).toHaveAccessibleDescription(
    'Keeper needs to sign in again. Choose Another account to sign in.',
  );
  expect(await held(page)).toEqual([ADAM, null]);
  await other.waitForTimeout(500); // and hears that Adam is back
  await expect(other.getByRole('link', { name: 'Settings' })).toBeVisible();
  expect(left).toBe(0);
});

test('an emailed link ends the kept copy, also when left before saving', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await addAnother(page);
  await expect(page).toHaveURL(/\/login/);
  await page.goto(`/${emailLinkFragment('recovery')}`);
  await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
  await expect.poll(() => held(page)).toEqual([ADAM, null]);
});

test('a switch that fails after Settings was left and reopened offers Keeper again', async ({
  page,
}) => {
  await besideKeeper(page);
  await page.goto('/');
  const answer = await slowSwitch(page);
  const button = page.getByRole('button', { name: /^Switch to/ });
  const status = page.locator('.settings__row', { has: button }).getByRole('status');
  // The pressed button keeps the focus, though it takes no press meanwhile.
  await expect(button).toBeFocused();
  await expect(button).toBeDisabled();
  await expect(status).toHaveText('Switching…');
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(status).toHaveText('Switching…');
  // Nothing else about the account takes a press meanwhile.
  await expect(page.getByRole('button', { name: 'Another account' })).toHaveCount(0);
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await expect(signOut).toBeDisabled();
  await button.click({ force: true }); // a press that gets through does nothing
  await signOut.click({ force: true });
  answer('offline');
  await expect(button).toHaveText('Switch to Keeper');
  await expect(button).toBeEnabled();
  await expect(status).not.toHaveText('Switching…');
  expect(await held(page)).toEqual([ADAM, KEEPER_ID]);
  // And it still works, once the network does.
  await page.unroute('**/auth/v1/user');
  await signedIn(page);
  await button.click();
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
});

const NOAM = '00000000-0000-0000-0000-000000000003';

/** The sign-ins this page ends at the service: [scope, whose]. */
const endsAtService = (page: Page) => {
  const ended: [string | null, string][] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.pathname !== '/auth/v1/logout') return;
    const token = r.headers().authorization?.split('.')[1] ?? '';
    const { sub } = JSON.parse(Buffer.from(token, 'base64url').toString() || '{}');
    ended.push([url.searchParams.get('scope'), sub]);
  });
  return ended;
};

/**
 * A tab waits 5 s for another tab’s switch before it goes on alone. That wait is played on the
 * pages’ clock (`page.clock.install()` first), half a second at a time until the tab has moved on:
 * one long jump would also pass the 10 s a request is given.
 */
const afterTheWait = (tab: Page, movedOn: () => Promise<void>) => {
  let played = 0;
  // At most 6 s of jumps; a wait much over 13 s still fails.
  return expect(async () => {
    if (played < 6000) await tab.clock.runFor(500);
    played += 500;
    await movedOn();
  }).toPass({ intervals: [100], timeout: 8000 });
};

const signOutThere = async (tab: Page) => {
  await opensSettings(tab);
  await tab.getByRole('button', { name: 'Sign out' }).click();
  await afterTheWait(tab, () => expect(tab).toHaveURL(/\/welcome\//, { timeout: 100 }));
};

const noamSignsInThere = async (tab: Page) => {
  await signOutThere(tab);
  await tab.goto('/login');
  await signsIn(tab, NOAM);
};

// A switch answered very late must not put anyone into the other account (#1179).
test('a switch answered after someone else signed in in a second tab is dropped', async ({
  page,
}) => {
  await page.clock.install();
  await besideKeeper(page);
  const other = await secondTab(page, besideKeeper);
  await page.goto('/');
  const answer = await slowSwitch(page);
  const ended = endsAtService(page);
  await noamSignsInThere(other);
  await page.bringToFront();
  answer();
  // The first tab has dealt with the answer once it has ended the sign-in, or (old code) stored it.
  await expect
    .poll(async () => ended.length > 0 || (await held(page).catch(() => [null]))[0] === KEEPER_ID)
    .toBe(true);
  await expect.poll(() => held(page).catch(() => null)).toEqual([NOAM, null]);
  expect(ended).toEqual([['local', KEEPER_ID]]);
  await expect(other.getByRole('button', { name: /^Switch to/ })).toHaveCount(0);
});

// auth-js drops the stored session on this refusal, whoever's it is by then.
test('a switch refused after someone else signed in leaves them signed in', async ({ page }) => {
  await page.clock.install();
  await besideKeeper(page);
  const other = await secondTab(page, besideKeeper);
  await page.goto('/');
  let asked = false;
  let refuse = () => {};
  const slow = new Promise<void>((done) => (refuse = done));
  await page.route('**/auth/v1/user', async (route) => {
    asked = true;
    await slow;
    await route.fulfill({
      status: 403,
      json: { error_code: 'session_not_found', msg: 'Session not found' },
    });
  });
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => asked).toBe(true);
  await noamSignsInThere(other);
  await page.bringToFront();
  const fresh = page.waitForEvent('load');
  refuse();
  await fresh;
  expect(await held(page)).toEqual([NOAM, null]);
});

test('reloading in the middle of a switch keeps both accounts', async ({ page }) => {
  await besideKeeper(page);
  await page.goto('/');
  await slowSwitch(page); // never answered
  // Already on the device while it waits: a tab that is killed runs nothing on its way out.
  expect(await held(page)).toEqual([ADAM, KEEPER_ID]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Switch to Keeper' })).toBeVisible();
  expect(await held(page)).toEqual([ADAM, KEEPER_ID]);
});

// The usual case after an hour: the kept token has run out, so the switch exchanges it first.
test('switches to an account whose kept token has run out, keeping the new one', async ({
  page,
}) => {
  await besideKeeper(page, runOut());
  await page.route(REFRESH, (route) =>
    route.fulfill({ json: { ...fakeSession(KEEPER_ID), refresh_token: 'r-new' } }),
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
  const token = () =>
    page
      .evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').refresh_token, CURRENT)
      .catch(() => null); // the page is reloading
  await expect.poll(token).toBe('r-new');
});

// A password save ends by storing the session it began with: late, that undid the switch (#1191).
test('a password saved very late doesn’t undo a switch', async ({ page }) => {
  await besideKeeper(page);
  const other = await secondTab(page, besideKeeper);
  await page.goto('/');
  let asked = false;
  let answer = () => {};
  const slow = new Promise<void>((done) => (answer = done));
  await page.route('**/auth/v1/user', async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    asked = true;
    await slow;
    await route.fallback();
  });
  // The next page is slow to come, so this one still runs when the answer arrives.
  let arrive = () => {};
  const next = new Promise<void>((done) => (arrive = done));
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Password', exact: true }).click();
  await page.getByLabel('New password', { exact: true }).fill('a long new password');
  await page.getByLabel('Confirm password', { exact: true }).fill('a long new password');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect.poll(() => asked).toBe(true);
  let leaving = false;
  await page.route(/:\d+\/$/, async (route) => {
    leaving = true;
    await next;
    await route.fallback();
  });
  // Not awaited yet: a click waits for the page load it starts, which only `arrive` lets through.
  const left = page.getByRole('button', { name: 'Switch to Keeper' }).click();
  const onDevice = () => held(other).catch(() => null); // that tab may be starting afresh
  await expect.poll(onDevice).toEqual([KEEPER_ID, ADAM]);
  await expect.poll(() => leaving).toBe(true);
  const answered = page.waitForResponse((r) => r.request().method() === 'PUT');
  answer();
  await answered;
  await other.waitForTimeout(1000); // a write would have landed by now
  await expect.poll(onDevice).toEqual([KEEPER_ID, ADAM]);
  arrive();
  await left;
});
