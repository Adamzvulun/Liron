// The keeper's room's small finds (#1415), each named by its number there, played on a phone and a
// computer.
import type { Locator, Page, Route } from '@playwright/test';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { atAal1, listed, noHistory, thirtyDays } from './keeper.ts';
import { fakeSession } from './fake-supabase.ts';

const SCREEN = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } };

test.beforeEach(async ({ page }, info) => {
  await page.setViewportSize(info.project.name === 'phone' ? SCREEN.phone : SCREEN.desktop);
});

// ---------------------------------------------------------------------------------------------
// The made-up database

const NOA = '22222222-2222-2222-2222-222222222222';
const noa = {
  id: NOA,
  name: 'Noa',
  email: 'noa@example.com',
  created_at: '2027-03-01T10:00:00Z',
  last_day: '2027-03-04',
  level: 3,
  gold: 5,
  gems: 1,
  banned: false,
};
const days = thirtyDays(() => ({ minutes: 0, xp: 0 })).map(({ day }) => ({
  day,
  active: 2,
  minutes: 20,
  joined: 0,
  errors: 0,
}));
const overview = (players: number) => ({
  players,
  joined_7d: 0,
  active_today: 1,
  active_7d: 2,
  active_30d: 2,
  minutes_7d: 140,
  days,
});
const usage = (over: Partial<Record<'groq_used' | 'testing_requests', number>> = {}) => ({
  songs_spent_micro: 0,
  groq_used: 1,
  groq_cap: 100,
  speech_at_cap: 0,
  speech_cap: 100,
  song_at_cap: 0,
  song_cap: 30,
  testing_requests: 1,
  testing_cap: 100,
  db_bytes: 1024,
  db_cap_bytes: 524288000,
  ...over,
});
const NEAR = usage({ groq_used: 95, testing_requests: 90 });
const problem = (n: number) => ({
  message: `TypeError: broken lantern ${n}`,
  version: '2.1.0',
  n: 3,
  players: 2,
  last_seen: new Date(Date.now() - 60_000).toISOString(),
  route: '/caravanserai',
  example_id: n,
  per_day: Array.from({ length: 14 }, () => 1),
});
const request = {
  id: 'r1',
  name: 'Asker',
  email: 'asker@example.com',
  learn: 'Arabic',
  created_at: '2027-03-01T10:00:00Z',
};
const message = {
  id: 'm1',
  name: 'Dana',
  kind: 'bug',
  body: 'The lantern stays dark.',
  place: '/caravanserai',
  version: '2.1.0',
  user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
  screen: '390x844',
  created_at: '2027-03-01T10:00:00Z',
  closed_at: null,
};

const rpc = (page: Page, fn: string, handler: (route: Route) => unknown) =>
  page.route(`**/rest/v1/rpc/${fn}`, async (route) => {
    await handler(route);
  });
const answers = async (page: Page, all: Record<string, unknown>) => {
  for (const [fn, json] of Object.entries(all))
    await rpc(page, fn, (route) => route.fulfill({ json }));
};

/** A keeper with one player and nothing wrong; a test changes what it needs on top. */
const keeper = async (page: Page) => {
  await listed(page, true);
  await answers(page, {
    admin_overview: overview(3),
    admin_progress: [],
    admin_usage: usage(),
    admin_errors: [],
    admin_requests: [],
    admin_players: [noa],
    admin_player_progress: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }],
    admin_actions_list: [],
    // The switches read, so the only “Try again” on Health is the failed load's.
    admin_service_switches: ['songs', 'say', 'sing'].map((service) => ({
      service,
      resting: false,
    })),
  });
  await page.route('**/api/services', (route) =>
    route.fulfill({ json: { say: true, talk: true, radio: true, voice: true } }),
  );
};

