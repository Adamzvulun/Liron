import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { expect, test, fadesDone, pastDoubleTap } from './fixtures.ts';
import { fakeSession, signedIn, type SubjectCall } from './fake-supabase.ts';
import { asking, listed, markLive, atAal1 } from './keeper.ts';

// The admin page (#840): the database's is_admin() decides (#839); the page asks nothing else.
test('a player who is not an admin sees the lost page', async ({ page }) => {
  await asking(page, false);
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: false }));
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Lost?' })).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

test('a failed check shows nothing of the room, only Try again', async ({ page }) => {
  await asking(page, 'error');
  await page.goto('/admin');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

test('an admin sees the tabs, moves with the arrow keys, and axe is clean', async ({ page }) => {
  await asking(page, true);
  await page.goto('/admin');
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  await expect(page.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Home' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'People' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'People' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'People' })).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Tools' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Home' })).toBeFocused();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the Home tab shows the numbers and the graphs, and axe is clean', async ({ page }) => {
  await asking(page, true);
  const days = Array.from({ length: 30 }, (_, i) => ({
    day: `2027-03-${String(i + 1).padStart(2, '0')}`,
    active: i % 5,
    minutes: i * 3,
    joined: i % 2,
    errors: 0,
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
  await page.route('**/rest/v1/rpc/admin_usage', (route) =>
    route.fulfill({
      json: {
        songs_spent_micro: 2500000,
        groq_used: 40,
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
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Home' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Home' });
  await expect(panel.getByText('1,234')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Needs you' })).toBeVisible();
  await expect(panel.getByRole('img', { name: /New players a day/ })).toBeVisible();
  await expect(panel.getByRole('img', { name: /Errors a day/ })).toBeVisible();
  await expect(panel.getByRole('meter')).toHaveCount(0); // the limits live on Health now
  await expect(panel.getByRole('img', { name: /Active players a day/ })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the Home tab shows the road tables, and axe is clean', async ({ page }) => {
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
  await page.getByRole('tab', { name: 'Home' }).click();
  const table = page.getByRole('table', { name: /Morse road/ });
  await expect(table.getByRole('row', { name: /^\S.* 2 2$/ })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the Errors tab lists the groups, opens a stack, and axe is clean', async ({ page }) => {
  await asking(page, true);
  const asked: unknown[] = [];
  await page.route('**/rest/v1/rpc/admin_errors', (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      json: [
        {
          message: 'Cannot read properties of undefined',
          version: '1.4',
          n: 5,
          players: 2,
          last_seen: '2027-03-05T10:00:00Z',
          route: '/arabic/letters',
          example_id: 42,
          per_day: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 1, 1],
        },
      ],
    });
  });
  await page.route('**/rest/v1/rpc/admin_usage', (route) =>
    route.fulfill({
      json: {
        songs_spent_micro: 2500000,
        groq_used: 1500,
        groq_cap: 1500,
        speech_at_cap: 1,
        speech_cap: 100,
        song_at_cap: 0,
        song_cap: 30,
        testing_requests: 2,
        testing_cap: 50,
        db_bytes: 212 * 1024 * 1024,
        db_cap_bytes: 500 * 1024 * 1024,
      },
    }),
  );
  await page.route('**/rest/v1/rpc/admin_error_stack', (route) =>
    route.fulfill({ json: 'TypeError: x\n    at render (app.js:1:1)' }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Health' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Health' });
  await expect(panel).toContainText('Cannot read properties of undefined');
  await expect(panel).toContainText('5 times · 2 players');
  await expect(panel).toContainText('1 today · 5 in 14 days');
  await expect(panel.getByRole('img', { name: /Last 14 days, oldest first/ })).toBeVisible();
  await expect(panel.getByRole('meter')).toHaveCount(4);
  await expect(panel.getByRole('meter', { name: 'Database size' })).toHaveAttribute(
    'aria-valuetext',
    '212 MB of 500 MB, 42% used',
  );
  await expect(panel).toContainText('At the limit');
  const show = panel.getByRole('button', { name: 'Show stack' });
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  await show.click();
  // Open, the same button says what it will do now (#1415).
  await expect(panel.getByRole('button', { name: 'Hide stack' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(panel.locator('pre')).toContainText('at render');
  // the window already chosen does nothing; the other one fetches again
  await panel.getByRole('button', { name: '7 days' }).click();
  await expect(panel).toContainText('5 times · 2 players');
  await panel.getByRole('button', { name: '30 days' }).click();
  await expect(panel).toContainText('5 times · 2 players');
  // Home asks once for the last day; the Health panel's own asks follow.
  expect(asked.slice(1)).toEqual([{ p_days: 7 }, { p_days: 30 }]);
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
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByRole('heading', { name: '2 waiting' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'People 2 waiting' })).toBeVisible();
  await expect(page.getByText('dana@example.com')).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await expect(page.getByText('Decline Dana?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yes, decline' })).toBeFocused();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Decline Dana' })).toBeFocused();
  await expect(page.getByRole('heading', { name: '2 waiting' })).toBeVisible();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'People 1 waiting' })).toBeVisible();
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
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByText('dana@example.com')).toBeVisible();
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeVisible();
  await expect(page.getByText('dana@example.com')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeFocused();
});

test('the Players tab searches, opens a player’s roads, and axe is clean', async ({ page }) => {
  await asking(page, true);
  const row = (id: string, name: string, email: string) => ({
    id,
    name,
    email,
    created_at: '2027-03-01T10:00:00Z',
    last_day: '2027-03-04',
    level: 3,
    gold: 5,
    gems: 1,
    banned: false,
  });
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({ json: [row('1', 'Dana', 'dana@x.com'), row('2', 'Noa', 'noa@x.com')] }),
  );
  let asked: unknown = null;
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => {
    asked = route.request().postDataJSON();
    return route.fulfill({ json: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }] });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await page.getByRole('searchbox').fill('NOA@');
  await expect(page.getByRole('button', { name: 'Dana' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Noa' }).click();
  await expect(page.getByText('Level 3 · 5 gold · Gems: 1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Noa' })).toBeFocused();
  await expect(page.getByRole('progressbar', { name: 'Morse road' })).toBeVisible();
  expect(asked).toEqual({ p_id: '2' });
  await page.getByRole('button', { name: '‹ People' }).click();
  await expect(page.getByRole('button', { name: 'Noa' })).toBeFocused();
  await expect(page.getByRole('searchbox')).toHaveValue('NOA@');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('the Log tab lists the actions, and axe is clean', async ({ page }) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_actions_list', (route) =>
    route.fulfill({
      json: [
        {
          at: '2027-03-05T10:00:00Z',
          action: 'decline_request',
          note: 'domain example.com',
          target_name: null,
        },
      ],
    }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Tools' });
  await expect(panel).toContainText('decline_request');
  await expect(panel).toContainText('domain example.com');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

// The Test tab (#859): only the admin's own saved state changes; the calls carry no player.
const testTab = async (page: import('@playwright/test').Page) => {
  const calls: SubjectCall[] = [];
  await signedIn(page);
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: true }));
  // Registered last, so it answers first and records.
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_subject_state'))
      calls.push({ rpc: 'save_subject_state', args: r.postDataJSON() });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
  await expect(page.getByRole('button', { name: 'Unlock everything' })).toBeVisible();
  return calls;
};
const states = (calls: SubjectCall[]) =>
  calls.map((c) => c.args as { p_subject: string; p_state: Record<string, unknown> });

test('the Test tab puts the admin at a step, asking first, for the signed-in user only', async ({
  page,
}) => {
  const calls = await testTab(page);
  await page
    .getByRole('button', { name: /^Put me here:/ })
    .nth(3)
    .click();
  await expect(page.getByRole('button', { name: 'Keep', exact: true })).toBeFocused();
  // The words are read with each answer, and only there.
  for (const name of ['Keep', 'Yes, do it'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveAccessibleDescription(
      /replaces your own saved progress.*can’t be undone/,
    );
  await expect(page.getByRole('status').filter({ hasText: 'can’t be undone' })).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  expect(calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Done: you’re at/ })).toBeVisible();
  await expect(page.locator('#test-put-3')).toBeFocused();
  expect(calls).toHaveLength(1);
  // Only a subject and a state: nothing names a player.
  expect(Object.keys(calls[0]?.args as object).sort()).toEqual(['p_state', 'p_subject']);
  expect(states(calls)[0]?.p_subject).toBe('morse');
  expect(states(calls)[0]?.p_state.runs).toBeGreaterThanOrEqual(1);
});

test('the launcher refuses a level out of range; Back to the start saves a fresh state, and Keep saves nothing', async ({
  page,
}) => {
  const calls = await testTab(page);
  await test.step('the practice launcher links a door and level, and refuses one out of range', async () => {
    await page.getByLabel('Door').selectOption('koch');
    await page.getByLabel('Level').fill('3');
    await expect(page.getByRole('link', { name: 'Open the practice' })).toHaveAttribute(
      'href',
      '/signal-tower?open=koch&level=3',
    );
    await page.getByLabel('Level').fill('999');
    await expect(page.getByRole('link', { name: 'Open the practice' })).toHaveCount(0);
  });
  // Keep saves nothing.
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await page.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Back to the start' })).toBeFocused();
  expect(calls).toHaveLength(0);
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'back at the start' })).toBeVisible();
  expect(states(calls).map((c) => [c.p_subject, c.p_state.runs])).toEqual([['morse', 0]]);
});

test('Unlock everything saves every road, and a door shut before is open after', async ({
  page,
}) => {
  const calls = await testTab(page);
  await page.goto('/signal-tower?open=far');
  await expect(page.getByText('Opens once you’ve passed the Lamp Signal.')).toBeVisible();
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
  await page.getByRole('button', { name: 'Unlock everything' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'every step' })).toBeVisible();
  expect(states(calls).map((c) => c.p_subject)).toEqual(['morse', 'arabic']);
  await page.goto('/signal-tower?open=far');
  await expect(page.getByRole('heading', { name: 'The Far Station' })).toBeVisible();
  await expect(page.getByText('Opens once you’ve passed the Lamp Signal.')).toHaveCount(0);
});

test('a failed save shows an alert, and a retry works', async ({ page }) => {
  const calls = await testTab(page);
  let fail = true;
  // Registered after the fake database's, so it answers first.
  await page.route('**/rest/v1/rpc/save_subject_state', (route) =>
    fail ? route.fulfill({ status: 500, json: { message: 'boom' } }) : route.fallback(),
  );
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t save morse' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to the start' })).toBeFocused();
  fail = false;
  await page.getByRole('button', { name: 'Back to the start' }).click();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'back at the start' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t save' })).toHaveCount(0);
  expect(calls.length).toBeGreaterThanOrEqual(2);
});

/** The code step is as wide as its content, not squeezed to nothing by what holds it. */
const codeStepHasItsWidth = (page: Page) =>
  expect
    .poll(() => page.locator('.admin-mfa').evaluate((el) => (el as HTMLElement).offsetWidth))
    .toBeGreaterThan(280);

test('an admin with an authenticator is asked for the code; a wrong one says so, and axe is clean', async ({
  page,
}) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  await page.route('**/auth/v1/factors/f1/challenge', (route) =>
    route.fulfill({ json: { id: 'c1', type: 'totp', expires_at: 4102444800 } }),
  );
  await page.route('**/auth/v1/factors/f1/verify', (route) =>
    route.fulfill({ status: 400, json: { code: 'mfa_verification_failed', message: 'Invalid' } }),
  );
  await page.goto('/admin');
  // The step lives inside the keeper's sheet, not on a page of its own.
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  const input = sheet.getByLabel('6-digit code');
  await expect(input).toHaveAttribute('autocomplete', 'one-time-code');
  await codeStepHasItsWidth(page);
  await expect(input).toBeFocused();
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await input.fill('123456');
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('alert')).toContainText('That code didn’t work');
  await expect(input).toBeFocused();
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('an account with no authenticator is shown the setup, and axe is clean', async ({ page }) => {
  await atAal1(page, []);
  await page.route('**/auth/v1/factors', (route) =>
    route.fulfill({
      json: {
        id: 'n1',
        type: 'totp',
        totp: {
          qr_code:
            '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>',
          secret: 'JBSWY3DPEHPK3PXP',
          uri: 'otpauth://totp/x',
        },
      },
    }),
  );
  await page.goto('/admin');
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await expect(page.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
  await expect(page.getByText(/second authenticator on another device/)).toBeVisible();
  await codeStepHasItsWidth(page);
  await expect(page.getByLabel('6-digit code')).toBeVisible();
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('a right code opens the tabs', async ({ page }) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  let verified = false;
  // Registered last, so it answers first: admin only once the code has passed.
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: verified }));
  await page.route('**/auth/v1/factors/f1/challenge', (route) =>
    route.fulfill({ json: { id: 'c1', type: 'totp', expires_at: 4102444800 } }),
  );
  await page.route('**/auth/v1/factors/f1/verify', (route) => {
    verified = true;
    return route.fulfill({ json: fakeSession() });
  });
  await page.route('**/auth/v1/token?grant_type=refresh_token', (route) =>
    route.fulfill({ json: fakeSession() }),
  );
  await page.goto('/admin');
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  await sheet.getByLabel('6-digit code').fill('123456');
  await sheet.getByRole('button', { name: 'Verify' }).click();
  // Done reloads the same sheet to the sections.
  await expect(sheet.getByRole('tab')).toHaveCount(4);
  await expect(page.getByLabel('6-digit code')).toHaveCount(0);
});

