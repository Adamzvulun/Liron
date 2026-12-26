import type { BrowserContext, Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import {
  FAKE_SUPABASE_URL,
  fakeSession,
  fakeSupabase,
  KEEPER_ID,
  PASSWORD,
  signedIn,
} from './fake-supabase.ts';
import { go } from './play-lesson.ts';
import {
  ADAM,
  besideKeeper,
  besideKeeperInHall,
  CURRENT,
  held,
  REFRESH,
  who,
} from './two-accounts.ts';

// Signing out clears this device first (#1448): it never waits for the network.

/** Far below the 12 s an offline renewal takes to give up, far above what a local removal takes. */
const AT_ONCE = 3000;
const BEA = '00000000-0000-0000-0000-0000000000bb';
const LOGOUT = `${FAKE_SUPABASE_URL}/auth/v1/logout**`;

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** A real service rotates the refresh token at each renewal: the library tells sessions apart by it. */
const renewed = () => ({ ...fakeSession(), refresh_token: 'a-renewed' });

/** The stored access token has run out, as in a tab left for over an hour. */
const expire = (page: Page) =>
  page.evaluate((key) => {
    const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as object;
    localStorage.setItem(key, JSON.stringify({ ...kept, expires_at: 1 }));
  }, CURRENT);

/**
 * A tab of the same browser that runs none of the app: it reads the device's storage whatever the
 * app's tabs are doing, and notes every change of the stored sign-in ('' accounts are null).
 */
async function witness(context: BrowserContext) {
  const tab = await context.newPage();
  await tab.route('**/e2e-witness', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>witness</title>' }),
  );
  await tab.goto('/e2e-witness');
  await tab.evaluate((key) => {
    const writes: (string | null)[] = [];
    Object.assign(window, { writes });
    localStorage.getItem(key); // loads this tab's view, so no change after this is missed
    addEventListener('storage', (e) => {
      if (e.key !== key) return;
      writes.push(e.newValue ? (JSON.parse(e.newValue) as { user: { id: string } }).user.id : null);
    });
  }, CURRENT);
  const writes = () =>
    tab.evaluate(() => (window as unknown as { writes: (string | null)[] }).writes);
  return {
    tab,
    gone: () => expect.poll(() => who(tab), { timeout: AT_ONCE }).toBe(null),
    who: () => who(tab),
    held: () => held(tab),
    /** Every account stored after the sign-in was first taken away. */
    async since() {
      const all = await writes();
      expect(all).toContain(null);
      return all.slice(all.indexOf(null)).filter((id) => id !== null);
    },
  };
}

/** Lets a spec know when this tab has read a renewal's answer and done what it does with it. */
const noteRenewal = (page: Page) =>
  page.addInitScript(() => {
    const json = Reflect.get(Response.prototype, 'json') as () => Promise<unknown>;
    Response.prototype.json = function (this: Response) {
      const read = json.call(this);
      if (this.url.includes('grant_type=refresh_token'))
        // A new task: all the library does with an answer before it stores it is done by then.
        // Said in the console: a page on its way elsewhere still says it, but answers no question.
        void read.finally(() => setTimeout(() => console.log('e2e renewal read')));
      return read;
    };
  });

/** This tab's renewals wait until `answer()`; unanswered, they hang for good. */
async function holdRenewal(page: Page) {
  const waiting: Route[] = [];
  await page.route(REFRESH, (route) => void waiting.push(route));
  return {
    asked: () => expect.poll(() => waiting.length).toBeGreaterThan(0),
    async answer() {
      const read = page.waitForEvent('console', (m) => m.text() === 'e2e renewal read');
      for (const route of waiting.splice(0)) await route.fulfill({ json: renewed() });
      await read;
    },
  };
}

/** Keeps the tab's old page alive on its way to `/`, so a late answer still reaches it. */
async function holdFrontPage(page: Page) {
  let open = () => {};
  const opened = new Promise<void>((done) => (open = done));
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      await opened;
      await route.fallback().catch((e: unknown) => console.log(`trip dropped: ${String(e)}`));
    },
  );
  return open;
}

/** The player is back on a tab: the sign-in library looks at its session, and renews a spent one. */
const comeBack = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));

async function toSettings(page: Page) {
  await page.goto('/settings');
  await expect(button(page, 'Sign out')).toBeVisible();
}

