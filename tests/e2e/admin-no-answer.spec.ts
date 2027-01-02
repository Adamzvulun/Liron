// The keeper's room says what it knows when a call gets no answer, offline or signed out (#1415),
// and holds together at 200% text (#1459).
import type { Locator, Page, Route } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { atAal1, keeperAnswers, listed } from './keeper.ts';

const expired = (route: Route) =>
  route.fulfill({ status: 401, json: { code: 'PGRST303', message: 'JWT expired' } });
const never = () => {};
/** The answer to a question, pressed a beat later: sooner is taken for a double tap (#1194). */
const answer = async (page: Page, name: string) => {
  await pastDoubleTap(page);
  await page.getByRole('button', { name }).click();
};

const open = async (page: Page, tab: 'People' | 'Tools' | 'Health') => {
  await page.goto('/admin');
  await page.getByRole('tab', { name: tab }).click();
  return page.getByRole('tabpanel', { name: tab });
};

// Lost, late and missing answers (#1415). Words are matched loosely: the manner is what counts.
const MAYBE = /no answer|\bmay\b|might|not sure/i;
/** What a row of the list shows when the room can’t tell how that player stands. */
const UNSURE = /\bmay\b|might|not sure|unsure|unknown|no answer|check|\?/i;

/** A list with Noa alone, and a server the test can change under it. */
const noaRoom = async (page: Page) => {
  await listed(page, true);
  const noa = {
    id: '2',
    name: 'Noa',
    email: 'noa@x.com',
    created_at: '2027-03-01T10:00:00Z',
    last_day: '2027-03-04',
    level: 3,
    gold: 5,
    gems: 1,
    banned: false,
  };
  const server = { noa, gone: false, unreadable: false };
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    server.unreadable
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fulfill({ json: server.gone ? [] : [server.noa] }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    route.fulfill({ json: [{ subject_id: 'morse', state: {}, last_day: '2027-03-04' }] }),
  );
  return server;
};
const openNoa = async (page: Page, panel: Locator) => {
  await pastDoubleTap(page);
  await panel
    .getByRole('button', { name: /^Noa\b/ })
    .filter({ visible: true })
    .click();
  await pastDoubleTap(page);
};
const toList = async (page: Page) => {
  const back = page.locator('.admin-players__back');
  if (await back.count()) await back.click();
};
/** Noa’s card on a phone, their table row on a computer. */
const noaRow = (panel: Locator) =>
  panel
    .locator('li.admin-card--row, tbody tr')
    .filter({ hasText: 'noa@x.com' })
    .filter({ visible: true });
const askDelete = async (page: Page, panel: Locator) => {
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Delete account' }).click();
  await panel.getByLabel(/^Delete this account for good/).fill('Noa');
  await answer(page, 'Yes, delete');
};
const said = (panel: Locator, words: RegExp) =>
  panel.getByRole('alert').or(panel.getByRole('status')).filter({ hasText: words }).first();

const asker = {
  id: 'r1',
  name: 'Asker',
  email: 'a@example.com',
  learn: 'Arabic',
  created_at: '2027-03-01T10:00:00Z',
};
const problem = {
  message: 'The lantern broke',
  version: '1.4',
  n: 2,
  players: 1,
  last_seen: '2027-03-05T10:00:00Z',
  route: '/caravanserai',
  example_id: 1,
};
/** The two marks that are one call to the database, and how each is pressed and read. */
const marks = [
  {
    what: 'Decline',
    tab: 'People',
    list: 'admin_requests',
    call: 'admin_decline_request',
    row: asker,
    own: 'a@example.com',
    after: '0 waiting',
    refused: 'Couldn’t decline Asker. Try again.',
    failure: /Couldn’t (do|decline)/,
    press: async (page: Page, panel: Locator) => {
      await pastDoubleTap(page);
      await panel.getByRole('button', { name: 'Decline Asker' }).click();
      await answer(page, 'Yes, decline');
    },
  },
  {
    what: 'Mark as fixed',
    tab: 'Health',
    list: 'admin_errors',
    call: 'admin_mark_error_fixed',
    row: problem,
    own: 'The lantern broke',
    after: 'No errors in this time. Nice.',
    refused: 'Couldn’t mark it fixed. Try again.',
    failure: /Couldn’t mark/,
    press: async (page: Page, panel: Locator) => {
      await pastDoubleTap(page);
      await panel.getByRole('button', { name: 'Mark as fixed' }).click();
    },
  },
] as const;

/**
 * Words broken over two lines though they would fit on one of their own: each card (a table, a
 * form) measures its own. A word wider than all of it may break.
 */