test('the Message tab posts, asks before clearing, and axe is clean', async ({ page }) => {
  await asking(page, true);
  const calls: string[] = [];
  for (const fn of ['admin_post_announcement', 'admin_clear_announcement']) {
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => {
      calls.push(`${fn} ${route.request().postData() ?? ''}`);
      return route.fulfill({ json: null });
    });
  }
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Tools' });
  await expect(panel.getByRole('button', { name: 'Post' })).toBeDisabled();
  await panel.getByLabel('Message', { exact: true }).fill('Maintenance tonight');
  await expect(panel.getByText('19 of 280 characters')).toBeVisible();
  await panel.getByRole('button', { name: 'Post' }).click();
  await expect(panel.getByText('Posted.')).toBeVisible();
  expect(calls).toEqual(['admin_post_announcement {"p_text":"Maintenance tonight","p_days":7}']);
  await panel.getByRole('button', { name: 'Clear' }).click();
  await expect(panel.getByText('Clear the message for everyone?')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Keep', exact: true })).toBeFocused();
  await panel.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Clear' })).toBeFocused();
  await panel.getByRole('button', { name: 'Clear' }).click();
  expect(calls).toHaveLength(1);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await panel.getByRole('button', { name: 'Yes, clear' }).click();
  await expect(panel.getByText('Cleared.')).toBeVisible();
  expect(calls).toHaveLength(2);
});

test('a player’s page resets a road after asking, gives a gift, and axe is clean', async ({
  page,
}) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '2',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: null,
          level: 3,
          gold: 5,
          gems: 1,
          banned: false,
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  const calls: string[] = [];
  let fail = false;
  for (const fn of ['admin_reset_progress', 'admin_gift']) {
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => {
      calls.push(`${fn} ${route.request().postData() ?? ''}`);
      return fail
        ? route.fulfill({
            status: 400,
            json: { message: 'no progress for that player and subject' },
          })
        : route.fulfill({ json: null });
    });
  }
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Noa' }).click();
  const panel = page.getByRole('tabpanel', { name: 'People' });
  await panel.getByRole('button', { name: 'Reset Morse road' }).click();
  await expect(panel.getByText('Reset Morse road for this player?')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Keep', exact: true })).toBeFocused();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Keep', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Reset Morse road' })).toBeFocused();
  expect(calls).toEqual([]);
  await panel.getByRole('button', { name: 'Reset Morse road' }).click();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Yes, reset' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Reset Morse road.' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Reset Morse road' })).toBeFocused();
  expect(calls).toEqual(['admin_reset_progress {"p_player":"2","p_subject":"morse"}']);
  await expect(panel.getByRole('button', { name: 'Give' })).toBeDisabled();
  await panel.getByLabel(/^Gold/).fill('100');
  await panel.getByLabel(/^Why/).fill('lost a day');
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect(panel.getByRole('status').filter({ hasText: 'Gave 100 gold.' })).toBeVisible();
  const sent = () =>
    JSON.parse(calls.at(-1)?.replace('admin_gift ', '') ?? '') as { p_key: string };
  const first = sent();
  expect(first).toEqual({
    p_player: '2',
    p_gold: 100,
    p_gems: 0,
    p_note: 'lost a day',
    p_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
  });
  // Focus stays on what was pressed, so nothing scrolls the answer away.
  await expect(panel.getByRole('button', { name: 'Give' })).toBeFocused();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  fail = true;
  await panel.getByLabel(/^Gems/).fill('2');
  await panel.getByLabel(/^Why/).fill('again');
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect(panel.getByRole('alert').filter({ hasText: 'hasn’t started' })).toBeVisible();
  // A second try of the same form keeps its key; a changed form gets a new one.
  const failed = sent().p_key;
  expect(failed).not.toBe(first.p_key);
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect.poll(() => calls.length).toBe(4);
  expect(sent().p_key).toBe(failed);
  await panel.getByLabel(/^Gems/).fill('3');
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Give' }).click();
  await expect.poll(() => calls.length).toBe(5);
  expect(sent().p_key).not.toBe(failed);
});

