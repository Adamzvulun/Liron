import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { KEEPER_ID } from './fake-supabase.ts';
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
async function twoTabs(page: Page) {
  await besideKeeperInHall(page, [], played);
  await page.goto('/');
  const other = await page.context().newPage();
  await besideKeeperInHall(other, [], played);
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
    after: [null, KEEPER_ID],
  },
  {
    press: 'Switch to Keeper',
    doing: 'switching',
    anyway: 'Switch anyway',
    after: [KEEPER_ID, ADAM],
  },
];

for (const way of WAYS) {
  test(`“${way.press}” asks about another tab’s unsaved round, and going back keeps it`, async ({
    page,
  }) => {
    const settings = await twoTabs(page);
    const net = await playUnsaved(page);
    await toSettings(settings);
    await button(settings, way.press).click();
    await expect(settings.getByText(WARNING(way.doing))).toBeVisible();
    await expect(button(settings, way.anyway)).toBeVisible();
    await button(settings, way.press).dblclick();
    await expect(settings.getByText(WARNING(way.doing))).toHaveCount(1);
    if (process.env.SHOT) {
      await settings.setViewportSize({ width: 390, height: 844 });
      await button(settings, way.anyway).scrollIntoViewIfNeeded();
      await settings.screenshot({ path: `${process.env.SHOT}-${way.doing}.png` });
    }
    expect(await held(settings)).toEqual([ADAM, KEEPER_ID]);

    // As the warning goes, “Forget Keeper” moves up to where “Switch anyway” was: a tap aimed at
    // that button in the same moment forgets no account (#1414).
    let tapped: Promise<void> | undefined;
    if (way.press.startsWith('Switch')) {
      const anyway = button(settings, way.anyway);
      await anyway.evaluate((b) => b.scrollIntoView({ block: 'center' }));
      const box = await anyway.boundingBox();
      if (!box) throw new Error('no button to measure');
      // Watched from before the save, so the tap follows at once.
      tapped = settings
        .waitForFunction(
          (label) => [...document.querySelectorAll('button')].every((b) => b.textContent !== label),
          way.anyway,
          { polling: 'raf', timeout: 25_000 },
        )
        .then(() => settings.mouse.click(box.x + box.width / 2, box.y + box.height / 2));
    }

    // Back in the first tab, the connection returns: the next round sends the kept one too.
    net.up = true;
    await go(page, '/');
    await playShortRound(page);
    await expect.poll(() => net.saved).toBe(2);
    if (tapped) {
      await tapped;
      // Nothing happening can't be waited on: give a press a moment to land.
      await settings.waitForTimeout(300);
      expect(await held(settings)).toEqual([ADAM, KEEPER_ID]);
    }
    await expect(settings.getByText(WARNING(way.doing))).toHaveCount(0);
    await button(settings, way.press).click();
    await expect.poll(() => held(settings).catch(() => null)).toEqual(way.after);
  });
}

/** Settings in a browser that answers about other tabs only at `answer()`. */
async function slowToAnswer(page: Page) {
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
  return () => page.evaluate(() => (window as unknown as { answer: () => void }).answer());
}

test('a second tap while the other tabs are being asked doesn’t forget the other account', async ({
  page,
}) => {
  const answer = await slowToAnswer(page);
  await button(page, 'Switch to Keeper').click();
  await button(page, 'Forget Keeper').click();
  expect(await held(page)).toEqual([ADAM, KEEPER_ID]);
  await answer();
  await expect.poll(() => held(page).catch(() => null)).toEqual([KEEPER_ID, ADAM]);
});

test('“Sign out” says it’s on its way while the browser is slow to answer, and leaving Settings calls it off (#1414, 124)', async ({
  page,
}) => {
  const answer = await slowToAnswer(page);
  await button(page, 'Sign out').click();
  await expect(button(page, 'Sign out')).toHaveAccessibleDescription('Signing out…');
  await page.getByRole('link', { name: '← Back to the square' }).click();
  await expect(page).toHaveURL(/:\d+\/$/);
  await answer();
  // Nothing happening can't be waited on: signing out takes a moment, so give it one.
  await page.waitForTimeout(1000);
  await expect(page).toHaveURL(/:\d+\/$/);
  expect(await held(page)).toEqual([ADAM, KEEPER_ID]);
});