const broken = (of: Locator) =>
  of.evaluateAll((els) =>
    els.flatMap((el) => {
      const card = el.closest('.admin-card, .admin-danger, .admin-switch, table') ?? el;
      const css = getComputedStyle(card);
      const room =
        card.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + 1;
      const words: string[] = [];
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode())
        for (const word of (node.textContent ?? '').matchAll(/[^\s-]+-?/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const parts = [...range.getClientRects()];
          const width = parts.reduce((sum, part) => sum + part.width, 0);
          if (new Set(parts.map((part) => Math.round(part.top))).size > 1 && width <= room)
            words.push(word[0]);
        }
      return words;
    }),
  );

const dragged = (of: Locator) => of.evaluate((el) => el.scrollWidth - el.clientWidth);

/** Buttons and round initials whose own words stick out of them. */
const spilled = (panel: Locator) =>
  panel
    .locator('button, .admin-card__av')
    .evaluateAll((all) =>
      all
        .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth)
        .map((el) => el.textContent),
    );

/** The section shows its own things, not that it couldn’t get them, and nothing slides sideways. */
const holds = async (page: Page, panel: Locator, where: string) => {
  await expect(panel.getByText(/Couldn’t|Loading|Counting|Checking/), where).toHaveCount(0);
  await expect.soft.poll(() => dragged(panel), { message: where }).toBeLessThanOrEqual(0);
  expect.soft(await spilled(panel), where).toEqual([]);
  const room = page.getByRole('dialog', { name: 'Keeper’s room' });
  await expect.soft.poll(() => dragged(room), { message: where }).toBeLessThanOrEqual(0);
};

