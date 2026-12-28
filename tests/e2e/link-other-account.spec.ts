import type { Page } from '@playwright/test';
import { expect, test, watchForCrashes } from './fixtures.ts';
import { fakeSession, fakeSupabase, KEEPER_ID, signedIn } from './fake-supabase.ts';
import { go } from './play-lesson.ts';
import { ADAM, CURRENT, KEPT, playArabic, startArabic, who, WORDS } from './two-accounts.ts';
import { cantKeep } from './cant-keep.ts';

// An emailed link for another account, opened while another tab holds unsaved work, asks before it
// signs anyone in (#1431). Signing in reloads that tab (#1142), and its work would be gone.

// A kept round is no reason to ask before switching (#1698): these rounds are ones the device
// can’t keep. One that is kept is tried below.
test.beforeEach(async ({ context }, info) => {
  if (!info.title.startsWith('a kept round')) await cantKeep(context);
});

const rpc = '**/rest/v1/rpc/save_session_on';
const played = { unlocked: 2, met: ['K', 'M'], runs: 1 };
const link = (type: string, id = KEEPER_ID) => {
  const { access_token } = fakeSession(id);
  return `/#access_token=${access_token}&refresh_token=r&expires_in=3600&token_type=bearer&type=${type}`;
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const heading = (page: Page) => page.getByRole('heading', { name: 'Before you go on' });
const warning = (page: Page) =>
  page.getByText(
    `Your progress in another tab isn’t all saved yet, and opening this link now would lose it. Finish any round or chat you have open there. It then saves by itself once you’re online, and this page goes on by itself.`,
  );
const setPassword = (page: Page) => page.getByRole('heading', { name: 'Set your password' });
const didntOpen = (page: Page) => page.getByRole('heading', { name: 'This link didn’t open' });
const offline = (page: Page) => page.getByText('Check your connection and try again.');

/** Signed in as Adam in `page`; returns a second tab of the same browser, not yet anywhere. */
async function twoTabs(page: Page, stored: object | null = played) {
  await signedIn(page, [], [], stored, WORDS);
  await page.goto('/');
  const other = await page.context().newPage();
  watchForCrashes(other);
  await fakeSupabase(other, [], [], [], stored, WORDS);
  return other;
}

/** Every save fails until `net.up`. */
async function cut(page: Page) {
  const net = { up: false, saved: 0 };
  await page.route(rpc, (route) => {
    if (!net.up) return route.abort();
    net.saved++;
    return route.fallback();
  });
  return net;
}

/** Copies a short run in the Signal Tower; returns once its save is on its way. */
async function playShortRound(page: Page) {
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  const sent = page.waitForRequest(rpc, { timeout: 20_000 });
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await sent;
}

async function unsavedRun(page: Page) {
  const net = await cut(page);
  await playShortRound(page);
  await expect(page.getByText('Not saved yet.')).toBeVisible();
  return net;
}

/** Marks the page: `stayed` is false once it has been loaded again. */
const mark = (page: Page) => page.evaluate(() => Object.assign(window, { stayed: true }));
const stayed = (page: Page) => page.evaluate(() => 'stayed' in window).catch(() => null);

/** The question shows, and nothing has changed for the first tab. */
async function asks(first: Page, other: Page) {
  await expect(warning(other)).toBeVisible();
  await expect(heading(other)).toBeFocused();
  expect(await who(other)).toBe(ADAM);
  expect(await stayed(first)).toBe(true);
}

/** The link has signed its account in, and the first tab has started afresh, as it always did. */
async function wentOn(first: Page, other: Page) {
  // Longer than a short run, which one test waits out.
  await expect(setPassword(other)).toBeVisible({ timeout: 20_000 });
  expect(await who(other)).toBe(KEEPER_ID);
  await expect.poll(() => stayed(first)).toBe(false);
}

for (const type of ['recovery', 'invite']) {
  test(`a ${type} link asks about a run that didn’t save, and goes on at one press`, async ({
    page,
  }) => {
    const other = await twoTabs(page);
    const net = await unsavedRun(page);
    await mark(page);
    const stored = await other.context().storageState();
    await other.goto(link(type));
    await asks(page, other);
    // Nothing is written while it asks, the link's token included.
    expect((await other.context().storageState()).origins).toEqual(stored.origins);
    await other.reload();
    await asks(page, other);

    await button(other, 'Open the link anyway').click();
    await wentOn(page, other);
    expect(net.saved).toBe(0);
  });

  test(`a ${type} link goes on by itself once the other tab has saved`, async ({ page }) => {
    const other = await twoTabs(page);
    const net = await unsavedRun(page);
    await other.goto(link(type));
    await expect(warning(other)).toBeVisible();
    await mark(page);

    // The connection returns: the next round sends the kept one too.
    net.up = true;
    await go(page, '/');
    await playShortRound(page);
    await expect.poll(() => net.saved).toBe(2);
    await wentOn(page, other);
  });
}

test('with unsaved runs in two other tabs, it speaks of tabs (#1414, 123)', async ({ page }) => {
  const other = await twoTabs(page);
  const second = await page.context().newPage();
  watchForCrashes(second);
  await fakeSupabase(second, [], [], [], played, WORDS);
  for (const tab of [page, second]) {
    await tab.bringToFront();
    if (tab === second) await tab.goto('/');
    await unsavedRun(tab);
  }
  await other.bringToFront();
  await other.goto(link('recovery'));
  await expect(other.getByText(/Your progress in other tabs isn’t all saved yet/)).toBeVisible();
});

test('it asks about an Arabic lesson that didn’t save', async ({ page }) => {
  const other = await twoTabs(page, null);
  await cut(page);
  await startArabic(page);
  await playArabic(page);
  await expect(page.getByText(/Not saved yet/)).toBeVisible();
  await mark(page);
  await other.goto(link('recovery'));
  await asks(page, other);
  await button(other, 'Open the link anyway').press('Enter');
  await wentOn(page, other);
});

test('it asks about a half-done Morse run, and goes on once that is finished', async ({ page }) => {
  const other = await twoTabs(page);
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.locator('.lesson__key', { hasText: /^K$/ }).click();
  await mark(page);
  await other.goto(link('invite'));
  await asks(page, other);
  for (const c of 'MKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await wentOn(page, other);
});

test('it asks about a half-done Arabic lesson', async ({ page }) => {
  const other = await twoTabs(page, null);
  await startArabic(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await mark(page);
  await other.goto(link('recovery'));
  await asks(page, other);
});

test('the scribe’s table only just opened is nothing to ask about', async ({ page }) => {
  const other = await twoTabs(page, null);
  await startArabic(page);
  await mark(page);
  await other.goto(link('recovery'));
  await wentOn(page, other);
});

test('a letter being met is nothing to ask about until one is answered', async ({ page }) => {
  const other = await twoTabs(page, null);
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'I’ve got it' }).click();
  await expect(page.getByText('Which one was it? 1 / 10')).toBeVisible();
  const quiet = await page.context().newPage();
  watchForCrashes(quiet);
  await fakeSupabase(quiet, [], [], [], null, WORDS);
  // A link that would fail, so that nothing is signed in and the first tab stays for the next one.
  await quiet.route('**/auth/v1/user', (route) => route.abort());
  await quiet.goto(link('recovery'));
  await expect(offline(quiet)).toBeVisible();
  await quiet.close();

  await page.getByRole('button', { name: 'K', exact: true }).click();
  await mark(page);
  await other.goto(link('recovery'));
  await asks(page, other);
});

test('a run left half done is nothing to ask about', async ({ page }) => {
  const other = await twoTabs(page);
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.locator('.lesson__key', { hasText: /^K$/ }).click();
  await go(page, '/');
  await other.goto(link('recovery'));
  await expect(setPassword(other)).toBeVisible();
});

test('with nothing unsaved, the link signs in as it always did', async ({ page }) => {
  const other = await twoTabs(page);
  await mark(page);
  await other.goto(link('recovery'));
  await wentOn(page, other);
  await expect(heading(other)).toHaveCount(0);
});

test('a link for the same account is not asked about', async ({ page }) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  await mark(page);
  await other.goto(link('recovery', ADAM));
  await expect(setPassword(other)).toBeVisible();
  expect(await stayed(page)).toBe(true);
});

