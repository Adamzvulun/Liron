import type { Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY, WALLET } from './fake-supabase.ts';

/** One Tower round, on a page already in the app, whose save crosses into level 5. */
async function roundThatLevelsUp(page: Page, today: object = {}, realTime = false) {
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session`, (route) =>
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
          today: { ...TODAY, minutes: TODAY.minutes + 1, ...today },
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
  if (!realTime) await roundOver(page);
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
test('a round that crosses a level shows the celebration, its new title and what it paid', async ({
  page,
}) => {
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
});

// The dialog stays while the page behind it changes (the browser's Back), and that page's title
// took the focus from it (#1184).
for (const [path, name] of [
  ['/house', 'Your House'],
  ['/market', 'Market'],
] as const) {
  test(`Back to ${name} under a level-up: focus stays in the dialog`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await signedIn(page);
    await page.goto('/');
    await go(page, path);
    await expect(page.getByRole('heading', { level: 1, name })).toBeFocused();
    await go(page, STATION);
    const dialog = await roundThatLevelsUp(page);
    await page.goBack();
    const title = page.getByRole('heading', { level: 1, name });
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
}

test('a double click on a level-up leaves the daily goal behind it open (#1413)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  // On the real clock: a held one and a click’s own time don’t agree.
  await signedIn(page);
  await page.goto('/signal-tower?run=short');
  const dialog = await roundThatLevelsUp(
    page,
    { goal_reached: true, goal_reached_now: true, streak: 3, chest_gold: 20, chest_gems: 0 },
    true,
  );
  await dialog.getByRole('button', { name: 'Continue' }).click();
  const goal = page.getByRole('dialog', { name: '3 days' });
  const onward = goal.getByRole('button', { name: 'Continue' });
  // Sent straight to it: waiting for the panel to stop moving would outlast the pair.
  await onward.dispatchEvent('click', { detail: 1 });
  await expect(goal).toBeVisible();
  await page.waitForTimeout(500);
  await onward.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a level-up closed on the square leaves focus on its title', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await signedIn(page);
  await page.goto('/signal-tower?run=short');
  const dialog = await roundThatLevelsUp(page);
  await go(page, '/');
  const button = dialog.getByRole('button', { name: 'Continue' });
  await expect(button).toBeFocused();
  await button.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Waymark' })).toBeFocused();
});

// Each kind of page mounted its own copy of the level-up, so a press begun before the next page
// drew ended on another button, and nothing was clicked.
test('a press on Continue held while the square draws still closes the level-up', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await signedIn(page);
  await page.goto('/signal-tower?run=short');
  const dialog = await roundThatLevelsUp(page);
  // The board has finished growing, so the pointer is where the button stays.
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  await dialog.getByRole('button', { name: 'Continue' }).hover();
  await page.mouse.down();
  await go(page, '/');
  const title = page.getByRole('heading', { level: 1, name: 'Waymark' });
  await expect(title).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title).toBeFocused();
});

// A dialog that mounts under the level-up, as Back reaches its page, takes nothing from it.
for (const [what, path, under, button, state] of [
  ['the wardrobe', '/house#wardrobe', 'Wardrobe', '← Back to the room', null],
  ['a rank', '/caravanserai', 'Guest', 'Take the rank', { lesson: 8, done: true, guest: true }],
] as const) {
  test(`${what} under a level-up: only the top dialog acts`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await signedIn(page, [], [], state);
    await page.goto('/');
    await go(page, path);
    const below = page.getByRole('dialog', { name: under });
    await expect(below.getByRole('button', { name: button })).toBeFocused();
    await go(page, STATION);
    const dialog = await roundThatLevelsUp(page);
    await page.goBack();
    await expect(below).toBeVisible();
    const onward = dialog.getByRole('button', { name: 'Continue' });
    await expect(onward).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(onward).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(onward).toBeFocused();
    await dialog.getByRole('heading', { name: 'Level 5' }).click();
    await expect(below.getByRole('button', { name: button })).not.toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(below.getByRole('button', { name: button })).toBeFocused();
  });
}

test('a level-up closed on the Guidebook leaves focus on its title', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await signedIn(page);
  await page.goto('/signal-tower?run=short');
  const dialog = await roundThatLevelsUp(page);
  await go(page, '/guidebook');
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toBeVisible();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(title).toBeFocused();
});

// Back reaches the book's page under the dialog (#1202): the page's title takes nothing from it.
test('Back to a Guidebook page under a level-up: focus stays in the dialog', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await signedIn(page);
  await page.goto('/guidebook?page=market');
  const title = page.getByRole('heading', { name: 'The Market', exact: true });
  await expect(title).toBeVisible();
  await go(page, STATION);
  const dialog = await roundThatLevelsUp(page);
  await page.goBack();
  await expect(title).toBeVisible();
  const button = dialog.getByRole('button', { name: 'Continue' });
  await expect(button).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await button.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(title).toBeVisible();
});

// Back from a station is the hall (#1385), whose sign takes nothing from the dialog.
test('Back to the hall under a level-up: focus stays in the dialog', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await signedIn(page);
  await page.goto('/signal-tower?run=short');
  const dialog = await roundThatLevelsUp(page);
  await page.goBack();
  await expect(page.getByRole('tablist', { name: 'Rooms', includeHidden: true })).toBeAttached();
  const button = dialog.getByRole('button', { name: 'Continue' });
  await expect(button).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await button.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
