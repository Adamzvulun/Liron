import type { Locator, Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSession, KEEPER_ID, signedIn } from './fake-supabase.ts';

// A round that didn't reach the database is kept only while the page is open: signing out and
// switching accounts don't drop it without saying so first (#1244).

// As in two-accounts.ts (#1248): import these from there once it is on dev.
const ADAM = fakeSession().user.id;
const KEPT = 'waymark-other-account';
const CURRENT = 'sb-127-auth-token';
/** Who the device holds: [signed in, kept for the next switch]. */
const held = (page: Page) =>
  page
    .evaluate(
      ([c, k]) => [
        JSON.parse(localStorage.getItem(c) ?? 'null')?.user?.id ?? null,
        JSON.parse(localStorage.getItem(k) ?? 'null')?.userId ?? null,
      ],
      [CURRENT, KEPT] as const,
    )
    .catch(() => null); // the page is loading

/** Keeps the keeper's account on the device, once a tab, so a switch isn't undone. */
const keepKeeper = (page: Page) =>
  page.addInitScript(
    ([key, token, id]) => {
      if (sessionStorage.getItem('kept-seeded')) return;
      localStorage.setItem(
        key,
        JSON.stringify({ userId: id, name: 'Keeper', access_token: token, refresh_token: 'r' }),
      );
      sessionStorage.setItem('kept-seeded', '1');
    },
    [KEPT, fakeSession(KEEPER_ID).access_token, KEEPER_ID] as const,
  );

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

type Way = {
  name: string;
  keeper: boolean;
  /** Brings the button into view on a Settings just opened. */
  open: (page: Page) => Promise<unknown>;
  press: string;
  /** What comes after that button on the page: the warning stands between the two. */
  next: string;
  /** Where the keyboard may go once the second button is gone. */
  back: string[];
  warning: RegExp;
  anyway: string;
  /** What the player sees and the device holds once it is done. */
  done: (page: Page) => Promise<void>;
};

const lost = (doing: string) =>
  new RegExp(`Your progress isn’t all saved yet, and ${doing} now would lose it`);
const ANY_WARNING = /Your progress isn’t all saved yet/;

const WAYS: Way[] = [
  {
    name: '“Sign out”',
    keeper: true,
    open: async () => {},
    press: 'Sign out',
    next: 'Delete my account',
    back: ['Sign out'],
    warning: lost('signing out'),
    anyway: 'Sign out anyway',
    done: async (page) => {
      await expect(page).toHaveURL(/\/welcome\//);
      await expect.poll(() => held(page)).toEqual([null, KEEPER_ID]);
    },
  },
  {
    name: '“Switch to Keeper”',
    keeper: true,
    open: async () => {},
    press: 'Switch to Keeper',
    next: 'Forget Keeper',
    back: ['Switch to Keeper'],
    warning: lost('switching'),
    anyway: 'Switch anyway',
    done: async (page) => {
      await expect.poll(() => held(page)).toEqual([KEEPER_ID, ADAM]);
    },
  },
  {
    name: '“Sign in to another account”',
    keeper: false,
    open: (page) => button(page, 'Another account').click(),
    press: 'Sign in to another account',
    next: 'Download my data',
    back: ['Sign in to another account', 'Another account'],
    warning: lost('switching'),
    anyway: 'Go on anyway',
    done: async (page) => {
      await expect(page).toHaveURL(/\/login/);
      await expect.poll(() => held(page)).toEqual([null, ADAM]);
    },
  },
];

const rpc = '**/rest/v1/rpc/save_session';

/** Changes screen as the app does, without loading the page again. */
const go = (page: Page, path: string) =>
  page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

/** Whether this is still the page that was marked: a reload makes a new one. */
const stayed = (page: Page) => page.evaluate(() => 'stayed' in window).catch(() => null);

/** Copies a short run in the Signal Tower; returns once its save is on its way. */
async function playShortRound(page: Page) {
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  const sent = page.waitForRequest(rpc, { timeout: 20_000 });
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await sent;
}

/** From the square's gear to the button, as the player goes. */
async function toSettings(page: Page, way: Way) {
  await go(page, '/');
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await way.open(page);
  await expect(button(page, way.press)).toBeEnabled();
}

/**
 * A round played, whose save goes to `save` (or gets through), then Settings. Returns the calls to
 * the sign-in service made from there on.
 */
async function arrive(page: Page, way: Way, save?: (route: Route) => unknown) {
  await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'], runs: 1 });
  if (way.keeper) await keepKeeper(page);
  if (save) await page.route(rpc, save);
  await page.goto('/');
  const saved = save ? null : page.waitForResponse(rpc);
  await playShortRound(page);
  await (await saved)?.finished();
  await toSettings(page, way);
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  const auth: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/auth/v1/')) auth.push(`${r.method()} ${r.url()}`);
  });
  return auth;
}