test('a link that can’t be checked leaves everything as it was', async ({ page }, testInfo) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  await mark(page);
  await other.route('**/auth/v1/user', (route) => route.abort());
  await other.goto(link('recovery'));
  await button(other, 'Open the link anyway').click();
  await expect(offline(other)).toBeVisible();
  await expect(didntOpen(other)).toBeFocused();
  await expect(button(other, 'Stay signed in')).toBeVisible();
  if (process.env.SHOT && testInfo.project.name === 'phone') {
    await other.setViewportSize({ width: 390, height: 844 });
    await other.screenshot({ path: `${process.env.SHOT}/failed-offline-390.png` });
  }
  expect(await who(other)).toBe(ADAM);
  expect(await stayed(page)).toBe(true);
  // Loading the page again asks again, and with the line back it goes on.
  await other.unroute('**/auth/v1/user');
  await button(other, 'Try again').click();
  await button(other, 'Open the link anyway').click();
  await wentOn(page, other);
});

const KEPT_SESSION = [CURRENT, KEPT] as const;
/** What the device holds: the signed-in session and the kept account, as written. */
const device = (page: Page) =>
  page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), KEPT_SESSION);

/** The sign-in service says no to the link’s token. */
const refuse = (other: Page, code: string) =>
  other.route('**/auth/v1/user', (route) =>
    route.fulfill({ status: 403, json: { code, error_code: code, msg: code } }),
  );