test('Accept sends only the id, answers on its card, and handles already, a failure and a gone row', async ({
  page,
}) => {
  await asking(page, true);
  const mk = (id: string, name: string) => ({
    id,
    name,
    email: `${name.toLowerCase()}@example.com`,
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  });
  let rows = [mk('r1', 'Dana'), mk('r2', 'Lee'), mk('r3', 'Kim'), mk('r4', 'Sam')];
  let loads = 0;
  await page.route('**/rest/v1/rpc/admin_requests', (route) => {
    loads += 1;
    return route.fulfill({ json: rows });
  });
  const sent: { body: unknown; auth: string | undefined }[] = [];
  await page.route('**/api/admin', (route) => {
    const body = route.request().postDataJSON() as { id: string };
    sent.push({ body, auth: route.request().headers().authorization });
    if (body.id === 'r2') {
      rows = rows.filter((r) => r.id !== 'r2');
      return route.fulfill({ json: { already: true } });
    }
    if (body.id === 'r3') return route.fulfill({ status: 502, json: { error: 'failed' } });
    if (body.id === 'r4') {
      rows = rows.filter((r) => r.id !== 'r4');
      return route.fulfill({ status: 404, json: { error: 'no-request' } });
    }
    rows = rows.filter((r) => r.id !== body.id);
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByRole('heading', { name: '4 waiting' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all 4' }).click();
  const card = (email: string) => page.getByRole('listitem').filter({ hasText: email });

  await page.getByRole('button', { name: 'Accept Dana' }).click();
  await expect(card('dana@example.com').getByText('Invite sent.')).toBeVisible();
  await expect(card('dana@example.com').getByRole('heading', { name: 'Dana' })).toBeFocused();
  await expect(card('dana@example.com').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '3 waiting' })).toBeVisible();
  expect(sent[0]?.body).toEqual({ action: 'accept', id: 'r1' });
  expect(sent[0]?.auth).toMatch(/^Bearer \S+$/);

  await page.getByRole('button', { name: 'Accept Lee' }).click();
  await expect(page.getByText('Already a player')).toBeVisible();
  await expect(page.getByRole('heading', { name: '2 waiting' })).toBeVisible();

  await page.getByRole('button', { name: 'Accept Kim' }).click();
  await expect(card('kim@example.com').getByRole('status')).toHaveText(
    'Couldn’t send the invite. Try again.',
  );
  await expect(page.getByRole('button', { name: 'Accept Kim' })).toBeFocused();

  const before = loads;
  await page.getByRole('button', { name: 'Accept Sam' }).click();
  await expect(page.getByRole('heading', { name: '1 waiting' })).toBeVisible();
  // The heading changes before the list's request leaves.
  await expect.poll(() => loads).toBeGreaterThan(before);
  await expect(page.getByText('sam@example.com')).toHaveCount(0);
  // Reading the list again keeps the answered cards.
  await expect(card('dana@example.com').getByText('Invite sent.')).toBeVisible();
  await expect(card('lee@example.com').getByText('Already a player')).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('an Accept with no answer can be pressed again, and a row already gone is said', async ({
  page,
}) => {
  await asking(page, true);
  const rows = ['Dana', 'Lee'].map((name, i) => ({
    id: `r${i}`,
    name,
    email: `${name.toLowerCase()}@example.com`,
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  }));
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: rows }));
  const open: Route[] = [];
  await page.route('**/api/admin', (route) => void open.push(route));
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  const card = (name: string) =>
    page.getByRole('listitem').filter({ hasText: `${name.toLowerCase()}@example.com` });
  const answer = (name: string) => card(name).getByRole('status');

  // The server's own "no answer" from the mail call is none here either.
  await page.getByRole('button', { name: 'Accept Lee' }).click();
  await expect.poll(() => open.length).toBe(1);
  await open[0]?.fulfill({ status: 504, json: { error: 'timeout' } });
  await expect(answer('Lee')).toHaveText('No answer yet. The invite may have gone out.');
  // Pressed again, and the row is gone: the first press got through.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Accept Lee' }).click();
  await expect.poll(() => open.length).toBe(2);
  await open[1]?.fulfill({ status: 404, json: { error: 'no-request' } });
  await expect(answer('Lee')).toHaveText(
    'This request is already cleared. The invite may have gone out.',
  );
});

test('a Decline on an unanswered card whose request is already cleared says so', async ({
  page,
}) => {
  await asking(page, true);
  const dana = {
    id: 'r1',
    name: 'Dana',
    email: 'dana@example.com',
    learn: null,
    created_at: '2027-03-01T10:00:00Z',
  };
  let cleared = false;
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({ json: cleared ? [] : [dana] }),
  );
  await page.route('**/rest/v1/rpc/admin_decline_request', (route) =>
    route.fulfill({ status: 404, json: { code: 'P0002', message: 'no such request' } }),
  );
  // The invite went out and the row is gone, but the answer says only that none came.
  await page.route('**/api/admin', (route) => {
    cleared = true;
    return route.fulfill({ status: 504, json: { error: 'timeout' } });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  const card = page.getByRole('listitem').filter({ hasText: 'dana@example.com' });
  await page.getByRole('button', { name: 'Accept Dana' }).click();
  await expect(card.getByRole('status')).toContainText('No answer yet.');
  await page.getByRole('button', { name: 'Decline Dana' }).click();
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'This request is already cleared. The invite may have gone out.',
  );
  await expect(card.getByRole('button')).toHaveCount(0);
  await expect(card.getByRole('heading', { name: 'Dana' })).toBeFocused();
  await expect(page.getByRole('heading', { name: '0 waiting' })).toBeVisible();
});

test('a player’s page switches access off and deletes after the name is typed', async ({
  page,
}) => {
  await asking(page, true);
  let banned = false;
  let deleted = false;
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '22222222-2222-2222-2222-222222222222',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: null,
          level: 3,
          gold: 5,
          gems: 1,
          banned,
        },
      ].filter(() => !deleted),
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  const sent: { auth: string | undefined; body: string }[] = [];
  await page.route('**/api/admin', (route) => {
    sent.push({
      auth: route.request().headers()['authorization'],
      body: route.request().postData() ?? '',
    });
    banned = true;
    deleted = !!route.request().postData()?.includes('"delete"');
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Noa' }).click();
  const panel = page.getByRole('tabpanel', { name: 'People' });
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Switch off' }).click();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Yes, switch off' }).click();
  await expect(panel.getByText('Access is off.')).toBeVisible();
  await expect(panel.getByText(/· Access off/)).toBeVisible();
  expect(sent.map((s) => s.body)).toEqual([
    '{"action":"ban","user":"22222222-2222-2222-2222-222222222222"}',
  ]);
  expect(sent[0]?.auth).toMatch(/^Bearer \S+/);
  await panel.getByRole('button', { name: 'Delete account' }).click();
  await expect(panel.getByLabel(/^Delete this account/)).toBeFocused();
  const yes = panel.getByRole('button', { name: 'Yes, delete' });
  await expect(yes).toBeDisabled();
  await panel.getByLabel(/^Delete this account/).fill('Noa ');
  await expect(yes).toBeDisabled();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await panel.getByLabel(/^Delete this account/).fill('Noa');
  await yes.click();
  await expect(panel.getByText('Deleted Noa.')).toBeVisible();
  expect(sent).toHaveLength(2);
  expect(sent[1]?.body).toBe('{"action":"delete","user":"22222222-2222-2222-2222-222222222222"}');
  // Back on the list, the deleted player is gone without a reload.
  await page.getByRole('button', { name: '‹ People' }).click();
  await expect(panel.getByText('No players yet.')).toBeVisible();
  // Forward steps off the deleted player again: nothing of theirs comes back.
  await page.goForward();
  await expect
    .poll(() =>
      page.evaluate(() => (history.state as { keeper?: { player?: string } })?.keeper?.player),
    )
    .toBeUndefined();
  await expect(panel.getByText('No players yet.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Delete account' })).toHaveCount(0);
});

// The first page is painted under the sheet and follows it in the page, so it must wait (#1184).
test('a first page that comes due under the keeper’s room waits for it to close', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], { firstPage: true });
  for (const rpc of ['is_admin', 'admin_listed'])
    await page.route(`**/rest/v1/rpc/${rpc}`, (route) => route.fulfill({ json: true }));
  // The roads, which say the first page is due, answer only once the sheet is open.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/rest/v1/subject_progress*', async (route) => {
    // One road's state; the player's own read, of every subject, goes on.
    if (route.request().url().includes('subject_id=')) await held;
    await route.fallback();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const close = page.getByRole('button', { name: 'Close the keeper’s room' });
  await expect(close).toBeFocused();
  answer();
  await page.waitForLoadState('networkidle');
  const first = page.getByRole('dialog', { name: 'Waymark' });
  await expect(first).toHaveCount(0);
  await expect(close).toBeFocused();
  await close.click();
  await expect(first.getByRole('link', { name: 'Climb the Signal Tower' })).toBeFocused();
});

// The keeper's room (#911, ADR 0067): a sheet over the city, opened from the purse.
test('the lost page in the keeper’s room leaves its close button free (#1047)', async ({
  page,
}) => {
  await listed(page, true);
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Keeper’s room' });
  await expect(button).toBeVisible();
  for (const rpc of ['is_admin', 'admin_listed'])
    await page.route(`**/rest/v1/rpc/${rpc}`, (r) => r.fulfill({ json: false }));
  await button.click();
  await expect(page.getByRole('heading', { name: 'Lost?' })).toBeVisible();
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click({ trial: true });
});

