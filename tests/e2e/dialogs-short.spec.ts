import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn } from './fake-supabase.ts';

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

// The longest a chest can hold (open_chest; loot.ts): the most gold and gems, the widest item a
// chest can give (never rank gear) new or already owned, and a shield paid in gold, at its price.
for (const [item, itemGold] of [['wallpaper-rose-stripe', 180]] as const)
  test(
    `the longest loot is whole: ${item}, ${itemGold} gold`,
    { tag: '@phone' },
    async ({ page }) => {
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
    },
  );

// "Delete your account?" (#1209): its title, its messages and its buttons' words, on short screens
// and large text.

/** The window, with the browser's text size set as a player would (16 px is normal). */
async function deleteWindow(page: Page, width: number, height: number, text: number) {
  await page.setViewportSize({ width, height });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: (16 * text) / 100 } });
  await signedIn(page);
  // What the shared stub doesn't know, or the download fails (delete-account.spec.ts).
  await page.route(
    new RegExp(
      `${FAKE_SUPABASE_URL}/rest/v1/(rating_log|subject_events|daily_chests|daily_contracts|player_achievements|friend_codes|homes)`,
    ),
    (route) => route.fulfill({ json: [] }),
  );
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.evaluate((d) => Promise.all(d.getAnimations().map((x) => x.finished)));
  return dialog;
}

const SIZES = [[360, 640, 200]] as const;

for (const [width, height, text] of SIZES) {
  const at = `${width} × ${height}, text ${text}%`;

  test(`the delete window on a short screen: ${at}`, { tag: '@phone' }, async ({ page }) => {
    const dialog = await deleteWindow(page, width, height, text);
    const title = dialog.getByRole('heading', { name: 'Delete your account?' });
    await expect(dialog).toBeFocused();
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByText('This removes your progress')).toBeInViewport();
    expect(await dialog.evaluate((d) => d.scrollTop)).toBe(0);
    // Shift+Tab from the window goes round to the last button, and Tab on to the first.
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('button', { name: 'Keep my account' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Download my data first' })).toBeFocused();

    // Each button holds its words.
    for (const name of [
      'Download my data first',
      'Delete my account for good',
      'Keep my account',
    ]) {
      const spill = await dialog
        .getByRole('button', { name })
        .evaluate((b) => b.scrollHeight - b.clientHeight);
      expect(spill, name).toBeLessThanOrEqual(0);
    }

    // What became of a download or a delete comes into sight.
    const keep = dialog.getByRole('button', { name: 'Download my data first' });
    const go = dialog.getByRole('button', { name: 'Delete my account for good' });
    /** The space between a button and its message. */
    const gap = async (a: Locator, b: Locator) => {
      const [x, y] = [await a.boundingBox(), await b.boundingBox()];
      if (!x || !y) throw new Error('not there');
      return Math.max(y.y - (x.y + x.height), x.y - (y.y + y.height));
    };
    /** Presses, then presses again with the answer scrolled away: it comes back each time. */
    const twice = async (button: Locator, message: Locator) => {
      await button.click();
      await expect(message).toBeInViewport({ ratio: 1 });
      expect(await gap(button, message)).toBeLessThan(24);
      await button.focus();
      // Scrolled just past the answer, below it or above. A small window at normal text may have
      // no such place: the answer is then never out of sight.
      const hidden = await message.evaluate((m: HTMLElement) => {
        const d = m.closest('[role="dialog"]') as HTMLElement;
        const from = m.getBoundingClientRect().top - d.getBoundingClientRect().top - d.clientTop;
        const top = from + d.scrollTop;
        const below = top - d.clientHeight;
        const to = below >= 0 ? below : top + m.offsetHeight;
        d.scrollTop = to;
        return Math.abs(d.scrollTop - to) < 1;
      });
      if (hidden) await expect(message).not.toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Enter');
      await expect(message).toBeInViewport({ ratio: 1 });
    };
    await twice(keep, dialog.getByText('Saved to your downloads.'));
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/wallets*`, (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await dialog.evaluate((d) => (d.scrollTop = 0));
    await twice(keep, dialog.getByText('Couldn’t save your data. Try again.'));
    await dialog.getByLabel('Your password', { exact: true }).fill('not the one');
    await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
    await twice(go, dialog.getByText('That password isn’t right.'));
  });
}
