import type { Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY, WALLET } from './fake-supabase.ts';

/** One Tower round, on a page already in the app, whose save crosses into level 5. */
async function roundThatLevelsUp(page: Page) {
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session_on`, (route) =>
    route.fulfill({
      json: {
        duplicate: false,
        award: {
          ...WALLET,
          xp: 140, // level 5 starts at 140 XP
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
  if (!page.url().includes('open=')) {
    await page.getByRole('button', { name: /Instant Recognition/ }).click();
  }
  await page.getByRole('button', { name: 'Start round' }).click();
  const keys = page.getByRole('group', { name: 'Letter keys' }).or(page.getByLabel('Letter keys'));
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await keys.getByRole('button', { name: 'K', exact: true }).click();
  await roundOver(page);
  const dialog = page.getByRole('dialog', { name: 'Level 5' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  return dialog;
}

/** Opened by its address, so one Back leads to the page before (#1385). */
const STATION = '/signal-tower?open=recognition&run=short';

/** A move made in the app, as its own links make it. */
const go = (page: Page, to: string) =>
  page.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new Event('wm:navigate'));
  }, to);

// The level-up celebration (#19, ADR 0020) had unit tests but no browser test until 2026-11-15:
// the fake database never levels up, so here one save does.
test(
  'a round that crosses a level shows the celebration, its new title and what it paid',
  { tag: '@phone' },
  async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await signedIn(page);
    await page.goto('/signal-tower?run=short');
    const dialog = await roundThatLevelsUp(page);
    await expect(dialog.getByText('Level up!')).toBeVisible();
    // Level 5 is a new title, with "an" before a vowel.
    await expect(dialog.getByText('You are now an Adventurer')).toBeVisible();
    await expect(dialog.getByRole('list', { name: 'Rewards' })).toContainText('+26 gold');
    await expect(dialog.getByRole('list', { name: 'Rewards' })).toContainText('+1 gem');
    await expect(dialog.getByRole('button', { name: 'Continue' })).toBeFocused();
    // It fits a phone: nothing runs off the side.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBe(0);
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  },
);

// The dialog stays while the page behind it changes (the browser's Back), and that page's title
// took the focus from it (#1184).
test('Back to Your House under a level-up: focus stays in the dialog', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await signedIn(page);
  await page.goto('/');
  await go(page, '/house');
  await expect(page.getByRole('heading', { level: 1, name: 'Your House' })).toBeFocused();
  await go(page, STATION);
  const dialog = await roundThatLevelsUp(page);
  await page.goBack();
  const title = page.getByRole('heading', { level: 1, name: 'Your House' });
  await expect(title).toBeVisible();
  const button = dialog.getByRole('button', { name: 'Continue' });
  await expect(button).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button).toBeFocused();
  await page.waitForTimeout(400); // in a dialog’s first moment a key presses nothing (#1194)
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title).toBeFocused();
});

test('Back under a level-up: Continue leaves the focus on the sign of the station left', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await signedIn(page);
  await page.goto('/signal-tower?run=short');
  const dialog = await roundThatLevelsUp(page);
  await page.goBack();
  await expect(page.getByRole('tablist', { name: 'Rooms', includeHidden: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /^Instant Recognition/ })).toBeFocused();
});