test('the purse has no keeper button for an account that is not listed, or when asking fails', async ({
  page,
}) => {
  await listed(page, false);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keeper’s room' })).toHaveCount(0);
  await page.unroute('**/rest/v1/rpc/admin_listed');
  await page.route('**/rest/v1/rpc/admin_listed', (route) =>
    route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await page.reload();
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keeper’s room' })).toHaveCount(0);
});

test('a listed account opens the sheet from the purse, and closing returns to the square', async ({
  page,
}) => {
  await listed(page, true);
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Keeper’s room' });
  // Both reachable on a phone and a desktop: a trial click fails if something covers one.
  await button.click({ trial: true });
  await page.getByRole('link', { name: 'Settings' }).click({ trial: true });
  // The key comes before the gear, as in the mockup.
  const [key, gear] = await Promise.all([
    button.boundingBox(),
    page.getByRole('link', { name: 'Settings' }).boundingBox(),
  ]);
  expect(key && gear && key.x < gear.x).toBe(true);
  await button.click();
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('tab')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Close the keeper’s room' })).toBeFocused();
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  // Tab stays inside the sheet.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await sheet.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
  // Escape closes it too.
  await button.click();
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeFocused();
});

// The phone walk (#921): every section from the purse, axe on each, and nothing wider than the screen.
test('each section opens from the purse, axe is clean, and nothing spills sideways', async ({
  page,
}) => {
  // Long by design: five axe scans of the sheet (about 3 s each) and two walks. Alone it takes
  // about 18 s, too near the 30 s limit on a loaded machine.
  test.slow();
  await listed(page, true);
  const who = (id: string, name: string, email: string) => ({
    id,
    name,
    email,
    created_at: '2027-03-01T10:00:00Z',
    last_day: null,
    level: 3,
    gold: 5,
    gems: 1,
    banned: false,
  });
  const long = 'dana.with.a.very.long.address.that.never.breaks@example-domain-name.com';
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [who('1', 'Dana Longname-Hyphenated', long), who('2', 'Noa', 'n@x.com')],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({
      json: [
        {
          id: 'r1',
          name: 'Dana Longname-Hyphenated',
          email: long,
          created_at: '2027-03-01T10:00:00Z',
        },
      ],
    }),
  );
  // Unbroken strings in Health and Tools too, so the walk checks real rows there, not empty states.
  const unbroken = 'somethingVeryLongIndeedThatNeverBreaksAnywhereInsideOneSingleWordOfText';
  await page.route('**/rest/v1/rpc/admin_errors', (route) =>
    route.fulfill({
      json: [
        {
          message: `Cannot read properties of undefined (reading ${unbroken})`,
          version: '1.4',
          n: 5,
          players: 2,
          last_seen: '2027-03-05T10:00:00Z',
          route: `/arabic/${unbroken}`,
          example_id: 42,
          per_day: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 1, 1],
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_actions_list', (route) =>
    route.fulfill({
      json: [
        {
          at: '2027-03-05T10:00:00Z',
          action: 'decline_request',
          note: unbroken,
          target_name: null,
        },
      ],
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  const spills = () =>
    sheet.evaluate(
      (el) =>
        document.documentElement.scrollWidth > innerWidth ||
        [...el.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > innerWidth + 1),
    );
  const clean = async () => {
    await fadesDone(page);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations.map((v) => v.id),
    ).toEqual([]);
  };
  const walk = async (withAxe: boolean) => {
    for (const name of ['Home', 'People', 'Health', 'Tools']) {
      await sheet.getByRole('tab', { name }).click();
      await expect(sheet.getByRole('tabpanel', { name })).toBeVisible();
      if (name === 'People') {
        const back = sheet.getByRole('button', { name: '‹ People' });
        if (await back.isVisible()) await back.click();
        await expect(sheet.getByText('2 players').filter({ visible: true }).first()).toBeVisible();
      }
      // Health and Tools stay mounted when hidden, so look only inside the open section.
      if (name === 'Health' || name === 'Tools')
        await expect(
          sheet.getByRole('tabpanel', { name }).getByText(unbroken).first(),
        ).toBeVisible();
      expect(await spills(), `${name} is wider than the screen`).toBe(false);
      if (withAxe) await clean();
    }
    await sheet.getByRole('tab', { name: 'People' }).click();
    await sheet.getByRole('button', { name: /^Dana/ }).filter({ visible: true }).click();
    await expect(sheet.locator('#player-name')).toBeFocused();
    expect(await spills(), 'a player’s page is wider than the screen').toBe(false);
    if (withAxe) await clean();
  };
  await walk(true);
  await page.setViewportSize({ width: 320, height: 640 });
  await walk(false);
});

test('/admin opens the city with the sheet open for a listed account, and closing goes home', async ({
  page,
}) => {
  await listed(page, true);
  await page.goto('/admin');
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  await expect(sheet.getByRole('tab')).toHaveCount(4);
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('button', { name: 'Keeper’s room' })).toBeFocused();
});

test('a Needs you item opens its section and moves focus to the tab', async ({ page }) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_overview', (route) =>
    route.fulfill({
      json: {
        players: 1,
        joined_7d: 0,
        active_today: 0,
        active_7d: 0,
        active_30d: 0,
        minutes_7d: 0,
        days: [],
      },
    }),
  );
  await page.route('**/rest/v1/rpc/admin_errors', (route) =>
    route.fulfill({
      json: [
        {
          message: 'boom',
          version: '1',
          n: 2,
          players: 1,
          last_seen: new Date().toISOString(),
          route: '/',
          example_id: 1,
        },
      ],
    }),
  );
  await page.goto('/admin');
  await page.getByRole('button', { name: /Errors in the last day/ }).click();
  await expect(page.getByRole('tab', { name: 'Health' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Health' })).toBeFocused();
});

test('Health says which services are switched on, asked once; Settings has no such list (#316, #969)', async ({
  page,
}) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
  let asked = 0;
  let answer: object = { say: false, talk: false, radio: false, voice: false };
  await page.route('**/api/services', (route) => {
    asked++;
    expect(route.request().headers().authorization).toMatch(/^Bearer \S+/);
    return route.fulfill({ json: answer });
  });
  await page.goto('/admin');
  const lines = page.getByRole('region', { name: 'Services' }).getByRole('listitem');
  await page.getByRole('tab', { name: 'Health' }).click();
  // A site with no keys says so, for each service by the name its station uses.
  await expect(lines).toHaveText([
    'Sit and talk: not set up on this site',
    'Say it: not set up on this site',
    'Radio operators: not set up on this site',
    'Regulars’ voices: not set up on this site',
  ]);

  answer = { say: true, talk: true, radio: true, voice: true };
  await page.reload();
  await page.getByRole('tab', { name: 'Health' }).click();
  await expect(lines).toHaveText([
    'Sit and talk: set up',
    'Say it: set up',
    'Radio operators: set up',
    'Regulars’ voices: set up',
  ]);
  expect(asked).toBe(2); // once per page

  // Closing the room and coming back doesn't ask again, and neither does Settings, which has no list.
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
  await pastDoubleTap(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.getByText(/Services|Sit and talk|Radio operators/)).toHaveCount(0);
  expect(asked).toBe(2);
});

test('Health says so when the services can’t be checked', async ({ page }) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: true }));
  let asked = 0;
  await page.route('**/api/services', (route) => {
    asked++;
    return route.fulfill({ status: 502, json: {} });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Health' }).click();
  await expect(page.getByText('Couldn’t check the services.')).toBeVisible();
  expect(asked).toBeGreaterThan(0);
});

test('Health lists the services on the full page too, when the list of keepers can’t be read (#969)', async ({
  page,
}) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_listed', (route) =>
    route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await page.route('**/api/services', (route) =>
    route.fulfill({ json: { say: true, talk: true, radio: true, voice: true } }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Health' }).click();
  await expect(page.getByRole('region', { name: 'Services' }).getByRole('listitem')).toHaveCount(4);
});

// What the keeper sees of a gift (#1107): the answer beside Give, and a Give that shows whether
// it can be pressed.
const atNoa = async (page: Page) => {
  await listed(page, true);
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '2',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: null,
          level: 3,
          gold: 5,
          gems: 1,
          banned: false,
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) => route.fulfill({ json: [] }));
  // No sign-ups, so the only alert on the screen can be the gift's.
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  await sheet.getByRole('tab', { name: 'People' }).click();
  await sheet.getByRole('button', { name: 'Noa' }).click();
  const card = sheet.getByRole('region', { name: 'Give gold or gems' });
  return {
    sheet,
    card,
    give: card.getByRole('button'),
    gold: card.getByLabel(/^Gold/),
    why: card.getByLabel(/^Why/),
  };
};

/** The gifts sent, by key; `answer` is what the database does with each, counted from 0. */
const gifts = async (page: Page, answer: (route: Route, n: number) => Promise<unknown>) => {
  const keys: string[] = [];
  await page.route('**/rest/v1/rpc/admin_gift', (route) => {
    keys.push((route.request().postDataJSON() as { p_key: string }).p_key);
    return answer(route, keys.length - 1);
  });
  return keys;
};
const given = (route: Route) => route.fulfill({ json: null });
const refused = (route: Route) =>
  route.fulfill({ status: 400, json: { message: 'player not found' } });
const lost = (route: Route) => route.abort('connectionreset');

/** The keeper has Give in the middle of the screen, and presses it. */
const press = async (give: Locator) => {
  await pastDoubleTap(give.page());
  await give.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await give.click();
};

/** Without scrolling, the message is whole on the screen and next to Give. */
const besideGive = async (message: Locator, give: Locator) => {
  await expect(message).toBeInViewport({ ratio: 1 });
  await expect(give).toBeInViewport({ ratio: 1 });
  const [m, g] = await Promise.all([message.boundingBox(), give.boundingBox()]);
  if (!m || !g) throw new Error('nothing to measure');
  const gap = Math.max(0, m.y - (g.y + g.height), g.y - (m.y + m.height));
  expect(gap, 'pixels between Give and its message').toBeLessThanOrEqual(96);
};

const readOut = (message: Locator) =>
  message.evaluate((el) => !!el.closest('[role="alert"], [data-was-there]'));

/** What tells two looks of a button apart without color: fading, edge, shadow, art and words. */
const look = (button: Locator) =>
  button.evaluate((el) => {
    const s = getComputedStyle(el);
    return JSON.stringify([
      s.opacity,
      s.filter,
      s.borderTopStyle,
      s.borderTopWidth,
      s.boxShadow === 'none',
      s.borderImageSource,
      s.textDecorationLine,
      el.textContent,
    ]);
  });

test('a gift that works says so beside Give, read out, and is gone on the way back', async ({
  page,
}) => {
  const { sheet, give, gold, why } = await atNoa(page);
  await gifts(page, given);
  await gold.fill('100');
  await why.fill('lost a day');
  await markLive(page);
  await press(give);
  await expect(gold).toHaveValue('');
  const done = sheet.getByText('Gave 100 gold.');
  await expect(done).toBeVisible();
  await besideGive(done, give);
  expect(await readOut(done), 'a screen reader hears it').toBe(true);
  await sheet.getByRole('button', { name: '‹ People' }).click();
  await sheet.getByRole('button', { name: 'Noa' }).click();
  await expect(give).toBeVisible();
  await expect(sheet.getByText('Gave 100 gold')).toHaveCount(0);
});

test('a refused gift says why beside Give, and the next answer takes its place', async ({
  page,
}) => {
  const { sheet, card, give, gold, why } = await atNoa(page);
  await gifts(page, (route, n) => (n === 0 ? refused(route) : given(route)));
  await gold.fill('100');
  await why.fill('lost a day');
  await press(give);
  const no = sheet.getByRole('alert');
  await expect(no).toContainText('no wallet');
  await besideGive(no, give);
  await expect(gold).toHaveValue('100');
  await expect(why).toHaveValue('lost a day');
  // Whatever Give did while sending, a keyboard player is still in the card.
  expect(await card.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await press(give);
  await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
  await expect(sheet.getByText(/no wallet/)).toHaveCount(0);
});

test('a gift whose answer is lost says so beside Give', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  await gifts(page, lost);
  await gold.fill('100');
  await why.fill('lost a day');
  await press(give);
  const no = sheet.getByRole('alert');
  await expect(no).not.toBeEmpty();
  await besideGive(no, give);
  await expect(gold).toHaveValue('100');
});

// Held since #1105: the same key, so the database pays once.
test('pressing Give again after a lost answer sends the same gift', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  const keys = await gifts(page, (route, n) => (n < 2 ? lost(route) : given(route)));
  await gold.fill('100');
  await why.fill('lost a day');
  for (let sent = 1; sent <= 2; sent++) {
    await press(give);
    await expect.poll(() => keys.length).toBe(sent);
    await expect(sheet.getByRole('alert')).toBeVisible();
  }
  await press(give);
  await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
  expect(keys).toEqual([keys[0], keys[0], keys[0]]);
});

test('a Give that can’t be pressed doesn’t look like one that can', async ({ page }) => {
  const { give, gold, why } = await atNoa(page);
  await expect(give).toBeDisabled();
  const off = await look(give);
  await gold.fill('100');
  await why.fill('lost a day');
  await expect(give).toBeEnabled();
  await expect.poll(() => look(give), 'ready, against not ready').not.toBe(off);
});

