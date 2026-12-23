import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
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

/** One Tower round whose save crosses into level 5, as levelup.spec.ts plays it. */
async function levelUp(page: Page) {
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
  const dialog = page.getByRole('dialog', { name: 'Level 5' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  return dialog;
}

test('a level-up opens on what it paid', async ({ page }) => {
  test.setTimeout(60_000);
  const dialog = await levelUp(page);
  await inSight(dialog, dialog.getByRole('list', { name: 'Rewards' }).getByRole('listitem'));
});