/** `fn` fails until `mend` is called, then answers `json`. */
const broken = async (page: Page, fn: string, json: unknown) => {
  let mended = false;
  await rpc(page, fn, (route) =>
    mended ? route.fulfill({ json }) : route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  return () => {
    mended = true;
  };
};

// ---------------------------------------------------------------------------------------------
// Getting about

const room = (page: Page) => page.getByRole('dialog', { name: 'Keeper’s room' });
const panel = (page: Page, name: Tab) => room(page).getByRole('tabpanel', { name });
type Tab = 'Home' | 'People' | 'Health' | 'Tools';

const openRoom = async (page: Page, tab: Tab = 'Home') => {
  await page.goto('/admin');
  await room(page)
    .getByRole('tab', { name: new RegExp(`^${tab}`) })
    .click();
};
const goTab = async (page: Page, tab: Tab) => {
  // The app ignores a press hard on the heels of the last (#1194).
  await pastDoubleTap(page);
  await room(page)
    .getByRole('tab', { name: new RegExp(`^${tab}`) })
    .click();
};
const openNoa = async (page: Page) => {
  await openRoom(page, 'People');
  await panel(page, 'People')
    .getByRole('button', { name: /^Noa\b/ })
    .filter({ visible: true })
    .click();
  await expect(panel(page, 'People').getByRole('heading', { name: 'Noa' })).toBeVisible();
};
const press = async (page: Page, button: Locator) => {
  await pastDoubleTap(page);
  await button.click();
};
const deleteNoa = async (page: Page) => {
  await page.route('**/api/admin', (route) => route.fulfill({ json: { ok: true } }));
  const people = panel(page, 'People');
  await press(page, people.getByRole('button', { name: 'Delete account' }));
  await people.getByLabel(/^Delete this account for good/).fill('Noa');
  await press(page, people.getByRole('button', { name: 'Yes, delete' }));
  await expect(people.getByText('Deleted Noa.')).toBeVisible();
};

/** 200% text, as the other keeper specs ask for it. */
const bigText = (page: Page, size = '225%') =>
  page.addStyleTag({ content: `:root { font-size: ${size} !important }` });

const slide = (of: Locator) => of.evaluate((el) => el.scrollWidth - el.clientWidth);

// ---------------------------------------------------------------------------------------------
// 41. Switch off asks first

test('41: Switch off asks first, Keep leaves access on, and only Yes switches it off', async ({
  page,
}) => {
  await keeper(page);
  const sent: string[] = [];
  await page.route('**/api/admin', (route) => {
    sent.push((route.request().postDataJSON() as { action: string }).action);
    return route.fulfill({ json: { ok: true } });
  });
  await openNoa(page);
  const people = panel(page, 'People');
  await press(page, people.getByRole('button', { name: 'Switch off' }));
  const keep = people.getByRole('button', { name: 'Keep', exact: true });
  await expect(keep, 'the keeper is asked first').toBeVisible();
  expect(sent).toEqual([]);
  await press(page, keep);
  await expect(keep).toHaveCount(0);
  expect(sent).toEqual([]);
  await press(page, people.getByRole('button', { name: 'Switch off' }));
  await press(page, people.getByRole('button', { name: /^Yes/ }));
  await expect(people.getByText('Access is off.')).toBeVisible();
  expect(sent).toEqual(['ban']);
});

// ---------------------------------------------------------------------------------------------
// 45. A load that failed can be tried again

const FAILED_LOADS: {
  what: string;
  fn: string;
  json: unknown;
  tab: Tab | 'player';
  shows: (page: Page) => Locator;
}[] = [
  {
    what: 'the numbers on Home',
    fn: 'admin_overview',
    json: overview(1234),
    tab: 'Home',
    shows: (page) => panel(page, 'Home').getByText('1,234'),
  },
  {
    what: 'the road numbers on Home',
    fn: 'admin_progress',
    json: [],
    tab: 'Home',
    shows: (page) => panel(page, 'Home').getByRole('table', { name: /Morse road: where/ }),
  },
  {
    what: 'the players',
    fn: 'admin_players',
    json: [noa],
    tab: 'People',
    shows: (page) =>
      panel(page, 'People')
        .getByRole('button', { name: /^Noa\b/ })
        .filter({ visible: true }),
  },
  {
    what: 'the requests',
    fn: 'admin_requests',
    json: [request],
    tab: 'People',
    shows: (page) => panel(page, 'People').getByText('asker@example.com'),
  },
  {
    what: 'the messages',
    fn: 'admin_messages',
    json: [message],
    tab: 'People',
    shows: (page) => panel(page, 'People').getByText('The lantern stays dark.'),
  },
  {
    what: 'the errors',
    fn: 'admin_errors',
    json: [problem(1)],
    tab: 'Health',
    shows: (page) => panel(page, 'Health').getByText('TypeError: broken lantern 1'),
  },
  {
    what: 'the limits',
    fn: 'admin_usage',
    json: usage(),
    tab: 'Health',
    shows: (page) => panel(page, 'Health').getByRole('meter', { name: 'Database size' }),
  },
  {
    what: 'the log',
    fn: 'admin_actions_list',
    json: [],
    tab: 'Tools',
    shows: (page) => panel(page, 'Tools').getByText('Nothing has been logged yet.'),
  },
  {
    what: 'a player’s roads',
    fn: 'admin_player_progress',
    json: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }],
    tab: 'player',
    shows: (page) => panel(page, 'People').getByRole('progressbar', { name: 'Morse road' }),
  },
  {
    what: 'a player’s history',
    fn: 'admin_player_history',
    json: noHistory(),
    tab: 'player',
    shows: (page) => panel(page, 'People').getByText('Hasn’t played yet.'),
  },
  {
    what: 'a player’s settings',
    fn: 'admin_player_settings',
    json: { name: 'Noa', goal: 15, off: [] },
    tab: 'player',
    shows: (page) => panel(page, 'People').getByRole('button', { name: '15 minutes a day' }),
  },
];

for (const { what, fn, json, tab, shows } of FAILED_LOADS)
  test(`45: when ${what} can’t load, Try again loads them`, async ({ page }) => {
    await keeper(page);
    const mend = await broken(page, fn, json);
    if (tab === 'player') await openNoa(page);
    else await openRoom(page, tab);
    const here = panel(page, tab === 'player' ? 'People' : tab);
    await expect(here.getByText(/Couldn’t (load|check)/).first()).toBeVisible();
    const again = here.getByRole('button', { name: 'Try again' });
    await expect(again, 'a way to try again').toBeVisible();
    mend();
    await press(page, again);
    await expect(shows(page)).toBeVisible();
    await expect(here.getByText(/Couldn’t (load|check)/)).toHaveCount(0);
  });