const fail = (route: Route) => route.abort();

/** The warning, where a screen reader hears it arrive. */
const announced = (page: Page, way: Way) =>
  page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: way.warning }).first();

async function boxOf(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error('no button to measure');
  return box;
}

/** Nothing left and nothing about the session changed. */
async function nothingLeft(page: Page, way: Way, auth: string[]) {
  await page.waitForTimeout(500); // leaving takes a moment: give it one before looking
  expect(await stayed(page)).toBe(true);
  await expect(page).toHaveURL(/\/settings$/);
  expect(auth).toEqual([]);
  expect(await held(page)).toEqual([ADAM, way.keeper ? KEEPER_ID : null]);
}

for (const way of WAYS) {
  test.describe(way.name, () => {
    test('with a round unsaved, says so first and nothing leaves', async ({ page }) => {
      const auth = await arrive(page, way, fail);
      await expect(page.getByText(ANY_WARNING)).toHaveCount(0);
      await button(page, way.press).click();
      await expect(announced(page, way)).toBeVisible();
      await expect(button(page, way.anyway)).toBeVisible();
      // By the button pressed, not somewhere else on the page.
      const second = await boxOf(button(page, way.anyway));
      const pressed = await boxOf(button(page, way.press));
      expect(second.y).toBeGreaterThanOrEqual(pressed.y + pressed.height);
      expect(second.y + second.height).toBeLessThanOrEqual((await boxOf(button(page, way.next))).y);
      await nothingLeft(page, way, auth);
      // Pressed again, and twice in a hurry: still here, with one warning.
      await button(page, way.press).click();
      await button(page, way.press).dblclick();
      await nothingLeft(page, way, auth);
      await expect(page.getByText(ANY_WARNING)).toHaveCount(1);
      await expect(button(page, way.anyway)).toHaveCount(1);
    });

    test(`from the keyboard, “${way.anyway}” does it at once`, async ({ page }) => {
      await arrive(page, way, fail);
      await button(page, way.press).press('Enter');
      await expect(button(page, way.anyway)).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(button(page, way.anyway)).toBeFocused();
      await page.keyboard.press('Enter');
      await way.done(page);
    });

    test(`“${way.anyway}” ignores a double tap’s second tap, then takes a press`, async ({
      page,
      isMobile,
    }) => {
      const press = (b: { x: number; y: number; width: number; height: number }) =>
        isMobile
          ? page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
          : page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      // Tall, so nothing scrolls and a button is where it was measured.
      await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height: 2000 });
      const auth = await arrive(page, way, fail);
      const first = await boxOf(button(page, way.press));
      await press(first);
      await expect(button(page, way.anyway)).toBeVisible();
      const second = await boxOf(button(page, way.anyway));
      // Away and back inside the app: Settings again, not yet warned.
      await toSettings(page, way);
      await expect(button(page, way.anyway)).toHaveCount(0);
      expect(await boxOf(button(page, way.press))).toEqual(first);
      await press(first);
      await press(second);
      await expect(button(page, way.anyway)).toBeVisible();
      await nothingLeft(page, way, auth);
      await press(second);
      await way.done(page);
    });

    test('a save that gets through takes the warning away, and one press then does it', async ({
      page,
    }) => {
      const saves: Route[] = [];
      const auth = await arrive(page, way, (route) => saves.push(route));
      await button(page, way.press).click();
      await expect(button(page, way.anyway)).toBeVisible();
      await button(page, way.anyway).focus();
      await saves[0]?.fallback();
      await expect(button(page, way.anyway)).toHaveCount(0);
      await expect(page.getByText(ANY_WARNING)).toHaveCount(0);
      const rows = way.back.map((name) => button(page, name));
      await expect(rows.reduce((a, b) => a.or(b)).and(page.locator(':focus'))).toHaveCount(1);
      // It doesn't go on by itself.
      await nothingLeft(page, way, auth);
      await button(page, way.press).click();
      await way.done(page);
    });

    test('at 320 px, with text at 100% and 200%, the warning and both buttons are reachable', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await arrive(page, way, fail);
      await button(page, way.press).click();
      await expect(announced(page, way)).toBeVisible();
      for (const text of [100, 200]) {
        // Twice the city's own 112.5%.
        if (text === 200)
          await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
        await announced(page, way).scrollIntoViewIfNeeded();
        await expect(announced(page, way)).toBeInViewport();
        for (const name of [way.press, way.anyway]) {
          await button(page, name).click({ trial: true });
          await expect(button(page, name)).toBeInViewport({ ratio: 1 });
        }
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `sideways at ${text}%`,
        ).toBeLessThanOrEqual(320);
        if (process.env.SHOT)
          await page.screenshot({ path: `${process.env.SHOT}-${way.anyway}-${text}.png` });
      }
    });

    test('with the round saved, one press does it, as before', async ({ page }) => {
      await arrive(page, way);
      await button(page, way.press).click();
      await way.done(page);
    });
  });
}

