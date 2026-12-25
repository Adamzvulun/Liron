// The keeper's room says true words when a call gets no answer, offline or signed out (#1415),
// and holds together at 200% text (#1459).
import type { Page, Route } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { atAal1, listed } from './keeper.ts';

const expired = (route: Route) =>
  route.fulfill({ status: 401, json: { code: 'PGRST303', message: 'JWT expired' } });
const never = () => {};
/** The answer to a question, pressed a beat later: sooner is taken for a double tap (#1194). */
const answer = async (page: Page, name: string) => {
  await pastDoubleTap(page);
  await page.getByRole('button', { name }).click();
};

const open = async (page: Page, tab: 'People' | 'Tools') => {
  await page.goto('/admin');
  await page.getByRole('tab', { name: tab }).click();
  return page.getByRole('tabpanel', { name: tab });
};

const onPlayer = async (page: Page) => {
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '2',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: '2027-03-04',
          level: 3,
          gold: 5,
          gems: 1,
          banned: false,
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    route.fulfill({ json: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }] }),
  );
  const panel = await open(page, 'People');
  await panel.getByRole('button', { name: /^Noa\b/ }).click();
  // What the page brings can sit where the name was: a tap there so soon is a double tap’s second.
  await pastDoubleTap(page);
  return panel;
};

test('a Reset with no answer says so, and gives the buttons back', async ({ page }) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_reset_progress', never);
  await page.clock.install();
  const panel = await onPlayer(page);
  await panel
    .getByRole('button', { name: /^Reset / })
    .first()
    .click();
  const sent = page.waitForRequest('**/rpc/admin_reset_progress');
  await answer(page, 'Yes, reset');
  await sent;
  await page.clock.runFor(16_000);
  await expect(panel.getByRole('alert')).toHaveText('No answer. The road may have been reset.');
  await expect(panel.getByRole('button', { name: 'Switch off' })).not.toHaveAttribute(
    'aria-disabled',
  );
});

test('a lost Post that did post is found on the board, and not sent twice', async ({ page }) => {
  await listed(page, true);
  let posts = 0;
  await page.route('**/rest/v1/rpc/admin_post_announcement', () => void posts++);
  await page.route('**/rest/v1/announcements*', (route) =>
    route.fulfill({ json: posts ? [{ id: 1, text: 'Tonight' }] : [] }),
  );
  await page.clock.install();
  const panel = await open(page, 'Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Tonight');
  await panel.getByRole('button', { name: 'Post' }).dblclick();
  await expect.poll(() => posts).toBe(1);
  await page.clock.runFor(16_000);
  await expect(panel.getByText('This message is on the board')).toBeVisible();
  await expect(panel.getByLabel('Message', { exact: true })).toHaveValue('');
  await expect(panel.getByRole('button', { name: 'Clear' })).toBeFocused();
  expect(posts).toBe(1);
});

test('signed out, Clear names it and offers to sign in again', async ({ page }) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_clear_announcement', expired);
  const panel = await open(page, 'Tools');
  await panel.getByRole('button', { name: 'Clear' }).click();
  await answer(page, 'Yes, clear');
  await expect(
    panel.getByRole('alert').filter({ hasText: 'You’re no longer signed in' }),
  ).toBeVisible();
  await page.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 204, body: '' }));
  await panel.getByRole('button', { name: 'Sign in again' }).click();
  // Signed out, the app goes to its front page, with the way to sign in.
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
});

for (const [what, press, fn] of [
  ['Reset', 'Yes, reset', 'rest/v1/rpc/admin_reset_progress'],
  ['Switch off', 'Switch off', 'api/admin'],
] as const)
  test(`signed out, ${what} on a player names it`, async ({ page }) => {
    await listed(page, true);
    await page.route(`**/${fn}`, expired);
    const panel = await onPlayer(page);
    if (what === 'Reset')
      await panel
        .getByRole('button', { name: /^Reset / })
        .first()
        .click();
    await answer(page, press);
    await expect(
      panel.getByRole('alert').filter({ hasText: 'You’re no longer signed in' }),
    ).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Sign in again' })).toBeVisible();
  });

test('offline, Switch off says there was no answer', async ({ page }) => {
  await listed(page, true);
  await page.route('**/api/admin', (route) => route.abort());
  const panel = await onPlayer(page);
  await panel.getByRole('button', { name: 'Switch off' }).click();
  await expect(panel.getByRole('alert')).toHaveText('No answer. That may have gone through.');
});