for (const { what, fn, json, need } of [
  { what: 'errors', fn: 'admin_errors', json: [problem(1)], need: /Error.* in the last day/ },
  { what: 'requests', fn: 'admin_requests', json: [request], need: /Request waiting/ },
])
  test(`45: “Couldn’t check ${what}” on Home offers Try again`, async ({ page }) => {
    await keeper(page);
    const mend = await broken(page, fn, json);
    await openRoom(page);
    const home = panel(page, 'Home');
    await expect(home.getByText(`Couldn’t check ${what}.`)).toBeVisible();
    mend();
    await press(page, home.getByRole('button', { name: 'Try again' }));
    await expect(home.getByRole('button', { name: need })).toBeVisible();
    await expect(home.getByText(/Couldn’t check/)).toHaveCount(0);
  });

test('82: a failed ask again leaves Home as it was', async ({ page }) => {
  await keeper(page);
  await openRoom(page);
  const home = panel(page, 'Home');
  const table = home.getByRole('table', { name: /Morse road: where/ });
  await expect(table).toBeVisible();
  let asked = 0;
  for (const fn of ['admin_overview', 'admin_errors', 'admin_usage', 'admin_progress'])
    await rpc(page, fn, (route) => {
      asked++;
      return route.fulfill({ status: 500, json: { message: 'boom' } });
    });
  await goTab(page, 'Tools');
  await goTab(page, 'Home');
  await expect.poll(() => asked).toBe(4);
  // Asked is not answered: give the page time to take the four failures in.
  await page.waitForTimeout(500);
  await expect(home.getByText('Nothing needs you right now.')).toBeVisible();
  await expect(table).toBeVisible();
  await expect(home.getByText(/Couldn’t/)).toHaveCount(0);
});