const expired = (page: Page) => page.getByText('That email link has expired. Ask for a new one.');

// The check only reads who the token is, so asking it first spends nothing (#1440).
for (const code of ['bad_jwt', 'session_not_found']) {
  test(`a link refused as ${code} says so before asking for a lesson`, async ({
    page,
  }, testInfo) => {
    const other = await twoTabs(page);
    await unsavedRun(page);
    await mark(page);
    const before = await device(page);
    await refuse(other, code);
    await other.goto(link('recovery'));
    await expect(expired(other)).toBeVisible();
    await expect(didntOpen(other)).toBeFocused();
    await expect(heading(other)).toHaveCount(0);
    await expect(button(other, 'Open the link anyway')).toHaveCount(0);
    await expect(button(other, 'Try again')).toHaveCount(0);
    await expect(setPassword(other)).toHaveCount(0);
    expect(await device(other)).toEqual(before);
    expect(await stayed(page)).toBe(true);
    if (process.env.SHOT && testInfo.project.name === 'phone') {
      await other.setViewportSize({ width: 390, height: 844 });
      await other.screenshot({ path: `${process.env.SHOT}/failed-expired-390.png` });
    }
    await button(other, 'Stay signed in').click();
    await expect(other).toHaveURL(/\/$/);
    await expect(other.getByRole('link', { name: 'Settings', exact: true })).toBeVisible();
    expect(await who(other)).toBe(ADAM);
  });
}

test('a link that expires while the question waits says so when pressed', async ({ page }) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  await mark(page);
  const before = await device(page);
  await other.goto(link('recovery'));
  await expect(heading(other)).toBeVisible();
  await refuse(other, 'session_not_found');
  await button(other, 'Open the link anyway').click();
  await expect(expired(other)).toBeVisible();
  await expect(setPassword(other)).toHaveCount(0);
  expect(await device(other)).toEqual(before);
  expect(await stayed(page)).toBe(true);
});