for (const press of ['Accept', 'Decline'] as const)
  test(`signed out, ${press} on a request names it`, async ({ page }) => {
    await listed(page, true);
    await page.route('**/rest/v1/rpc/admin_requests', (route) =>
      route.fulfill({
        json: [
          {
            id: 'r1',
            name: 'Asker',
            email: 'a@example.com',
            learn: 'Arabic',
            created_at: '2027-03-01T10:00:00Z',
          },
        ],
      }),
    );
    await page.route('**/api/admin', expired);
    await page.route('**/rest/v1/rpc/admin_decline_request', expired);
    const panel = await open(page, 'People');
    await panel.getByRole('button', { name: `${press} Asker` }).click();
    if (press === 'Decline') await answer(page, 'Yes, decline');
    await expect(panel.getByText('You’re no longer signed in')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Sign in again' })).toBeVisible();
  });

test('offline, “Unlock everything” says so in plain words', async ({ page }) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/save_subject_state', (route) => route.abort());
  const panel = await open(page, 'Tools');
  await panel.getByRole('button', { name: 'Unlock everything' }).click();
  await answer(page, 'Yes, do it');
  await expect(
    panel.getByRole('alert').filter({ hasText: /^No answer\. .+ may have been saved\.$/ }),
  ).toBeVisible();
});

test('the keeper’s code entered offline blames the connection', async ({ page }) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  await page.route('**/auth/v1/factors/f1/challenge', (route) => route.abort());
  await page.goto('/admin');
  await page.getByLabel('6-digit code').fill('123456');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'No answer. Check your connection and try again.',
  );
});

for (const width of [320, 390])
  test(`at ${width} px and 200% text the room has whole tab names and no sideways scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await listed(page, true);
    const days = Array.from({ length: 30 }, (_, i) => ({
      day: `2027-03-${String(i + 1).padStart(2, '0')}`,
      active: i % 5,
      minutes: i,
      joined: 0,
      errors: 0,
    }));
    await page.route('**/rest/v1/rpc/admin_overview', (route) =>
      route.fulfill({
        json: {
          players: 9,
          joined_7d: 0,
          active_today: 0,
          active_7d: 0,
          active_30d: 0,
          minutes_7d: 0,
          days,
        },
      }),
    );
    await page.goto('/admin');
    const panel = page.getByRole('tabpanel', { name: 'Home' });
    await expect(panel.getByRole('img', { name: /Active players a day/ })).toBeVisible();
    // The root is 112.5% of the browser's size, so twice that is 225%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    // Still read out, though not seen.
    await expect(panel.getByRole('table', { name: /Active players a day/ })).toHaveCount(1);
    await expect
      .poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(0);
    for (const name of ['Home', 'People', 'Health', 'Tools'])
      await expect(page.getByRole('tab', { name })).toBeInViewport({ ratio: 1 });
  });

for (const [ask, yes, call, words] of [
  [
    'Clear',
    'Yes, clear',
    'rpc/admin_clear_announcement',
    /^No answer\. The message may have been cleared\.$/,
  ],
  [
    'Unlock everything',
    'Yes, do it',
    'rpc/save_subject_state',
    /^No answer\. .+ may have been saved\.$/,
  ],
] as const)
  test(`${ask} that is never answered gives up, and says what is known`, async ({ page }) => {
    await listed(page, true);
    await page.route(`**/${call}`, never);
    await page.clock.install();
    const panel = await open(page, 'Tools');
    await panel.getByRole('button', { name: ask }).click();
    const sent = page.waitForRequest(`**/${call}`);
    await answer(page, yes);
    await sent;
    await page.clock.runFor(16_000);
    await expect(panel.getByRole('alert').filter({ hasText: words })).toBeVisible();
  });

test('a board that never answers after a lost Post doesn’t hold the button', async ({ page }) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_post_announcement', (route) => route.abort());
  await page.route('**/rest/v1/announcements*', never);
  await page.clock.install();
  const panel = await open(page, 'Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Tonight');
  const read = page.waitForRequest('**/rest/v1/announcements*select=text&*');
  await panel.getByRole('button', { name: 'Post' }).click();
  await read;
  await page.clock.runFor(16_000);
  await expect(panel.getByRole('alert').filter({ hasText: 'may be up' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Post' })).not.toHaveAttribute('aria-disabled');
});

test('signed out, a gift offers to sign in again under its words', async ({ page }) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_gift', expired);
  const panel = await onPlayer(page);
  await panel.getByLabel(/^Gold/).fill('1');
  await panel.getByLabel(/^Why/).fill('x');
  await panel.getByRole('button', { name: 'Give', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Sign in again' })).toBeVisible();
});
