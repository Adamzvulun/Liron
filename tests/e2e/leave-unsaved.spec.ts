import type { Locator, Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { KEEPER_ID, signedIn } from './fake-supabase.ts';
import { go, playLesson } from './play-lesson.ts';
import { ADAM, besideKeeperInHall, held as heldOnDevice } from './two-accounts.ts';
import { cantKeep } from './cant-keep.ts';

// A round that didn't reach the database is kept only while the page is open: signing out and
// switching accounts don't drop it without saying so first (#1244).

// A kept round is no reason to ask before switching (#1698): these rounds are ones the device
// can’t keep. One that is kept is tried below.
test.beforeEach(async ({ context }, info) => {
  if (!info.title.startsWith('a kept round')) await cantKeep(context);
});

const held = (page: Page) => heldOnDevice(page).catch(() => null); // the page is loading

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
  new RegExp(
    `Your progress isn’t all saved yet, and ${doing} now would lose it\\. Finish a lesson in the Signal Tower to save it\\.`,
  );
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

/**
 * Counts the saves that get through from here on. A round after a failed one sends two, the one
 * that failed and then its own: wait for both, or the second may still be on its way.
 */
function savesThrough(page: Page) {
  let saved = 0;
  page.on('requestfinished', (r) => {
    if (r.url().endsWith('/rpc/save_session')) saved++;
  });
  return () => saved;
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
  const played = { unlocked: 2, met: ['K', 'M'], runs: 1 };
  if (way.keeper) await besideKeeperInHall(page, [], played);
  else await signedIn(page, [], [], played);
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
  // Nothing happening can't be waited on: leaving takes a moment, so give it one before looking.
  // It also outlasts the 400 ms in which the double tap journey's next tap would do nothing.
  await page.waitForTimeout(500);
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
      // Pressed at the foot of the screen, what comes under it brings itself into sight. Before
      // anything here scrolls; the click doesn't, as its button is in view.
      await button(page, way.press).evaluate((b) => b.scrollIntoView({ block: 'end' }));
      await button(page, way.press).click();
      await expect(button(page, way.anyway)).toBeInViewport({ ratio: 0.9 });
      await expect(announced(page, way)).toBeVisible();
      for (const text of [100, 200]) {
        // Twice the city's own 112.5%.
        if (text === 200)
          await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
        await announced(page, way).scrollIntoViewIfNeeded();
        await expect(announced(page, way)).toBeInViewport();
        for (const name of [way.press, way.anyway]) {
          // To the middle: a click's own scroll stops a fraction of a pixel short of the edge.
          await button(page, name).evaluate((b) => b.scrollIntoView({ block: 'center' }));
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

test(`“${switchTo.anyway}” ignores a double tap’s second tap, then takes a press`, async ({
  page,
  isMobile,
}) => {
  const press = (b: { x: number; y: number; width: number; height: number }) =>
    isMobile
      ? page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
      : page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  // Tall, so nothing scrolls and a button is where it was measured.
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height: 2000 });
  const auth = await arrive(page, switchTo, fail);
  const first = await boxOf(button(page, switchTo.press));
  await press(first);
  await expect(button(page, switchTo.anyway)).toBeVisible();
  const second = await boxOf(button(page, switchTo.anyway));
  await toSettings(page, switchTo);
  await expect(button(page, switchTo.anyway)).toHaveCount(0);
  expect(await boxOf(button(page, switchTo.press))).toEqual(first);
  // The second tap is made in the page, as the button is drawn: inside its first moment on any
  // machine. A tap sent before that hits “Forget Keeper”, which is at that spot until then (#1425).
  await page.evaluate(
    ({ x, y, name }) => {
      new MutationObserver((_, watch) => {
        const under = document.elementFromPoint(x, y)?.closest('button');
        if (under?.textContent !== name) return;
        watch.disconnect();
        Object.assign(window, { tappedAgain: true });
        const tap = { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y };
        for (const type of ['mousedown', 'mouseup', 'click'])
          under.dispatchEvent(new MouseEvent(type, tap));
      }).observe(document.body, { childList: true, subtree: true });
    },
    { x: second.x + second.width / 2, y: second.y + second.height / 2, name: switchTo.anyway },
  );
  await press(first);
  await page.waitForFunction(() => 'tappedAgain' in window);
  await expect(button(page, switchTo.anyway)).toBeVisible();
  await nothingLeft(page, switchTo, auth);
  await press(second);
  await switchTo.done(page);
});

test('with both halls unsaved, the warning names both, then only what is left', async ({
  page,
}) => {
  let down = true;
  await arrive(page, signOut, (route) => (down ? route.abort() : route.fallback()));
  await playLesson(page);
  const names = async (halls: string) => {
    await toSettings(page, signOut);
    await button(page, signOut.press).click();
    await expect(page.getByText(ANY_WARNING)).toContainText(`Finish ${halls} to save it.`);
  };
  await names('a lesson in the Signal Tower and one in the Caravanserai');
  down = false;
  const saved = page.waitForResponse(rpc);
  await playShortRound(page);
  await (await saved).finished();
  await names('a lesson in the Caravanserai');
  const through = savesThrough(page);
  await playLesson(page);
  await expect.poll(through).toBe(2);
  await toSettings(page, signOut);
  await button(page, signOut.press).click();
  await signOut.done(page);
});

test('warned, the player finishes another lesson, which saves both, and then signs out', async ({
  page,
}) => {
  let down = true;
  await arrive(page, signOut, (route) => (down ? route.abort() : route.fallback()));
  await button(page, signOut.press).click();
  await expect(announced(page, signOut)).toBeVisible();
  down = false;
  const through = savesThrough(page);
  await playShortRound(page);
  await expect.poll(through).toBe(2);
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
  // The warning is gone, so the failure can be read, and the keyboard is back on the row.
  await expect(page.getByText('Couldn’t switch right now. Try again.')).toBeVisible();
  await expect(button(page, switchTo.anyway)).toHaveCount(0);
  await expect(button(page, switchTo.press)).toBeFocused();
  const tries = auth.length;
  await button(page, switchTo.press).click();
  await expect(announced(page, switchTo)).toBeVisible();
  await expect(button(page, switchTo.anyway)).toBeVisible();
  expect(auth.length).toBe(tries);
  expect(await stayed(page)).toBe(true);
});

test('a kept round doesn’t stand in a switch’s way', async ({ page }) => {
  await arrive(page, switchTo, (route) => route.abort());
  await button(page, switchTo.press).click();
  await switchTo.done(page);
});