test('while a gift with no answer is on its way, Give looks busy and sends no other', async ({
  page,
}) => {
  const { give, gold, why } = await atNoa(page);
  const keys = await gifts(page, () => new Promise(() => {}));
  await gold.fill('100');
  await why.fill('lost a day');
  await expect(give).toBeEnabled();
  const ready = await look(give);
  await press(give);
  await page.mouse.move(0, 0);
  await expect.poll(() => keys.length).toBe(1);
  await expect.poll(() => look(give), 'sending, against ready').not.toBe(ready);
  // Later than a double tap, so it is Give that has to say no, not the room.
  await pastDoubleTap(page);
  await give.click({ force: true });
  // Time for a second gift to reach the database, were one sent.
  await page.waitForTimeout(500);
  expect(keys).toHaveLength(1);
});

test('what is typed while a gift is on its way is still there when it arrives', async ({
  page,
}) => {
  const { sheet, give, gold, why } = await atNoa(page);
  let answer = () => {};
  const answered = new Promise<void>((done) => (answer = done));
  const keys = await gifts(page, async (route) => {
    await answered;
    return given(route);
  });
  await gold.fill('100');
  await why.fill('lost a day');
  await press(give);
  await expect.poll(() => keys.length).toBe(1);
  await why.fill('the next one');
  answer();
  await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
  await expect(why).toHaveValue('the next one');
  // What was sent is cleared, so it can't go out a second time.
  await expect(gold).toHaveValue('');
});

test('a gift that never answers is given up, and giving it again sends the same gift', async ({
  page,
}) => {
  // The time limit, shortened so the test needn't sit it out.
  await page.addInitScript(() => {
    const real = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => real(ms === 20_000 ? 1_000 : ms);
  });
  const { sheet, give, gold, why } = await atNoa(page);
  const keys = await gifts(page, (route, n) => (n === 0 ? new Promise(() => {}) : given(route)));
  await gold.fill('100');
  await why.fill('lost a day');
  await press(give);
  await expect(sheet.getByRole('alert')).toContainText('may or may not have gone through');
  // Changed and changed back is still the same gift.
  await why.fill('something else');
  await why.fill('lost a day');
  await press(give);
  await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
  expect(keys).toEqual([keys[0], keys[0]]);
});

const anyway = (route: Route) => route.fulfill({ json: null });
const again = async (give: Locator, keys: string[], sent: number) => {
  await press(give);
  await expect.poll(() => keys.length).toBe(sent);
};

test('a lost gift keeps its key after another gift in between', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  const keys = await gifts(page, (route, n) => (n === 0 ? lost(route) : anyway(route)));
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 1);
  await expect(sheet.getByRole('alert')).toBeVisible();
  await why.fill('another');
  await again(give, keys, 2);
  await expect(why).toHaveValue('');
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 3);
  expect(keys[1]).not.toBe(keys[0]);
  expect(keys[2]).toBe(keys[0]);
});

test('a gift with no answer yet keeps its key when the player’s page is left', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  const keys = await gifts(page, (route, n) => (n === 0 ? new Promise(() => {}) : anyway(route)));
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 1);
  await sheet.getByRole('button', { name: '‹ People' }).click();
  await sheet.getByRole('button', { name: 'Noa' }).click();
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 2);
  expect(keys[1]).toBe(keys[0]);
});

test('while a gift is on its way, Yes, reset waits, and focus stays where the keeper went', async ({
  page,
}) => {
  const { sheet, give, gold, why } = await atNoa(page);
  let answer = () => {};
  const answered = new Promise<void>((done) => (answer = done));
  let resets = 0;
  await page.route('**/rest/v1/rpc/admin_reset_progress', (route) => {
    resets++;
    return anyway(route);
  });
  const keys = await gifts(page, async (route) => {
    await answered;
    return anyway(route);
  });
  await gold.fill('100');
  await why.fill('lost a day');
  await again(give, keys, 1);
  await sheet.getByRole('button', { name: 'Reset Morse road' }).click();
  const yes = sheet.getByRole('button', { name: 'Yes, reset' });
  await expect(yes).toBeDisabled();
  await pastDoubleTap(page);
  await yes.click({ force: true });
  await expect(yes).toBeVisible();
  expect(resets).toBe(0);
  answer();
  await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
  await expect(yes).toBeFocused();
  await pastDoubleTap(page);
  await yes.click();
  await expect.poll(() => resets).toBe(1);
});

// From the bottom edge of what scrolls, where the answer has no room until the screen moves.
for (const short of [false, true])
  for (const [how, answer, says] of [
    ['works', anyway, 'Gave 100 gold.'],
    ['is lost', lost, /Couldn’t confirm the gift/],
  ] as const)
    test(`a gift that ${how} brings its answer into view${short ? ' on a short screen' : ''}`, async ({
      page,
    }) => {
      if (short) await page.setViewportSize({ width: 839, height: 412 });
      const { sheet, give, gold, why } = await atNoa(page);
      await gifts(page, answer);
      await gold.fill('100');
      await why.fill('lost a day');
      await give.evaluate((el) => el.scrollIntoView({ block: 'end' }));
      await give.click();
      const message = sheet.getByText(says);
      await expect(message).toBeInViewport({ ratio: 1 });
      // Whole on the screen, and nothing over it: the tab bar too.
      const clear = await message.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return [b.top + 2, b.bottom - 2].every((y) =>
          el.contains(document.elementFromPoint(b.left + 4, y)),
        );
      });
      expect(clear, 'nothing covers the answer').toBe(true);
      await expect(give).toBeFocused();
      // Which gift, in case the next one is already typed.
      await expect(message).toContainText(/(Gave|gift of) 100 gold[.:]/);
    });

// The seven small faults of #1136.
const fillGift = async (gold: Locator, why: Locator) => {
  await gold.fill('100');
  await why.fill('lost a day');
};
/** Answers the first gift only when `answer` is called; later ones at once. */
const heldGift = async (page: Page) => {
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  const keys = await gifts(page, async (route, n) => {
    if (n === 0) await held;
    return given(route);
  });
  return { keys, answer: () => answer() };
};

test('a sign-in code typed or pasted with a space is read whole', async ({ page }) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  await page.goto('/admin');
  const input = page.getByLabel('6-digit code');
  await input.fill('123 456');
  await expect(input).toHaveValue('123456');
  await input.fill('');
  await input.pressSequentially('123 456');
  await expect(input).toHaveValue('123456');
});

test('reset, switch off and switch on answer in their own card, in view', async ({ page }) => {
  const { sheet } = await atNoa(page);
  await page.route('**/rest/v1/rpc/admin_reset_progress', (route) => route.fulfill({ json: null }));
  // The list is read again after each switch, and says what the database would.
  let banned = false;
  await page.route('**/api/admin', (route) => {
    banned = (route.request().postDataJSON() as { action: string }).action === 'ban';
    return route.fulfill({ json: {} });
  });
  const row = { id: '2', name: 'Noa', email: 'noa@x.com', created_at: '2027-03-01T10:00:00Z' };
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({ json: [{ ...row, last_day: null, level: 3, gold: 5, gems: 1, banned }] }),
  );
  const reset = sheet.getByRole('region', { name: 'Reset a road' });
  await reset.getByRole('button', { name: 'Reset Morse road' }).click();
  await pastDoubleTap(page);
  await reset.getByRole('button', { name: 'Yes, reset' }).click();
  await expect(reset.getByText('Reset Morse road.')).toBeInViewport({ ratio: 1 });
  const access = sheet.getByRole('region', { name: 'Access and account' });
  for (const [press, says, then] of [
    ['Switch off', 'Access is off.', 'Switch on'],
    ['Switch on', 'Access is on.', 'Switch off'],
  ] as const) {
    const button = access.getByRole('button', { name: press });
    await button.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await pastDoubleTap(page);
    await button.click();
    // Switch off asks first (#1415).
    if (press === 'Switch off') {
      await pastDoubleTap(page);
      await access.getByRole('button', { name: 'Yes, switch off' }).click();
    }
    await expect(access.getByText(says)).toBeInViewport({ ratio: 1 });
    await expect(access.getByRole('button', { name: then })).toBeFocused();
  }
});

test('after a gift the gold and gems above are the new ones', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  await gifts(page, async (route) => {
    await page.route('**/rest/v1/rpc/admin_players', (r) =>
      r.fulfill({
        json: [
          {
            id: '2',
            name: 'Noa',
            email: 'noa@x.com',
            level: 3,
            gold: 105,
            gems: 1,
            created_at: '2027-03-01T10:00:00Z',
            last_day: null,
            banned: false,
          },
        ],
      }),
    );
    return given(route);
  });
  await expect(sheet.getByText('5 gold · Gems: 1')).toBeVisible();
  await fillGift(gold, why);
  await press(give);
  await expect(sheet.getByText('105 gold · Gems: 1')).toBeVisible();
});

for (const how of ['left the page', 'closed the keeper’s room'] as const)
  test(`a gift that went through after the keeper ${how} is not paid again unasked`, async ({
    page,
  }) => {
    const { sheet, give, gold, why } = await atNoa(page);
    const { keys, answer } = await heldGift(page);
    await fillGift(gold, why);
    await again(give, keys, 1);
    if (how === 'left the page') await sheet.getByRole('button', { name: '‹ People' }).click();
    else await sheet.getByRole('button', { name: 'Close' }).click();
    const done = page.waitForResponse('**/rest/v1/rpc/admin_gift');
    answer();
    await (await done).finished();
    if (how === 'closed the keeper’s room') {
      await page.getByRole('button', { name: 'Keeper’s room' }).click();
      await sheet.getByRole('tab', { name: 'People' }).click();
    }
    await sheet.getByRole('button', { name: 'Noa' }).click();
    await fillGift(gold, why);
    await press(give);
    await expect(sheet.getByText(/had already gone through/)).toBeVisible();
    // A second tap finds an empty form: a later one than the room’s guard stops.
    await pastDoubleTap(page);
    await give.click({ force: true });
    expect(keys).toHaveLength(1);
    // Typed again, it is a second gift, and is paid.
    await fillGift(gold, why);
    await again(give, keys, 2);
    await expect(sheet.getByText('Gave 100 gold.')).toBeVisible();
    expect(keys[1]).not.toBe(keys[0]);
  });