test('at 320 px and 200% text every section of the room holds together', async ({ page }) => {
  // Every tab and three players in one room.
  test.slow();
  await page.setViewportSize({ width: 320, height: 700 });
  await listed(page, true);
  // Numbers the size of a real month: with tiny ones nothing here is ever too wide.
  const days = Array.from({ length: 30 }, (_, i) => ({
    day: `2027-03-${String(i + 1).padStart(2, '0')}`,
    active: 40 + ((i * 7) % 31),
    minutes: 900 + i * 37,
    joined: i % 6,
    errors: i % 3,
  }));
  const long = 'Bartholomew Worthingtonfeatherstonehaugh';
  const names = [long, 'Noa Bartholomew', 'Muhammad Abdul-Rahman al-Khwarizmi'];
  const who = names.map((name, i) => ({
    id: String(i + 1),
    name,
    email: 'bartholomew.worthingtonfeatherstonehaugh@example.com',
    created_at: '2027-03-01T10:00:00Z',
    learn: 'Arabic',
  }));
  const answers = {
    ...keeperAnswers(days, { ...who[0] }),
    admin_error_stack: 'TypeError: x\n    at render (/assets/index.js:1:123456)',
    admin_overview: {
      players: 1284,
      joined_7d: 37,
      active_today: 212,
      active_7d: 640,
      active_30d: 903,
      minutes_7d: 18250,
      days,
    },
    // Players on the Morse road, and none on the other.
    admin_progress: Array.from({ length: 140 }, (_, i) => ({
      subject_id: 'morse',
      state: {},
      last_day: i % 2 ? '2020-01-01' : '2027-03-04',
    })),
    admin_requests: who,
    admin_players: who.map((p) => ({
      ...p,
      last_day: '2027-03-04',
      level: 42,
      gold: 125000,
      gems: 1200,
      banned: false,
    })),
    // Players’ messages (#1516): two open, two closed, one word longer than any line.
    admin_messages: [long, 'Noa Bartholomew', names[2], null].map((name, i) => ({
      id: `m${i}`,
      name,
      kind: ['other', 'bug', 'idea', 'bug'][i],
      body: 'Yesterday the lantern stayed dark. Pneumonoultramicroscopicsilicovolcanoconiosisandmore',
      place: '/caravanserai',
      version: '2.1.0',
      user_agent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36',
      screen: '390x844',
      created_at: '2027-03-01T10:00:00Z',
      closed_at: i < 2 ? null : '2027-03-02T10:00:00Z',
      answer: i === 2 ? 'Thank you. It is mended now.' : null,
    })),
  };
  for (const [fn, json] of Object.entries(answers))
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => route.fulfill({ json }));
  await page.route('**/api/services', (route) =>
    route.fulfill({ json: { say: true, talk: false, radio: false, voice: false } }),
  );
  await page.route('**/rest/v1/announcements*', (route) => route.fulfill({ json: [] }));
  const refused: string[] = [];
  page.on('response', (r) => void (r.status() >= 400 && refused.push(r.url())));
  await page.goto('/admin');
  const home = page.getByRole('tabpanel', { name: 'Home' });
  await expect(home.getByRole('img', { name: /Active players a day/ })).toBeVisible();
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
  await expect(home.getByRole('table', { name: /Active players a day/ })).toHaveCount(1);

  // Home: the roads are still tables to a screen reader, their words and figures whole.
  const road = home.getByRole('table', { name: /Morse road/ });
  await expect(road.getByRole('columnheader')).toHaveText(['Step', 'Players', 'Stalled']);
  await expect(road.getByRole('rowheader').first()).toBeVisible();
  await expect(road.getByRole('cell', { name: '140', exact: true })).toBeAttached();
  expect.soft(await broken(home.locator('.admin-progress__table'))).toEqual([]);
  expect.soft(await broken(home.locator('.admin-need__text')), 'Needs you').toEqual([]);
  await holds(page, home, 'Home');

  await page.getByRole('tab', { name: 'Health' }).click();
  await expect(health.getByText(/somethingVeryLong/)).toBeVisible();
  // The stack is asked for as it is opened.
  await health.getByRole('button', { name: 'Show stack' }).click();
  await expect(health.getByText(/TypeError: x/)).toBeVisible();
  // The switches (#862): there, their words whole, each with a 44 px target.
  const switches = health.getByRole('switch');
  await expect(switches).toHaveCount(3);
  expect.soft(await broken(health.locator('.admin-switch > span')), 'switches').toEqual([]);
  for (const it of await switches.all()) {
    await it.scrollIntoViewIfNeeded();
    expect
      .soft(
        await it.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const mid = box.top + box.height / 2;
          return [mid - 21, mid + 21].map(
            (y) => document.elementFromPoint(box.left + box.width / 2, y) === el,
          );
        }),
        '44 px',
      )
      .toEqual([true, true]);
  }
  // Each name sits closer to its own switch, under it, than to the one above.
  const gaps = await health.locator('.admin-switch').evaluateAll((rows) =>
    rows.slice(1).map((row, i) => {
      const above = rows[i]?.querySelector('input')?.getBoundingClientRect().bottom ?? 0;
      const name = row.firstElementChild?.getBoundingClientRect();
      const own = row.querySelector('input')?.getBoundingClientRect().top ?? 0;
      return { above: (name?.top ?? 0) - above, own: own - (name?.bottom ?? 0) };
    }),
  );
  expect(gaps).toHaveLength(2);
  for (const gap of gaps) expect.soft(gap.above, 'above a name').toBeGreaterThan(gap.own);
  await holds(page, health, 'Health');
  // A figure with no room beside its name goes under it, whole, rather than in a thin column.
  expect(
    await health.locator('.admin-usage__label', { hasText: 'Database size' }).evaluate((row) => {
      const [first, last] = [...row.children].map((c) => c.getBoundingClientRect());
      return (last?.top ?? 0) >= (first?.bottom ?? 1);
    }),
  ).toBe(true);

  const tools = page.getByRole('tabpanel', { name: 'Tools' });
  await page.getByRole('tab', { name: 'Tools' }).click();
  await expect(tools.getByLabel('Message', { exact: true })).toBeVisible();
  await holds(page, tools, 'Tools');
  const log = page.getByRole('tabpanel', { name: 'Log' });
  await expect(page.getByRole('tab', { name: 'Log' })).toBeVisible();
  await page.getByRole('tab', { name: 'Log' }).click();
  await expect(log.getByText('domain example.com')).toBeVisible();
  await holds(page, log, 'Log');
  for (const tab of ['Home', 'People', 'Health', 'Tools', 'Log'])
    await expect(page.getByRole('tab', { name: tab })).toBeInViewport({ ratio: 1 });

  // People: the list and the requests, then a request being declined.
  await page.getByRole('tab', { name: 'People' }).click();
  const people = page.getByRole('tabpanel', { name: 'People' });
  await expect(people.getByRole('button', { name: `Decline ${long}` })).toBeVisible();
  const listedNames = people.locator('.admin-card__open b, .admin-card h3');
  // Three players, the two requests shown before “Show all”, and the two open messages.
  await expect(listedNames).toHaveCount(7);
  expect.soft(await broken(listedNames), 'names in the lists').toEqual([]);
  await holds(page, people, 'People');

  // Messages: an answer typed, the closed ones shown, then the question before a delete.
  const words = people.locator(
    '#mail-heading, [id^="mail-card-"] :is(h3, p, label, span, button), #mail-fold',
  );
  await people
    .getByLabel('Answer (optional)')
    .first()
    .fill('Thank you, Bartholomew. It will be mended tomorrow.');
  await pastDoubleTap(page);
  await people.getByRole('button', { name: /^Show closed/ }).click();
  await expect(people.getByText('Closed with no answer')).toBeVisible();
  expect.soft(await broken(words), 'messages').toEqual([]);
  await holds(page, people, 'Messages');
  await pastDoubleTap(page);
  await people.getByRole('button', { name: `Delete message from ${long}` }).click();
  await expect(people.getByRole('button', { name: 'Yes, delete' })).toBeVisible();
  expect.soft(await broken(words), 'before a delete').toEqual([]);
  await holds(page, people, 'before a delete');
  await pastDoubleTap(page);
  await people.getByRole('button', { name: `Decline ${long}` }).click();
  await expect(people.getByText(`Decline ${long}?`)).toBeVisible();
  await holds(page, people, 'Decline');

  // Each player opened: ordinary names in whole words, under the initials.
  for (const name of names) {
    // The player’s own heading: a request’s card has the same name.
    const heading = people.locator('#player-name');
    await pastDoubleTap(page);
    await people.locator('.admin-card__open', { hasText: name }).click();
    await expect(heading).toHaveText(name);
    expect.soft(await broken(heading), name).toEqual([]);
    await holds(page, people, name);
    // The initials in the round picture stay on one line.
    expect(
      await people.locator('.admin-head .admin-card__av').evaluate((el) => {
        const all = document.createRange();
        all.selectNodeContents(el);
        return all.getClientRects().length;
      }),
    ).toBe(1);
    if (name === long) {
      const label = people.locator('label[for="delete-name"]');
      await pastDoubleTap(page);
      await people.getByRole('button', { name: 'Delete account' }).click();
      await expect(label).toBeVisible();
      expect.soft(await broken(label), 'Delete account').toEqual([]);
      await holds(page, people, 'Delete account');
    }
    const back = page.locator('.admin-players__back');
    await back.click();
    await expect(back).toHaveCount(0);
  }
  expect(refused).toEqual([]);
});