test('45: when the roads can’t load on Tools, Try again loads them', async ({ page }) => {
  await keeper(page);
  let mended = false;
  await page.route('**/assets/rooms-*.js*', (route) => (mended ? route.fallback() : route.abort()));
  await openRoom(page, 'Tools');
  const tools = panel(page, 'Tools');
  await expect(tools.getByText('Couldn’t load the roads.')).toBeVisible();
  mended = true;
  await press(page, tools.getByRole('button', { name: 'Try again' }));
  await expect(tools.getByRole('button', { name: 'Unlock everything' })).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// 82. The screen follows what was just done

test('82: after Delete account, nothing of the player stays on the screen', async ({ page }) => {
  await keeper(page);
  await openNoa(page);
  const people = panel(page, 'People');
  await expect(people.getByRole('progressbar', { name: 'Morse road' })).toBeVisible();
  await deleteNoa(page);
  await expect(people.getByRole('progressbar')).toHaveCount(0);
  await expect(people.getByRole('button', { name: '15 minutes a day' })).toHaveCount(0);
  await expect(people.getByText(noa.email, { exact: false }).filter({ visible: true })).toHaveCount(
    0,
  );
});

test('82: after Delete account, Home counts one player fewer', async ({ page }) => {
  await keeper(page);
  let players = 3;
  await rpc(page, 'admin_overview', (route) => route.fulfill({ json: overview(players) }));
  await openNoa(page);
  players = 2;
  await deleteNoa(page);
  await goTab(page, 'Home');
  const tile = panel(page, 'Home')
    .locator('.admin-stats__tile')
    .filter({ has: page.getByText('Players', { exact: true }) });
  await expect(tile.getByRole('definition')).toHaveText(/^2/);
});

test('82: after Mark as fixed, Home no longer asks about that error', async ({ page }) => {
  await keeper(page);
  let errors = [problem(1)];
  await rpc(page, 'admin_errors', (route) => route.fulfill({ json: errors }));
  await rpc(page, 'admin_mark_error_fixed', (route) => {
    errors = [];
    return route.fulfill({ json: null });
  });
  await openRoom(page);
  const home = panel(page, 'Home');
  await expect(home.getByRole('button', { name: /Errors in the last day/ })).toBeVisible();
  await goTab(page, 'Health');
  await press(page, panel(page, 'Health').getByRole('button', { name: 'Mark as fixed' }));
  await expect(panel(page, 'Health').getByText(/as fixed\./)).toBeVisible();
  await goTab(page, 'Home');
  await expect(home.getByText('Nothing needs you right now.')).toBeVisible();
  await expect(home.getByRole('button', { name: /in the last day/ })).toHaveCount(0);
});

test('82: after Reset, the road numbers on Home are the new ones', async ({ page }) => {
  await keeper(page);
  let rows = [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }];
  await rpc(page, 'admin_progress', (route) => route.fulfill({ json: rows }));
  await rpc(page, 'admin_reset_progress', (route) => {
    rows = [];
    return route.fulfill({ json: null });
  });
  await openRoom(page);
  const morse = panel(page, 'Home').getByRole('table', { name: /Morse road: where/ });
  await expect(morse.getByRole('rowheader')).toHaveCount(1);
  await goTab(page, 'People');
  const people = panel(page, 'People');
  await people
    .getByRole('button', { name: /^Noa\b/ })
    .filter({ visible: true })
    .click();
  await press(page, people.getByRole('button', { name: 'Reset Morse road' }));
  await press(page, people.getByRole('button', { name: 'Yes, reset' }));
  await expect(people.getByText('Reset Morse road.')).toBeVisible();
  await goTab(page, 'Home');
  await expect(morse.getByText('No players on this road yet.')).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// 83. What a press did shows where the keeper is looking

test('83: after “Put me here” far down the list, the “Done” words are on the screen', async ({
  page,
}) => {
  await keeper(page);
  await openRoom(page, 'Tools');
  const tools = panel(page, 'Tools');
  const far = tools.getByRole('button', { name: /^Put me here:/ }).nth(30);
  await press(page, far);
  await press(page, tools.getByRole('button', { name: 'Yes, do it' }));
  const done = tools.getByText(/^Done: you’re at/);
  await expect(done).toBeAttached();
  await expect(done).toBeInViewport({ ratio: 1 });
});

test('83: “Near a limit” on Home brings that limit onto the screen', async ({ page }) => {
  await keeper(page);
  await answers(page, {
    admin_usage: usage({ testing_requests: 90 }),
    admin_errors: Array.from({ length: 8 }, (_, i) => problem(i + 1)),
  });
  await openRoom(page);
  await press(page, panel(page, 'Home').getByRole('button', { name: /Near a limit/ }));
  const health = panel(page, 'Health');
  await expect(health.getByText('TypeError: broken lantern 8')).toBeVisible();
  await expect(
    health.getByRole('meter', { name: 'Testing sign-ups, last 24 hours' }),
  ).toBeInViewport({ ratio: 1 });
});

// ---------------------------------------------------------------------------------------------
// 84. The message that is up

test('84: with a message up, Tools shows its words and the day it ends', async ({ page }) => {
  await keeper(page);
  await page.route('**/rest/v1/announcements*', (route) =>
    route.fulfill({
      json: [
        {
          id: 1,
          at: '2027-03-01T12:00:00Z',
          text: 'The well is closed for mending.',
          until: '2027-03-12T12:00:00Z',
        },
      ],
    }),
  );
  await openRoom(page, 'Tools');
  const tools = panel(page, 'Tools');
  await expect(tools.getByText('The well is closed for mending.')).toBeVisible();
  await expect(tools.getByText(/Mar(ch)? 12\b/)).toBeVisible();
});

const boardWith = (page: Page, json: unknown, status = 200) =>
  page.route('**/rest/v1/announcements*', (route) => route.fulfill({ status, json }));

for (const [what, json, status, asks] of [
  ['over one that is up', [{ text: 'Old news', until: '2027-03-12T12:00:00Z' }], 200, /is up\?/],
  ['when the board can’t be read', { message: 'boom' }, 500, /Post anyway/],
] as const)
  test(`84: Post ${what} asks first, Keep sends nothing, and Yes sends once`, async ({ page }) => {
    await keeper(page);
    await boardWith(page, json, status);
    let sent = 0;
    await rpc(page, 'admin_post_announcement', (route) => {
      sent++;
      return route.fulfill({ json: null });
    });
    await openRoom(page, 'Tools');
    const tools = panel(page, 'Tools');
    await tools.getByLabel('Message', { exact: true }).fill('Fresh news');
    await press(page, tools.getByRole('button', { name: 'Post', exact: true }));
    await expect(tools.getByText(asks)).toBeVisible();
    const keep = tools.getByRole('button', { name: 'Keep', exact: true });
    await expect(keep).toBeFocused();
    await press(page, keep);
    const post = tools.getByRole('button', { name: 'Post', exact: true });
    await expect(post).toBeFocused();
    expect(sent).toBe(0);
    await press(page, post);
    await press(page, tools.getByRole('button', { name: 'Yes, post' }));
    await expect(tools.getByText('Posted.')).toBeVisible();
    expect(sent).toBe(1);
  });

// ---------------------------------------------------------------------------------------------
// 85. A gift that can't be sent says why

for (const [what, gold, why, says] of [
  ['with more gold than one gift can hold', '5000', 'For the fair', /1,?000/],
  ['with no reason', '5', '', /why|reason/i],
] as const)
  test(`85: Give ${what} says what is wrong, and sends nothing`, async ({ page }) => {
    await keeper(page);
    let sent = 0;
    await rpc(page, 'admin_gift', (route) => {
      sent++;
      return route.fulfill({ json: null });
    });
    await openNoa(page);
    const people = panel(page, 'People');
    await people.getByLabel(/^Gold/).fill(gold);
    await people.getByLabel(/^Why/).fill(why);
    // Give is marked disabled today, yet takes the press.
    await pastDoubleTap(page);
    await people.getByRole('button', { name: 'Give', exact: true }).click({ force: true });
    // Read out to a screen reader, not only drawn.
    await expect(
      people.locator('[role="alert"], [role="status"]').filter({ hasText: says }),
    ).toBeVisible();
    expect(sent).toBe(0);
  });

// ---------------------------------------------------------------------------------------------
// 86. "Needs you" without the numbers

test('86: when only the numbers fail, “Needs you” still shows what waits', async ({ page }) => {
  await keeper(page);
  await answers(page, { admin_requests: [request] });
  await broken(page, 'admin_overview', null);
  await openRoom(page);
  const home = panel(page, 'Home');
  await expect(home.getByText(/Couldn’t load the numbers/)).toBeVisible();
  await expect(home.getByRole('button', { name: /Request waiting/ })).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// 87. The keeper check fails

test('87: when the keeper check fails, Try again opens the room', async ({ page }) => {
  await keeper(page);
  const mend = await broken(page, 'is_admin', true);
  await page.goto('/admin');
  const again = room(page).getByRole('button', { name: 'Try again' });
  await expect(again, 'a way to try again').toBeVisible();
  await pastDoubleTap(page);
  await again.press('Enter');
  // Failed again: the keyboard is still in the room.
  await expect(room(page).locator('.admin-door')).toBeFocused();
  await expect(again).toBeVisible();
  mend();
  await press(page, again);
  await expect(room(page).getByRole('tab')).toHaveCount(4);
  await expect(room(page).getByRole('button', { name: 'Close the keeper’s room' })).toBeFocused();
  await pastDoubleTap(page);
  await page.keyboard.press('Escape');
  await expect(room(page)).toHaveCount(0);
});

test('87: after a Try again that fails too, Escape still closes the room', async ({ page }) => {
  await keeper(page);
  await broken(page, 'is_admin', true);
  await page.goto('/admin');
  const again = room(page).getByRole('button', { name: 'Try again' });
  // The pause starts once the room is up: an Enter right behind its opening is swallowed (#1194).
  await expect(again).toBeVisible();
  await pastDoubleTap(page);
  await again.press('Enter');
  await expect(room(page).locator('.admin-door')).toBeFocused();
  await expect(again).toBeVisible();
  await pastDoubleTap(page);
  await page.keyboard.press('Escape');
  await expect(room(page)).toHaveCount(0);
});

test('87: when Try again leads to the code screen, the code box has the focus', async ({
  page,
}) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  let mended = false;
  await rpc(page, 'is_admin', (route) =>
    mended
      ? route.fulfill({ json: false })
      : route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await page.goto('/admin');
  const again = room(page).getByRole('button', { name: 'Try again' });
  await expect(again).toBeVisible();
  mended = true;
  await press(page, again);
  const box = room(page).getByLabel('6-digit code');
  await expect(box).toBeVisible();
  await expect(box).toBeFocused();
});

test('87: after Verify opens the room, the keyboard is still in it', async ({ page }) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  let verified = false;
  await rpc(page, 'is_admin', (route) => route.fulfill({ json: verified }));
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
  await room(page).getByLabel('6-digit code').fill('123456');
  await press(page, room(page).getByRole('button', { name: 'Verify' }));
  await expect(room(page).getByRole('tab')).toHaveCount(4);
  await expect(room(page).getByRole('button', { name: 'Close the keeper’s room' })).toBeFocused();
  await pastDoubleTap(page);
  await page.keyboard.press('Escape');
  await expect(room(page)).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// 91. The stack's button says what it will do

test('91: an open stack’s button says Hide stack, and closing it says Show stack', async ({
  page,
}) => {
  await keeper(page);
  await answers(page, { admin_errors: [problem(1)], admin_error_stack: 'at lantern (a.js:1:2)' });
  await openRoom(page, 'Health');
  const health = panel(page, 'Health');
  await press(page, health.getByRole('button', { name: 'Show stack' }));
  await expect(health.getByText('at lantern (a.js:1:2)')).toBeVisible();
  const hide = health.getByRole('button', { name: 'Hide stack' });
  await expect(hide).toHaveAttribute('aria-expanded', 'true');
  await press(page, hide);
  await expect(health.getByText('at lantern (a.js:1:2)')).toBeHidden();
  await expect(health.getByRole('button', { name: 'Show stack' })).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// The keyboard

test('Tab stays in the room on a phone, in every section', async ({ page }) => {
  await page.setViewportSize(SCREEN.phone);
  await keeper(page);
  await openRoom(page);
  for (const tab of ['Home', 'People', 'Health', 'Tools'] as const) {
    await goTab(page, tab);
    await expect(panel(page, tab).getByText(/Loading|Counting|Checking|Reading/)).toHaveCount(0);
    // More presses than Home, Health or People have stops; Tools' long list of steps is left early.
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const out = await page.evaluate(() => {
        const at = document.activeElement;
        return at?.closest('[role="dialog"]')
          ? null
          : (at?.getAttribute('aria-label') ?? at?.textContent?.slice(0, 40) ?? 'nothing');
      });
      expect(out, `${tab}, Tab press ${i + 1} left the room for`).toBeNull();
    }
  }
});

test('after Delete account, the keyboard is still in the room', async ({ page }) => {
  await keeper(page);
  await openNoa(page);
  await deleteNoa(page);
  await expect
    .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), {
      message: 'focus is in the room, not on the page behind',
    })
    .toBe(true);
});

for (const [width, height] of [
  [390, 720],
  [320, 720],
] as const)
  test(`deleting a message at ${width}x${height} and 200% text: “Yes, delete” is on the screen`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await keeper(page);
    await answers(page, { admin_messages: [message] });
    await openRoom(page, 'People');
    await bigText(page);
    const ask = panel(page, 'People').getByRole('button', { name: 'Delete message from Dana' });
    await ask.focus();
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    const yes = panel(page, 'People').getByRole('button', { name: 'Yes, delete' });
    await expect(yes).toBeFocused();
    await expect(yes).toBeInViewport({ ratio: 1 });
  });

// ---------------------------------------------------------------------------------------------
// Home doesn't slide sideways

for (const width of [900, 1024])
  test(`five things under “Needs you” at ${width} px: Home doesn’t slide sideways`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await keeper(page);
    await answers(page, {
      admin_requests: [request],
      admin_messages: [message],
      admin_errors: [problem(1)],
      admin_usage: NEAR,
    });
    await openRoom(page);
    const home = panel(page, 'Home');
    await expect(home.locator('.admin-need li')).toHaveCount(5);
    expect(await slide(home), 'pixels Home slides').toBeLessThanOrEqual(0);
    await expect(home.locator('.admin-need li').last()).toBeInViewport({ ratio: 1 });
  });

test('at 320 px with 20 px browser text, the longest step title doesn’t slide Home', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await keeper(page);
  const step = ARABIC_ROAD.findIndex((s) => s.title.includes('Clockmender'));
  await answers(page, {
    admin_progress: [{ subject_id: 'arabic', state: arabicSeed(step), last_day: '2027-03-04' }],
  });
  await openRoom(page);
  // 20 px where the browser's own is 16: the app's 112.5% grows with it.
  await bigText(page, '140.625%');
  const home = panel(page, 'Home');
  await expect(home.getByRole('rowheader', { name: /Clockmender/ })).toBeVisible();
  await expect.poll(() => slide(home), { message: 'pixels Home slides' }).toBeLessThanOrEqual(0);
});

// ---------------------------------------------------------------------------------------------
// Left from #1411

test('after a reset whose reload fails, “Where they are” says it may be out of date', async ({
  page,
}) => {
  await keeper(page);
  let reset = false;
  await rpc(page, 'admin_player_progress', (route) =>
    reset
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }] }),
  );
  await rpc(page, 'admin_reset_progress', (route) => {
    reset = true;
    return route.fulfill({ json: null });
  });
  await openNoa(page);
  const people = panel(page, 'People');
  await press(page, people.getByRole('button', { name: 'Reset Morse road' }));
  await press(page, people.getByRole('button', { name: 'Yes, reset' }));
  await expect(people.getByText(/These may be out of date/).first()).toBeVisible();
  // The words between the “Where they are” heading and the next one.
  const where = people.getByRole('heading', { level: 3, name: 'Where they are' });
  await expect
    .poll(() =>
      where.evaluate((start) => {
        const range = document.createRange();
        range.setStartAfter(start);
        const next = [...(start.closest('[role="tabpanel"]')?.querySelectorAll('h3') ?? [])].find(
          (h) => h.textContent === 'History',
        );
        if (next) range.setEndBefore(next);
        return range.toString();
      }),
    )
    .toMatch(/out of date/i);
});

