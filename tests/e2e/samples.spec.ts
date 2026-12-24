import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSession, signedIn, type Extras } from './fake-supabase.ts';

// "Unlock everything" shows the keeper sample friends and challenges (#1216).
const SAMPLE = '5a3b1e00-0000-0000-0000-';

const keeper = async (page: Page, listed: boolean, extras?: Extras, updates?: unknown[]) => {
  await signedIn(page, updates, [], null, [], extras);
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: listed }));
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: listed }));
  /** Every request that named a sample: there must be none. */
  const leaked: string[] = [];
  page.on('request', (r) => {
    if (`${r.url()} ${r.postData() ?? ''}`.includes(SAMPLE) && r.url().includes(':54321'))
      leaked.push(r.url());
  });
  return leaked;
};

const testTab = async (page: Page) => {
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
};

const unlock = async (page: Page) => {
  await testTab(page);
  await page.getByRole('button', { name: 'Unlock everything' }).click();
  await expect(
    page.getByText('Sample friends, challenges, achievements, titles and gear will show too'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'for you only' })).toBeVisible();
};

const emptyArena = (page: Page) => page.getByText('Add a friend with your friend code first.');

test('a keeper with no friends unlocks everything, finds the Arena full, and empties it again', async ({
  page,
}) => {
  const leaked = await keeper(page, true);
  await page.goto('/arena');
  await expect(emptyArena(page)).toBeVisible();

  await unlock(page);
  await page.goto('/arena');
  const forYou = page.getByRole('region', { name: 'For you' });
  await expect(forYou).toContainText('Sample Basma challenges you to a callsign rush: 18');
  await expect(forYou).toContainText('Sample Omar challenges you to a Codebook round: 9');
  await expect(page.getByRole('region', { name: 'Yours' })).toContainText(
    'You challenged Sample Lina',
  );
  const done = page.getByRole('region', { name: 'Done' });
  await expect(done).toContainText('That was your best yet.');
  await expect(done).toContainText('Sample Omar let it go.');
  await expect(done).toContainText('no answer in time.');
  await forYou.getByRole('button', { name: 'Let it go' }).first().click();
  await expect(done).toContainText('Sample Basma’s rush challenge to you: you let it go.');

  await page.goto('/house#fellowship');
  await expect(page.getByRole('list', { name: 'Your friends' })).toContainText('Sample Basma');
  await expect(page.getByText('it isn’t in your wardrobe')).toBeVisible();
  await page.goto('/notice-board');
  for (const name of ['Together this week', 'This week’s league'])
    await expect(page.getByRole('region', { name })).toContainText('no gold is paid for it');
  await expect(page.getByText(/top 3 earn/)).toHaveCount(0);
  await expect(page.getByText(/Everyone who helps gets/)).toHaveCount(0);
  await page.goto('/house#fellowship');
  await page.getByRole('link', { name: 'Visit Sample Basma’s house' }).click();
  await expect(page.getByRole('heading', { name: 'Sample Basma’s house' })).toBeVisible();
  await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
  const letterbox = page.getByRole('dialog', { name: 'Sample Basma’s letterbox' });
  await expect(letterbox).toContainText(
    'Sample Basma is only a sample, so nothing you leave here is sent.',
  );
  await letterbox.getByRole('button', { name: /The tea is very hot/ }).click();
  await expect(letterbox.getByRole('status')).toHaveText(
    'Sample Basma is only a sample, so nothing was sent.',
  );
  await letterbox.getByRole('button', { name: 'Back to the room' }).click();
  await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
  await expect(letterbox.getByRole('status')).toHaveText(
    'Sample Basma is only a sample, so nothing was sent.',
  );

  await testTab(page);
  await page.getByRole('button', { name: 'Take the samples away' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'the samples are gone' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unlock everything' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Take the samples away' })).toHaveCount(0);
  await page.goto('/arena');
  await expect(emptyArena(page)).toBeVisible();
  expect(leaked).toEqual([]);
});

test('an ordinary player who sets the flag by hand sees no samples', async ({ page }) => {
  await keeper(page, false);
  await page.addInitScript(
    (id) => localStorage.setItem(`waymark:samples:${id}`, '1'),
    fakeSession().user.id,
  );
  const asked = page.waitForResponse('**/rest/v1/rpc/admin_listed');
  await page.goto('/arena');
  await asked;
  await expect(emptyArena(page)).toBeVisible();
  await page.goto('/house#fellowship');
  await expect(page.getByText(/No friends here yet/)).toBeVisible();
  await expect(page.getByText(/Sample/)).toHaveCount(0);
});