/** Opens the Tools tab, a beat after the last press. */
const goToTools = async (page: Page) => {
  await pastDoubleTap(page);
  await page.getByRole('tab', { name: 'Tools' }).click();
  return page.getByRole('tabpanel', { name: 'Tools' });
};

test('Reset, Clear and “Unlock everything” that are never answered give up, and say so', async ({
  page,
}) => {
  await noaRoom(page);
  for (const call of ['admin_reset_progress', 'admin_clear_announcement', 'save_subject_state'])
    await page.route(`**/rest/v1/rpc/${call}`, never);
  await page.clock.install();
  const people = await open(page, 'People');
  await openNoa(page, people);
  const unanswered = async (call: string, press: string) => {
    const sent = page.waitForRequest(`**/rpc/${call}`);
    await answer(page, press);
    await sent;
    await page.clock.runFor(16_000);
  };

  await people
    .getByRole('button', { name: /^Reset / })
    .first()
    .click();
  await unanswered('admin_reset_progress', 'Yes, reset');
  await expect(people.getByRole('alert')).toHaveText('No answer. The road may have been reset.');
  await expect(people.getByRole('button', { name: 'Switch off' })).not.toHaveAttribute(
    'aria-disabled',
  );

  const tools = await goToTools(page);
  await answer(page, 'Clear');
  await unanswered('admin_clear_announcement', 'Yes, clear');
  await expect(
    tools.getByRole('alert').filter({ hasText: 'No answer. The message may have been cleared.' }),
  ).toBeVisible();

  await answer(page, 'Unlock everything');
  await unanswered('save_subject_state', 'Yes, do it');
  await expect(
    tools.getByRole('alert').filter({ hasText: /^No answer\. .+ may have been saved\.$/ }),
  ).toBeVisible();
});

test('a Post that is never answered is not sent twice, even while the board can’t be read', async ({
  page,
}) => {
  await listed(page, true);
  let posts = 0;
  let board: 'empty' | 'silent' | 'posted' = 'empty';
  await page.route('**/rest/v1/rpc/admin_post_announcement', () => {
    posts++;
    board = 'silent';
  });
  await page.route('**/rest/v1/announcements*', (route) =>
    board === 'silent'
      ? never()
      : route.fulfill({ json: board === 'posted' ? [{ id: 1, text: 'Tonight' }] : [] }),
  );
  await page.clock.install();
  const panel = await open(page, 'Tools');
  const message = panel.getByLabel('Message', { exact: true });
  const post = panel.getByRole('button', { name: 'Post', exact: true });
  await message.fill('Tonight');
  const look = page.waitForRequest((r) => posts > 0 && r.url().includes('/rest/v1/announcements'));
  await post.dblclick();
  await expect.poll(() => posts).toBe(1);
  await page.clock.runFor(16_000);
  await look;
  await page.clock.runFor(16_000);
  await expect(panel.getByRole('alert').filter({ hasText: 'may be up' })).toBeVisible();
  await expect(post).not.toHaveAttribute('aria-disabled');

  // Leaving now: the question doesn’t call unsent what may be up.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
  const leave = page.getByRole('alertdialog');
  await expect.soft(leave).toContainText(/\bmay\b|might/);
  await expect.soft(leave).not.toContainText(/hasn’t been sent|gift/);
  await pastDoubleTap(page);
  await leave.getByRole('button', { name: 'Keep writing' }).click();
  await expect(leave).toHaveCount(0);

  // Still unreadable: another press looks first, and sends nothing.
  await pastDoubleTap(page);
  const again = page.waitForRequest(/announcements|admin_post_announcement/);
  await post.click();
  await again;
  await page.clock.runFor(16_000);
  await expect(panel.getByRole('alert').filter({ hasText: 'may be up' })).toBeVisible();
  expect(posts).toBe(1);
  await expect(post).not.toHaveAttribute('aria-disabled');

  // It did post: the next press finds it there, and sends nothing.
  board = 'posted';
  await pastDoubleTap(page);
  await post.click();
  await expect(panel.getByText('This message is on the board')).toBeVisible();
  await expect(message).toHaveValue('');
  await expect(panel.getByRole('button', { name: 'Clear' })).toBeFocused();
  expect(posts).toBe(1);
});

