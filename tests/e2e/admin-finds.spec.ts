// The keeper's room's finds (#1415) that guard a failed load, a message and an account.
import type { Locator, Page, Route } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { keeperAnswers, listed, thirtyDays } from './keeper.ts';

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
const usage = () => ({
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
});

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
type Tab = 'People' | 'Tools' | 'Log';

const openRoom = async (page: Page, tab: Tab) => {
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

test('a load that failed says so, and Try again loads it', async ({ page }) => {
  await keeper(page);
  const mend = await broken(page, 'admin_players', [noa]);
  await openRoom(page, 'People');
  const here = panel(page, 'People');
  await expect(here.getByText(/Couldn’t (load|check)/).first()).toBeVisible();
  const again = here.getByRole('button', { name: 'Try again' });
  await expect(again, 'a way to try again').toBeVisible();
  mend();
  await press(page, again);
  await expect(
    here.getByRole('button', { name: /^Noa\b/ }).filter({ visible: true }),
  ).toBeVisible();
  await expect(here.getByText(/Couldn’t (load|check)/)).toHaveCount(0);

  await test.step('Back from a “Try again” on a player leaves the keyboard on their name', async () => {
    await broken(page, 'admin_player_progress', []);
    const name = here.getByRole('button', { name: /^Noa\b/ }).filter({ visible: true });
    await press(page, name);
    await here.getByRole('button', { name: 'Try again' }).focus();
    await page.goBack();
    await expect(name).toBeFocused();
    // The failed box gives its place up a moment after it goes: still on the name then.
    await pastDoubleTap(page);
    await expect(name).toBeFocused();
  });

  await test.step('the Log says so on its own section, and Try again loads it', async () => {
    const entry = { at: '2027-03-05T10:00:00Z', action: 'accept', note: null, target_name: 'Noa' };
    const mendLog = await broken(page, 'admin_actions_list', [entry]);
    await goTab(page, 'Log');
    const log = panel(page, 'Log');
    await expect(log.getByRole('alert')).toContainText(/Couldn’t load/);
    mendLog();
    await press(page, log.getByRole('button', { name: 'Try again' }));
    await expect(log.getByText('Accepted a request')).toBeVisible();
    await expect(log.getByRole('alert')).toHaveCount(0);
  });

  // Home's six reads, each down or up as the test says.
  const json: Record<string, unknown> = {
    admin_overview: overview(3),
    admin_requests: [],
    admin_messages: [],
    admin_errors: [],
    admin_usage: usage(),
    admin_progress: [],
  };
  const six = Object.keys(json).sort();
  let down = six;
  const asked: string[] = [];
  for (const fn of six)
    await rpc(page, fn, (route) => {
      // Health asks for the errors too, over more days: only Home's ask is counted.
      if (fn !== 'admin_errors' || route.request().postDataJSON().p_days === 1) asked.push(fn);
      return down.includes(fn)
        ? route.fulfill({ status: 500, json: { message: 'boom' } })
        : route.fulfill({ json: json[fn] });
    });
  const home = room(page).getByRole('tabpanel', { name: 'Home' });
  const alerts = home.getByRole('alert');
  const oneAgain = home.getByRole('button', { name: 'Try again' });
  const nothingLoaded = async () => {
    down = six;
    await page.goto('/admin');
    // Health, hidden, has its own answers too: nothing of the first round is still on its way.
    await expect(
      page.locator('#admin-panel-Health').getByText(/Couldn’t load the (errors|limits)/),
    ).toHaveCount(2);
    await expect(alerts.first()).toBeVisible();
    await expect(home.getByText(/Counting|Checking/)).toHaveCount(0);
    await expect(alerts, 'said once').toHaveCount(1);
    await expect(alerts).toContainText(/couldn’t/i);
    await expect(oneAgain).toHaveCount(1);
    await expect(home.getByText('Nothing needs you')).toHaveCount(0);
  };
  /** By keyboard. Gives back what was asked since. */
  const tryAgain = async () => {
    const before = asked.length;
    await pastDoubleTap(page);
    await oneAgain.press('Enter');
    const since = () => asked.slice(before).sort();
    await expect.poll(since, { message: 'each is asked once more' }).toEqual(six);
    return since;
  };
  const roads = home.getByRole('table', { name: /Morse road/ });
  const keyboardInTheRoom = () =>
    expect
      .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), {
        message: 'the keyboard is still in the room',
      })
      .toBe(true);

  await test.step('nothing on Home could be loaded: one Try again brings it all', async () => {
    await nothingLoaded();
    down = [];
    const since = await tryAgain();
    await expect(home.getByText('Nothing needs you right now.')).toBeVisible();
    await expect(home.getByRole('img', { name: /Active players a day/ })).toBeVisible();
    await expect(roads).toBeVisible();
    await expect(alerts).toHaveCount(0);
    await expect(oneAgain).toHaveCount(0);
    await keyboardInTheRoom();
    expect(since()).toEqual(six);
  });

  await test.step('one of them fails again: only that one says so', async () => {
    await nothingLoaded();
    down = ['admin_requests'];
    await tryAgain();
    await expect(home.getByRole('img', { name: /Active players a day/ })).toBeVisible();
    await expect(roads).toBeVisible();
    await expect(home.getByText(/Counting|Checking/)).toHaveCount(0);
    await expect(alerts).toHaveCount(1);
    await expect(alerts).toContainText(/requests/i);
    await expect(oneAgain).toHaveCount(1);
    await keyboardInTheRoom();
  });

  await test.step('the last read fails under the keyboard: its place stays in the room', async () => {
    await nothingLoaded();
    let fail = () => {};
    const held = new Promise<void>((done) => (fail = done));
    await rpc(page, 'admin_progress', async (route) => {
      await held;
      await route.fulfill({ status: 500, json: { message: 'boom' } });
    });
    await pastDoubleTap(page);
    await oneAgain.press('Enter');
    // Five have said so, each for itself; one of their buttons has the keyboard.
    await expect(oneAgain).toHaveCount(5);
    await oneAgain.first().focus();
    fail();
    await expect(alerts).toHaveCount(1);
    await keyboardInTheRoom();
  });
});

