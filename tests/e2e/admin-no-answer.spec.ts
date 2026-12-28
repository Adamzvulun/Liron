// The keeper's room says true words when a call gets no answer, offline or signed out (#1415),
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
  ['Switch off', 'Yes, switch off', 'api/admin'],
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
    else await answer(page, 'Switch off');
    await answer(page, press);
    await expect(
      panel.getByRole('alert').filter({ hasText: 'You’re no longer signed in' }),
    ).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Sign in again' })).toBeVisible();
  });

for (const [what, reply] of [
  ['offline', (route: Route) => route.abort()],
  ['answered 502', (route: Route) => route.fulfill({ status: 502, json: { error: 'failed' } })],
  ['answered 504', (route: Route) => route.fulfill({ status: 504, body: 'timed out' })],
] as const)
  test(`Switch off ${what} says it may have gone through, and shows both switches`, async ({
    page,
  }) => {
    await listed(page, true);
    await page.route('**/api/admin', reply);
    const panel = await onPlayer(page);
    await answer(page, 'Switch off');
    await answer(page, 'Yes, switch off');
    await expect(panel.getByRole('alert')).toHaveText('No answer. That may have gone through.');
    await expect(panel.getByRole('button', { name: 'Switch off' })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Switch on' })).toBeVisible();
  });

test('after a lost Switch off, Switch on keeps the keyboard in the room', async ({ page }) => {
  await listed(page, true);
  await page.route('**/api/admin', (route) =>
    route.request().postDataJSON().action === 'ban'
      ? route.abort()
      : route.fulfill({ json: { ok: true } }),
  );
  const panel = await onPlayer(page);
  await answer(page, 'Switch off');
  await answer(page, 'Yes, switch off');
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Switch on' }).press('Enter');
  await expect(panel.getByText('Access is on.')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Switch on' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Switch off' })).toBeFocused();
});

