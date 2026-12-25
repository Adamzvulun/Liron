// The keeper's room's four snags (#1400), played on a phone and a computer.
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import { listed, markLive } from './keeper.ts';

const SCREEN = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 800 } };

test.beforeEach(async ({ page }, info) => {
  await page.setViewportSize(info.project.name === 'phone' ? SCREEN.phone : SCREEN.desktop);
});

const signUp = (n: number) => ({
  id: `r${n}`,
  name: `Asker ${n}`,
  email: `asker${n}@example.com`,
  learn: 'Arabic',
  created_at: '2027-03-01T10:00:00Z',
});
const player = (n: number) => ({
  id: String(n),
  name: `Player ${n}`,
  email: `player${n}@x.com`,
  created_at: '2027-03-01T10:00:00Z',
  last_day: '2027-03-04',
  level: 3,
  gold: 5,
  gems: 1,
  banned: false,
});
const count = <T>(n: number, make: (i: number) => T) =>
  Array.from({ length: n }, (_, i) => make(i + 1));

/** The made-up database: `waiting` is what the next look at the requests finds. */
const keeper = async (page: Page, { requests = 0, players = 3 } = {}) => {
  await listed(page, true);
  const server = { waiting: count(requests, signUp) };
  await page.route('**/rest/v1/rpc/admin_requests', (route) =>
    route.fulfill({ json: server.waiting }),
  );
  await page.route('**/rest/v1/rpc/admin_decline_request', (route) => {
    const id = (route.request().postDataJSON() as { p_id: string }).p_id;
    server.waiting = server.waiting.filter((r) => r.id !== id);
    return route.fulfill({ status: 204, body: '' });
  });
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({ json: count(players, player) }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    route.fulfill({ json: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }] }),
  );
  return server;
};

/** A keyboard press. The app ignores one hard on the heels of a sheet opening (#1194). */
const enter = async (page: Page) => {
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
};

const room = (page: Page) => page.getByRole('dialog', { name: 'Keeper’s room' });
const people = (page: Page) => room(page).getByRole('tabpanel', { name: 'People' });
const tools = (page: Page) => room(page).getByRole('tabpanel', { name: 'Tools' });
const purseKey = (page: Page) => page.getByRole('button', { name: 'Keeper’s room' });
const close = (page: Page) => page.getByRole('button', { name: 'Close the keeper’s room' });
const search = (page: Page) => room(page).getByRole('searchbox');
/** The way back from a player: today “Back to players”, “‹ People” in the approved picture. */
const wayBack = (page: Page) =>
  room(page)
    .getByRole('button', { name: /back|^\W*people$/i })
    .first();
/** A player in the list: a card on a phone, a name in the table on a computer. */
const inList = (page: Page, n: number) =>
  people(page).getByRole('button', { name: new RegExp(`^Player ${n}\\b`) });
const nameOf = (page: Page, n: number) =>
  room(page).getByRole('heading', { name: `Player ${n}`, exact: true });

/** Open from the purse on the square, having come there from Settings. */
const fromTheSquare = async (page: Page) => {
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.goto('/');
  await openRoom(page);
};
const openRoom = async (page: Page) => {
  await purseKey(page).click();
  await expect(room(page).getByRole('tab')).toHaveCount(4);
};
const openTab = (page: Page, name: 'Home' | 'People' | 'Tools') =>
  room(page).getByRole('tab', { name }).click();

/** Out of the room, on the square, still in Waymark. */
const onTheSquare = async (page: Page) => {
  await expect(purseKey(page)).toBeVisible();
  await expect(room(page)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/');
};

const axeClean = async (page: Page) => {
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
};

const focusIsInTheRoom = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')), {
      message: 'the keyboard is still in the room',
    })
    .toBe(true);

// ---------------------------------------------------------------------------------------------
// 1. Twenty-five requests and the search

const accepts = (page: Page) => people(page).getByRole('button', { name: /^Accept / });
const showAll = (page: Page, n: number) =>
  people(page).getByRole('button', { name: new RegExp(`all ${n}\\b`, 'i') });

/** The search is within the first screen and a half of the room, before any scrolling. */
const searchIsNear = async (page: Page) => {
  await expect(search(page)).toBeVisible();
  const box = await search(page).boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(height * 1.5);
};

