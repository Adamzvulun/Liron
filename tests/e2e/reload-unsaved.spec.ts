import type { Page, Route } from '@playwright/test';
import { expect, expectCrash, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn } from './fake-supabase.ts';

// A round that didn't reach the database is kept only while the page is open: none of the
// "Reload" buttons drops it without saying so first (#1224).

const rpc = (name: string) => `${FAKE_SUPABASE_URL}/rest/v1/rpc/${name}`;
const MORSE = { unlocked: 2, met: ['K', 'M'], runs: 1 };
const UNSAVED = /Your progress isn’t all saved yet, and reloading now would lose it/;
const LOST_BY_LEAVING =
  'Your last round isn’t saved yet. Reloading or going back to the square now would lose it.';

const reload = (page: Page) => page.getByRole('button', { name: 'Reload', exact: true });
const anyway = (page: Page) => page.getByRole('button', { name: 'Reload anyway' });
/** Whether this is still the page that was marked: a reload makes a new one. */
const stayed = (page: Page) => page.evaluate(() => 'stayed' in window);

type Where = {
  name: string;
  /** Makes it fail to open. */
  breaks: (page: Page) => Promise<unknown>;
  path: string;
  alert: RegExp;
  warning: RegExp | string;
  crash?: boolean;
};

const WHERE: Where[] = [
  {
    name: 'a screen that crashed',
    breaks: (page) => page.route('**/assets/Guidebook-*.js', (route) => route.abort()),
    path: '/guidebook',
    alert: /Something went wrong on this screen/,
    warning: LOST_BY_LEAVING,
    crash: true,
  },
  {
    name: 'a part of a screen that didn’t load',
    breaks: (page) => page.route('**/assets/placeViews-*.js', (route) => route.abort()),
    path: '/market',
    alert: /This place couldn’t open/,
    warning: UNSAVED,
    crash: true,
  },
  {
    name: 'records that couldn’t be read',
    breaks: (page) =>
      page.route(`${FAKE_SUPABASE_URL}/rest/v1/profiles*`, (route) =>
        route.fulfill({ status: 500, json: { message: 'down' } }),
      ),
    path: '/market',
    alert: /Your records couldn’t be read/,
    warning: UNSAVED,
  },
  {
    name: 'the corner’s room that couldn’t be read',
    breaks: (page) =>
      page.route(rpc('my_home'), (route) => route.fulfill({ status: 500, json: {} })),
    path: '/house?view=corner',
    alert: /Your room couldn’t be read/,
    warning: UNSAVED,
  },
];

/** Changes screen as the app does, without loading the page again. */
const go = (page: Page, path: string) =>
  page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

/** Plays a short round in the Signal Tower, whose save goes to `save`. */
async function playRound(page: Page, save: (route: Route) => unknown) {
  await page.route(rpc('save_session'), save);
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  const sent = page.waitForRequest(rpc('save_session'), { timeout: 20_000 });
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await sent;
}

/** A round played (or not), then `where` fails to open. */
async function arrive(page: Page, where: Where, save: ((route: Route) => unknown) | null) {
  if (where.crash) expectCrash();
  await signedIn(page, [], [], MORSE);
  await where.breaks(page);
  if (save) await playRound(page, save);
  else await page.goto('/');
  // The tab reloads itself once for a file that didn't come (#990): say it just did.
  await page.evaluate(() => sessionStorage.setItem('waymark:reloaded-at', String(Date.now())));
  await go(page, where.path);
  await expect(page.getByRole('alert').filter({ hasText: where.alert })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { stayed: true }));
}

const fail = (route: Route) => route.abort();

for (const where of WHERE) {
  test.describe(where.name, () => {
    test('with a round unsaved, “Reload” says so and keeps the page', async ({ page }) => {
      await arrive(page, where, fail);
      await expect(page.getByText(where.warning)).toHaveCount(0);
      await reload(page).click();
      await expect(page.getByRole('alert').filter({ hasText: where.warning })).toBeVisible();
      await expect(reload(page)).toBeFocused();
      expect(await stayed(page)).toBe(true);
      // Only after a crash, where the player may not be able to play on.
      await expect(anyway(page)).toHaveCount(where.crash ? 1 : 0);
      // A second press changes nothing.
      await reload(page).dblclick();
      expect(await stayed(page)).toBe(true);
    });

    test('with nothing unsaved, “Reload” loads the page afresh', async ({ page }) => {
      await arrive(page, where, null);
      await reload(page).click();
      await expect.poll(() => stayed(page)).toBe(false);
    });
  });
}

const [screen, part] = WHERE as [Where, Where];

test('after a crash, “Reload anyway” still reloads, though not on a double tap’s second tap', async ({
  page,
}) => {
  await arrive(page, part, fail);
  await reload(page).click();
  await anyway(page).dispatchEvent('click', { detail: 2 });
  expect(await stayed(page)).toBe(true);
  await anyway(page).click();
  await expect.poll(() => stayed(page)).toBe(false);
});

test('a save that gets through takes the warning away, and the keyboard goes to “Reload”', async ({
  page,
}) => {
  const held: Route[] = [];
  await arrive(page, part, (route) => held.push(route));
  await reload(page).click();
  await anyway(page).focus();
  await held[0]?.fallback();
  await expect(anyway(page)).toHaveCount(0);
  await expect(page.getByText(UNSAVED)).toHaveCount(0);
  await expect(reload(page)).toBeFocused();
});

test('the crashed screen’s way to the square loads the page too, so it takes the same care', async ({
  page,
}) => {
  await arrive(page, screen, fail);
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await expect(page.getByRole('alert')).toContainText(LOST_BY_LEAVING);
  expect(await stayed(page)).toBe(true);
  await expect(page).toHaveURL(/\/guidebook$/);
});

test('at 320 px with 200% text, the warning and both buttons are reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const where of [screen, WHERE[3] as Where]) {
    await arrive(page, where, fail);
    // Twice the city's own 112.5%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
    await reload(page).click();
    await expect(reload(page)).toBeInViewport({ ratio: 1 });
    await reload(page).click({ trial: true });
    if (where.crash) await anyway(page).click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    if (process.env.SHOT)
      await page.screenshot({ path: `${process.env.SHOT}-${where.path.slice(1, 4)}.png` });
    await page.unrouteAll();
  }
});