/** Another tab of the same player, with whatever the device holds (nothing is seeded). */
async function anotherTab(context: BrowserContext, name = 'Adam') {
  const tab = await context.newPage();
  await fakeSupabase(tab, [], [], [], null, [], { name });
  await noteRenewal(tab);
  return tab;
}

/** Signed in as Adam, on Settings. */
async function adam(page: Page) {
  await signedIn(page);
  await noteRenewal(page);
  await toSettings(page);
}

/** Closed only once it is on the front page: closing a tab in mid-load can hang the browser. */
async function close(page: Page) {
  await expect(page).toHaveURL(/\/welcome\/$/);
  await page.close();
}

/** The page is opened again, the network fine now: nobody is in. */
async function opensSignedOut(context: BrowserContext) {
  const again = await anotherTab(context);
  await again.route(REFRESH, (route) => route.fulfill({ json: renewed() }));
  await again.goto('/');
  await expect(again).toHaveURL(/\/welcome\/$/);
  await again.goto('/settings');
  await expect(button(again, 'Sign in')).toBeVisible();
  await expect(button(again, 'Sign out')).toHaveCount(0);
  await expect(again.getByText('Adam', { exact: true })).toHaveCount(0);
}

/** Bea signs in on this device, in a tab of her own; her password gets her session. */
async function beaSignsIn(context: BrowserContext) {
  const page = await anotherTab(context, 'Bea');
  await page.route(/\/auth\/v1\/token\?grant_type=password/, (route) =>
    route.fulfill({ json: { ...fakeSession(BEA), refresh_token: 'b-refresh' } }),
  );
  const signedFor: string[] = [];
  page.on('request', (r) => {
    const part = (r.headers()['authorization'] ?? '').split('.')[1];
    if (part)
      signedFor.push(
        (JSON.parse(Buffer.from(part, 'base64url').toString()) as { sub: string }).sub,
      );
  });
  await page.goto('/login');
  await page.getByLabel('Email').fill('bea@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await button(page, 'Sign in').click();
  await expect.poll(() => who(page)).toBe(BEA);
  await toSettings(page);
  await expect(page.getByText('Bea', { exact: true })).toBeVisible();
  await expect(page.getByText('Adam', { exact: true })).toHaveCount(0);
  return { page, signedFor };
}

test('signing out clears this device first, and opening the page again finds nobody', async ({
  page,
  context,
}) => {
  await adam(page);
  const device = await witness(context);
  await holdRenewal(page);
  await expire(page);
  await button(page, 'Sign out').click();
  await device.gone();
  await close(page);
  expect(await device.who()).toBe(null);
  await opensSignedOut(context);
});

test('signing out clears this device first: a renewal answered late writes nothing back', async ({
  page,
  context,
}) => {
  await adam(page);
  const device = await witness(context);
  const renewal = await holdRenewal(page);
  const arrive = await holdFrontPage(page);
  await expire(page);
  await comeBack(page);
  await renewal.asked();
  await button(page, 'Sign out').click();
  await device.gone();
  await renewal.answer();
  expect(await device.since()).toEqual([]);
  expect(await device.who()).toBe(null);
  arrive();
  await expect(page).toHaveURL(/\/welcome\/$/);
});

test('signing out clears this device first: an open second tab renewing ends too', async ({
  page,
  context,
}) => {
  await adam(page);
  const other = await anotherTab(context);
  await toSettings(other);
  const device = await witness(context);
  await holdRenewal(page);
  const renewal = await holdRenewal(other);
  const arrive = await holdFrontPage(other);
  await expire(page);
  await comeBack(other);
  await renewal.asked();
  await button(page, 'Sign out').click();
  await device.gone();
  await renewal.answer();
  expect(await device.since()).toEqual([]);
  arrive();
  await expect(other).toHaveURL(/\/welcome\/$/);
  await expect(page).toHaveURL(/\/welcome\/$/);
  expect(await device.who()).toBe(null);
});

test('signing out clears this device first: a tab still opening never shows the account', async ({
  page,
  context,
}) => {
  await adam(page);
  const device = await witness(context);
  await holdRenewal(page);
  await expire(page);
  const other = await anotherTab(context);
  const renewal = await holdRenewal(other);
  await other.goto('/settings');
  await renewal.asked();
  // Its own waiting line, under the opening drawing (#1619).
  await expect(other.locator('#root').getByText('Opening the gates…')).toBeAttached();
  await button(page, 'Sign out').click();
  await device.gone();
  await expect(button(other, 'Sign out')).toHaveCount(0);
  await renewal.answer();
  expect(await device.since()).toEqual([]);
  // It never had the account on screen, so it offers the way in where it is, as today.
  await expect(button(other, 'Sign in')).toBeVisible();
  await expect(button(other, 'Sign out')).toHaveCount(0);
  expect(await device.who()).toBe(null);
});

test('signing out clears this device first, also offline with a spent token', async ({
  page,
  context,
}) => {
  await adam(page);
  const device = await witness(context);
  await page.route(REFRESH, (route) => route.abort('internetdisconnected'));
  await expire(page);
  await button(page, 'Sign out').click();
  await device.gone();
  await expect(page).toHaveURL(/\/welcome\/$/);
  expect(await device.who()).toBe(null);
});

const LOGOUTS: [string, (route: Route) => unknown][] = [
  ['hangs', () => {}],
  ['fails', (route) => route.fulfill({ status: 500, json: { message: 'no' } })],
  ['is cut off', (route) => route.abort('connectionreset')],
];

for (const [what, answer] of LOGOUTS) {
  test(`signing out clears this device first when the server's logout ${what}`, async ({
    page,
    context,
  }) => {
    await adam(page);
    const device = await witness(context);
    const told: string[] = [];
    await page.route(LOGOUT, (route) => {
      told.push(route.request().headers()['authorization'] ?? '');
      return answer(route);
    });
    const token = await page.evaluate(
      (key) =>
        (JSON.parse(localStorage.getItem(key) ?? '{}') as { access_token: string }).access_token,
      CURRENT,
    );
    await button(page, 'Sign out').click();
    await device.gone();
    await expect(page).toHaveURL(/\/welcome\/$/);
    // The server is still asked to end this session, with this account's own token.
    await expect.poll(() => told).toContain(`Bearer ${token}`);
    expect(await device.who()).toBe(null);
  });
}

test('after signing out, the next account gets only its own, whatever answers late', async ({
  page,
  context,
}) => {
  await adam(page);
  const old = await anotherTab(context);
  await toSettings(old);
  const device = await witness(context);
  await holdRenewal(page);
  const renewal = await holdRenewal(old);
  const arrive = await holdFrontPage(old);
  await expire(page);
  await comeBack(old);
  await renewal.asked();
  await button(page, 'Sign out').click();
  await device.gone();
  await close(page);
  const bea = await beaSignsIn(context);
  await renewal.answer();
  expect((await device.since()).filter((id) => id !== BEA)).toEqual([]);
  expect(await device.who()).toBe(BEA);
  await bea.page.reload();
  await expect(bea.page.getByText('Bea', { exact: true })).toBeVisible();
  expect(bea.signedFor.filter((id) => id !== BEA)).toEqual([]);
  arrive();
});

test('signing out clears this device first, after asking about unsaved work', async ({
  page,
  context,
}) => {
  const rpc = '**/rest/v1/rpc/save_session';
  await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'], runs: 1 });
  let saves = 0;
  await page.route(rpc, (route) => {
    saves++;
    return route.abort();
  });
  await page.goto('/');
  await go(page, '/signal-tower?open=koch&run=short');
  await button(page, 'Begin').click();
  const sent = page.waitForRequest(rpc, { timeout: 20_000 });
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await sent;
  await expect(page.getByText('It will be kept with the next one that saves.')).toBeVisible();
  await go(page, '/');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(button(page, 'Sign out')).toBeVisible();
  const device = await witness(context);
  await holdRenewal(page);
  await expire(page);

  await button(page, 'Sign out').click();
  await expect(page.getByText(/Your progress isn’t all saved yet/)).toBeVisible();
  await expect(button(page, 'Sign out anyway')).toBeVisible();
  // Staying: nothing is lost and Adam is still in.
  await expect(page).toHaveURL(/\/settings$/);
  expect(await device.who()).toBe(ADAM);
  await expect(page.getByText(/Your progress isn’t all saved yet/)).toHaveCount(1);

  // A key: a click in the button’s first moment does nothing, on purpose (Anyway).
  await button(page, 'Sign out anyway').press('Enter');
  await device.gone();
  await close(page);
  const before = saves;
  const bea = await beaSignsIn(context);
  let hers = 0;
  bea.page.on('request', (r) => {
    if (r.url().includes('/rpc/save_session')) hers++;
  });
  await go(bea.page, '/');
  await expect(bea.page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible();
  expect([saves - before, hers]).toEqual([0, 0]);
  expect(bea.signedFor.filter((id) => id !== BEA)).toEqual([]);
});

test('signing out clears this device first and keeps the other account', async ({
  page,
  context,
}) => {
  await besideKeeper(page);
  await toSettings(page);
  const device = await witness(context);
  await holdRenewal(page);
  await expire(page);
  await button(page, 'Sign out').dblclick();
  await expect.poll(() => device.held(), { timeout: AT_ONCE }).toEqual([null, KEEPER_ID]);
  await expect(page).toHaveURL(/\/welcome\/$/);
  expect(await device.held()).toEqual([null, KEEPER_ID]);
});

const LEAVES = [
  {
    name: 'Sign in to another account',
    keeper: false,
    open: (page: Page) => button(page, 'Another account').click(),
    after: [null, ADAM],
  },
  {
    name: 'Switch to Keeper',
    keeper: true,
    open: async () => {},
    after: [KEEPER_ID, ADAM],
  },
];

for (const way of LEAVES) {
  test(`“${way.name}” with a renewal in flight doesn't bring the left account back`, async ({
    page,
    context,
  }) => {
    if (way.keeper) await besideKeeperInHall(page);
    else await signedIn(page);
    await noteRenewal(page);
    await toSettings(page);
    const other = await anotherTab(context);
    await toSettings(other);
    const device = await witness(context);
    const mine = await holdRenewal(page);
    const theirs = await holdRenewal(other);
    const arrive = await holdFrontPage(other);
    await expire(page);
    await comeBack(other);
    await theirs.asked();
    await way.open(page);
    await button(page, way.name).click();
    await mine.asked();
    // The tab that leaves may be gone before it can say it read the answer.
    void mine.answer().catch((e: unknown) => console.log(`page left: ${String(e)}`));
    await expect.poll(() => device.held()).toEqual(way.after);
    await theirs.answer();
    expect(await device.held()).toEqual(way.after);
    arrive();
  });
}

test('signing out leaves a sign-in that another tab put there', async ({ page, context }) => {
  await adam(page);
  const device = await witness(context);
  const arrived = page.waitForEvent('load');
  // Stored and pressed in one go: the page reloads by itself once a request shows the change.
  await button(page, 'Sign out').evaluate(
    (press: HTMLElement, [key, session]) => {
      localStorage.setItem(key, session);
      press.click();
    },
    [CURRENT, JSON.stringify({ ...fakeSession(BEA), refresh_token: 'b-refresh' })] as const,
  );
  await arrived;
  expect(await device.who()).toBe(BEA);
});

test('deleting the account clears this device at once, even if the logout hangs', async ({
  page,
  context,
}) => {
  await signedIn(page);
  await page.route(
    new RegExp(
      `${FAKE_SUPABASE_URL}/rest/v1/(rating_log|subject_events|daily_chests|daily_contracts|player_achievements|friend_codes|homes)`,
    ),
    (route) => route.fulfill({ json: [] }),
  );
  await page.route('**/rest/v1/rpc/delete_my_account', (route) => route.fulfill({ json: null }));
  let asked = false;
  await page.route(LOGOUT, () => {
    asked = true;
  });
  await toSettings(page);
  const device = await witness(context);
  await button(page, 'Delete my account').click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel('Your password', { exact: true }).fill(PASSWORD);
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  const yes = page.waitForResponse('**/rest/v1/rpc/delete_my_account');
  await dialog.getByRole('button', { name: 'Delete my account for good' }).click();
  await yes;
  await device.gone();
  await expect(page.getByRole('heading', { name: 'Goodbye' })).toBeVisible();
  await expect.poll(() => asked).toBe(true);
  await page.close();
  expect(await device.who()).toBe(null);
  await opensSignedOut(context);
});