test('with 25 requests two show, the rest fold, and the search is near', async ({ page }) => {
  await keeper(page, { requests: 25 });
  await fromTheSquare(page);
  await openTab(page, 'People');
  const heading = people(page).getByRole('heading', { name: /25 waiting/ });
  await expect(heading).toBeVisible();
  await expect(accepts(page)).toHaveCount(2);
  await expect(room(page).getByRole('tab', { name: 'People 25 waiting' })).toBeVisible();
  await searchIsNear(page);
  const [second, all, find] = await Promise.all(
    [accepts(page).nth(1), showAll(page, 25), search(page)].map((l) => l.boundingBox()),
  );
  expect(all?.y, '“Show all” is under the two').toBeGreaterThanOrEqual(
    (second?.y ?? Infinity) + (second?.height ?? 0),
  );
  expect(find?.y, 'and above the search').toBeGreaterThan(all?.y ?? Infinity);
  await axeClean(page);

  // By keyboard, twice over.
  const fold = people(page).getByRole('button', {
    name: /all 25\b|fewer|less|hide|fold|first (two|2)/i,
  });
  for (let time = 0; time < 2; time++) {
    await showAll(page, 25).focus();
    await enter(page);
    await expect(accepts(page)).toHaveCount(25);
    await expect(heading).toHaveCount(1);
    await focusIsInTheRoom(page);
    await fold.focus();
    await enter(page);
    await expect(accepts(page)).toHaveCount(2);
    await focusIsInTheRoom(page);
  }
});

test('declining one of the two brings the next up, and the count follows', async ({ page }) => {
  await keeper(page, { requests: 25 });
  await fromTheSquare(page);
  await openTab(page, 'People');
  await expect(accepts(page)).toHaveCount(2);
  await people(page).getByRole('button', { name: 'Decline Asker 1', exact: true }).click();
  await people(page).getByRole('button', { name: 'Yes, decline' }).click();
  await expect(people(page).getByRole('heading', { name: /24 waiting/ })).toBeVisible();
  await expect(accepts(page)).toHaveCount(2);
  await expect(people(page).getByText('asker3@example.com')).toBeVisible();
  await expect(showAll(page, 24)).toBeVisible();
});

test('three requests show two, with the third behind “Show all 3”', async ({ page }) => {
  await keeper(page, { requests: 3 });
  await fromTheSquare(page);
  await openTab(page, 'People');
  await expect(showAll(page, 3)).toBeVisible();
  await expect(accepts(page)).toHaveCount(2);
});

// Passes before the change too: nothing to fold.
for (const n of [0, 2])
  test(`with ${n} requests there is nothing to unfold, and the search is there`, async ({
    page,
  }) => {
    await keeper(page, { requests: n });
    await fromTheSquare(page);
    await openTab(page, 'People');
    await expect(
      people(page).getByRole('heading', { name: new RegExp(`${n} waiting`) }),
    ).toBeVisible();
    await expect(accepts(page)).toHaveCount(n);
    await expect(people(page).getByRole('button', { name: /show all/i })).toHaveCount(0);
    await searchIsNear(page);
  });

test('with 25 requests and no players, “No players yet” is near', async ({ page }) => {
  await keeper(page, { requests: 25, players: 0 });
  await fromTheSquare(page);
  await openTab(page, 'People');
  const none = people(page).getByText('No players yet.');
  await expect(none).toBeVisible();
  const box = await none.boundingBox();
  expect(box?.y).toBeLessThanOrEqual((page.viewportSize()?.height ?? 0) * 1.5);
});

// ---------------------------------------------------------------------------------------------
// 2. An opened player is the screen

/** Requests, search and list are away; the player and the way back are on the screen. */
const playerIsTheScreen = async (page: Page, n: number) => {
  await expect(nameOf(page, n)).toBeInViewport({ ratio: 1 });
  await expect(people(page).getByRole('heading', { name: /waiting/ })).toHaveCount(0);
  await expect(accepts(page)).toHaveCount(0);
  await expect(search(page)).toHaveCount(0);
  await expect(inList(page, n - 1)).toHaveCount(0);
  await expect(wayBack(page)).toBeInViewport({ ratio: 1 });
};

