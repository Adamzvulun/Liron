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
    // Numbers the size of a real month: with tiny ones nothing here is ever too wide.
    const days = Array.from({ length: 30 }, (_, i) => ({
      day: `2027-03-${String(i + 1).padStart(2, '0')}`,
      active: 40 + ((i * 7) % 31),
      minutes: 900 + i * 37,
      joined: i % 6,
      errors: i % 3,
    }));
    await page.route('**/rest/v1/rpc/admin_overview', (route) =>
      route.fulfill({
        json: {
          players: 1284,
          joined_7d: 37,
          active_today: 212,
          active_7d: 640,
          active_30d: 903,
          minutes_7d: 18250,
          days,
        },
      }),
    );
    await page.route('**/rest/v1/rpc/admin_usage', (route) =>
      route.fulfill({
        json: {
          songs_spent_micro: 2500000,
          groq_used: 1240,
          groq_cap: 1500,
          speech_at_cap: 1,
          speech_cap: 100,
          song_at_cap: 0,
          song_cap: 30,
          testing_requests: 2,
          testing_cap: 50,
          db_bytes: 104857600,
          db_cap_bytes: 524288000,
        },
      }),
    );
    const name = 'Bartholomew Worthingtonfeatherstonehaugh';
    await page.route('**/rest/v1/rpc/admin_players', (route) =>
      route.fulfill({
        json: [
          {
            id: '2',
            name,
            email: 'bartholomew.worthingtonfeatherstonehaugh@example.com',
            created_at: '2027-03-01T10:00:00Z',
            last_day: '2027-03-04',
            level: 42,
            gold: 125000,
            gems: 1200,
            banned: false,
          },
        ],
      }),
    );
    await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
      route.fulfill({ json: [] }),
    );
    await page.goto('/admin');
    const panel = page.getByRole('tabpanel', { name: 'Home' });
    await expect(panel.getByRole('img', { name: /Active players a day/ })).toBeVisible();
    // At the usual text size each figure stays on the line of its name.
    const health = page.getByRole('tabpanel', { name: 'Health' });
    await page.getByRole('tab', { name: 'Health' }).click();
    await expect(health.getByRole('meter', { name: 'Database size' })).toBeVisible();
    const apart = await health.locator('.admin-usage__label').evaluateAll((rows) =>
      rows.map((row) => {
        const [first, last] = [...row.children].map((c) => c.getBoundingClientRect().top);
        return Math.abs((first ?? 0) - (last ?? 1));
      }),
    );
    expect(apart).toEqual([0, 0, 0, 0]);
    await page.getByRole('tab', { name: 'Home' }).click();
    // The root is 112.5% of the browser's size, so twice that is 225%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    // Still read out, though not seen.
    await expect(panel.getByRole('table', { name: /Active players a day/ })).toHaveCount(1);
    const dragged = (of: import('@playwright/test').Locator) =>
      of.evaluate((el) => el.scrollWidth - el.clientWidth);
    await expect.poll(() => dragged(panel)).toBeLessThanOrEqual(0);
    // Nor is anything, seen or not, wider than the room itself: the chart’s hidden table was.
    const room = page.getByRole('dialog', { name: 'Keeper’s room' });
    await expect.poll(() => dragged(room)).toBeLessThanOrEqual(0);
    await page.getByRole('tab', { name: 'Health' }).click();
    await expect.poll(() => dragged(health)).toBeLessThanOrEqual(0);
    // A figure with no room beside its name goes under it, whole, rather than in a thin column.
    expect(
      await health.locator('.admin-usage__label', { hasText: 'Database size' }).evaluate((row) => {
        const [first, last] = [...row.children].map((c) => c.getBoundingClientRect());
        return (last?.top ?? 0) >= (first?.bottom ?? 1);
      }),
    ).toBe(true);
    for (const tab of ['Home', 'People', 'Health', 'Tools'])
      await expect(page.getByRole('tab', { name: tab })).toBeInViewport({ ratio: 1 });
    const tools = page.getByRole('tabpanel', { name: 'Tools' });
    await page.getByRole('tab', { name: 'Tools' }).click();
    await expect(tools.getByLabel('Message', { exact: true })).toBeVisible();
    await expect.poll(() => dragged(tools)).toBeLessThanOrEqual(0);
    await expect.poll(() => dragged(room)).toBeLessThanOrEqual(0);
    // The list of players, then an opened one with a long name.
    await page.getByRole('tab', { name: 'People' }).click();
    const people = page.getByRole('tabpanel', { name: 'People' });
    await expect(people.getByRole('button', { name: /^Bartholomew/ })).toBeVisible();
    await expect.poll(() => dragged(people)).toBeLessThanOrEqual(0);
    await expect.poll(() => dragged(room)).toBeLessThanOrEqual(0);
    await people.getByRole('button', { name: /^Bartholomew/ }).click();
    await expect(people.getByRole('heading', { name })).toBeVisible();
    await expect.poll(() => dragged(people)).toBeLessThanOrEqual(0);
    // The initials in the round picture stay on one line.
    expect(
      await people.locator('.admin-head .admin-card__av').evaluate((el) => {
        const all = document.createRange();
        all.selectNodeContents(el);
        return all.getClientRects().length;
      }),
    ).toBe(1);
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

// With three columns (900 px up) the name’s column kept shrinking to a letter at 200% (#1459).
test('at 900 px and 200% text an opened player’s name stays in whole words', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '2',
          name: 'Noa Bartholomew',
          email: 'noa.bartholomew@example.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: '2027-03-04',
          level: 42,
          gold: 125000,
          gems: 1200,
          banned: false,
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  const people = await open(page, 'People');
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await people.getByRole('button', { name: /^Noa/ }).click();
  const name = people.getByRole('heading', { name: 'Noa Bartholomew' });
  await expect(name).toBeVisible();
  // One line box for each of its two words, at most.
  expect(
    await name.evaluate((el) => {
      const all = document.createRange();
      all.selectNodeContents(el);
      return all.getClientRects().length;
    }),
  ).toBeLessThanOrEqual(2);
  await expect
    .poll(() => people.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(0);
});