test('at 320x568, the daily goal’s “Saving…” is on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await keeper(page);
  // Never answered: the save stays on its way.
  await rpc(page, 'admin_set_player', () => {});
  await openNoa(page);
  const people = panel(page, 'People');
  await press(page, people.getByRole('button', { name: '5 minutes a day', exact: true }));
  await press(page, people.getByRole('button', { name: /^Yes/ }));
  const saving = people.getByText('Saving…');
  await expect(saving).toBeAttached();
  await expect(saving).toBeInViewport({ ratio: 1 });
});

// ---------------------------------------------------------------------------------------------
// From the review of the first round

const inRoom = (page: Page) =>
  page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));

for (const key of ['Tab', 'Shift+Tab'])
  test(`after Delete account, ${key} stays in the room`, async ({ page }) => {
    await keeper(page);
    await openNoa(page);
    await deleteNoa(page);
    await expect(panel(page, 'People').getByText('Deleted Noa.')).toBeFocused();
    await page.keyboard.press(key);
    expect(await inRoom(page)).toBe(true);
  });

test('after a Switch off whose answer is lost, the list is read again', async ({ page }) => {
  await keeper(page);
  let banned = false;
  await rpc(page, 'admin_players', (route) => route.fulfill({ json: [{ ...noa, banned }] }));
  await openNoa(page);
  await page.route('**/api/admin', (route) => {
    banned = true;
    return route.abort();
  });
  const people = panel(page, 'People');
  await press(page, people.getByRole('button', { name: 'Switch off' }));
  await press(page, people.getByRole('button', { name: /^Yes/ }));
  await expect(people.getByText(/No answer\./)).toBeVisible();
  await expect(people.getByText(/· Access off/)).toBeVisible();
});