for (const [how, goBack] of [
  [
    'the way back',
    async (page: Page) => {
      await wayBack(page).focus();
      await enter(page);
    },
  ],
  ['the browser’s Back', async (page: Page) => void (await page.goBack())],
] as const)
  test(`an opened player is the screen, and ${how} returns to the same place`, async ({ page }) => {
    await keeper(page, { requests: 25, players: 40 });
    await fromTheSquare(page);
    await openTab(page, 'People');
    for (const n of [30, 33]) {
      const row = inList(page, n);
      await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const was = (await row.boundingBox())?.y ?? 0;
      await row.focus();
      await enter(page);
      await playerIsTheScreen(page, n);
      if (n === 30) await axeClean(page);
      await goBack(page);
      await expect(row).toBeFocused();
      await expect(row).toBeInViewport({ ratio: 1 });
      await expect
        .poll(async () => Math.abs(((await row.boundingBox())?.y ?? 0) - was), {
          message: 'pixels the list moved',
        })
        .toBeLessThanOrEqual(80);
      await expect(people(page).getByRole('heading', { name: /25 waiting/ })).toHaveCount(1);
    }
  });

test('a player whose roads fail to load is still the screen, with the way back', async ({
  page,
}) => {
  await keeper(page, { requests: 25, players: 40 });
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    route.fulfill({ status: 500, json: { message: 'boom' } }),
  );
  await fromTheSquare(page);
  await openTab(page, 'People');
  await inList(page, 30).click();
  await expect(room(page).getByRole('alert')).toContainText('Couldn’t load');
  await playerIsTheScreen(page, 30);
  await wayBack(page).click();
  await expect(inList(page, 30)).toBeFocused();
});

// ---------------------------------------------------------------------------------------------
// 3. Accept answers on the card pressed

const SENDING = /sending/i;
const SENT = /\bsent\b|on (its|the) way\b/i;
const FAILED = /couldn’t|could not|wasn’t|not sent|didn’t|failed/i;
const NO_ANSWER = /no answer|no reply|may (have|or may not)/i;

const card = (page: Page, n: number) =>
  people(page)
    .getByRole('listitem')
    .filter({ hasText: `asker${n}@example.com` });
/** What can still be pressed on a card to send the invite (again). */
const sendAgain = (page: Page, n: number) =>
  card(page, n).getByRole('button', { name: /accept|try again|retry/i, disabled: false });

/** Every Accept waits here until the test says how it went. */
const invites = async (page: Page) => {
  const asked: string[] = [];
  const open = new Map<string, Route>();
  await page.route('**/api/admin', (route) => {
    const { id } = route.request().postDataJSON() as { id: string };
    asked.push(id);
    open.set(id, route);
  });
  return {
    asked,
    answer: async (n: number, status = 200, json: object = { ok: true }) => {
      await expect.poll(() => open.has(`r${n}`), { message: `Accept ${n} was sent` }).toBe(true);
      const route = open.get(`r${n}`) as Route;
      open.delete(`r${n}`);
      await route.fulfill({ status, json });
    },
  };
};

const atRequests = async (page: Page, requests: number) => {
  const server = await keeper(page, { requests });
  const api = await invites(page);
  await fromTheSquare(page);
  await openTab(page, 'People');
  await expect(people(page).getByRole('heading', { name: /waiting/ })).toBeVisible();
  const all = showAll(page, requests);
  if (await all.count()) await all.click();
  await expect(accepts(page)).toHaveCount(requests);
  return { server, ...api };
};

/** By keyboard, with the card in the middle of the screen. */
const pressAccept = async (page: Page, n: number) => {
  const button = sendAgain(page, n);
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await markLive(page);
  await button.focus();
  await enter(page);
};

/** How many times a screen reader is told: alerts, and statuses that were there before. */
const timesHeard = (page: Page, words: RegExp) =>
  page.evaluate((source) => {
    const live = [...document.querySelectorAll('[role="alert"], [data-was-there]')].filter(
      (el) =>
        // What a hidden section holds is never read out.
        el.checkVisibility() && new RegExp(source, 'i').test(el.textContent ?? ''),
    );
    return live.filter((el) => !live.some((other) => other !== el && other.contains(el))).length;
  }, words.source);