test('a refused link that goes on by itself never asks for a password', async ({ page }) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  const before = await device(page);
  await other.goto(link('recovery'));
  await expect(heading(other)).toBeVisible();
  await refuse(other, 'bad_jwt');
  await page.close();
  await expect(expired(other)).toBeVisible();
  await expect(setPassword(other)).toHaveCount(0);
  expect(await device(other)).toEqual(before);
});

test('a refused link with nothing unsaved never asks for a password', async ({ page }) => {
  const other = await twoTabs(page);
  await mark(page);
  const before = await device(page);
  await refuse(other, 'bad_jwt');
  await other.goto(link('recovery'));
  await expect(expired(other)).toBeVisible();
  await expect(setPassword(other)).toHaveCount(0);
  expect(await device(other)).toEqual(before);
  expect(await stayed(page)).toBe(true);
});

// The service takes the token and auth-js still refuses the link: here, half of one.
test('a link that only auth-js refuses never asks for a password', async ({ page }) => {
  const other = await twoTabs(page);
  await mark(page);
  const before = await device(page);
  await other.goto(link('recovery').replace('&refresh_token=r', ''));
  await expect(expired(other)).toBeVisible();
  await expect(setPassword(other)).toHaveCount(0);
  expect(await device(other)).toEqual(before);
  expect(await stayed(page)).toBe(true);
});

// Too many asks, or the service down: the link may still be good, and the player’s connection is
// (#1440). The first ask is ours, the second auth-js’s.
for (const [status, nth] of [
  [503, 1],
  [429, 2],
  [503, 2],
] as const) {
  test(`a ${status} at ask ${nth} about a link offers to try again, and blames no connection`, async ({
    page,
  }) => {
    const other = await twoTabs(page);
    await mark(page);
    const before = await device(page);
    let asked = 0;
    await other.route('**/auth/v1/user', (route) =>
      ++asked === nth
        ? route.fulfill({ status, json: { code: 'over_request_rate_limit' } })
        : route.fallback(),
    );
    await other.goto(link('recovery'));
    await expect(didntOpen(other)).toBeFocused();
    await expect(other.getByRole('alert')).toHaveText(
      'Signing in isn’t working just now. Wait a minute, then try again.',
    );
    await expect(expired(other)).toHaveCount(0);
    expect(await device(other)).toEqual(before);
    await button(other, 'Try again').click();
    await wentOn(page, other);
  });
}

test('a connection that drops between the two asks about a link says to check it', async ({
  page,
}) => {
  const other = await twoTabs(page);
  await mark(page);
  const before = await device(page);
  let asked = 0;
  await other.route('**/auth/v1/user', (route) =>
    ++asked === 2 ? route.abort() : route.fallback(),
  );
  await other.goto(link('recovery'));
  await expect(offline(other)).toBeVisible();
  await expect(expired(other)).toHaveCount(0);
  expect(await device(other)).toEqual(before);
  await button(other, 'Try again').click();
  await wentOn(page, other);
});

const THIRD = '00000000-0000-0000-0000-0000000000ff';

/**
 * A third tab, waiting behind an invite for a third account. Its timers of half a second and more
 * are held until `holdsItsLink` lets them go: it looks again after the other link has opened, never
 * beside it. (`page.clock` would stop every tab’s timers.)
 */
async function secondLink(page: Page) {
  const third = await page.context().newPage();
  watchForCrashes(third);
  await fakeSupabase(third, [], [], [], played, WORDS);
  await third.addInitScript(() => {
    const real = window.setTimeout.bind(window);
    Object.assign(window, {
      setTimeout: (run: () => void, ms = 0) => {
        if (ms < 500) return real(run, ms);
        const wait = () => ('letGo' in window ? run() : real(wait, 100));
        return real(wait, ms);
      },
    });
  });
  await third.goto(link('invite', THIRD));
  await expect(warning(third)).toBeVisible();
  return third;
}