const [signOut, switchTo] = WAYS as [Way, Way, Way];

test('warned, the player finishes another round, which saves both, and then signs out', async ({
  page,
}) => {
  let down = true;
  let saved = 0;
  await arrive(page, signOut, (route) => (down ? route.abort() : route.fallback()));
  await button(page, signOut.press).click();
  await expect(announced(page, signOut)).toBeVisible();
  down = false;
  page.on('requestfinished', (r) => {
    if (r.url().endsWith('/rpc/save_session')) saved++;
  });
  await playShortRound(page);
  // The one that failed, and this one.
  await expect.poll(() => saved).toBe(2);
  await toSettings(page, signOut);
  await expect(page.getByText(ANY_WARNING)).toHaveCount(0);
  expect(await stayed(page)).toBe(true);
  await button(page, signOut.press).click();
  await signOut.done(page);
});

test('after a “Switch anyway” that couldn’t get through, the next press warns again', async ({
  page,
}) => {
  const auth = await arrive(page, switchTo, fail);
  await page.route('**/auth/v1/user', (route) => route.abort());
  await button(page, switchTo.press).click();
  await expect(button(page, switchTo.anyway)).toBeVisible();
  await button(page, switchTo.anyway).press('Enter');
  await expect.poll(() => auth.length).toBeGreaterThan(0);
  await expect(button(page, switchTo.press)).toBeEnabled();
  await expect.poll(() => held(page)).toEqual([ADAM, KEEPER_ID]);
  const tries = auth.length;
  await button(page, switchTo.press).click();
  await expect(announced(page, switchTo)).toBeVisible();
  await expect(button(page, switchTo.anyway)).toBeVisible();
  await page.waitForTimeout(500);
  expect(auth.length).toBe(tries);
  expect(await stayed(page)).toBe(true);
});