/** The card says it, on the screen without scrolling, and a screen reader hears it once. */
const answered = async (page: Page, n: number, words: RegExp) => {
  const message = card(page, n).getByText(words).first();
  await expect(message).toBeInViewport({ ratio: 1 });
  await expect.poll(() => timesHeard(page, words), { message: 'read out once' }).toBe(1);
};

test('Accept says “Sending…”, then that the invite was sent, on the card pressed', async ({
  page,
}) => {
  const { server, asked, answer } = await atRequests(page, 12);
  await pressAccept(page, 9);
  await expect(card(page, 9).getByText(SENDING)).toBeInViewport({ ratio: 1 });
  await focusIsInTheRoom(page);
  server.waiting = server.waiting.filter((r) => r.id !== 'r9');
  await answer(9);
  await answered(page, 9, SENT);
  await expect(sendAgain(page, 9)).toHaveCount(0);
  await focusIsInTheRoom(page);
  expect(asked).toEqual(['r9']);
  await axeClean(page);
  // The next look at the list: the accepted one is gone.
  await close(page).click();
  await openRoom(page);
  await openTab(page, 'People');
  await expect(people(page).getByRole('heading', { name: /11 waiting/ })).toBeVisible();
  await expect(people(page).getByText('asker9@example.com')).toHaveCount(0);
});

test('a failed Accept says so on the card, and trying again there works', async ({ page }) => {
  const { answer } = await atRequests(page, 12);
  await pressAccept(page, 9);
  await answer(9, 502, { error: 'failed' });
  await answered(page, 9, FAILED);
  await expect(sendAgain(page, 9)).toBeInViewport({ ratio: 1 });
  await focusIsInTheRoom(page);
  await axeClean(page);
  await pressAccept(page, 9);
  await expect(card(page, 9).getByText(SENDING)).toBeInViewport();
  await expect(card(page, 9).getByText(FAILED)).toHaveCount(0);
  await answer(9);
  await answered(page, 9, SENT);

  // An address that already had an account: said on its own card, which stays.
  await pressAccept(page, 11);
  await answer(11, 200, { already: true });
  await answered(page, 11, /already/i);
  await expect(sendAgain(page, 11)).toHaveCount(0);
});

test('no answer in 15 seconds is said on the card, without claiming it failed', async ({
  page,
}) => {
  await page.clock.install();
  // AbortSignal.timeout runs on a timer the clock can't move; this one it can.
  await page.addInitScript(() => {
    AbortSignal.timeout = (ms) => {
      const c = new AbortController();
      setTimeout(() => c.abort(new DOMException('signal timed out', 'TimeoutError')), ms);
      return c.signal;
    };
  });
  const { asked } = await atRequests(page, 2);
  await pressAccept(page, 1);
  await expect(card(page, 1).getByText(SENDING)).toBeVisible();
  await expect.poll(() => asked).toEqual(['r1']);
  await page.clock.runFor(10_000);
  await expect(card(page, 1).getByText(SENDING)).toBeVisible();
  await expect(card(page, 1).getByText(NO_ANSWER)).toHaveCount(0);
  await page.clock.runFor(6_000);
  await answered(page, 1, NO_ANSWER);
  await expect(card(page, 1)).not.toContainText(FAILED);
  await focusIsInTheRoom(page);
});

test('while one Accept waits, another card can be pressed, and each has its own state', async ({
  page,
}) => {
  const { asked, answer } = await atRequests(page, 4);
  await pressAccept(page, 1);
  await expect(card(page, 1).getByText(SENDING)).toBeVisible();
  // A second press on the card that waits sends nothing more.
  await card(page, 1).getByText(SENDING).click({ force: true });
  await pressAccept(page, 2);
  await expect(card(page, 2).getByText(SENDING)).toBeVisible();
  await expect(card(page, 1).getByText(SENDING)).toBeVisible();
  await expect.poll(() => asked).toEqual(['r1', 'r2']);

  await card(page, 3).getByRole('button', { name: 'Decline Asker 3' }).click();
  await card(page, 3).getByRole('button', { name: 'Yes, decline' }).click();
  await expect(card(page, 3)).toHaveCount(0);

  await answer(2);
  await expect(card(page, 2)).toContainText(SENT);
  await expect(card(page, 1).getByText(SENDING)).toBeVisible();
  await expect(card(page, 1)).not.toContainText(SENT);
  await answer(1, 502, { error: 'failed' });
  await expect(card(page, 1)).toContainText(FAILED);
  await expect(card(page, 2)).toContainText(SENT);
  await expect(card(page, 2)).not.toContainText(FAILED);
  await expect(card(page, 4)).not.toContainText(SENT);
});

