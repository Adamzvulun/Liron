import type { Locator, Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY, WALLET } from './fake-supabase.ts';

// A panel opens at its top, with its button stuck over the bottom (#1005). On a short screen (640 ×
// 360, a 1280 × 720 one at 200% zoom) what a player opened it for, or must be told, is above that.

test.beforeEach(({ page }) => page.setViewportSize({ width: 640, height: 360 }));

/**
 * Each of these is wholly inside the panel and above the button's strip. Not toBeInViewport, which
 * doesn't see what covers a thing.
 */
async function inSight(dialog: Locator, things: Locator) {
  await expect(things.first()).toBeAttached();
  await expect
    .poll(async () => {
      const top = (await dialog.boundingBox())?.y ?? 0;
      const limit = (await dialog.locator('.dialog__foot').boundingBox())?.y ?? 0;
      const hidden: string[] = [];
      for (const thing of await things.all()) {
        const box = await thing.boundingBox();
        const under = Math.round((box?.y ?? 0) + (box?.height ?? 0) - limit);
        if (!box || box.y < top - 0.5 || under > 0)
          hidden.push(`${await thing.innerText()}: ${under} px under`);
      }
      return hidden;
    })
    .toEqual([]);
}

test('a chest opens on what it held', async ({ page }) => {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }],
  });
  await page.goto('/notice-board');
  await page.getByRole('region', { name: 'Chests' }).getByRole('button', { name: 'Open' }).click();
  const dialog = page.getByRole('dialog', { name: 'Brass chest' });
  const loot = dialog.getByRole('list', { name: 'Inside' }).getByRole('listitem');
  await expect(loot).toHaveCount(4);
  await inSight(dialog, loot);
});

test('the daily goal opens on what it paid', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('button', { name: /^Daily goal/ }).click();
  await page.getByRole('button', { name: '5 minutes a day', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '3 days' });
  await inSight(dialog, dialog.getByRole('list', { name: 'Daily chest' }).getByRole('listitem'));
});

test('a rank that couldn’t be saved says so in sight, each time', async ({ page }) => {
  await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session`, (route) =>
    route.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/caravanserai');
  const dialog = page.getByRole('dialog', { name: 'Guest' });
  for (let go = 0; go < 2; go++) {
    await dialog.getByRole('button', { name: 'Take the rank' }).click();
    await inSight(dialog, dialog.getByRole('alert'));
    // Back to the top, as a player reading it again would, before a second try.
    await dialog.evaluate((d) => (d.scrollTop = 0));
  }
});

// The longest a chest can hold (open_chest; lootOf): the most gold and gems, the widest item a
// chest can give (never rank gear) new or already owned, and a shield paid in gold, at its price.
for (const [item, itemGold] of [
  ['wallpaper-rose-stripe', 180],
  ['wallpaper-rose-stripe', 0],
  ['gold-sirwal', 450],
] as const)
  test(`the longest loot is whole: ${item}, ${itemGold} gold`, async ({ page }) => {
    await signedIn(page, [], [], null, [], {
      chests: [{ id: 'c1', kind: 'jeweled', source: 'streak', source_key: '2026-11-02:30' }],
    });
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/open_chest`, (route) =>
      route.fulfill({
        json: {
          id: 'c1',
          kind: 'jeweled',
          gold: 150,
          gems: 2,
          item,
          item_gold: itemGold,
          shield: true,
          shield_gold: 120,
          already_open: false,
          wallet: { gold: 999, gems: 9, streak_shields: 2 },
        },
      }),
    );
    await page.goto('/notice-board');
    await page
      .getByRole('region', { name: 'Chests' })
      .getByRole('button', { name: 'Open' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Jeweled chest' });
    const loot = dialog.getByRole('list', { name: 'Inside' }).getByRole('listitem');
    await expect(loot).toHaveCount(4);
    await inSight(dialog, loot);
  });

/** Focus that leaves the button and comes back must not scroll the card away from its title. */
for (const [width, height] of [
  [360, 640],
  [640, 360],
] as const)
  test(`Tab back to the button leaves the card where it was, ${width} × ${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
    await page.goto('/caravanserai');
    const dialog = page.getByRole('dialog', { name: 'Guest' });
    const go = dialog.getByRole('button', { name: 'Take the rank' });
    await expect(go).toBeFocused();
    // Opened and still: then a bare press, since locator.click may scroll the card itself. Held
    // down, because the release hands the focus back by itself (#1194).
    await dialog.evaluate((d) =>
      Promise.all(
        d
          .getAnimations()
          .filter((x) => x.timeline === document.timeline)
          .map((x) => x.finished),
      ),
    );
    const box = await dialog.getByRole('heading', { name: 'Guest' }).boundingBox();
    await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + 10);
    await page.mouse.down();
    await expect(go).not.toBeFocused();
    expect(await dialog.evaluate((d) => d.scrollTop)).toBe(0);
    await page.keyboard.press('Tab');
    await expect(go).toBeFocused();
    expect(await dialog.evaluate((d) => d.scrollTop)).toBe(0);
    await page.mouse.up();
    await expect(go).toBeFocused();
    expect(await dialog.evaluate((d) => d.scrollTop)).toBe(0);
  });

/** An edge over the button says there is more under it, and goes at the end. */
test('the button’s strip has an edge only while more lies below', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  // The harder case: reduced motion stops every animation, and this edge is not motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
  await page.goto('/caravanserai');
  const dialog = page.getByRole('dialog', { name: 'Guest' });
  // Its alpha: the edge there is 0.55, gone is 'none' or a clear one.
  const edge = () =>
    dialog.locator('.dialog__foot').evaluate((f) => getComputedStyle(f).boxShadow.includes('0.55'));
  await expect(dialog).toBeVisible();
  await expect.poll(edge).toBe(true);
  await dialog.evaluate((d) => (d.scrollTop = d.scrollHeight));
  await expect.poll(edge).toBe(false);
});

/** One Tower round whose save crosses into level 5, as levelup.spec.ts plays it. */
async function levelUp(page: Page) {
  await page.clock.install();
  await signedIn(page);
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session`, (route) =>
    route.fulfill({
      json: {
        duplicate: false,
        award: {
          ...WALLET,
          xp: 140,
          gold: WALLET.gold + 26,
          gems: WALLET.gems + 1,
          xp_earned: 12,
          gold_earned: 26,
          gems_earned: 1,
          level_before: 4,
          level: 5,
          today: { ...TODAY, minutes: TODAY.minutes + 1 },
        },
      },
    }),
  );
  await page.goto('/signal-tower?run=short');
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  const keys = page.getByRole('group', { name: 'Letter keys' }).or(page.getByLabel('Letter keys'));
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await keys.getByRole('button', { name: 'K', exact: true }).click();
  await roundOver(page);
  const dialog = page.getByRole('dialog', { name: 'Level 5' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  return dialog;
}

test('a level-up opens on what it paid', async ({ page }) => {
  test.setTimeout(60_000);
  const dialog = await levelUp(page);
  await inSight(dialog, dialog.getByRole('list', { name: 'Rewards' }).getByRole('listitem'));
});
