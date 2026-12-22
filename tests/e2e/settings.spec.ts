import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

// Settings' rows (#964, ADR 0068): five groups, and a long part opens under its row.

test.beforeEach(async ({ page }) => {
  await signedIn(page, [], [], null, [], {
    invites: { inviter: true },
    fellowship: { friends: [friendCard('00000000-0000-4000-8000-0000000000b1', 'Basma')] },
  });
  await page.goto('/settings');
  // The Friends group comes last, once both of its answers are in.
  await expect(page.getByRole('switch', { name: 'Share my milestones' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Invite a friend' })).toBeVisible();
});

test('the groups come in their order, and what Adam can see is in plain view', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'You',
    'Sound',
    'Friends',
    'Help',
    'Account',
  ]);
  await expect(
    page.getByText(
      'Your name, email, progress and activity, never your notes, recordings or pasted lyrics.',
    ),
  ).toBeVisible();
});

test('a row opens and closes from the keyboard, right under itself, and keeps the focus', async ({
  page,
}) => {
  const row = page.getByRole('button', { name: 'Password', exact: true });
  const field = page.getByLabel('New password', { exact: true });
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(row).toBeFocused();
  await expect(field).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Space');
  await expect(row).toHaveAttribute('aria-expanded', 'false');
  await expect(row).toBeFocused();
  await expect(field).toHaveCount(0);
});

test('a press anywhere on a row counts, its line and its right end too', async ({ page }) => {
  const clicks = page.getByRole('switch', { name: 'Clicks and chimes' });
  const was = await clicks.isChecked();
  const row = await page.getByText('Clicks and chimes').locator('..').boundingBox();
  if (!row) throw new Error('no row');
  await page.mouse.click(row.x + row.width / 2, row.y + row.height - 6);
  await expect(clicks).toBeChecked({ checked: !was });
  await page.getByText('Where our words come from').click({ force: true });
  await expect(page.getByRole('link', { name: 'Maknuune' })).toBeVisible();
});

// 640 px is a 1280 px window at 200% zoom.
for (const width of [320, 412, 640, 1280])
  test(`at ${width} px nothing scrolls sideways, closed or open`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await wide()).toBeLessThanOrEqual(width);
    if (width === 412) {
      // It was 1,749 px of sections run together (2026-12-21).
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1250);
    }
    for (const row of await page.locator('.settings__row').all())
      expect((await row.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    const closed = page.locator('main [aria-expanded="false"]');
    while (await closed.count()) await closed.first().click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    await expect(page.getByLabel('Invite link')).toBeVisible();
    expect(await wide()).toBeLessThanOrEqual(width);
  });

test('Tab brings each row into view whole, on a short narrow phone (#970)', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole('heading', { level: 1 }).focus();
  const cut: string[] = [];
  let stops = 0;
  for (;;) {
    await page.keyboard.press('Tab');
    const row = await page.evaluate(() => {
      const row = document.activeElement?.closest('.settings__row');
      if (!row) return null;
      const r = row.getBoundingClientRect();
      return { name: row.textContent, whole: r.top >= 0 && r.bottom <= innerHeight };
    });
    if (!row) break;
    stops++;
    if (!row.whole) cut.push(row.name ?? '');
  }
  expect(cut).toEqual([]);
  expect(stops).toBeGreaterThan(8);
});

test('an empty status line is still there to be read out when it fills (#970)', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Name', exact: true }).click();
  const empty = page.locator('.settings__form [role="status"]:empty');
  await expect(empty).toHaveCount(1);
  // Hidden with display: none it would leave the accessibility tree, and "Saved" go unheard.
  expect(await empty.evaluate((e) => getComputedStyle(e).display)).not.toBe('none');
});

test('the tab is named for Settings, and for the app again on the way out (#1001)', async ({
  page,
}) => {
  await expect(page).toHaveTitle('Settings – Waymark');
  await page.getByRole('link', { name: 'Back to the square' }).click();
  await expect(page).toHaveTitle('Waymark');
});

test('the Credits links are big enough to tap (#1001)', async ({ page }) => {
  await page.getByRole('button', { name: 'Credits', exact: true }).click();
  for (const name of ['Maknuune', 'CC BY-SA 4.0']) {
    const box = await page.getByRole('link', { name }).boundingBox();
    expect(box?.height, name).toBeGreaterThanOrEqual(24);
  }
});