/** `waiting` holds its link and says something true, until the player decides. */
async function holdsItsLink(opened: Page, waiting: Page) {
  await waiting.evaluate(() => Object.assign(window, { letGo: true }));
  // No longer so: the tab with the unsaved run is gone.
  await expect(warning(waiting)).toHaveCount(0);
  expect(await who(opened)).toBe(KEEPER_ID);
  await expect(setPassword(opened)).toBeVisible();
  await expect(heading(waiting)).toBeVisible();
  await expect(waiting.getByRole('alert')).toBeVisible();
  await button(waiting, 'Open the link anyway').click();
  await expect(setPassword(waiting)).toBeVisible();
  expect(await who(waiting)).toBe(THIRD);
}

test('a second waiting link doesn’t take over by itself once one is opened', async ({ page }) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  await other.goto(link('recovery'));
  await expect(warning(other)).toBeVisible();
  const third = await secondLink(page);
  await button(other, 'Open the link anyway').click();
  await expect(setPassword(other)).toBeVisible();
  await holdsItsLink(other, third);
});

test('a second waiting link doesn’t take over by itself once the run is saved', async ({
  page,
}) => {
  const other = await twoTabs(page);
  const net = await unsavedRun(page);
  await other.goto(link('recovery'));
  await expect(warning(other)).toBeVisible();
  const third = await secondLink(page);
  net.up = true;
  await go(page, '/');
  await playShortRound(page);
  await expect(setPassword(other)).toBeVisible({ timeout: 20_000 });
  await holdsItsLink(other, third);
});

/** Holds `tab`’s `nth` ask about its link until `release`: from the second on, under the lock. */
async function holdOpening(tab: Page, nth: number) {
  let asked = 0;
  let release = () => {};
  const let_go = new Promise<void>((done) => (release = done));
  let reached = () => {};
  const held = new Promise<void>((done) => (reached = done));
  await tab.route('**/auth/v1/user', async (route) => {
    if (++asked === nth) {
      reached();
      await let_go;
    }
    await route.fallback();
  });
  return { held, release };
}

/** `other` waits on the unsaved run, `third` behind it; `other` is pressed and held on the way. */
async function pressedAndHeld(page: Page, nth: number) {
  const other = await twoTabs(page);
  await unsavedRun(page);
  const opening = await holdOpening(other, nth);
  await other.goto(link('recovery'));
  await expect(warning(other)).toBeVisible();
  const third = await secondLink(page);
  await button(other, 'Open the link anyway').click();
  await opening.held;
  // Nothing is left to wait for, so `third` goes to open its link while `other` is still on the way.
  await page.close();
  await third.evaluate(() => Object.assign(window, { letGo: true }));
  return { other, third, release: opening.release };
}

test('a second waiting link waits for one that is still on its way in', async ({ page }) => {
  const { other, third, release } = await pressedAndHeld(page, 2);
  // Long enough for a link that didn’t wait to be in.
  await third.waitForTimeout(2500);
  release();
  await expect(setPassword(other)).toBeVisible();
  await expect(heading(third)).toBeVisible();
  await expect(third.getByRole('alert')).toContainText('A different account has signed in');
  expect(await who(third)).toBe(KEEPER_ID);
});

test('a tab that hangs on the way in holds no other link up for good', async ({ page }) => {
  test.slow();
  // The third is auth-js’s own ask, which nothing ends. Never released.
  const { third } = await pressedAndHeld(page, 3);
  await expect(third.getByRole('alert')).toHaveText(
    'Another tab has been opening a link for a while, so this one hasn’t opened yet. Try again to open it now, or close that tab first.',
    { timeout: 30_000 },
  );
  await expect(heading(third)).toBeFocused();
  await third.waitForTimeout(2500);
  expect(await who(third)).toBe(ADAM);
  await button(third, 'Try again').click();
  await expect(setPassword(third)).toBeVisible();
  expect(await who(third)).toBe(THIRD);
});

