import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY, WALLET } from './fake-supabase.ts';

// A dialog's focus and keys (#1194, #1209 point 2).

/** A level-up over the Caravanserai's due Guest rank, as when a round's save answers late. */
async function levelUpOverRank(page: Page) {
  let saves = 0;
  await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session`, (route) => {
    saves++;
    return route.fulfill({
      json: {
        duplicate: false,
        award: {
          ...WALLET,
          xp: 140,
          xp_earned: 12,
          gold_earned: 26,
          gems_earned: 1,
          level_before: 4,
          level: 5,
          today: TODAY,
        },
      },
    });
  });
  const go = (to: string) =>
    page.evaluate((path) => {
      history.pushState(null, '', path);
      dispatchEvent(new Event('wm:navigate'));
    }, to);
  await page.goto('/signal-tower?run=short');
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page
    .getByRole('group', { name: 'Letter keys' })
    .or(page.getByLabel('Letter keys'))
    .getByRole('button', { name: 'K', exact: true })
    .click();
  const up = page.getByRole('dialog', { name: 'Level 5' });
  await expect(up).toBeVisible({ timeout: 20_000 });
  await go('/caravanserai');
  const rank = page.getByRole('dialog', { name: 'Guest' });
  await expect(rank).toBeVisible();
  await expect(up.getByRole('button', { name: 'Continue' })).toBeFocused();
  const before = saves;
  return { up, rank, taken: () => saves - before };
}

/** Long enough for a save that had been sent to be counted. */
const settle = (page: Page) => page.waitForTimeout(500);

for (const how of ['held Enter', 'doubled Enter', 'doubled Space'] as const) {
  test(`a ${how} on a level-up leaves the rank card waiting`, async ({ page }) => {
    test.setTimeout(60_000);
    const { up, rank, taken } = await levelUpOverRank(page);
    if (how === 'held Enter') {
      await page.keyboard.down('Enter');
      await page.keyboard.down('Enter'); // the key repeats while held
      await page.waitForTimeout(600); // past the double-press window: still the same press
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
    } else {
      const key = how === 'doubled Enter' ? 'Enter' : 'Space';
      await page.keyboard.press(key);
      await page.keyboard.press(key);
    }
    await expect(up).toHaveCount(0);
    await settle(page);
    expect(taken()).toBe(0);
    const take = rank.getByRole('button', { name: 'Take the rank' });
    await expect(take).toBeFocused();
    // A press of its own takes it.
    await page.keyboard.press('Enter');
    await expect(rank).toHaveCount(0);
    expect(taken()).toBe(1);
  });
}

test('a click on a dialog’s words or surround keeps the button ready for Enter', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { up, rank } = await levelUpOverRank(page);
  const onward = up.getByRole('button', { name: 'Continue' });
  await up.getByRole('heading', { name: 'Level 5' }).click();
  await expect(onward).toBeFocused();
  await page.mouse.click(5, 5);
  await expect(onward).toBeFocused();
  // Words can still be selected.
  const box = await up.getByRole('heading', { name: 'Level 5' }).boundingBox();
  if (!box) throw new Error('no title');
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(onward).toBeFocused();
  expect(await page.evaluate(() => getSelection()?.toString())).toContain('evel');
  await page.keyboard.press('Enter');
  await expect(up).toHaveCount(0);
  await expect(rank).toBeVisible();
});

/** "Delete your account?", filled in with a password that will be refused. */
async function deleteWindow(page: Page) {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  return page.getByRole('dialog', { name: 'Delete your account?' });
}

test('after a refused delete, focus is back on its button and Escape closes', async ({ page }) => {
  const dialog = await deleteWindow(page);
  await dialog.getByLabel('Your password', { exact: true }).fill('not the one');
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  const go = dialog.getByRole('button', { name: 'Delete my account for good' });
  await go.click();
  await expect(dialog.getByRole('alert')).toHaveText('That password isn’t right.');
  await expect(go).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a click on the delete window’s backdrop keeps the field and Escape', async ({ page }) => {
  const dialog = await deleteWindow(page);
  const password = dialog.getByLabel('Your password', { exact: true });
  await password.pressSequentially('half');
  await page.keyboard.press('ArrowLeft');
  await page.mouse.click(2, 2);
  await expect(password).toBeFocused();
  await page.keyboard.type('X');
  await expect(password).toHaveValue('halXf');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});