test('× while Post is still reading the board asks, and “Discard it” sends nothing', async ({
  page,
}) => {
  await keeper(page);
  let sent = 0;
  await rpc(page, 'admin_post_announcement', (route) => {
    sent++;
    return route.fulfill({ json: null });
  });
  await openRoom(page, 'Tools');
  const tools = panel(page, 'Tools');
  await tools.getByLabel('Message', { exact: true }).fill('Fresh news');
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  let reading = 0;
  await page.route('**/rest/v1/announcements*', async (route) => {
    reading++;
    await held;
    await route.fulfill({ json: [] });
  });
  await press(page, tools.getByRole('button', { name: 'Post', exact: true }));
  await expect.poll(() => reading).toBe(1);
  await press(page, room(page).getByRole('button', { name: 'Close the keeper’s room' }));
  const question = page.getByRole('alertdialog', { name: 'Leave it unsent?' });
  await expect(question).toBeVisible();
  await press(page, question.getByRole('button', { name: 'Discard it' }));
  await expect(room(page)).toHaveCount(0);
  answer();
  // Long enough for a send to leave, if one were coming.
  await page.waitForTimeout(500);
  expect(sent).toBe(0);
});

test('a long link in the message that is up doesn’t slide Tools', async ({ page }) => {
  await keeper(page);
  await boardWith(page, [{ text: `https://example.com/${'a'.repeat(120)}`, until: '2027-03-12' }]);
  await openRoom(page, 'Tools');
  const tools = panel(page, 'Tools');
  await expect(tools.getByText(/On the board now/)).toBeVisible();
  expect(await slide(tools), 'pixels Tools slides').toBeLessThanOrEqual(0);
});