test('signed out, each action says nothing was done, and offers to sign in again', async ({
  page,
}) => {
  await noaRoom(page);
  await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: [asker] }));
  for (const call of [
    'api/admin',
    'rest/v1/rpc/admin_decline_request',
    'rest/v1/rpc/admin_reset_progress',
    'rest/v1/rpc/admin_gift',
    'rest/v1/rpc/admin_clear_announcement',
    'rest/v1/announcements*',
  ])
    await page.route(`**/${call}`, expired);
  await page.route('**/auth/v1/logout*', (route) => route.fulfill({ status: 204, body: '' }));
  const people = await open(page, 'People');
  const signIn = { name: 'Sign in again' };

  await answer(page, 'Accept Asker');
  await expect(
    people.getByText('You’re no longer signed in, so no invite was sent.'),
  ).toBeVisible();
  await answer(page, 'Decline Asker');
  await answer(page, 'Yes, decline');
  await expect(
    people.getByText('You’re no longer signed in, so Asker wasn’t declined.'),
  ).toBeVisible();
  await expect(people.getByRole('button', signIn)).toHaveCount(2);

  await openNoa(page, people);
  const card = (name: string) => people.getByRole('region', { name });
  const access = card('Access and account');
  await answer(page, 'Switch off');
  await answer(page, 'Yes, switch off');
  await expect(access.getByRole('alert')).toHaveText(
    'You’re no longer signed in, so nothing was changed.',
  );
  await expect(access.getByRole('button', signIn)).toBeVisible();
  const reset = card('Reset a road');
  await reset
    .getByRole('button', { name: /^Reset / })
    .first()
    .click();
  await answer(page, 'Yes, reset');
  await expect(reset.getByRole('alert')).toHaveText(
    'You’re no longer signed in, so nothing was reset.',
  );
  await expect(reset.getByRole('button', signIn)).toBeVisible();
  const gift = card('Give gold or gems');
  await gift.getByLabel(/^Gold/).fill('1');
  await gift.getByLabel(/^Why/).fill('x');
  await answer(page, 'Give');
  await expect(gift.getByRole('button', signIn)).toBeVisible();

  const tools = await goToTools(page);
  const out = tools.getByRole('alert').filter({ hasText: 'You’re no longer signed in' });
  await tools.getByLabel('Message', { exact: true }).fill('Tonight');
  await answer(page, 'Post');
  // At once, with no question first.
  await expect(out).toBeVisible();
  await expect(tools.getByRole('button', { name: 'Yes, post' })).toHaveCount(0);
  await answer(page, 'Clear');
  const cleared = page.waitForResponse('**/rpc/admin_clear_announcement');
  await answer(page, 'Yes, clear');
  await cleared;
  await expect(out).toBeVisible();
  await tools.getByRole('button', signIn).click();
  // Signed out, the app goes to its front page, with the way to sign in.
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
});

test('the keeper’s code, offline or never answered, blames the connection and can be tried again', async ({
  page,
}) => {
  await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
  await page.route('**/auth/v1/factors/f1/challenge', (route) => route.abort());
  await page.clock.install();
  await page.goto('/admin');
  await page.getByLabel('6-digit code').fill('123456');
  const verify = page.getByRole('button', { name: 'Verify' });
  const blamed = page.getByRole('alert');
  await verify.click();
  await expect(blamed).toHaveText('No answer. Check your connection and try again.');

  await page.route('**/auth/v1/factors/f1/challenge', (route) =>
    route.fulfill({ json: { id: 'c1', type: 'totp', expires_at: 4102444800 } }),
  );
  await page.route('**/auth/v1/factors/f1/verify', never);
  const sent = page.waitForRequest('**/auth/v1/factors/f1/verify');
  await pastDoubleTap(page);
  await verify.click();
  await sent;
  await page.clock.runFor(16_000);
  await expect(blamed).toHaveText('No answer. Check your connection and try again.');
  // And it can be tried again: the next go is sent.
  const again = page.waitForRequest('**/auth/v1/factors/f1/verify');
  await pastDoubleTap(page);
  await verify.click();
  await again;
});

