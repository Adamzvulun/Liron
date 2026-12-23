import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSession, signedIn } from './fake-supabase.ts';

// "Unlock everything" shows the keeper sample friends and challenges (#1216).
const SAMPLE = '5a3b1e00-0000-0000-0000-';

const keeper = async (page: Page, listed: boolean) => {
  await signedIn(page);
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
  await expect(page.getByText('Sample friends and challenges will show too')).toBeVisible();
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