test('a second Give with the fields empty keeps the last answer', async ({ page }) => {
  await keeper(page);
  await rpc(page, 'admin_gift', (route) => route.fulfill({ json: null }));
  await openNoa(page);
  const people = panel(page, 'People');
  await people.getByLabel(/^Gold/).fill('5');
  await people.getByLabel(/^Why/).fill('For the fair');
  const give = people.getByRole('button', { name: 'Give', exact: true });
  await press(page, give);
  await expect(people.getByText('Gave 5 gold.')).toBeVisible();
  await pastDoubleTap(page);
  await give.click({ force: true });
  await page.waitForTimeout(200);
  await expect(people.getByText('Gave 5 gold.')).toBeVisible();
});

test('when the code can’t be set up, Try again gets it', async ({ page }) => {
  await atAal1(page, []);
  let mended = false;
  await page.route('**/auth/v1/factors', (route) =>
    mended
      ? route.fulfill({
          json: {
            id: 'f1',
            type: 'totp',
            totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'ABC123' },
          },
        })
      : route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await page.goto('/admin');
  await expect(page.getByText('Couldn’t set up the code.')).toBeVisible();
  mended = true;
  await press(page, page.getByRole('button', { name: 'Try again' }));
  await expect(page.getByText('ABC123')).toBeVisible();
});

// The room opened from the square, so that Back has somewhere to go.
for (const [how, leave] of [
  ['×', (page: Page) => press(page, page.getByRole('button', { name: 'Close the keeper’s room' }))],
  ['Back', async (page: Page) => void (await page.goBack())],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
] as const)
  for (const lost of [false, true])
    test(`${how} while Post is reading${lost ? ' after a lost Post' : ''}: the answer sends nothing while asked, and Post works after “Keep writing”`, async ({
      page,
    }) => {
      await keeper(page);
      let sent = 0;
      let dead = lost;
      await rpc(page, 'admin_post_announcement', (route) => {
        if (dead) return route.abort();
        sent++;
        return route.fulfill({ json: null });
      });
      await page.goto('/');
      await page.getByRole('button', { name: 'Keeper’s room' }).click();
      await goTab(page, 'Tools');
      const tools = panel(page, 'Tools');
      const text = tools.getByLabel('Message', { exact: true });
      const post = tools.getByRole('button', { name: 'Post', exact: true });
      await text.fill('Fresh news');
      if (lost) {
        await press(page, post);
        await expect(tools.getByText(/isn’t on the board/)).toBeVisible();
        dead = false;
      }
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      // After a lost Post the board is read twice: the second read is `post`’s own look.
      let reads = 0;
      let waits = false;
      await page.route('**/rest/v1/announcements*', async (route) => {
        if (++reads === (lost ? 2 : 1)) {
          waits = true;
          await held;
        }
        await route.fulfill({ json: [] });
      });
      await press(page, post);
      await expect.poll(() => waits).toBe(true);
      await leave(page);
      const question = page.getByRole('alertdialog', { name: 'Leave it unsent?' });
      await expect(question).toBeVisible();
      answer();
      // Long enough for a send to leave, if one were coming.
      await page.waitForTimeout(500);
      expect(sent, 'sent while the question was up').toBe(0);
      await press(page, question.getByRole('button', { name: 'Keep writing' }));
      await expect(text).toHaveValue('Fresh news');
      await expect(tools.getByText('Posted.')).toHaveCount(0);
      await expect(post).not.toHaveAttribute('aria-disabled', 'true');
      await press(page, post);
      await expect(tools.getByText('Posted.')).toBeVisible();
      expect(sent).toBe(1);
    });