test('a keeper tries on sample gear and a sample title, and none of it is ever sent', async ({
  page,
}) => {
  const updates: unknown[] = [];
  await keeper(page, true, { earned: ['first-light'], owned: ['cloak'] }, updates);
  /** Every body sent to the server that could carry a look or a title. */
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes(':54321') && r.method() !== 'GET')
      sent.push(`${r.url()} ${r.postData() ?? ''}`);
  });
  await unlock(page);

  await page.goto('/house#wardrobe');
  const tarboosh = page.locator('label', { hasText: 'Red tarboosh' });
  await expect(tarboosh).toContainText('Sample');
  await expect(page.locator('label', { hasText: 'Merchant cloak' })).not.toContainText('Sample');
  await expect(page.getByText(/still to find/)).toHaveCount(0);
  await tarboosh.click();
  await page.locator('label[title="Rose dye"]').click();
  await page.locator('label', { hasText: 'Merchant cloak' }).click();
  await page.getByRole('button', { name: 'Save my look' }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Saved. Samples aren’t sent, so friends don’t see them.' }),
  ).toBeVisible();
  expect(updates).toEqual([
    { avatar: expect.objectContaining({ gear: { torso: 'tunic', back: 'cloak' } }) },
  ]);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Red tarboosh Sample' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Rose dye Sample' })).toBeChecked();

  // A change of hash alone doesn't turn the house to another panel: leave it first.
  await page.goto('/');
  await page.goto('/house#trophies');
  const wall = page.getByRole('region', { name: 'Achievements' });
  await expect(wall.getByText('1 of 25 earned. The other 24 are shown as samples.')).toBeVisible();
  await expect(wall.getByRole('listitem').filter({ hasText: 'Overspeed' })).toContainText(
    'Sample: not earned yet',
  );
  await wall.locator('label', { hasText: 'the Quick-Eared (Sample)' }).click();
  await expect(wall.getByRole('radio', { name: 'the Quick-Eared (Sample)' })).toBeChecked();
  await page.reload();
  await expect(wall.getByRole('radio', { name: 'the Quick-Eared (Sample)' })).toBeChecked();
  await page.goto('/');
  const title = page.locator('.hud__title');
  await expect(title).toHaveText('the Quick-Eared (Sample)');
  // The mark makes the line longer: the level stays on a phone’s screen.
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('.hud__level')).toBeInViewport({ ratio: 1 });

  // Taken away from the keeper's room, over the square: everything goes back at once.
  await page.getByRole('button', { name: /keeper’s room/i }).click();
  await page.getByRole('tab', { name: 'Tools' }).click();
  await page.getByRole('button', { name: 'Take the samples away' }).click();
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
  await expect(title).toHaveText('Wanderer');
  await page.goto('/house#wardrobe');
  await expect(page.getByRole('radio', { name: 'Red tarboosh' })).toHaveCount(0);
  await expect(page.getByText(/^Sample$/)).toHaveCount(0);
  expect(sent.filter((s) => /tarboosh|rose-dye|Quick-Eared|set_title/.test(s))).toEqual([]);
});

for (const saved of [true, false]) {
  test(`a Wardrobe left open drops ${saved ? 'saved' : 'unsaved'} samples taken away in another tab`, async ({
    page,
    context,
  }) => {
    const updates: unknown[] = [];
    const extras: Extras = { owned: ['cloak'] };
    await keeper(page, true, extras, updates);
    await unlock(page);
    await page.goto('/house#wardrobe');
    await page.locator('label', { hasText: 'Merchant cloak' }).click();
    await page.locator('label', { hasText: 'Red tarboosh' }).click();
    await page.locator('label[title="Rose dye"]').click();
    await page.locator('label', { hasText: 'Map scroll' }).click();
    const save = page.getByRole('button', { name: 'Save my look' });
    if (saved) {
      await save.click();
      await expect(page.getByRole('status').filter({ hasText: 'Samples aren’t' })).toBeVisible();
      // The fake database doesn't keep a look: hand it back what was sent.
      extras.avatar = (updates[0] as { avatar: unknown }).avatar;
    }

    const other = await context.newPage();
    await keeper(other, true);
    await other.goto('/admin');
    await other.getByRole('tab', { name: 'Tools' }).click();
    await other.getByRole('button', { name: 'Take the samples away' }).click();
    await other.close();

    await expect(page.getByText(/^Sample$/)).toHaveCount(0);
    for (const name of ['Plain', 'Teal (undyed)'])
      await expect(page.getByRole('radio', { name }).last()).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Teal (undyed)' })).toBeChecked();
    for (const slot of ['head', 'hand'])
      await expect(page.locator(`input[name="gear-${slot}"]`).first()).toBeChecked();
    // A real choice not yet saved is still there.
    await expect(page.getByRole('radio', { name: 'Merchant cloak' })).toBeChecked();
    await expect(page.getByText('The city sees your new look.')).toHaveCount(0);
    if (saved) await expect(save).toBeDisabled();
    else {
      await save.click();
      await expect(page.getByText('The city sees your new look.')).toBeVisible();
      expect(updates).toEqual([
        { avatar: expect.objectContaining({ gear: { torso: 'tunic', back: 'cloak' } }) },
      ]);
    }
  });
}

test('an ordinary player on the keeper’s browser gets no sample gear or title', async ({
  page,
}) => {
  await keeper(page, false);
  await page.addInitScript((id) => {
    const tried = JSON.stringify({ gear: { head: 'tarboosh' }, title: 'the Quick-Eared' });
    for (const account of [id, 'the-keeper']) {
      localStorage.setItem(`waymark:samples:${account}`, '1');
      localStorage.setItem(`waymark:samples:${account}:tried`, tried);
    }
  }, fakeSession().user.id);
  await page.goto('/house#wardrobe');
  await expect(page.getByRole('radio', { name: 'Traveler’s tunic' })).toBeChecked();
  await expect(page.getByRole('radio', { name: /tarboosh/ })).toHaveCount(0);
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('.hud__title')).toHaveText('Wanderer');
});
