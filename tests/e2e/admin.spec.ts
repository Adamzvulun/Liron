import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The admin page (#840): the database's is_admin() decides (#839); the page asks nothing else.
const asking = async (page: import('@playwright/test').Page, answer: boolean | 'error') => {
  await signedIn(page);
  // Registered after the fake database's, so it answers first.
  await page.route('**/rest/v1/rpc/is_admin', (route) =>
    answer === 'error'
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: answer }),
  );
};

test('a player who is not an admin sees the lost page', async ({ page }) => {
  await asking(page, false);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Lost?' })).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

test('a failed check also shows the lost page', async ({ page }) => {
  await asking(page, 'error');
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Lost?' })).toBeVisible();
});

test('an admin sees the tabs, moves with the arrow keys, and axe is clean', async ({ page }) => {
  await asking(page, true);
  await page.goto('/admin');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(7);
  await expect(page.getByRole('tab', { name: 'Requests' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('tab', { name: 'Requests' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Stats' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Stats' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Stats' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the Stats tab shows the numbers and a chart, and axe is clean', async ({ page }) => {
  await asking(page, true);
  const days = Array.from({ length: 30 }, (_, i) => ({
    day: `2027-03-${String(i + 1).padStart(2, '0')}`,
    active: i % 5,
    minutes: i * 3,
  }));
  await page.route('**/rest/v1/rpc/admin_overview', (route) =>
    route.fulfill({
      json: {
        players: 1234,
        joined_7d: 5,
        active_today: 2,
        active_7d: 7,
        active_30d: 9,
        minutes_7d: 80,
        days,
      },
    }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Stats' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Stats' });
  await expect(panel.getByText('1,234')).toBeVisible();
  await expect(panel.getByRole('img', { name: /Active players a day/ })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the Stats tab shows the road tables, and axe is clean', async ({ page }) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_overview', (route) => route.fulfill({ status: 500 }));
  await page.route('**/rest/v1/rpc/admin_progress', (route) =>
    route.fulfill({
      json: [
        { subject_id: 'morse', state: {}, last_day: '2020-01-01' },
        { subject_id: 'morse', state: {}, last_day: '2020-01-02' },
      ],
    }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Stats' }).click();
  const table = page.getByRole('table', { name: /Morse road/ });
  await expect(table.getByRole('row', { name: /^\S.* 2 2$/ })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the Requests tab lists sign-ups, asks before declining, and axe is clean', async ({
  page,
}) => {
  await asking(page, true);
  let rows = [
    {
      id: 'r1',
      name: 'Dana',
      email: 'dana@example.com',
      learn: 'Arabic',
      created_at: '2027-03-02T10:00:00Z',
    },
    {
      id: 'r2',
      name: 'Lee',
      email: 'lee@example.com',
      learn: null,
      created_at: '2027-03-01T10:00:00Z',
    },
  ];
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: rows }));
  await page.route('**/rest/v1/rpc/admin_decline_request', (route) => {
    const id = route.request().postDataJSON().p_id;
    rows = rows.filter((r) => r.id !== id);
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto('/admin');
  await expect(page.getByText('2 waiting')).toBeVisible();
  await expect(page.getByText('dana@example.com')).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await expect(page.getByText('Decline Dana?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yes, decline' })).toBeFocused();
  await page.getByRole('button', { name: 'Keep' }).click();
  await expect(page.getByRole('button', { name: 'Decline Dana' })).toBeFocused();
  await expect(page.getByText('2 waiting')).toBeVisible();
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(page.getByText('1 waiting')).toBeVisible();
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeFocused();
  await expect(page.getByText('dana@example.com')).toHaveCount(0);
});

test('a decline of a row already gone refetches the list', async ({ page }) => {
  await asking(page, true);
  const dana = {
    id: 'r1',
    name: 'Dana',
    email: 'dana@example.com',
    learn: null,
    created_at: '2027-03-02T10:00:00Z',
  };
  const lee = {
    id: 'r2',
    name: 'Lee',
    email: 'lee@example.com',
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  };
  let calls = 0;
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({ json: calls++ === 0 ? [dana, lee] : [lee] }),
  );
  await page.route('**/rest/v1/rpc/admin_decline_request', (route) =>
    route.fulfill({ status: 404, json: { code: 'P0002', message: 'no such request' } }),
  );
  await page.goto('/admin');
  await expect(page.getByText('dana@example.com')).toBeVisible();
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(page.getByText('1 waiting')).toBeVisible();
  await expect(page.getByText('dana@example.com')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeFocused();
});
