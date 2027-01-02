// The keeper's room's snags (#1400): the browser's Back, a half-written message or gift, and an
// Accept that gets no answer.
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
  await expect(room(page).getByRole('tab')).toHaveCount(5);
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
test('an answer that lands while a Back is being undone leaves the player and the words typed', async ({
  page,
}) => {
  await keeper(page);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/rest/v1/rpc/admin_player_progress', async (route) => {
    await held;
    await route.fulfill({ json: [] });
  });
  await fromTheSquare(page);
  await openTab(page, 'People');
  await inList(page, 2).click();
  await gift(page).why.fill('lost a d');
  // The step forward again waits for the test: on a busy machine other work comes first.
  await page.evaluate(() => {
    const go = history.go.bind(history);
    history.go = (n) => void Object.assign(window, { forward: () => go(n) });
  });
  await page.goBack();
  const landed = page.waitForResponse('**/rest/v1/rpc/admin_player_progress');
  answer();
  await landed;
  await pastDoubleTap(page);
  await page.evaluate(() => (window as unknown as { forward: () => void }).forward());
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await enter(page);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(nameOf(page, 2)).toBeVisible();
  await expect(gift(page).why).toHaveValue('lost a d');
});

test('Forward onto a step opened before asks too, keeps the words, and leaves nothing stuck', async ({
  page,
}) => {
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'Tools');
  await tools(page).getByLabel('Find a step').fill('M3.1');
  await pastDoubleTap(page);
  await tools(page)
    .getByRole('link', { name: /^Open:/ })
    .first()
    .click();
  await expect(room(page)).toHaveCount(0);
  await page.goBack();
  await message(page).fill('Maintenance ton');
  const asked = await isAsked(page, () => page.goForward());
  await asked.keep();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(message(page)).toHaveValue('Maintenance ton');
  // A new entry still draws, and × still asks.
  await openTab(page, 'People');
  await inList(page, 2).click();
  await expect(nameOf(page, 2)).toBeVisible();
  const closing = await isAsked(page, () => close(page).click());
  await closing.drop();
  await onTheSquare(page);
});

// Safari before 26.2: the step can't be sized there, so the Forward is missed as it was before
// (#1415): the next entry draws the address the browser is at, the opened step's.
test('without the Navigation API, a Forward onto an opened step leaves the room drawing', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(window, 'navigation', { value: undefined }));
  await keeper(page);
  await fromTheSquare(page);
  await openTab(page, 'Tools');
  await tools(page).getByLabel('Find a step').fill('M3.1');
  await pastDoubleTap(page);
  await tools(page)
    .getByRole('link', { name: /^Open:/ })
    .first()
    .click();
  await expect(room(page)).toHaveCount(0);
  await page.goBack();
  await message(page).fill('Maintenance ton');
  await page.goForward();
  await openTab(page, 'People');
  await inList(page, 2).click();
  await expect(page.getByText(/Opened from the keeper’s room/)).toBeVisible();
});

test('a half-written gift or message is asked about on Back, the close button and Escape', async ({
  page,
}) => {
  await atPlayer(page);
  await gift(page).why.fill('lost a d');
  const first = await isAsked(page, () => page.goBack());
  await axeClean(page);
  await first.keep();
  await expect(nameOf(page, 2)).toBeVisible();
  await expect(gift(page).why).toHaveValue('lost a d');
  const second = await isAsked(page, () => page.goBack());
  await second.drop();
  await expect(search(page)).toBeVisible();
  await expect(nameOf(page, 2)).toHaveCount(0);
  await openTab(page, 'Tools');
  await message(page).fill('Maintenance ton');
  const closing = await isAsked(page, () => close(page).click());
  await closing.keep();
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

const accepts = (page: Page) => people(page).getByRole('button', { name: /^Accept / });
const showAll = (page: Page, n: number) =>
  people(page).getByRole('button', { name: new RegExp(`all ${n}\\b`, 'i') });
const SENDING = /sending/i;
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
test('no answer in 15 seconds is said on the card, without claiming it failed', async ({
  page,
}) => {
  await page.clock.install();
  const { asked, answer } = await atRequests(page, 2);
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
  // The answer comes late, and still counts.
  await answer(1);
  await expect(card(page, 1).getByRole('status')).toHaveText('Invite sent.');
  await expect(people(page).getByRole('heading', { name: /1 waiting/ })).toBeVisible();
});