test('after a Switch off, an older read of the list can’t put the player back on', async ({
  page,
}) => {
  await keeper(page);
  let banned = false;
  let reads = 0;
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await rpc(page, 'admin_players', async (route) => {
    const then = banned;
    if (++reads === 2) await held;
    await route.fulfill({ json: [{ ...noa, banned: then }] });
  });
  await rpc(page, 'admin_gift', (route) => route.fulfill({ json: null }));
  await page.route('**/api/admin', (route) => {
    banned = true;
    return route.fulfill({ json: { ok: true } });
  });
  await openNoa(page);
  const people = panel(page, 'People');
  await people.getByLabel(/^Gold/).fill('5');
  await people.getByLabel(/^Why/).fill('For the fair');
  await press(page, people.getByRole('button', { name: 'Give', exact: true }));
  await expect.poll(() => reads).toBe(2);
  await press(page, people.getByRole('button', { name: 'Switch off' }));
  await press(page, people.getByRole('button', { name: /^Yes/ }));
  await expect(people.getByText('Access is off.')).toBeVisible();
  answer();
  await page.waitForTimeout(500);
  await expect(people.getByText(/· Access off/)).toBeVisible();
});

// ---------------------------------------------------------------------------------------------
// From the play of the second round

for (const [what, reply] of [
  ['with a lost answer', (route: Route) => route.abort()],
  [
    'with the sign-in run out',
    (route: Route) => route.fulfill({ status: 401, json: { error: 'JWT expired' } }),
  ],
] as const)
  test(`“Yes, delete” ${what} keeps the keyboard in the room, and sends once`, async ({ page }) => {
    await keeper(page);
    await openNoa(page);
    const calls: Route[] = [];
    await page.route('**/api/admin', (route) => void calls.push(route));
    const people = panel(page, 'People');
    await press(page, people.getByRole('button', { name: 'Delete account' }));
    await people.getByLabel(/^Delete this account for good/).fill('Noa');
    const yes = people.getByRole('button', { name: 'Yes, delete' });
    await press(page, yes);
    await expect.poll(() => calls.length).toBe(1);
    await expect(yes, 'the keyboard’s place while it is sent').toBeFocused();
    await pastDoubleTap(page);
    await yes.click({ force: true });
    await reply(calls[0] as Route);
    await expect(yes).not.toHaveAttribute('aria-disabled', 'true');
    await expect(yes).toBeFocused();
    expect(calls).toHaveLength(1);
    await pastDoubleTap(page);
    await page.keyboard.press('Escape');
    await expect(room(page)).toHaveCount(0);
  });

test('“Unlock everything” keeps the focus while it saves, and asks no second time', async ({
  page,
}) => {
  await keeper(page);
  await openRoom(page, 'Tools');
  const tools = panel(page, 'Tools');
  const all = tools.getByRole('button', { name: 'Unlock everything' });
  await press(page, all);
  const yes = tools.getByRole('button', { name: 'Yes, do it' });
  await expect(yes).toBeVisible();
  let saves = 0;
  await page.route('**/rest/v1/**', () => void saves++);
  await press(page, yes);
  await expect.poll(() => saves).toBeGreaterThan(0);
  await expect(all).toBeFocused();
  await pastDoubleTap(page);
  await all.click({ force: true });
  await expect(yes).toHaveCount(0);
});

for (const [what, change, kept] of [
  [
    'the text',
    (t: Locator) => t.getByLabel('Message', { exact: true }).fill('Next one'),
    'Next one',
  ],
  ['Days', (t: Locator) => t.getByLabel(/^Days to show/).fill('9'), 'Fresh news'],
] as const)
  test(`${what} changed while a Post is on its way is kept, and × asks`, async ({ page }) => {
    await keeper(page);
    const calls: Route[] = [];
    await rpc(page, 'admin_post_announcement', (route) => void calls.push(route));
    await openRoom(page, 'Tools');
    const tools = panel(page, 'Tools');
    await tools.getByLabel('Message', { exact: true }).fill('Fresh news');
    await press(page, tools.getByRole('button', { name: 'Post', exact: true }));
    await expect.poll(() => calls.length).toBe(1);
    await change(tools);
    const close = room(page).getByRole('button', { name: 'Close the keeper’s room' });
    const question = page.getByRole('alertdialog', { name: 'Leave it unsent?' });
    // Still on its way: what was typed since is not what is being sent.
    await press(page, close);
    await press(page, question.getByRole('button', { name: 'Keep writing' }));
    await (calls[0] as Route).fulfill({ json: null });
    await expect(tools.getByText('Posted.')).toBeVisible();
    await expect(tools.getByLabel('Message', { exact: true })).toHaveValue(kept);
    await press(page, close);
    await expect(question).toBeVisible();
    expect(calls).toHaveLength(1);
  });

for (const days of ['', '0', '99'])
  test(`“Yes, post” with “${days}” days sends nothing`, async ({ page }) => {
    await keeper(page);
    await boardWith(page, [{ text: 'Old news', until: '2027-03-12T12:00:00Z' }]);
    let sent = 0;
    await rpc(page, 'admin_post_announcement', (route) => {
      sent++;
      return route.fulfill({ json: null });
    });
    await openRoom(page, 'Tools');
    const tools = panel(page, 'Tools');
    await tools.getByLabel('Message', { exact: true }).fill('Fresh news');
    await press(page, tools.getByRole('button', { name: 'Post', exact: true }));
    const yes = tools.getByRole('button', { name: 'Yes, post' });
    await expect(yes).toBeVisible();
    await tools.getByLabel(/^Days to show/).fill(days);
    await pastDoubleTap(page);
    await yes.click({ force: true });
    await page.waitForTimeout(300);
    expect(sent).toBe(0);
  });