test('a browser that refuses the lock still opens the link', async ({ page }) => {
  const other = await twoTabs(page);
  await other.addInitScript(() => {
    const real = navigator.locks.request.bind(navigator.locks) as (...a: unknown[]) => unknown;
    Object.assign(navigator.locks, {
      request: (name: string, ...rest: unknown[]) =>
        name === 'waymark:link'
          ? Promise.reject(new DOMException('refused', 'SecurityError'))
          : real(name, ...rest),
    });
  });
  await mark(page);
  await other.goto(link('recovery'));
  await wentOn(page, other);
});

test('a sign-in while the question’s code is still loading is noticed', async ({ page }) => {
  const other = await twoTabs(page);
  let release = () => {};
  const let_go = new Promise<void>((done) => (release = done));
  let reached = () => {};
  const held = new Promise<void>((done) => (reached = done));
  await other.route('**/assets/AuthScreens-*.js', async (route) => {
    reached();
    await let_go;
    await route.fallback();
  });
  await other.goto(link('invite', THIRD), { waitUntil: 'commit' });
  await held;
  await page.evaluate(({ key, session }) => localStorage.setItem(key, session), {
    key: CURRENT,
    session: JSON.stringify(fakeSession(KEEPER_ID)),
  });
  release();
  await expect(other.getByRole('alert')).toContainText('A different account has signed in');
  expect(await who(other)).toBe(KEEPER_ID);
});

/** The password is chosen in the link’s tab, which then goes into the app. */
async function choosePassword(tab: Page) {
  await tab.getByLabel('New password', { exact: true }).fill('a new long password');
  await tab.getByLabel('Confirm password', { exact: true }).fill('a new long password');
  await button(tab, 'Save new password').click();
  await expect(setPassword(tab)).toHaveCount(0);
}

// The same account, so nothing is asked: the first tab is left where it was (#1440).
test('a link for the same account leaves a half-done round in the first tab', async ({ page }) => {
  const other = await twoTabs(page);
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.locator('.lesson__key', { hasText: /^K$/ }).click();
  await other.goto(link('recovery', ADAM));
  await expect(setPassword(other)).toBeVisible();
  await choosePassword(other);
  await expect(setPassword(page)).toHaveCount(0);
  for (const c of 'MKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 20_000 });
});

test('a link for the same account never asks the first tab for a password', async ({ page }) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  await mark(page);
  await other.goto(link('recovery', ADAM));
  await expect(setPassword(other)).toBeVisible();
  await choosePassword(other);
  await expect(setPassword(page)).toHaveCount(0);
  await expect(page.getByText('Not saved yet.')).toBeVisible();
  expect(await stayed(page)).toBe(true);
});

test('the question fits a narrow phone with large text', async ({ page }, testInfo) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  await other.goto(link('recovery'));
  await expect(heading(other)).toBeVisible();
  const shot = async (name: string, width: number, height: number) => {
    await other.setViewportSize({ width, height });
    if (process.env.SHOT)
      await other.screenshot({
        path: `${process.env.SHOT}/${testInfo.project.name}-${name}.png`,
        fullPage: true,
      });
  };
  await shot('390', 390, 844);
  await shot('1280', 1280, 800);
  await other.addStyleTag({ content: 'html { font-size: 200% }' });
  await shot('320-large', 320, 700);
  expect(await other.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await button(other, 'Open the link anyway').click();
  await expect(setPassword(other)).toBeVisible();
  expect(await other.evaluate((k) => localStorage.getItem(k) !== null, CURRENT)).toBe(true);
});

test('a kept round is nothing to ask about before a link', async ({ page }) => {
  const other = await twoTabs(page);
  await unsavedRun(page);
  await mark(page);
  await other.goto(link('recovery'));
  await wentOn(page, other);
});