const boardWith = (page: Page, json: unknown) =>
  page.route('**/rest/v1/announcements*', (route) => route.fulfill({ json }));

test(`Post over a message that is up asks first, Keep sends nothing, and Yes sends once`, async ({
  page,
}) => {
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
  await expect(tools.getByText(/is up\?/)).toBeVisible();
  const keep = tools.getByRole('button', { name: 'Keep', exact: true });
  await expect(keep).toBeFocused();
  await press(page, keep);
  const post = tools.getByRole('button', { name: 'Post', exact: true });
  await expect(post).toBeFocused();
  expect(sent).toBe(0);
  await press(page, post);
  const yes = tools.getByRole('button', { name: 'Yes, post' });
  await expect(yes).toBeVisible();
  // Days changed to no number of days while asked: Yes sends nothing.
  await tools.getByLabel(/^Days to show/).fill('0');
  await pastDoubleTap(page);
  await yes.click({ force: true });
  // Keep, while Post would be off: the keyboard goes to Days, not out of the room.
  await pastDoubleTap(page);
  await keep.press('Enter');
  await expect(tools.getByLabel(/^Days to show/)).toBeFocused();
  await tools.getByLabel(/^Days to show/).fill('7');
  await press(page, post);
  await press(page, yes);
  await expect(tools.getByText('Posted.')).toBeVisible();
  expect(sent).toBe(1);
});