test('a gift’s success seen on coming back to its tab is forgotten', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  const { keys, answer } = await heldGift(page);
  await fillGift(gold, why);
  await again(give, keys, 1);
  await sheet.getByRole('tab', { name: 'Home' }).click();
  const done = page.waitForResponse('**/rest/v1/rpc/admin_gift');
  answer();
  await (await done).finished();
  await sheet.getByRole('tab', { name: 'People' }).click();
  const gave = sheet.getByText('Gave 100 gold.');
  await gave.scrollIntoViewIfNeeded();
  await expect(gave).toBeInViewport();
  await fillGift(gold, why);
  await again(give, keys, 2);
  expect(keys[1]).not.toBe(keys[0]);
});

test('a refused retry says it speaks of this try only', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  const keys = await gifts(page, (route, n) => (n === 0 ? lost(route) : refused(route)));
  await fillGift(gold, why);
  await again(give, keys, 1);
  await expect(sheet.getByRole('alert')).toContainText('the same reason');
  await again(give, keys, 2);
  await expect(sheet.getByRole('alert')).toContainText('this try only');
});

test('Switch off and Decline look off while they can’t be pressed', async ({ page }) => {
  const { sheet } = await atNoa(page);
  await page.route('**/api/admin', () => new Promise(() => {}));
  // Only the switch that applies is there, and Switch off asks first (#1415).
  const off = sheet.getByRole('button', { name: 'Switch off' });
  const ready = await look(off);
  await off.click();
  await pastDoubleTap(page);
  await sheet.getByRole('button', { name: 'Yes, switch off' }).click();
  await page.mouse.move(0, 0);
  await expect.poll(() => look(off)).not.toBe(ready);
  await expect(off).toHaveCSS('opacity', '0.7');
});

test('Decline looks off while its row’s answer is on its way', async ({ page }) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({
      json: [{ id: 'r1', name: 'Dana', email: 'd@x.com', learn: null, created_at: '2027-03-02' }],
    }),
  );
  await page.route('**/api/admin', () => new Promise(() => {}));
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  const decline = page.getByRole('button', { name: 'Decline Dana' });
  await expect(decline).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: 'Accept Dana' }).click();
  await expect(decline).toHaveCSS('opacity', '0.7');
});

test('a waiting “Yes, delete” stays red, and fades like other disabled buttons', async ({
  page,
}) => {
  const { sheet } = await atNoa(page);
  await sheet.getByRole('button', { name: 'Delete account' }).click();
  const yes = sheet.getByRole('button', { name: 'Yes, delete' });
  await expect(yes).toBeDisabled();
  await expect(yes).toHaveCSS('background-color', 'rgb(154, 63, 31)');
  await expect(yes).toHaveCSS('opacity', '0.7');
});

// What playing the room showed (#1400).
/** The room with 25 sign-ups and 40 players; an Accept is answered at once. */
const crowded = async (page: Page, requests = 25, inRoom = false) => {
  // In the room's sheet, or the room on a page of its own (an account not listed).
  await (inRoom ? listed(page, true) : asking(page, true));
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({
      json: Array.from({ length: requests }, (_, i) => ({
        id: `r${i + 1}`,
        name: `Asker ${i + 1}`,
        email: `asker${i + 1}@example.com`,
        learn: null,
        created_at: '2027-03-01T10:00:00Z',
      })),
    }),
  );
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: Array.from({ length: 40 }, (_, i) => ({
        id: String(i),
        name: `Player ${i + 1}`,
        email: `p${i}@x.com`,
        created_at: '2027-03-01T10:00:00Z',
        last_day: null,
        level: 3,
        gold: 5,
        gems: 1,
        banned: false,
      })),
    }),
  );
  await page.route('**/api/admin', (route) => route.fulfill({ json: { ok: true } }));
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByRole('heading', { name: `${requests} waiting` })).toBeVisible();
};
const accept = (page: Page, n: number) =>
  page.getByRole('button', { name: `Accept Asker ${n}`, exact: true });

test('“Show fewer” keeps its button in sight, with the requests above it', async ({ page }) => {
  await crowded(page);
  await page.getByRole('button', { name: 'Show all 25' }).click();
  const fold = page.getByRole('button', { name: 'Show fewer' });
  // Down past the last request card, then a real press, which gives the button the focus.
  await page.getByText('asker25@example.com').scrollIntoViewIfNeeded();
  await pastDoubleTap(page);
  await fold.click();
  const all = page.getByRole('button', { name: 'Show all 25' });
  await expect(all).toBeFocused();
  await expect(all).toBeInViewport({ ratio: 1 });
  await expect(accept(page, 2)).toBeInViewport();
});

test('folded, the answered cards stay and the next two waiting are there', async ({ page }) => {
  await crowded(page);
  await accept(page, 1).click();
  await accept(page, 2).click();
  await expect(page.getByRole('heading', { name: '23 waiting' })).toBeVisible();
  for (const n of [3, 4]) await expect(accept(page, n)).toBeVisible();
  await expect(accept(page, 5)).toHaveCount(0);
  await expect(page.getByText('Invite sent.')).toHaveCount(2);
  // “Show fewer” puts the answered ones away.
  await page.getByRole('button', { name: 'Show all 23' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Show fewer' }).click();
  await expect(page.getByText('Invite sent.')).toHaveCount(0);
  await expect(accept(page, 3)).toBeVisible();
});

test('with every card answered there is nothing to show all of', async ({ page }) => {
  await crowded(page, 3);
  for (const n of [1, 2, 3]) await accept(page, n).click();
  await expect(page.getByRole('heading', { name: '0 waiting' })).toBeVisible();
  await expect(page.getByText('Invite sent.')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /^Show / })).toHaveCount(0);
});

// A double tap on a button that asks: the second lands where the page has moved.
for (const ask of ['Back to the start', 'Unlock everything', 'Put me here'])
  test(`a double tap on “${ask}” asks, and does no more`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    // In the room, as from the purse: a sheet with a tab bar under it.
    await listed(page, true);
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Tools' }).click();
    const button =
      ask === 'Put me here'
        ? page.getByRole('button', { name: /^Put me here:/ }).nth(6)
        : page.getByRole('button', { name: ask });
    const step = (await button.getAttribute('aria-label'))?.split(': ')[1];
    // As low as it can be tapped, just above the tab bar.
    await button.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    const at = await button.boundingBox();
    if (!at) throw new Error('no button');
    const spot = [at.x + at.width / 2, at.y + at.height - 4] as const;
    await page.mouse.click(...spot);
    await page.waitForTimeout(150);
    await page.mouse.click(...spot);
    const keep = page.getByRole('button', { name: 'Keep', exact: true });
    await expect(keep).toBeFocused();
    await expect(keep).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#test-ask')).toBeInViewport({ ratio: 1 });
    if (step) await expect(page.locator('#test-ask')).toContainText(`“${step}”`);
    await expect(page.getByRole('dialog', { name: 'Keeper’s room' })).toBeVisible();
    // Still in the room, not in a lesson.
    expect(new URL(page.url()).pathname).toBe('/admin');
  });

test('leaving after a lost gift says it may have gone through', async ({ page }) => {
  const { sheet, give, gold, why } = await atNoa(page);
  await gifts(page, lost);
  await gold.fill('100');
  await why.fill('lost a day');
  await press(give);
  await expect(sheet.getByRole('alert')).not.toBeEmpty();
  await sheet.getByRole('button', { name: '‹ People' }).click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('may or may not have gone through');
  await expect(ask).not.toContainText('hasn’t been sent');
  // The same gift, typed again after Discard or with a space more, may still be paid.
  await ask.getByRole('button', { name: 'Discard it' }).click();
  // “Discard it” was where the name is now: a tap there so soon is a double tap’s second.
  await pastDoubleTap(page);
  await sheet.getByRole('button', { name: 'Noa' }).click();
  await gold.fill('100');
  await why.fill('lost a day ');
  await sheet.getByRole('button', { name: '‹ People' }).click();
  await expect(ask).toContainText('may or may not have gone through');
  // Typed anew, it is only unsent.
  await ask.getByRole('button', { name: 'Keep writing' }).click();
  await why.fill('another day');
  await sheet.getByRole('button', { name: '‹ People' }).click();
  await expect(ask).toContainText('hasn’t been sent');
});

// The room's history beside a hall's (#1385): an open station is an entry of its own.
test('after the room’s Back and its question, a station’s Back still goes to the hall', async ({
  page,
}) => {
  const { sheet, gold } = await atNoa(page);
  await gold.fill('100');
  // Back over something typed: the step forward brings up the question.
  await page.goBack();
  await page.getByRole('button', { name: 'Discard it' }).click();
  await expect(sheet.getByRole('button', { name: 'Noa' })).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await page.getByRole('heading', { name: 'Signal Tower' }).click();
  await pastDoubleTap(page);
  await page.getByRole('tab', { name: /^Lamp room/ }).click();
  await page
    .getByRole('tabpanel')
    .getByRole('button', { name: /^Sending\b/ })
    .click();
  const wayBack = page.getByRole('button', { name: '← Tower hall' });
  await expect(wayBack).toBeVisible();
  await page.goBack();
  await expect(wayBack).toHaveCount(0);
  await expect(page).toHaveURL(/\/signal-tower$/);
  await expect(sheet).toHaveCount(0);
});

/** Show all, Accept #3 with no answer yet, Show fewer. */
const underWay = async (page: Page) => {
  await crowded(page);
  const open: Route[] = [];
  await page.route('**/api/admin', (route) => void open.push(route));
  await page.route('**/rest/v1/rpc/admin_decline_request', (route) =>
    route.fulfill({ status: 204, body: '' }),
  );
  await page.getByRole('button', { name: 'Show all 25' }).click();
  await accept(page, 3).click();
  await expect.poll(() => open.length).toBe(1);
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Show fewer' }).click();
  return {
    card: page.getByRole('listitem').filter({ hasText: 'asker3@example.com' }),
    answer: (status: number) => open[0]?.fulfill({ status, json: { ok: true } }),
  };
};

