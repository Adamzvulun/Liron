import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { KEEPER_ID, signedIn } from './fake-supabase.ts';
import { go } from './play-lesson.ts';
import { ADAM, besideKeeperInHall, held } from './two-accounts.ts';
import { cantKeep } from './cant-keep.ts';

// A round that didn't get through is kept only in its own tab, and signing out in another tab loses
// it too: that tab asks first (#1376).

// A kept round is no reason to ask before switching (#1698): these rounds are ones the device
// can’t keep. One that is kept is tried below.
test.beforeEach(async ({ context }, info) => {
  if (!info.title.startsWith('a kept round')) await cantKeep(context);
});

const rpc = '**/rest/v1/rpc/save_session_on';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const played = { unlocked: 2, met: ['K', 'M'], runs: 1 };

const WARNING = (doing: string) =>
  `Your progress in another tab isn’t all saved yet, and ${doing} now would lose it. Finish any round or chat you have open there. It then saves by itself once you’re online.`;

/** Copies a short run in the Signal Tower; returns once its save is on its way. */
async function playShortRound(page: Page) {
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  const sent = page.waitForRequest(rpc, { timeout: 20_000 });
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await sent;
}

/** Two tabs of one player: the first plays, the second opens Settings. */
async function twoTabs(page: Page, keeper: boolean) {
  if (keeper) await besideKeeperInHall(page, [], played);
  else await signedIn(page, [], [], played);
  await page.goto('/');
  const other = await page.context().newPage();
  if (keeper) await besideKeeperInHall(other, [], played);
  else await signedIn(other, [], [], played);
  return other;
}

async function toSettings(page: Page) {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
}

/** Plays a round in `page` whose save fails until `net.up`. */
async function playUnsaved(page: Page) {
  const net = { up: false, saved: 0 };
  await page.route(rpc, (route) => {
    if (!net.up) return route.abort();
    net.saved++;
    return route.fallback();
  });
  await playShortRound(page);
  await expect(page.getByText('Not saved yet.')).toBeVisible();
  return net;
}

const WAYS = [
  {
    press: 'Sign out',
    doing: 'signing out',
    anyway: 'Sign out anyway',
    keeper: true,
    after: [null, KEEPER_ID],
  },
  {
    press: 'Switch to Keeper',
    doing: 'switching',
    anyway: 'Switch anyway',
    keeper: true,
    after: [KEEPER_ID, ADAM],
  },
  {
    press: 'Sign in to another account',
    doing: 'switching',
    anyway: 'Go on anyway',
    keeper: false,
    after: [null, ADAM],
  },
];

for (const way of WAYS) {
  test(`“${way.press}” asks about another tab’s unsaved round, and going back keeps it`, async ({
    page,
  }) => {
    const settings = await twoTabs(page, way.keeper);
    const net = await playUnsaved(page);
    await toSettings(settings);
    if (!way.keeper) await button(settings, 'Another account').click();
    await button(settings, way.press).click();
    await expect(settings.getByText(WARNING(way.doing))).toBeVisible();
    await expect(button(settings, way.anyway)).toBeVisible();
    await button(settings, way.press).dblclick();
    await expect(settings.getByText(WARNING(way.doing))).toHaveCount(1);
    if (process.env.SHOT && way.keeper) {
      await settings.setViewportSize({ width: 390, height: 844 });
      await button(settings, way.anyway).scrollIntoViewIfNeeded();
      await settings.screenshot({ path: `${process.env.SHOT}-${way.doing}.png` });
    }
    expect(await held(settings)).toEqual([ADAM, way.keeper ? KEEPER_ID : null]);

    // Back in the first tab, the connection returns: the next round sends the kept one too.
    net.up = true;
    await go(page, '/');
    await playShortRound(page);
    await expect.poll(() => net.saved).toBe(2);
    await expect(settings.getByText(WARNING(way.doing))).toHaveCount(0);
    await button(settings, way.press).click();
    await expect.poll(() => held(settings).catch(() => null)).toEqual(way.after);
  });
}

test('a second tap while the other tabs are being asked doesn’t forget the other account', async ({
  page,
}) => {
  await page.clock.install();
  await besideKeeperInHall(page);
  // On the prototype: Safari's engine doesn't keep a method put on `navigator.locks` itself (#1453).
  await page.addInitScript(() => {
    const real = LockManager.prototype.query;
    LockManager.prototype.query = function (this: LockManager) {
      return new Promise((done) =>
        Object.assign(window, { answer: () => void real.call(this).then(done) }),
      );
    };
  });
  await toSettings(page);
  // The clock stands still, so the wait for the answer doesn't run out by itself (#1425).
  await page.clock.pauseAt(Date.now() + 60_000);
  await button(page, 'Switch to Keeper').click();
  await button(page, 'Forget Keeper').click();
  expect(await held(page)).toEqual([ADAM, KEEPER_ID]);
  await page.evaluate(() => (window as unknown as { answer: () => void }).answer());
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
});

test('“Sign out anyway” goes on despite the other tab', async ({ page }) => {
  const settings = await twoTabs(page, false);
  await playUnsaved(page);
  // Asleep, as a phone leaves a tab in the background: the browser answers for it.
  const sleeper = await page.context().newCDPSession(page);
  await sleeper.send('Page.setWebLifecycleState', { state: 'frozen' });
  await toSettings(settings);
  await button(settings, 'Sign out').click();
  // The keyboard: a click this soon would be taken for a double tap's second one.
  await button(settings, 'Sign out anyway').press('Enter');
  await expect(settings).toHaveURL(/\/welcome\//);
});

test('with a round unsaved in each tab, the question names both', async ({ page }) => {
  const settings = await twoTabs(page, false);
  await playUnsaved(page);
  await settings.goto('/');
  await playUnsaved(settings);
  await go(settings, '/');
  await settings.getByRole('link', { name: 'Settings', exact: true }).click();
  await button(settings, 'Sign out').click();
  await expect(
    settings.getByText(
      'Your progress isn’t all saved yet, and signing out now would lose it. Finish any round or chat you have open in another tab. It then saves by itself once you’re online.',
    ),
  ).toBeVisible();
});

test('with both tabs saved, one press signs out', async ({ page }) => {
  const settings = await twoTabs(page, false);
  const saved = page.waitForResponse(rpc);
  await playShortRound(page);
  await (await saved).finished();
  await toSettings(settings);
  await button(settings, 'Sign out').click();
  await expect(settings).toHaveURL(/\/welcome\//);
});

test('a tab that was closed never causes the question', async ({ page }) => {
  const settings = await twoTabs(page, false);
  await playUnsaved(page);
  await toSettings(settings);
  await page.close();
  await button(settings, 'Sign out').click();
  await expect(settings).toHaveURL(/\/welcome\//);
});