// The room opened from the square, as from the purse.
test('× while Post is reading asks, the answer sends nothing while asked, and Post works after', async ({
  page,
}) => {
  await keeper(page);
  let sent = 0;
  await rpc(page, 'admin_post_announcement', (route) => {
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
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  let reads = 0;
  let waits = false;
  await page.route('**/rest/v1/announcements*', async (route) => {
    if (++reads === 1) {
      waits = true;
      await held;
    }
    await route.fulfill({ json: [] });
  });
  await press(page, post);
  await expect.poll(() => waits).toBe(true);
  await press(page, page.getByRole('button', { name: 'Close the keeper’s room' }));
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

test('“Yes, delete” with a lost answer keeps the keyboard in the room, and sends once', async ({
  page,
}) => {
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
  await (calls[0] as Route).abort();
  await expect(yes).not.toHaveAttribute('aria-disabled', 'true');
  await expect(yes).toBeFocused();
  expect(calls).toHaveLength(1);
  await pastDoubleTap(page);
  await page.keyboard.press('Escape');
  await expect(room(page)).toHaveCount(0);
});

test('after a lost Switch off the list is read again, and an older read can’t undo it', async ({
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
  const actions: string[] = [];
  await page.route('**/api/admin', (route) => {
    actions.push((route.request().postDataJSON() as { action: string }).action);
    banned = true;
    return route.abort();
  });
  await openNoa(page);
  const people = panel(page, 'People');
  // A gift asks for the list again, and that read is slow.
  await people.getByLabel(/^Gold/).fill('5');
  await people.getByLabel(/^Why/).fill('For the fair');
  await press(page, people.getByRole('button', { name: 'Give', exact: true }));
  await expect.poll(() => reads).toBe(2);
  await press(page, people.getByRole('button', { name: 'Switch off' }));
  await press(page, people.getByRole('button', { name: /^Yes/ }));
  await expect(people.getByText(/No answer\./)).toBeVisible();
  await expect(people.getByText(/· Access off/)).toBeVisible();
  const late = page.waitForResponse('**/rest/v1/rpc/admin_players');
  answer();
  await (await late).finished();
  // The page shows nothing of a read it drops: give it the time it would take to use it.
  await page.waitForTimeout(500);
  await expect(people.getByText(/· Access off/)).toBeVisible();
  // Enter, where the keyboard was left: it doesn’t give the access back unasked.
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  expect(actions).toEqual(['ban']);
});

test('at 900 px, the narrowest with the side rail, Home and People don’t slide sideways', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop', 'one size');
  await page.setViewportSize({ width: 900, height: 800 });
  await listed(page, true);
  // A request, a message, errors and a limit: four things under “Needs you”; and a long name.
  const long = 'Bartholomew Worthingtonfeatherstonehaugh';
  await answers(
    page,
    keeperAnswers(days, {
      id: NOA,
      name: long,
      email: 'bartholomew.worthingtonfeatherstonehaugh@example.com',
      created_at: '2027-03-01T10:00:00Z',
    }),
  );
  await page.goto('/admin');
  const home = room(page).getByRole('tabpanel', { name: 'Home' });
  const needs = home.locator('.admin-need li');
  await expect(needs).toHaveCount(4);
  await expect(home.getByRole('img', { name: /Active players a day/ })).toBeVisible();
  const slides = (of: Locator) => of.evaluate((el) => el.scrollWidth - el.clientWidth);
  await expect.soft.poll(() => slides(home), { message: 'Home' }).toBeLessThanOrEqual(0);
  // Not a word to a line: no line of the strip is taller than three lines of text.
  const tall = await needs.evaluateAll((all) =>
    all.filter((el) => el.getBoundingClientRect().height > 110).map((el) => el.textContent),
  );
  expect.soft(tall).toEqual([]);
  await room(page)
    .getByRole('tab', { name: /^People/ })
    .click();
  const people = room(page).getByRole('tabpanel', { name: /^People/ });
  await expect(people.getByRole('table').getByRole('button', { name: long })).toBeVisible();
  await expect.soft.poll(() => slides(people), { message: 'People' }).toBeLessThanOrEqual(0);
});