test('a card folded away while its invite is sending still says it was sent', async ({ page }) => {
  const { card, answer } = await underWay(page);
  await page.getByRole('button', { name: 'Decline Asker 1', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, decline' }).click();
  await expect(page.getByRole('heading', { name: '24 waiting' })).toBeFocused();
  await answer(200);
  await expect(card.getByRole('status')).toHaveText('Invite sent.');
  await expect(page.getByRole('heading', { name: '23 waiting' })).toBeVisible();
});

test('a card folded away still says its invite failed', async ({ page }) => {
  const { card, answer } = await underWay(page);
  await answer(502);
  await expect(card.getByRole('status')).toHaveText('Couldn’t send the invite. Try again.');
});

test('a card folded away still says there is no answer after 15 seconds', async ({ page }) => {
  await page.clock.install();
  const { card } = await underWay(page);
  await page.clock.runFor(16_000);
  await expect(card.getByRole('status')).toContainText('No answer yet.');
});

test('a fold button that an answer takes away hands its focus on', async ({ page }) => {
  await crowded(page, 5);
  const open: Route[] = [];
  await page.route('**/api/admin', (route) => void open.push(route));
  await accept(page, 1).click();
  await expect.poll(() => open.length).toBe(1);
  await page.getByRole('button', { name: 'Show all 5' }).focus();
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: [] }));
  await open[0]?.fulfill({ status: 404, json: { error: 'no-request' } });
  await expect(page.getByRole('button', { name: /^Show all/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '0 waiting' })).toBeFocused();
});

// One guard for the whole room: the second of a double tap presses nothing more.
const twoTaps = async (page: Page, button: Locator, across = 0.5) => {
  const at = await button.boundingBox();
  if (!at) throw new Error('nothing to tap');
  const spot = [at.x + at.width * across, at.y + at.height / 2] as const;
  await page.mouse.click(...spot);
  await page.waitForTimeout(150);
  await page.mouse.click(...spot);
};
/** Scrolls the room until the button’s middle is at this height. */
const atHeight = (button: Locator, y: number) =>
  button.evaluate((el, y) => {
    // The sheet’s body scrolls on a phone, the panel on a computer.
    const scrolls = (e: Element) =>
      e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY);
    let scroller = el.parentElement;
    while (scroller && !scrolls(scroller)) scroller = scroller.parentElement;
    const box = el.getBoundingClientRect();
    if (scroller) scroller.scrollTop += box.top + box.height / 2 - y;
  }, y);

for (const size of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
])
  test(`a double tap on “Show fewer” sends no invite, at ${size.width} wide`, async ({ page }) => {
    await page.setViewportSize(size);
    await crowded(page, 25, true);
    const sent: string[] = [];
    await page.route('**/api/admin', (route) => {
      sent.push(route.request().postData() ?? '');
      return route.fulfill({ json: { ok: true } });
    });
    await page.getByRole('button', { name: 'Show all 25' }).click();
    const fold = page.getByRole('button', { name: 'Show fewer' });
    await atHeight(fold, 360);
    expect(Math.abs(((await fold.boundingBox())?.y ?? 0) + 22 - 360)).toBeLessThan(40);
    // Toward its left end: an Accept is the left half of a card’s two.
    await twoTaps(page, fold, 0.15);
    await page.waitForTimeout(300);
    expect(sent).toEqual([]);
    await expect(page.getByRole('button', { name: 'Show all 25' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Yes, decline' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '‹ People' })).toHaveCount(0);
  });

test('a double tap on “Yes, do it” opens no other question', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await listed(page, true);
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
  await page
    .getByRole('button', { name: /^Put me here:/ })
    .nth(6)
    .click();
  const yes = page.getByRole('button', { name: 'Yes, do it' });
  await yes.evaluate((el) => el.scrollIntoView({ block: 'end' }));
  await twoTaps(page, yes);
  await expect(page.getByRole('status').filter({ hasText: /^Done:/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep', exact: true })).toHaveCount(0);
});

test('a double tap on the room’s × opens nothing underneath', async ({ page }) => {
  await listed(page, true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  await pastDoubleTap(page);
  await twoTaps(page, page.getByRole('button', { name: 'Close the keeper’s room' }));
  await expect(page.getByRole('dialog', { name: 'Keeper’s room' })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(new URL(page.url()).pathname).toBe('/');
});

test('the guard leaves two quick Accepts and a double click in a field alone', async ({ page }) => {
  await crowded(page, 25, true);
  const sent: string[] = [];
  await page.route('**/api/admin', (route) => {
    sent.push(route.request().postData() ?? '');
    return route.fulfill({ json: { ok: true } });
  });
  // The way back is drawn in the head, outside the panel: its double tap is held too.
  await page
    .getByRole('button', { name: /^Player 1\b/ })
    .filter({ visible: true })
    .click();
  await pastDoubleTap(page);
  await page.evaluate(() => {
    const seen = window as unknown as { clicks: number };
    seen.clicks = 0;
    document.addEventListener('click', () => seen.clicks++);
  });
  await twoTaps(page, page.getByRole('button', { name: '‹ People' }));
  expect(await page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(1);
  await pastDoubleTap(page);
  await accept(page, 1).click();
  await accept(page, 2).click();
  await expect.poll(() => sent.length).toBe(2);
  await page.getByRole('tab', { name: 'Tools' }).click();
  const field = page.getByRole('textbox').first();
  await field.fill('hello there');
  await field.dblclick({ position: { x: 20, y: 15 } });
  expect(
    await field.evaluate((el: HTMLTextAreaElement) =>
      el.value.slice(el.selectionStart, el.selectionEnd).trim(),
    ),
  ).toBe('hello');
});

// Players’ messages (#1516).
const mail = (id: string, name: string, body: string, over: object = {}) => ({
  id,
  name,
  kind: 'bug',
  body,
  place: '/caravanserai',
  version: '2.1.0',
  user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
  screen: '390x844',
  created_at: '2027-03-01T10:00:00Z',
  closed_at: null,
  answer: null,
  ...over,
});
const mailRoom = async (page: Page, rows: object[]) => {
  await asking(page, true);
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: [] }));
  const zero = { players: 1, joined_7d: 0, active_today: 0, active_7d: 0, active_30d: 0 };
  await page.route('**/rest/v1/rpc/admin_overview', (route) =>
    route.fulfill({ json: { ...zero, minutes_7d: 0, days: [] } }),
  );
  const seen = { loads: 0 };
  await page.route('**/rest/v1/rpc/admin_messages', (route) => {
    seen.loads += 1;
    return route.fulfill({ json: rows });
  });
  return seen;
};
const mailAxe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
};

test('a message is read, answered and closed by keyboard; the badge and Home follow', async ({
  page,
}) => {
  const seen = await mailRoom(page, [
    mail('m1', 'Dana', 'It froze.\nTwice.'),
    mail('m2', 'Lee', '<img src=x onerror="window.pwned=1"> https://example.com'),
  ]);
  const closes: unknown[] = [];
  await page.route('**/rest/v1/rpc/admin_close_message', (route) => {
    closes.push(route.request().postDataJSON());
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto('/admin');
  await expect(page.getByRole('tab', { name: 'People 2 waiting' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Messages waiting/ })).toBeVisible();
  await page.getByRole('tab', { name: 'People 2 waiting' }).click();
  await expect(page.getByRole('heading', { name: 'Messages: 2 open' })).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: 'It froze.' });
  await expect(card.getByRole('heading', { name: 'Something is broken' })).toBeVisible();
  await expect(card).toContainText('Dana · Mar 1, 2027');
  await expect(card).toContainText(
    'Place: /caravanserai · Version 2.1.0 · Chrome on Windows · Window 390x844',
  );
  await expect(card.getByText('It froze.')).toHaveCSS('white-space', 'pre-wrap');
  // A player’s words are letters: no picture, no link, nothing run.
  await expect(page.getByText('<img src=x onerror="window.pwned=1">')).toBeVisible();
  await expect(page.getByRole('tabpanel').locator('img, a[href*="example.com"]')).toHaveCount(0);
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
  await mailAxe(page);

  await card.getByRole('textbox', { name: 'Answer (optional)' }).focus();
  await page.keyboard.type('Fixed in the next one.');
  await page.keyboard.press('Tab');
  await expect(card.getByRole('button', { name: 'Close message from Dana' })).toBeFocused();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'Messages: 1 open' });
  await expect(heading).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: 'Message closed.' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'People 1 waiting' })).toBeVisible();
  expect(closes).toEqual([{ p_id: 'm1', p_answer: 'Fixed in the next one.' }]);
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: 'Show closed (1)' }).press('Enter');
  await expect(card).toContainText('Fixed in the next one.');
  await mailAxe(page);
  await page.getByRole('tab', { name: 'Home' }).click();
  await expect(page.getByRole('button', { name: /Message waiting/ })).toBeVisible();
  expect(seen.loads).toBe(1);
});

test('a close that fails keeps the answer; signed out says so; a double tap sends once', async ({
  page,
}) => {
  await mailRoom(page, [mail('m1', 'Dana', 'It froze.')]);
  const open: Route[] = [];
  await page.route('**/rest/v1/rpc/admin_close_message', (route) => void open.push(route));
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^People/ }).click();
  const answer = page.getByRole('textbox', { name: 'Answer (optional)' });
  await answer.fill('On it');
  const close = page.getByRole('button', { name: /^Clos(e message|ing)/ });
  await close.click();
  await pastDoubleTap(page);
  await close.press('Enter');
  await expect.poll(() => open.length).toBe(1);
  await open[0]?.fulfill({ status: 500, json: { message: 'boom' } });
  const card = page.getByRole('listitem').filter({ hasText: 'It froze.' });
  await expect(card.getByRole('status')).toHaveText('Couldn’t do that. Try again.');
  await expect(answer).toHaveValue('On it');
  await expect(close).toBeFocused();
  expect(open).toHaveLength(1);
  await pastDoubleTap(page);
  await close.click();
  await expect.poll(() => open.length).toBe(2);
  await open[1]?.fulfill({ status: 401, json: { message: 'JWT expired' } });
  await expect(card.getByRole('status')).toHaveText(
    'You’re no longer signed in, so nothing was changed.',
  );
  await expect(card.getByRole('button', { name: 'Sign in again' })).toBeVisible();
  await expect(answer).toHaveValue('On it');
});