// ---------------------------------------------------------------------------------------------
// 5. The browser’s Back

test('Back goes from a player to the list, then out to where the keeper came from, every time', async ({
  page,
}) => {
  await keeper(page);
  await fromTheSquare(page);
  for (let time = 0; time < 2; time++) {
    if (time) await openRoom(page);
    await openTab(page, 'People');
    await inList(page, 2).click();
    await expect(nameOf(page, 2)).toBeVisible();
    await page.goBack();
    await expect(search(page)).toBeVisible();
    await expect(inList(page, 2)).toBeFocused();
    await expect(nameOf(page, 2)).toHaveCount(0);
    await page.goBack();
    await onTheSquare(page);
  }
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('Back from another section of the room lands on the square, not outside', async ({ page }) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'Tools');
  await expect(tools(page)).toBeVisible();
  await page.goBack();
  await onTheSquare(page);
});

test('after the way back, one Back leaves the room', async ({ page }) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'People');
  await inList(page, 2).click();
  await wayBack(page).click();
  await expect(search(page)).toBeVisible();
  await page.goBack();
  await onTheSquare(page);
});

// Passes before the change too, and must go on passing: closing leaves nothing behind in history.
test('after the close button, one Back goes where the keeper was, and the room stays shut', async ({
  page,
}) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'People');
  await inList(page, 2).click();
  await expect(nameOf(page, 2)).toBeVisible();
  await close(page).click();
  await onTheSquare(page);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(room(page)).toHaveCount(0);
});

test('from /admin, Back goes to the list and then to the page before it', async ({ page }) => {
  await keeper(page);
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.goto('/admin');
  await openTab(page, 'People');
  await inList(page, 2).click();
  await expect(nameOf(page, 2)).toBeVisible();
  await page.goBack();
  await expect(search(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(room(page)).toHaveCount(0);
});

test('reloading on a player breaks nothing, and Back still works', async ({ page }) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'People');
  await inList(page, 2).click();
  await expect(nameOf(page, 2)).toBeVisible();
  await page.reload();
  // The builder's choice: back in the room, or on the square with the key.
  await expect(room(page).or(purseKey(page)).first()).toBeVisible();
  if (!(await room(page).isVisible())) await openRoom(page);
  await openTab(page, 'People');
  await expect(search(page).or(nameOf(page, 2))).toBeVisible();
  if (await nameOf(page, 2).isVisible()) await wayBack(page).click();
  await inList(page, 3).click();
  await expect(nameOf(page, 3)).toBeVisible();
  await page.goBack();
  await expect(search(page)).toBeVisible();
  await expect(inList(page, 3)).toBeFocused();
});

// ---------------------------------------------------------------------------------------------
// 6. A half-written message or gift

const SAFE = /^(keep|stay|no\b|cancel|don’t|go back|continue|carry on|finish)/i;
const DROPS = /\b(discard|drop|leave|close|lose|throw|erase|yes|anyway)\b/i;

const buttonNames = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('button')]
      .filter((b) => b.checkVisibility())
      .map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()),
  );
/** The buttons there now that weren't in `before`. */
const newButtons = async (page: Page, before: string[]) => {
  const left = [...before];
  return (await buttonNames(page)).filter((name) => {
    const i = left.indexOf(name);
    if (i < 0) return true;
    left.splice(i, 1);
    return false;
  });
};