test('a Delete the server gave up on may have gone through', async ({ page }) => {
  await listed(page, true);
  await page.route('**/api/admin', (route) => route.fulfill({ status: 502, json: {} }));
  const panel = await onPlayer(page);
  await panel.getByRole('button', { name: 'Delete account' }).click();
  await panel.getByLabel(/^Delete this account for good/).fill('Noa');
  await answer(page, 'Yes, delete');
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

for (const width of [320, 390, 412])
  test(`at ${width} px and 200% text every section of the room holds together`, async ({
    page,
  }) => {
    // Every tab and three players in one room.
    test.slow();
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
    for (const tab of ['Home', 'People', 'Health', 'Tools'])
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
      // From 390 px an ordinary long word has the room: “Noa” and “Bartholomew”, two lines.
      if (name === 'Noa Bartholomew' && width >= 390)
        expect
          .soft(
            await heading.evaluate(
              (el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
            ),
          )
          .toBeLessThan(2.5);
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
  // The reads before posting find nothing up; every look after the lost post hangs.
  let lost = false;
  await page.route('**/rest/v1/rpc/admin_post_announcement', (route) => {
    lost = true;
    return route.abort();
  });
  await page.route('**/rest/v1/announcements*', (route) =>
    lost ? never() : route.fulfill({ json: [] }),
  );
  await page.clock.install();
  const panel = await open(page, 'Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Tonight');
  const read = page.waitForRequest((r) => lost && r.url().includes('/rest/v1/announcements'));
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

test('signed out, Post says so at once, with no question (#1415)', async ({ page }) => {
  await listed(page, true);
  await page.route('**/rest/v1/announcements*', expired);
  const panel = await open(page, 'Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Tonight');
  await panel.getByRole('button', { name: 'Post' }).click();
  await expect(
    panel.getByRole('alert').filter({ hasText: 'You’re no longer signed in' }),
  ).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Yes, post' })).toHaveCount(0);
});

test('Clear while the replace question is open closes it: one Keep (#1415)', async ({ page }) => {
  await listed(page, true);
  await page.route('**/rest/v1/announcements*', (route) =>
    route.fulfill({ json: [{ text: 'Old news' }] }),
  );
  const panel = await open(page, 'Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Tonight');
  await panel.getByRole('button', { name: 'Post' }).click();
  await expect(panel.getByRole('button', { name: 'Yes, post' })).toBeVisible();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Clear' }).click();
  await expect(panel.getByRole('button', { name: 'Yes, clear' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Yes, post' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Keep', exact: true })).toHaveCount(1);
});

test('after a Post that didn’t arrive, posting again asks before it replaces (#1415)', async ({
  page,
}) => {
  await listed(page, true);
  let posts = 0;
  await page.route('**/rest/v1/rpc/admin_post_announcement', (route) =>
    ++posts === 1 ? route.abort() : route.fulfill({ json: null }),
  );
  // Nothing up as the first is sent; an older one, from another device, ever after.
  await page.route('**/rest/v1/announcements*', (route) =>
    route.fulfill({ json: posts ? [{ text: 'Old news' }] : [] }),
  );
  const panel = await open(page, 'Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Tonight');
  const post = panel.getByRole('button', { name: 'Post', exact: true });
  await post.click();
  await expect(panel.getByText('your message isn’t on the board')).toBeVisible();
  await pastDoubleTap(page);
  await post.click();
  await expect(panel.getByText('Replace the message that is up?')).toBeVisible();
  expect(posts).toBe(1);
  await answer(page, 'Yes, post');
  await expect(panel.getByText('Posted.')).toBeVisible();
  expect(posts).toBe(2);
});

test('Clear pressed while Post still reads the board leaves one question (#1415)', async ({
  page,
}) => {
  await listed(page, true);
  let release = () => {};
  const slow = new Promise<void>((done) => (release = done));
  // The read at the press is held; the one that shows the board is not.
  let hold = false;
  await page.route('**/rest/v1/announcements*', async (route) => {
    if (hold) await slow;
    await route.fulfill({ json: [{ text: 'Old news' }] });
  });
  const panel = await open(page, 'Tools');
  await panel.getByLabel('Message', { exact: true }).fill('Tonight');
  await expect(panel.getByText('Old news')).toBeVisible();
  hold = true;
  await panel.getByRole('button', { name: 'Post' }).click();
  await pastDoubleTap(page);
  await panel.getByRole('button', { name: 'Clear' }).click();
  await expect(panel.getByRole('button', { name: 'Yes, clear' })).toBeVisible();
  release();
  await expect(panel.getByRole('button', { name: 'Yes, post' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Yes, clear' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Keep', exact: true })).toHaveCount(1);
});

// Lost, late and missing answers (#1415). Words are matched loosely: the manner is what counts.
const MAYBE = /no answer|\bmay\b|might|not sure/i;
/** What a row of the list shows when the room can’t tell how that player stands. */
const UNSURE = /\bmay\b|might|not sure|unsure|unknown|no answer|check|\?/i;

/** A list with Noa alone, and a server the test can change under it. */
const noaRoom = async (page: Page, banned = false) => {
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
    banned,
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
  await panel.getByRole('button', { name: 'Delete account' }).click();
  await panel.getByLabel(/^Delete this account for good/).fill('Noa');
  await answer(page, 'Yes, delete');
};
const askSwitchOff = async (page: Page) => {
  await answer(page, 'Switch off');
  await answer(page, 'Yes, switch off');
};
const said = (panel: Locator, words: RegExp) =>
  panel.getByRole('alert').or(panel.getByRole('status')).filter({ hasText: words }).first();

test('a lost Delete that did delete takes the player out of the list', async ({ page }) => {
  const server = await noaRoom(page);
  await page.route('**/api/admin', (route) => {
    server.gone = true;
    return route.abort();
  });
  const panel = await open(page, 'People');
  await openNoa(page, panel);
  await askDelete(page, panel);
  await expect(said(panel, /no answer|may|deleted/i)).toBeVisible();
  await expect(panel.getByText(/Couldn’t do that/)).toHaveCount(0);
  await toList(page);
  await expect(panel.getByText('No players yet.')).toBeVisible();
  await expect(noaRow(panel)).toHaveCount(0);
});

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
  await expect(said(panel, MAYBE)).toBeVisible();
  await toList(page);
  await expect(noaRow(panel)).toContainText(UNSURE, { useInnerText: true });
  await openNoa(page, panel);
  await askDelete(page, panel);
  await expect(said(panel, /no longer exists|deleted/i)).toBeVisible();
  await toList(page);
  await expect(noaRow(panel)).toHaveCount(0);
});

test('a lost Switch off with the list unreadable warns on the row until it is known', async ({
  page,
}) => {
  const server = await noaRoom(page);
  await page.route('**/api/admin', (route) => {
    if (route.request().postDataJSON().action === 'ban') {
      server.unreadable = true;
      return route.abort();
    }
    server.unreadable = false;
    return route.fulfill({ json: { ok: true } });
  });
  const panel = await open(page, 'People');
  await openNoa(page, panel);
  await askSwitchOff(page);
  await expect(said(panel, MAYBE)).toBeVisible();
  await toList(page);
  await expect(noaRow(panel)).toContainText(UNSURE, { useInnerText: true });
  // The way back in: still not known, so either switch can be pressed.
  await openNoa(page, panel);
  await expect(panel.getByRole('button', { name: 'Switch off' })).toBeVisible();
  await panel.getByRole('button', { name: 'Switch on' }).click();
  await expect(panel.getByText('Access is on.')).toBeVisible();
  await toList(page);
  await expect(noaRow(panel)).not.toContainText(UNSURE, { useInnerText: true });
});

for (const [what, banned] of [
  ['Switch off', false],
  ['Switch on', true],
  ['Delete', false],
] as const)
  test(`${what} that is never answered gives up, and says it may have gone through`, async ({
    page,
  }) => {
    await noaRoom(page, banned);
    await page.route('**/api/admin', never);
    await page.clock.install();
    const panel = await open(page, 'People');
    await openNoa(page, panel);
    const sent = page.waitForRequest('**/api/admin');
    if (what === 'Delete') await askDelete(page, panel);
    else if (what === 'Switch off') await askSwitchOff(page);
    else await answer(page, 'Switch on');
    await sent;
    await page.clock.runFor(16_000);
    await expect(panel.getByRole('alert').filter({ hasText: MAYBE }).first()).toBeVisible();
    await expect(panel.getByText(/Couldn’t do that/)).toHaveCount(0);
    const again =
      what === 'Delete'
        ? panel.getByRole('button', { name: /^(Yes, delete|Delete account)$/ })
        : panel.getByRole('button', { name: what });
    await expect(again).not.toHaveAttribute('aria-disabled');
  });

for (const step of ['challenge', 'verify'] as const)
  test(`the keeper’s code with no answer to the ${step} stops “Checking…”`, async ({ page }) => {
    await atAal1(page, [{ id: 'f1', factor_type: 'totp', status: 'verified' }]);
    await page.route('**/auth/v1/factors/f1/challenge', (route) =>
      route.fulfill({ json: { id: 'c1', type: 'totp', expires_at: 4102444800 } }),
    );
    await page.route(`**/auth/v1/factors/f1/${step}`, never);
    await page.clock.install();
    await page.goto('/admin');
    await page.getByLabel('6-digit code').fill('123456');
    const sent = page.waitForRequest(`**/auth/v1/factors/f1/${step}`);
    await page.getByRole('button', { name: 'Verify' }).click();
    await sent;
    await page.clock.runFor(16_000);
    await expect(page.getByRole('alert')).toHaveText(
      'No answer. Check your connection and try again.',
    );
    // And it can be tried again: the second go is sent.
    const again = page.waitForRequest(`**/auth/v1/factors/f1/${step}`);
    await page.getByRole('button', { name: 'Verify' }).click();
    await again;
  });

test('while a delete is on its way, the question can’t be closed as if nothing were sent', async ({
  page,
}) => {
  const server = await noaRoom(page);
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/api/admin', async (route) => {
    await held;
    server.gone = true;
    await route.fulfill({ json: { ok: true } });
  });
  const panel = await open(page, 'People');
  await openNoa(page, panel);
  const sent = page.waitForRequest('**/api/admin');
  await askDelete(page, panel);
  await sent;
  await pastDoubleTap(page);
  // Gone or dimmed is as good: what counts is that the unasked button doesn’t come back.
  const keep = panel.getByRole('button', { name: 'Keep', exact: true });
  if (await keep.count()) await keep.click({ force: true });
  await expect(panel.getByRole('button', { name: 'Delete account' })).toHaveCount(0);
  arrive();
  await expect(panel.getByText('Deleted Noa.')).toBeVisible();
});

test('a slow read of the list, answered after a delete, doesn’t bring the player back', async ({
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
    if (route.request().postDataJSON().action === 'delete') server.gone = true;
    return route.fulfill({ json: { ok: true } });
  });
  const panel = await open(page, 'People');
  await openNoa(page, panel);
  // A switch makes the room read the list again.
  const slow = page.waitForRequest('**/rpc/admin_players');
  await askSwitchOff(page);
  const read = await slow;
  await expect(panel.getByText('Access is off.')).toBeVisible();
  await pastDoubleTap(page);
  await askDelete(page, panel);
  await expect(panel.getByText('Deleted Noa.')).toBeVisible();
  await toList(page);
  await expect(panel.getByText('No players yet.')).toBeVisible();
  arrive();
  // A fixed room may have dropped the read: then there is no response to wait for.
  await read.response().catch(() => null);
  // Nothing on the screen marks a read thrown away, so give a kept one time to draw.
  await page.waitForTimeout(500);
  await expect(noaRow(panel)).toHaveCount(0);
  await expect(panel.getByText('No players yet.')).toBeVisible();
});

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
const lost = [
  {
    what: 'Decline',
    tab: 'People',
    list: 'admin_requests',
    call: 'admin_decline_request',
    row: asker,
    own: 'a@example.com',
    after: '0 waiting',
    refused: 'Couldn’t do that one. Try again.',
    failure: /Couldn’t (do|decline)/,
    press: async (page: Page, panel: Locator) => {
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
    press: async (_page: Page, panel: Locator) => {
      await panel.getByRole('button', { name: 'Mark as fixed' }).click();
    },
  },
] as const;

for (const it of lost) {
  /** The section with its one row, and what the server holds of it. */
  const room = async (page: Page, reply: (route: Route) => unknown) => {
    await listed(page, true);
    const server = { done: false, unreadable: false };
    await page.route(`**/rest/v1/rpc/${it.list}`, (route) =>
      server.unreadable
        ? route.fulfill({ status: 500, json: { message: 'boom' } })
        : route.fulfill({ json: server.done ? [] : [it.row] }),
    );
    await page.route(`**/rest/v1/rpc/${it.call}`, async (route) => {
      await reply(route);
    });
    return server;
  };

  test(`a lost ${it.what} that did work is read again, not called a failure`, async ({ page }) => {
    const server = await room(page, (route) => {
      server.done = true;
      return route.abort();
    });
    const panel = await open(page, it.tab);
    await it.press(page, panel);
    await expect(panel.getByText(it.after)).toBeVisible();
    await expect(panel.getByText(it.failure)).toHaveCount(0);
  });

  for (const [how, unreadable] of [
    ['with the list unreadable too', true],
    ['with it still in the list', false],
  ] as const)
    test(`a lost ${it.what} ${how} says it may have worked`, async ({ page }) => {
      const server = await room(page, (route) => {
        server.unreadable = unreadable;
        return route.abort();
      });
      const panel = await open(page, it.tab);
      await it.press(page, panel);
      await expect(said(panel, MAYBE)).toBeVisible();
      await expect(panel.getByText(it.failure)).toHaveCount(0);
      await expect(panel.getByText(it.own)).toBeVisible();
    });

  test(`${it.what} that is never answered gives up, and says it may have worked`, async ({
    page,
  }) => {
    await room(page, never);
    await page.clock.install();
    const panel = await open(page, it.tab);
    const sent = page.waitForRequest(`**/rpc/${it.call}`);
    await it.press(page, panel);
    await sent;
    await page.clock.runFor(16_000);
    await expect(said(panel, MAYBE)).toBeVisible();
    await expect(panel.getByText(it.failure)).toHaveCount(0);
  });

  test(`a refused ${it.what} still reads as a refusal`, async ({ page }) => {
    await room(page, (route) =>
      route.fulfill({ status: 400, json: { code: 'P0001', message: 'no' } }),
    );
    const panel = await open(page, it.tab);
    await it.press(page, panel);
    await expect(panel.getByRole('alert').filter({ hasText: it.refused })).toBeVisible();
    await expect(panel.getByText(it.own)).toBeVisible();
  });
}

test('an answered Switch off, then Delete, read as before', async ({ page }) => {
  const server = await noaRoom(page);
  await page.route('**/api/admin', (route) => {
    const { action } = route.request().postDataJSON() as { action: string };
    if (action === 'delete') server.gone = true;
    else server.noa = { ...server.noa, banned: action === 'ban' };
    return route.fulfill({ json: { ok: true } });
  });
  const panel = await open(page, 'People');
  await openNoa(page, panel);
  await askSwitchOff(page);
  await expect(panel.getByText('Access is off.')).toBeVisible();
  await toList(page);
  await expect(noaRow(panel)).toContainText('Access off');
  await openNoa(page, panel);
  await askDelete(page, panel);
  await expect(panel.getByText('Deleted Noa.')).toBeVisible();
  await toList(page);
  await expect(panel.getByText('No players yet.')).toBeVisible();
});

for (const what of ['Switch off', 'Delete'] as const)
  test(`a refused ${what} still reads as a refusal, and the player stays`, async ({ page }) => {
    await noaRoom(page);
    await page.route('**/api/admin', (route) => route.fulfill({ status: 403, json: {} }));
    const panel = await open(page, 'People');
    await openNoa(page, panel);
    if (what === 'Delete') await askDelete(page, panel);
    else await askSwitchOff(page);
    await expect(panel.getByRole('alert')).toHaveText(
      'Couldn’t do that: this is an admin, or you.',
    );
    await toList(page);
    await expect(noaRow(panel)).toContainText(/Access on|\bOn\b/, { useInnerText: true });
    await expect(noaRow(panel)).not.toContainText(UNSURE, { useInnerText: true });
  });