test.describe('a lost or missing answer', () => {
  // Card and table are both drawn in Players.test.tsx, so the screen decides nothing here.
  test.skip(() => test.info().project.name !== 'desktop', 'one viewport is enough');

  test('a lost Delete with the list unreadable warns on the row, and a second go clears it', async ({
    page,
  }) => {
    const server = await noaRoom(page);
    let deletes = 0;
    await page.route('**/api/admin', (route) => {
      server.unreadable = true;
      // The first one deleted them and its answer is lost: the second finds nobody.
      return deletes++ === 0 ? route.abort() : route.fulfill({ status: 404, json: {} });
    });
    const panel = await open(page, 'People');
    await openNoa(page, panel);
    await askDelete(page, panel);
    await expect.soft(said(panel, MAYBE), 'the lost delete is said').toBeVisible();
    await toList(page);
    await expect
      .soft(noaRow(panel), 'the row says it isn’t known')
      .toContainText(UNSURE, { useInnerText: true });
    await openNoa(page, panel);
    await askDelete(page, panel);
    await expect.soft(said(panel, /no longer exists|deleted/i), 'the second go').toBeVisible();
    await toList(page);
    await expect(noaRow(panel), 'nobody there: off the list').toHaveCount(0);
  });

  test('“Try again” that finds them deleted says so, and the focus stays in the room', async ({
    page,
  }) => {
    const server = await noaRoom(page);
    await page.route('**/api/admin', (route) => {
      server.unreadable = true;
      return route.abort();
    });
    const panel = await open(page, 'People');
    await openNoa(page, panel);
    await askDelete(page, panel);
    await expect(said(panel, MAYBE)).toBeVisible();
    await toList(page);
    server.unreadable = false;
    server.gone = true;
    await pastDoubleTap(page);
    await panel
      .getByRole('button', { name: 'Try again for Noa' })
      .filter({ visible: true })
      .press('Enter');
    await expect(panel.getByRole('status').filter({ hasText: 'Noa was deleted.' })).toBeVisible();
    await expect(panel.getByRole('searchbox')).toBeFocused();
  });

  test('at 320 px a long name and email keep their width, and nothing slides', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    const server = await noaRoom(page);
    const name = 'Bartholomewworthingtonfeatherstonehaugh';
    // No name: the line after they are gone prints the email.
    const email = `${name.toLowerCase()}@example.com`;
    server.noa = { ...server.noa, name: '', email };
    await page.route('**/api/admin', (route) => {
      server.unreadable = true;
      return route.abort();
    });
    const panel = await open(page, 'People');
    const card = panel.locator('li.admin-card--row');
    await pastDoubleTap(page);
    await card.getByRole('button', { name: /no name/ }).click();
    await pastDoubleTap(page);
    await panel.getByRole('button', { name: 'Delete account' }).click();
    await panel.getByLabel(/^Delete this account for good/).fill('delete');
    await answer(page, 'Yes, delete');
    await expect(said(panel, MAYBE)).toBeVisible();
    await toList(page);
    const again = panel.getByRole('button', { name: `Try again for ${email}` });
    await expect(again).toBeVisible();
    const words = await card.locator('.admin-card__open').evaluate((el) => el.clientWidth);
    expect.soft(words, 'the player’s words beside the initials').toBeGreaterThanOrEqual(150);
    server.unreadable = false;
    server.gone = true;
    await pastDoubleTap(page);
    await again.press('Enter');
    await expect(panel.getByRole('status').filter({ hasText: 'was deleted.' })).toBeVisible();
    expect(await dragged(panel), 'the line slides nothing').toBeLessThanOrEqual(0);
  });

  test('a Delete never answered: the question stays, it may have gone, and no old read brings them back', async ({
    page,
  }) => {
    const server = await noaRoom(page);
    let reads = 0;
    let arrive = () => {};
    const held = new Promise<void>((done) => (arrive = done));
    // The second read is slow, and holds the list as it was when asked.
    await page.route('**/rest/v1/rpc/admin_players', async (route) => {
      if (++reads !== 2) return route.fallback();
      const before = [{ ...server.noa }];
      await held;
      await route.fulfill({ json: before });
    });
    await page.route('**/api/admin', (route) => {
      if (route.request().postDataJSON().action !== 'delete')
        return route.fulfill({ json: { ok: true } });
      server.gone = true; // done, and never answered
      return undefined;
    });
    await page.clock.install();
    const panel = await open(page, 'People');
    await openNoa(page, panel);
    // A switch makes the room read the list again.
    const slow = page.waitForRequest('**/rpc/admin_players');
    await answer(page, 'Switch off');
    await answer(page, 'Yes, switch off');
    const read = await slow;
    await expect(panel.getByText('Access is off.')).toBeVisible();
    const sent = page.waitForRequest('**/api/admin');
    await askDelete(page, panel);
    await sent;
    await pastDoubleTap(page);
    // Gone or dimmed is as good: what counts is that the unasked button doesn’t come back.
    const keep = panel.getByRole('button', { name: 'Keep', exact: true });
    if (await keep.count()) await keep.click({ force: true });
    await expect
      .soft(
        panel.getByRole('button', { name: 'Delete account' }),
        'the question can’t be closed as if nothing were sent',
      )
      .toHaveCount(0);
    await page.clock.runFor(16_000);
    await expect
      .soft(panel.getByRole('alert').filter({ hasText: MAYBE }).first(), 'the wait ends in words')
      .toBeVisible();
    await toList(page);
    await expect.soft(noaRow(panel), 'the list is read again without them').toHaveCount(0);
    arrive();
    // A fixed room may have dropped the read: then there is no response to wait for.
    await read.response().catch(() => null);
    // Nothing on the screen marks a read thrown away, so give a kept one time to draw.
    await page.waitForTimeout(500);
    await expect(noaRow(panel), 'the old read doesn’t bring them back').toHaveCount(0);
  });

  test('a refused switch reads as a refusal; a lost one, off or on, is unknown on the row', async ({
    page,
  }) => {
    const server = await noaRoom(page);
    let next: 'refuse' | 'lose' | 'do' = 'refuse';
    await page.route('**/api/admin', (route) => {
      if (next === 'refuse') return route.fulfill({ status: 403, json: {} });
      if (next === 'lose') {
        server.unreadable = true;
        return route.abort();
      }
      server.unreadable = false;
      server.noa = { ...server.noa, banned: route.request().postDataJSON().action === 'ban' };
      return route.fulfill({ json: { ok: true } });
    });
    const panel = await open(page, 'People');
    const off = async () => {
      await answer(page, 'Switch off');
      await answer(page, 'Yes, switch off');
    };
    const row = async (words: string) => {
      await toList(page);
      await expect.soft(noaRow(panel), words).toBeVisible();
      return expect.soft(noaRow(panel), words);
    };
    await openNoa(page, panel);
    await off();
    await expect
      .soft(panel.getByRole('alert'), 'a refusal is a refusal')
      .toHaveText('Couldn’t do that: this is an admin, or you.');
    (await row('a refused switch leaves the row known')).not.toContainText(UNSURE, {
      useInnerText: true,
    });

    next = 'lose';
    await openNoa(page, panel);
    await off();
    await expect
      .soft(panel.getByRole('alert'), 'the lost Switch off is said')
      .toHaveText('No answer. That may have gone through.');
    await (
      await row('a lost Switch off is unknown on the row')
    ).toContainText(UNSURE, { useInnerText: true });
    // The way back in: still not known, so either switch can be pressed.
    await openNoa(page, panel);
    await expect
      .soft(panel.getByRole('button', { name: 'Switch off' }), 'both switches')
      .toBeVisible();
    next = 'do';
    // By keyboard, which stays in the room as the pressed button goes.
    await panel.getByRole('button', { name: 'Switch on' }).press('Enter');
    await expect(panel.getByText('Access is on.')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Switch on' })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Switch off' })).toBeFocused();
    await (await row('known again')).not.toContainText(UNSURE, { useInnerText: true });

    await openNoa(page, panel);
    await off();
    await expect(panel.getByText('Access is off.')).toBeVisible();
    next = 'lose';
    await pastDoubleTap(page);
    await answer(page, 'Switch on');
    await (
      await row('a lost Switch on is unknown on the row')
    ).toContainText(UNSURE, { useInnerText: true });
  });

  test('one request, one answer at a time: Accept waits for a Decline, and focus stays', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await listed(page, true);
    const name = 'Bartholomewworthingtonfeatherstonehaugh';
    const rows = [{ ...asker, name }];
    await page.route('**/api/admin', (route) => route.fulfill({ json: { ok: true } }));
    let invites = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/api/admin')) invites++;
    });
    await page.route('**/rest/v1/rpc/admin_requests', (route) => route.fulfill({ json: rows }));
    const held: Route[] = [];
    await page.route('**/rest/v1/rpc/admin_decline_request', (route) => {
      held.push(route);
    });
    const panel = await open(page, 'People');
    const decline = async () => {
      await pastDoubleTap(page);
      await panel.getByRole('button', { name: `Decline ${name}` }).click();
      const sent = page.waitForRequest('**/rpc/admin_decline_request');
      await answer(page, 'Yes, decline');
      await sent;
      await pastDoubleTap(page);
    };
    await decline();
    await (held[0] as Route).fulfill({ status: 400, json: { code: 'P0001', message: 'no' } });
    await expect(said(panel, /Couldn’t decline/)).toContainText(name);
    expect.soft(await dragged(panel), 'the failure line slides nothing').toBeLessThanOrEqual(0);

    await decline();
    const accept = panel.getByRole('button', { name: `Accept ${name}` });
    await expect.soft(accept).toHaveAttribute('aria-disabled', 'true');
    await accept.press('Enter');
    // Nothing marks a press that sends nothing: give a wrong one time to leave.
    await page.waitForTimeout(500);
    expect.soft(invites, 'no invite while the Decline is on its way').toBe(0);
    await panel.getByRole('button', { name: 'Declining…' }).focus();
    rows.length = 0;
    await (held[1] as Route).fulfill({ json: null });
    await expect(panel.getByRole('heading', { name: '0 waiting' })).toBeFocused();
  });

  test('Decline and “Mark as fixed”: refused, never answered, lost, and lost but done', async ({
    page,
  }) => {
    await listed(page, true);
    const rooms = [];
    for (const it of marks) {
      const server = { done: false, unreadable: false, next: 'refuse' };
      rooms.push({ it, server });
      await page.route(`**/rest/v1/rpc/${it.list}`, (route) =>
        server.unreadable
          ? route.fulfill({ status: 500, json: { message: 'boom' } })
          : route.fulfill({ json: server.done ? [] : [it.row] }),
      );
      await page.route(`**/rest/v1/rpc/${it.call}`, async (route) => {
        if (server.next === 'refuse')
          await route.fulfill({ status: 400, json: { code: 'P0001', message: 'no' } });
        else if (server.next !== 'never') await route.abort();
      });
    }
    await page.clock.install();
    await page.goto('/admin');
    for (const { it, server } of rooms) {
      await page.getByRole('tab', { name: it.tab }).click();
      const panel = page.getByRole('tabpanel', { name: it.tab });
      const press = async (next: string) => {
        server.next = next;
        const sent = page.waitForRequest(`**/rpc/${it.call}`);
        await it.press(page, panel);
        await sent;
      };
      // Looked for in the error list: the “Marked …” line names the error too.
      const list =
        it.what === 'Mark as fixed' ? panel.getByRole('list', { name: 'Error groups' }) : panel;
      const own = list.getByText(it.own);
      const unknown = async (when: string) => {
        await expect.soft(said(panel, MAYBE), `${it.what} ${when}: may have worked`).toBeVisible();
        await expect
          .soft(panel.getByText(it.failure), `${it.what} ${when}: not a failure`)
          .toHaveCount(0);
        await expect.soft(own, `${it.what} ${when}: stays`).toBeVisible();
      };

      await press('refuse');
      await expect
        .soft(
          panel.getByRole('alert').filter({ hasText: it.refused }),
          `a refused ${it.what} reads as a refusal`,
        )
        .toBeVisible();

      await press('never');
      await page.clock.runFor(16_000);
      await unknown('never answered');

      server.unreadable = true;
      await press('lose');
      await unknown('lost, the list unreadable');

      server.unreadable = false;
      server.done = true;
      await press('lose');
      await expect
        .soft(panel.getByText(it.after), `a lost ${it.what} that did work is read again`)
        .toBeVisible();
      if (it.what === 'Mark as fixed') {
        await page.route('**/rest/v1/rpc/admin_unmark_error_fixed', (route) => {
          server.done = false;
          return route.fulfill({ json: null });
        });
        // The list after it is slow: nothing is said to be back before it is read.
        const slow: Route[] = [];
        await page.route(`**/rest/v1/rpc/${it.list}`, (route) => void slow.push(route));
        await pastDoubleTap(page);
        await panel.getByRole('button', { name: 'Undo' }).click();
        await expect.poll(() => slow.length).toBe(1);
        await expect.soft(panel.getByRole('button', { name: 'Undoing…' })).toBeVisible();
        await expect.soft(panel.getByText('Brought'), 'not back yet').toHaveCount(0);
        await slow[0]?.fallback();
        await expect.soft(own, 'Undo brings the group back').toBeVisible();
        await expect
          .soft(panel.getByRole('status').filter({ hasText: 'Brought' }), 'and takes the focus')
          .toBeFocused();
      }
      await expect.soft(panel.getByText(it.failure), `${it.what}: not a failure`).toHaveCount(0);
    }
  });
});