/** Does `leave`, and expects a question with the safe answer focused. Returns both answers. */
const isAsked = async (page: Page, leave: () => Promise<unknown>) => {
  const before = await buttonNames(page);
  await leave();
  const focused = page.locator('button:focus');
  await expect(focused, 'the safe answer has the focus').toHaveAccessibleName(SAFE);
  await expect(focused).toBeInViewport({ ratio: 1 });
  await expect(room(page)).toBeVisible();
  const added = await newButtons(page, before);
  const drop = added.find(
    (name) => !SAFE.test(name) && !/^Put me here/.test(name) && DROPS.test(name),
  );
  expect(drop, `an answer that lets it go, among: ${added.join(' | ')}`).toBeTruthy();
  return {
    keep: () => enter(page),
    drop: () =>
      page
        .getByRole('button', { name: drop as string, exact: true })
        .last()
        .click(),
  };
};

const message = (page: Page) => tools(page).getByLabel('Message', { exact: true });

test('Back with a half-written message asks first, and keeping it keeps it', async ({ page }) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'Tools');
  await message(page).fill('Maintenance ton');
  const first = await isAsked(page, () => page.goBack());
  await axeClean(page);
  await first.keep();
  await expect(message(page)).toBeVisible();
  await expect(message(page)).toHaveValue('Maintenance ton');
  await focusIsInTheRoom(page);
  // Again, from another section: it is still half-written.
  await openTab(page, 'Home');
  const second = await isAsked(page, () => page.goBack());
  await second.drop();
  await onTheSquare(page);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('the close button and Escape ask before dropping a half-written message', async ({ page }) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'Tools');
  await message(page).fill('Maintenance ton');
  const first = await isAsked(page, () => close(page).click());
  await first.keep();
  await expect(message(page)).toHaveValue('Maintenance ton');
  await message(page).focus();
  await isAsked(page, () => page.keyboard.press('Escape'));
  // A second Escape, in a hurry, drops nothing.
  await page.keyboard.press('Escape');
  // The question may stay up or go: if it is still up, keep.
  const focused = await page.evaluate(() => document.activeElement?.textContent ?? '');
  if (SAFE.test(focused.trim())) await enter(page);
  await expect(room(page)).toBeVisible();
  await expect(message(page)).toHaveValue('Maintenance ton');
  // Keeping once doesn't stop it asking the next time.
  const again = await isAsked(page, () => close(page).click());
  await again.drop();
  await onTheSquare(page);
});

const gift = (page: Page) => {
  const form = room(page).getByRole('region', { name: 'Give gold or gems' });
  return {
    gold: form.getByLabel(/^Gold/),
    why: form.getByLabel(/^Why/),
    give: form.getByRole('button', { name: /giv/i }),
  };
};
const atPlayer = async (page: Page) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'People');
  await inList(page, 2).click();
  await expect(nameOf(page, 2)).toBeVisible();
};

test('Back with a half-written gift asks first, then goes to the list', async ({ page }) => {
  await atPlayer(page);
  await gift(page).why.fill('lost a d');
  const first = await isAsked(page, () => page.goBack());
  await first.keep();
  await expect(nameOf(page, 2)).toBeVisible();
  await expect(gift(page).why).toHaveValue('lost a d');
  const second = await isAsked(page, () => page.goBack());
  await second.drop();
  await expect(search(page)).toBeVisible();
  await expect(nameOf(page, 2)).toHaveCount(0);
  await page.goBack();
  await onTheSquare(page);
});

test('the close button asks before dropping a half-written gift', async ({ page }) => {
  await atPlayer(page);
  await gift(page).gold.fill('100');
  const first = await isAsked(page, () => close(page).click());
  await first.keep();
  await expect(gift(page).gold).toHaveValue('100');
  const second = await isAsked(page, () => close(page).click());
  await second.drop();
  await onTheSquare(page);
});