test('Delete asks first; a failure keeps the message; one already gone says so and goes', async ({
  page,
}) => {
  await mailRoom(page, [mail('m1', 'Dana', 'First.'), mail('m2', 'Lee', 'Second.')]);
  let deletes = 0;
  await page.route('**/rest/v1/rpc/admin_delete_message', (route) => {
    deletes += 1;
    if (deletes === 1) return route.fulfill({ status: 500, json: { message: 'boom' } });
    if (deletes === 2) return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ status: 404, json: { code: 'P0002', message: 'no such message' } });
  });
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^People/ }).click();
  const ask = page.getByRole('button', { name: 'Delete message from Dana' });
  const yes = page.getByRole('button', { name: 'Yes, delete' });
  await ask.press('Enter');
  await expect(yes).toBeFocused();
  await expect(
    page.getByText(
      'The player loses it too. A copy stays in the locked weekly backup for up to 90 days.',
    ),
  ).toBeVisible();
  expect(deletes).toBe(0);
  await mailAxe(page);
  await page.getByRole('button', { name: 'Keep', exact: true }).press('Enter');
  await expect(ask).toBeFocused();
  await ask.press('Enter');
  await yes.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: 'Couldn’t do that. Try again.' }),
  ).toBeVisible();
  await expect(ask).toBeFocused();
  await expect(page.getByText('First.')).toBeVisible();
  await pastDoubleTap(page);
  await ask.press('Enter');
  await yes.press('Enter');
  await expect(page.getByRole('heading', { name: 'Messages: 1 open' })).toBeFocused();
  await expect(page.getByText('First.')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'People 1 waiting' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete message from Lee' }).press('Enter');
  await yes.press('Enter');
  await expect(
    page.getByRole('status').filter({ hasText: 'That message was already deleted.' }),
  ).toBeVisible();
  await expect(page.getByText('Second.')).toHaveCount(0);
  await expect(page.getByText('No messages yet.')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'People', exact: true })).toBeVisible();
});

test('a failed load of the messages is said on People and on Home', async ({ page }) => {
  await mailRoom(page, []);
  await page.route('**/rest/v1/rpc/admin_messages', (route) =>
    route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await page.goto('/admin');
  await expect(page.getByText('Couldn’t check messages.')).toBeVisible();
  await page.getByRole('tab', { name: 'People' }).click();
  await expect(page.getByText('Couldn’t load the messages.')).toBeVisible();
});

for (const width of [320, 390])
  test(`at ${width} px and 200% text a message slides nothing sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await mailRoom(page, [
      mail('m1', 'Bartholomew-Maximilian Featherstonehaugh', 'x'.repeat(300), {
        place: 'a'.repeat(60),
        user_agent: 'b'.repeat(300),
      }),
    ]);
    await page.goto('/admin');
    await page.getByRole('tab', { name: /^People/ }).click();
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    /** The card’s buttons whose word runs past them. */
    const spilling = () =>
      page
        .locator('.admin-card__btns button')
        .evaluateAll((all) =>
          all.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent),
        );
    await expect(page.getByRole('button', { name: /^Delete message/ })).toBeVisible();
    expect(await spilling()).toEqual([]);
    await page.getByRole('button', { name: /^Delete message/ }).click();
    await expect(page.getByRole('button', { name: 'Yes, delete' })).toBeVisible();
    expect(await spilling()).toEqual([]);
    const panel = page.getByRole('tabpanel', { name: 'People' });
    await expect
      .poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeLessThanOrEqual(0);
  });

/** How far a button moves on the screen when tapped, once the page has come to rest. */
const movedBy = async (button: Locator, touch: boolean) => {
  await pastDoubleTap(button.page());
  const top = async () => (await button.boundingBox())?.y ?? 0;
  let was = -1;
  await expect
    .poll(async () => Math.abs((await top()) - was) < 1 || !(was = await top()))
    .toBe(true);
  await (touch ? button.tap() : button.click());
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  return Math.abs((await top()) - was);
};
/** Six requests, messages with six closed, one player, and on People. */
const folds = async (page: Page, open: number) => {
  await mailRoom(page, [
    ...Array.from({ length: open }, (_, i) => mail(`o${i}`, 'Dana', `Open ${i}`)),
    ...[1, 2, 3, 4, 5, 6].map((i) =>
      mail(`c${i}`, 'Lee', `Closed ${i}`, { closed_at: '2027-03-02T10:00:00Z' }),
    ),
  ]);
  const who = { name: 'Noa', email: 'noa@x.com', created_at: '2027-03-01T10:00:00Z' };
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [{ id: '1', last_day: null, level: 3, gold: 5, gems: 1, banned: false, ...who }],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({
      json: [1, 2, 3, 4, 5, 6].map((i) => ({
        id: `r${i}`,
        name: `Asker ${i}`,
        email: `a${i}@x.com`,
        learn: null,
        created_at: '2027-03-01T10:00:00Z',
      })),
    }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^People/ }).click();
  await expect(page.getByRole('button', { name: /^Noa/ }).filter({ visible: true })).toBeVisible();
  await expect(page.locator('#mail-fold')).toBeAttached();
};

test('“Show closed” opens under the button, which stays where it was', async ({
  page,
  hasTouch,
}) => {
  await folds(page, 3);
  // To the very bottom, whatever scrolls here.
  await page.mouse.move(150, 300);
  await page.mouse.wheel(0, 20_000);
  const button = page.locator('#mail-fold');
  await expect(button).toBeInViewport({ ratio: 1 });
  expect(await movedBy(button, hasTouch)).toBeLessThan(2);
});

test('Requests’ “Show all” stays where it was, with the bar below it on screen', async ({
  page,
  hasTouch,
}) => {
  // At the side, on a computer, the bar holds nothing: a list there opens downwards.
  test.skip(!hasTouch, 'a phone’s bar is under the page');
  // No open message: little is under the button, so the foot of the page is in sight with it.
  await folds(page, 0);
  // “Show closed” and back, so it was the last thing tapped.
  const closed = page.locator('#mail-fold');
  await closed.click();
  await pastDoubleTap(page);
  await closed.click();
  const fold = page.locator('#req-fold');
  await fold.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  expect(await movedBy(fold, hasTouch)).toBeLessThan(2);
});

// The browser’s own anchoring held a card above the button, which the new cards then pushed away.
test('Requests’ “Show all”, tapped mid-screen with players below, stays where it was', async ({
  page,
  hasTouch,
}) => {
  await page.setViewportSize({ width: 412, height: 839 });
  await crowded(page, 6);
  const fold = page.locator('#req-fold');
  await atHeight(fold, 420);
  expect(await movedBy(fold, hasTouch)).toBeLessThan(2);
  await expect(fold).toBeInViewport({ ratio: 1 });
  await expect(fold).toBeFocused();
});

// Safari may give a tapped button no focus, as a click from a script gives none.
test('“Show closed” takes the focus on a tap that gave it none', async ({ page }) => {
  await folds(page, 0);
  const closed = page.locator('#mail-fold');
  await closed.dispatchEvent('click');
  await expect(closed).toHaveAttribute('aria-expanded', 'true');
  await expect(closed).toBeFocused();
});

test('an Arabic line after an English one reads from the right, in a message and its answer', async ({
  page,
}) => {
  const both = 'It froze.\nالدرس لا يعمل.';
  await mailRoom(page, [
    mail('m1', 'Dana', both),
    mail('m2', 'Lee', 'Help', { closed_at: '2027-03-02T10:00:00Z', answer: both }),
  ]);
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^People/ }).click();
  await page.getByRole('button', { name: 'Show closed (1)' }).click();
  const texts = page.locator('.admin-message__words').filter({ hasText: 'It froze.' });
  await expect(texts).toHaveCount(2);
  /** Whether the Arabic line’s period is at its left end, where that line ends. */
  const endsAtLeft = (el: Element) => {
    const text = el.firstChild as Text;
    const x = (i: number) => {
      const range = document.createRange();
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      return range.getBoundingClientRect().x;
    };
    return x(text.length - 1) < x(text.data.indexOf('\n') + 1);
  };
  for (const p of await texts.all()) expect(await p.evaluate(endsAtLeft)).toBe(true);
});

test('Arabic words read from the right: the message, the answer and the answer box', async ({
  page,
}) => {
  const arabic = 'الدرس لا يعمل.';
  await mailRoom(page, [
    mail('m1', 'Dana', arabic),
    mail('m2', 'Lee', 'It froze.', { closed_at: '2027-03-02T10:00:00Z', answer: arabic }),
  ]);
  await page.goto('/admin');
  await page.getByRole('tab', { name: /^People/ }).click();
  const box = page.getByRole('textbox', { name: 'Answer (optional)' });
  await expect(page.getByText(arabic)).toHaveCSS('direction', 'rtl');
  await box.fill(arabic);
  await expect(box).toHaveCSS('direction', 'rtl');
  await box.fill('Fixed.');
  await expect(box).toHaveCSS('direction', 'ltr');
  await page.getByRole('button', { name: 'Show closed (1)' }).click();
  await expect(page.getByText(arabic).nth(1)).toHaveCSS('direction', 'rtl');
});

// #1552 wraps a chart’s read-out under its title only where the card is narrow for the text.
for (const width of [320, 390])
  test(`at ${width} px Overview’s read-out stays beside its title, and at 200% text in its card`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await asking(page, true);
    const days = Array.from({ length: 30 }, (_, i) => ({
      day: `2027-03-${String(i + 1).padStart(2, '0')}`,
      active: 12,
      minutes: 125,
      joined: 2,
      errors: 0,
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
    const charts = page.locator('.admin-chart');
    await expect(charts).toHaveCount(4);
    const places = () =>
      charts.evaluateAll((all) =>
        all.map((card) => {
          const box = (of: string) => card.querySelector(of)?.getBoundingClientRect() as DOMRect;
          const line = box('figcaption');
          const title = box('figcaption span');
          const out = box('figcaption strong');
          return {
            beside: Math.abs(out.top - title.top) < 2 && Math.abs(out.right - line.right) < 2,
            inside: out.right <= card.getBoundingClientRect().right,
          };
        }),
      );
    for (const at of await places()) expect(at).toEqual({ beside: true, inside: true });
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    for (const at of await places()) expect(at.inside).toBe(true);
  });