// Passes before the change too: nothing half-written, nothing asked.
test('with nothing typed, or all of it sent or erased, the close button just closes', async ({
  page,
}) => {
  await keeper(page);
  await page.route('**/rest/v1/rpc/admin_post_announcement', (route) =>
    route.fulfill({ json: null }),
  );
  await page.route('**/rest/v1/rpc/admin_gift', (route) => route.fulfill({ json: null }));
  await fromTheSquare(page);
  await openTab(page, 'Tools');
  await close(page).click();
  await onTheSquare(page);

  await openRoom(page);
  await openTab(page, 'Tools');
  await message(page).fill('Maintenance');
  await message(page).fill('');
  await close(page).click();
  await onTheSquare(page);

  await openRoom(page);
  await openTab(page, 'Tools');
  await message(page).fill('Maintenance tonight');
  await tools(page).getByRole('button', { name: 'Post' }).click();
  await expect(tools(page).getByText(/^Posted/)).toBeVisible();
  await openTab(page, 'People');
  await inList(page, 2).click();
  await gift(page).gold.fill('100');
  await gift(page).why.fill('lost a day');
  await gift(page).give.click();
  await expect(room(page).getByText('Gave 100 gold and 0 gems.')).toBeVisible();
  await close(page).click();
  await onTheSquare(page);
});

test('after Post, Back leaves the room without a question', async ({ page }) => {
  await keeper(page);
  await page.route('**/rest/v1/rpc/admin_post_announcement', (route) =>
    route.fulfill({ json: null }),
  );
  await fromTheSquare(page);
  await openTab(page, 'Tools');
  await message(page).fill('Maintenance tonight');
  await tools(page).getByRole('button', { name: 'Post' }).click();
  await expect(tools(page).getByText(/^Posted/)).toBeVisible();
  await page.goBack();
  await onTheSquare(page);
});

// ---------------------------------------------------------------------------------------------
// 7. The three questions that overwrite the keeper's own progress

const lines = async (page: Page) =>
  (await page.evaluate(() => document.body.innerText)).split('\n').map((l) => l.trim());
const UNDONE = /can(’|'|no)t be undone|can(’t|not) undo|no undo/i;

for (const [title, button, places] of [
  ['Back to the start', /^Back to the start$/, [/Signal Tower/]],
  [
    'Unlock everything',
    /^Unlock everything$/,
    [/every (road|step|place)|all (your )?(roads|places|progress)|Signal Tower.*Caravanserai/i],
  ],
  ['Put me here', /^Put me here:/, [/Signal Tower/]],
] as const)
  test(`${title} says what it replaces, and the safe answer comes first`, async ({ page }) => {
    await keeper(page);
    const saved: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/rpc/save_subject_state')) saved.push(r.url());
    });
    await fromTheSquare(page);
    await openTab(page, 'Tools');
    const ask = tools(page).getByRole('button', { name: button }).first();
    await ask.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const was = await lines(page);
    const before = await buttonNames(page);
    await ask.focus();
    await enter(page);
    await expect(page.locator('button:focus'), 'a question').toHaveAccessibleName(
      /keep|cancel|yes|no\b|do it/i,
    );
    const said = (await lines(page)).filter((l) => !was.includes(l)).join(' ');
    expect(said).toMatch(/\byour\b[^.?!]*\bprogress\b/i);
    expect(said).toMatch(/replac|overwrit|(written|writes?) over/i);
    for (const place of places) expect(said).toMatch(place);
    expect(said).toMatch(UNDONE);
    await expect(page.getByText(UNDONE)).toBeInViewport({ ratio: 1 });

    const added = await newButtons(page, before);
    expect(added).toHaveLength(2);
    const [safe, yes] = added as [string, string];
    expect(safe).toMatch(SAFE);
    const keep = page.getByRole('button', { name: safe, exact: true });
    const go = page.getByRole('button', { name: yes, exact: true });
    await expect(keep).toBeFocused();
    await expect(keep).toBeInViewport({ ratio: 1 });
    const [a, b] = await Promise.all([keep.boundingBox(), go.boundingBox()]);
    if (!a || !b) throw new Error('nothing to measure');
    expect(a.y + a.height <= b.y || (a.y < b.y + b.height && a.x < b.x), 'safe comes first').toBe(
      true,
    );
    await axeClean(page);

    // Enter, Enter in a hurry asks and keeps: nothing is saved.
    await enter(page);
    await expect(ask).toBeFocused();
    expect(saved).toHaveLength(0);
    // And the other answer still does it.
    await enter(page);
    await page.getByRole('button', { name: yes, exact: true }).click();
    await expect(tools(page).getByRole('status').filter({ hasText: /^Done/ })).toBeVisible();
    expect(saved.length).toBeGreaterThan(0);
  });
