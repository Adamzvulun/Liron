import type { Locator, Page, Route } from '@playwright/test';
import { expect, expectCrash, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, pathWord, signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { expectFailedCard, tryAgain } from './failed-card.ts';
import { tipId } from '../../src/subjects/arabic/chat/innChat.ts';
import { cantKeep } from './cant-keep.ts';

// A round that didn’t reach the database, and that the device can’t keep, is held only by the page:
// none of the
// "Reload" buttons drops it without saying so first (#1224), and a screen that couldn't load
// reads again without loading the page (#1311).

// What the warnings are about: a round the device can’t keep (#1698). A kept one is below.
test.beforeEach(async ({ page }, info) => {
  if (!info.title.startsWith('a kept round')) await cantKeep(page);
});

const rpc = (name: string) => `${FAKE_SUPABASE_URL}/rest/v1/rpc/${name}`;
const MORSE = { unlocked: 2, met: ['K', 'M'], runs: 1 };
const ANY_WARNING = /Your progress isn’t all saved yet/;
const UNSAVED =
  /Your progress isn’t all saved yet, and reloading now would lose it\. Go back to the square and finish a lesson in the Signal Tower to save it\./;
const SAFE = 'Your saved progress is safe.';

const reload = (page: Page) => page.getByRole('button', { name: 'Reload', exact: true });
const anyway = (page: Page) => page.getByRole('button', { name: 'Reload anyway' });
/** Whether this is still the page that was marked: a reload makes a new one. */
const stayed = (page: Page) =>
  // Mid-reload there is no page to ask: neither answer yet, so a poll looks again.
  page.evaluate(() => 'stayed' in window).catch(() => null);

type Where = {
  name: string;
  /** Makes it fail to open. */
  breaks: (page: Page) => Promise<unknown>;
  path: string;
  alert: RegExp;
  warning: RegExp | string;
  crash?: boolean;
};

const WHERE: Where[] = [
  {
    name: 'a screen that crashed',
    breaks: (page) => page.route('**/assets/Guidebook-*.js', (route) => route.abort()),
    path: '/guidebook',
    alert: /Something went wrong on this screen/,
    warning: UNSAVED,
    crash: true,
  },
  {
    name: 'a part of a screen that didn’t load',
    breaks: (page) => page.route('**/assets/placeViews-*.js', (route) => route.abort()),
    path: '/market',
    alert: /This place couldn’t open/,
    warning: UNSAVED,
    crash: true,
  },
  {
    name: 'records that couldn’t be read',
    breaks: (page) =>
      page.route(`${FAKE_SUPABASE_URL}/rest/v1/profiles*`, (route) =>
        route.fulfill({ status: 500, json: { message: 'down' } }),
      ),
    path: '/market',
    alert: /Your records couldn’t be read/,
    warning: UNSAVED,
  },
  {
    name: 'the corner’s room that couldn’t be read',
    breaks: (page) =>
      page.route(rpc('my_home'), (route) => route.fulfill({ status: 500, json: {} })),
    path: '/house?view=corner',
    alert: /Your room couldn’t be loaded/,
    warning: UNSAVED,
  },
];

/** How far a focused button’s ring stays inside the square’s board, on its tightest side. */
const ringRoom = (button: Locator) =>
  button.evaluate((el) => {
    const ring = getComputedStyle(el);
    const reach = parseFloat(ring.outlineWidth) + parseFloat(ring.outlineOffset);
    const board = el.closest('.square-next') as HTMLElement;
    const edge = getComputedStyle(board);
    const b = el.getBoundingClientRect();
    const o = board.getBoundingClientRect();
    return (
      Math.min(
        b.left - o.left - parseFloat(edge.borderLeftWidth),
        o.right - parseFloat(edge.borderRightWidth) - b.right,
        b.top - o.top - parseFloat(edge.borderTopWidth),
        o.bottom - parseFloat(edge.borderBottomWidth) - b.bottom,
      ) -
      reach +
      // Half a pixel of rounding.
      0.5
    );
  });

/** Changes screen as the app does, without loading the page again. */
const go = (page: Page, path: string) =>
  page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

/** Plays a short round in the Signal Tower, whose save goes to `save`. */
async function playRound(page: Page, save: (route: Route) => unknown) {
  await page.route(rpc('save_session_on'), save);
  // These tests are about the save, not the sound: with none the run ends at once, as the app
  // does for a browser that refuses it (1.2 s), instead of sitting through 4 s of Morse.
  await page.addInitScript(() => {
    AudioContext.prototype.createOscillator = () => {
      throw new Error('no sound in this test');
    };
  });
  await page.goto('/signal-tower?open=koch&run=short');
  await playShortRound(page);
}

/** Begins the lesson that is open; returns once its short run’s save is on its way. */
async function playShortRound(page: Page) {
  const sent = page.waitForRequest(rpc('save_session_on'), { timeout: 20_000 });
  await page.getByRole('button', { name: 'Begin' }).click();
  await sent;
}

/**
 * What a guest of the house has, with one phrase of the Coach's due. A second one comes due when
 * the returned function is called.
 */
async function coachGuest(page: Page) {
  const tips = [
    { said: 'نعم أريد قهوة', better: 'آه بدّي قهوة', why: 'Formal.' },
    { said: 'شكرا', better: 'شكرًا كتير', why: 'Warmer.' },
  ].map((tip) => ({ ...tip, id: tipId(tip.better) }));
  const chat = { name: 'Adam', told: {}, chats: 1, tips };
  const state = { ...MORSE, lesson: 8, done: true, guest: true, ranks: ['guest'], chat };
  await signedIn(page, [], [], state, [pathWord(2, 'قهوة', 'coffee')]);
  let due = tips[0]?.id;
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/review_cards*`, (route) =>
    route.fulfill({ json: [{ item_id: due, due: '2026-01-01T00:00:00Z' }] }),
  );
  return () => {
    due = tips[1]?.id;
  };
}

/** A Caravanserai round from the table's chat; returns once its save is on its way. */
async function coachRound(page: Page) {
  await page.getByRole('button', { name: 'The Coach’s phrases · 1' }).click();
  await page.getByRole('button', { name: 'Show' }).click();
  const sent = page.waitForRequest(rpc('save_session_on'));
  await page.getByRole('button', { name: 'I had it' }).click();
  await sent;
}

/** A round played (or not), then `where` fails to open. */
async function arrive(page: Page, where: Where, save: ((route: Route) => unknown) | null) {
  if (where.crash) expectCrash();
  await signedIn(page, [], [], MORSE);
  await where.breaks(page);
  if (save) await playRound(page, save);
  else await page.goto('/');
  // The tab reloads itself once for a file that didn't come (#990): say it just did.
  await page.evaluate(() => sessionStorage.setItem('waymark:reloaded-at', String(Date.now())));
  await go(page, where.path);
  await expect(page.getByRole('alert').filter({ hasText: where.alert })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { stayed: true }));
}

const fail = (route: Route) => route.abort();

for (const where of WHERE) {
  test.describe(where.name, () => {
    test('with a round unsaved, “Reload” says so and keeps the page', async ({ page }) => {
      await arrive(page, where, fail);
      await expect(page.getByText(ANY_WARNING)).toHaveCount(0);
      if (where.crash) await expect(page.getByRole('alert')).toContainText(SAFE);
      await reload(page).click();
      await expect(page.getByRole('alert').filter({ hasText: where.warning })).toBeVisible();
      await expect(reload(page)).toBeFocused();
      await expect(page.getByText(SAFE)).toHaveCount(0);
      expect(await stayed(page)).toBe(true);
      // Only after a crash, where the player may not be able to play on.
      await expect(anyway(page)).toHaveCount(where.crash ? 1 : 0);
      // A second press changes nothing.
      await reload(page).dblclick();
      expect(await stayed(page)).toBe(true);
    });

    test('with nothing unsaved, “Reload” loads the page afresh', async ({ page }) => {
      await arrive(page, where, null);
      await reload(page).click();
      await expect.poll(() => stayed(page)).toBe(false);
    });
  });
}

const [screen, part] = WHERE as [Where, Where];

/** The middle of a button, for a real tap where a finger would land. */
async function middle(button: Locator) {
  const box = await button.boundingBox();
  if (!box) throw new Error('no button to press');
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

test('after a crash, “Reload anyway” still reloads, though not on a double tap’s second tap', async ({
  page,
  isMobile,
}) => {
  const press = ([x, y]: readonly [number, number]) =>
    isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  await arrive(page, part, fail);
  // Where the two buttons are, before and after the warning.
  const first = await middle(reload(page));
  await press(first);
  const second = await middle(anyway(page));
  // Away and back inside the app: the same screen again, not yet warned.
  await go(page, '/');
  await go(page, part.path);
  await expect(anyway(page)).toHaveCount(0);
  expect(await middle(reload(page))).toEqual(first);
  await press(first);
  await press(second);
  // A reload takes a moment to start: give it one before looking.
  await page.waitForTimeout(500);
  expect(await stayed(page)).toBe(true);
  await press(second);
  await expect.poll(() => stayed(page)).toBe(false);
});

test('a save that gets through takes the warning away, and the keyboard goes to “Reload”', async ({
  page,
}) => {
  const held: Route[] = [];
  await arrive(page, part, (route) => held.push(route));
  await reload(page).click();
  await anyway(page).focus();
  await held[0]?.fallback();
  await expect(anyway(page)).toHaveCount(0);
  await expect(page.getByText(ANY_WARNING)).toHaveCount(0);
  await expect(reload(page)).toBeFocused();
});

test('at 320 px with 200% text, the warning and both buttons are reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const where of [screen, WHERE[3] as Where]) {
    await arrive(page, where, fail);
    // Twice the city's own 112.5%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
    await reload(page).click();
    await expect(reload(page)).toBeInViewport({ ratio: 1 });
    await reload(page).click({ trial: true });
    if (where.crash) await anyway(page).click({ trial: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    if (process.env.SHOT)
      await page.screenshot({ path: `${process.env.SHOT}-${where.path.slice(1, 4)}.png` });
    await page.unrouteAll();
  }
});

test('on the square at 320 px with 200% text, a warning for two halls leaves the dock and Reload in reach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await coachGuest(page);
  await playRound(page, fail);
  // The Tower's state gets through, its round doesn't: the square can't read it from memory.
  await go(page, '/');
  await go(page, '/signal-tower');
  await page.getByRole('button', { name: /^Your rank:/ }).click();
  const saved = page.waitForResponse(rpc('save_state_on'));
  await page.getByRole('button', { name: '18', exact: true }).click();
  await (await saved).finished();
  // The Caravanserai: a phrase of the Coach's, which saves no state.
  await go(page, '/caravanserai?open=chat');
  await coachRound(page);
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/subject_progress*`, (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await go(page, '/');
  const unread = page.getByText('Your records couldn’t be read. Check your connection.');
  await expect(unread).toBeVisible();
  // Twice the city's own 112.5%.
  await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
  await reload(page).click();
  await expect(page.getByText(/in the Signal Tower and one in the Caravanserai/)).toBeVisible();
  const dock = page.locator('.city__dockitem');
  for (const button of [
    reload(page),
    dock.filter({ hasText: 'Tower' }),
    dock.filter({ hasText: 'Khan' }),
  ]) {
    // Looked at first: a trial click would scroll a hidden box to reach it.
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click({ trial: true });
  }
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-square.png` });
  // The focus ring stays inside what the board shows.
  expect(await ringRoom(reload(page))).toBeGreaterThanOrEqual(0);
  // The words scrolled off above come back from the keyboard.
  await expect(unread).not.toBeInViewport({ ratio: 1 });
  await reload(page).press('Home');
  await expect(unread).toBeInViewport({ ratio: 1 });
  // The key scrolls smoothly: let it finish before moving on.
  const board = page.locator('.square-next');
  await expect.poll(() => board.evaluate((el) => el.scrollTop)).toBe(0);
  // And back to Reload from up there: scrolled to it, ring and all.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(reload(page)).toBeFocused();
  await expect.poll(() => ringRoom(reload(page))).toBeGreaterThanOrEqual(0);
});

test('“Reload anyway” works from the keyboard at once', async ({ page }) => {
  await arrive(page, part, fail);
  await reload(page).press('Enter');
  await page.keyboard.press('Tab');
  await expect(anyway(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => stayed(page)).toBe(false);
});

const toSquare = (page: Page) =>
  page.getByRole('link', { name: 'Back to the square', exact: true });
const crashed = (page: Page) => page.getByRole('heading', { name: /Something went wrong/ });

test('the crashed screen’s way to the square keeps the unsaved round, which the next one sends', async ({
  page,
}) => {
  const sent: string[] = [];
  let down = true;
  await arrive(page, screen, (route) => {
    sent.push((route.request().postDataJSON() as SaveSessionArgs).p_session);
    return down ? route.abort() : route.fallback();
  });
  await toSquare(page).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(crashed(page)).toHaveCount(0);
  expect(await stayed(page)).toBe(true);
  // The square works: its way into the tower opens it.
  await page.getByRole('link', { name: 'Signal Tower: Morse code by sound and light' }).click();
  await expect(page).toHaveURL(/\/signal-tower$/);
  down = false;
  await go(page, '/');
  await go(page, '/signal-tower?open=koch&run=short');
  await playShortRound(page);
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[1]).toBe(sent[0]);
  expect(sent[2]).not.toBe(sent[0]);
  expect(await stayed(page)).toBe(true);
});

test('with nothing unsaved, the crashed screen’s way to the square loads the page afresh', async ({
  page,
}) => {
  await arrive(page, screen, null);
  await toSquare(page).click();
  await expect.poll(() => stayed(page)).toBe(false);
  await expect(page).toHaveURL(/\/$/);
});

test('after one crashed screen, the square leads to another screen that draws', async ({
  page,
}) => {
  await arrive(page, screen, fail);
  await toSquare(page).click();
  await go(page, '/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(crashed(page)).toHaveCount(0);
  expect(await stayed(page)).toBe(true);
});

test('Back from a crashed screen to another of its kind finds that one drawing', async ({
  page,
}) => {
  expectCrash();
  await signedIn(page);
  await screen.breaks(page);
  await page.goto('/settings');
  const settings = page.getByRole('heading', { level: 1, name: 'Settings' });
  await expect(settings).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('waymark:reloaded-at', String(Date.now())));
  await go(page, screen.path);
  await expect(crashed(page)).toBeVisible();
  await page.goBack();
  await expect(settings).toBeVisible();
});

/** The place opened again inside the app: the same failed screen, not yet warned. */
async function again(page: Page, where: Where) {
  await go(page, '/');
  await go(page, where.path);
  await expect(anyway(page)).toHaveCount(0);
  await expect(reload(page)).toBeVisible();
}

async function boxOf(button: Locator) {
  const box = await button.boundingBox();
  if (!box) throw new Error('no button to measure');
  return box;
}

for (const where of [screen, part]) {
  test(`${where.name}: “Reload anyway” never comes up where “Reload” was, and stands clear of it`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await arrive(page, where, fail);
    for (const [width, text] of [
      [1280, 100],
      [1920, 100],
      [1024, 100],
      [768, 100],
      [375, 100],
      [320, 100],
      [375, 200],
      [320, 200],
    ] as const) {
      await page.setViewportSize({ width, height: 720 });
      // Twice the city's own 112.5%.
      const style =
        text === 200
          ? await page.addStyleTag({ content: ':root { font-size: 225% !important; }' })
          : null;
      // A crashed screen has no way in again but loading it: inside the app, away and back.
      await again(page, where);
      // The press mustn't be what scrolls it: measure where the pointer will be.
      await reload(page).scrollIntoViewIfNeeded();
      const before = await boxOf(reload(page));
      await reload(page).click();
      const second = await boxOf(anyway(page));
      const first = await boxOf(reload(page));
      const at = `${width} px at ${text}%`;
      expect(
        second.x < before.x + before.width &&
          before.x < second.x + second.width &&
          second.y < before.y + before.height &&
          before.y < second.y + second.height,
        `under the pointer at ${at}`,
      ).toBe(false);
      expect(second.y - (first.y + first.height), `gap at ${at}`).toBeGreaterThanOrEqual(8);
      await style?.evaluate((el) => el.parentNode?.removeChild(el));
    }
  });
}

const TOWER_UNREAD = 'The tower’s records couldn’t be read.';

/** While `down()`, the database answers no read. */
const readsFail = (page: Page, down: () => boolean) =>
  page.route(`${FAKE_SUPABASE_URL}/rest/v1/**`, (route) =>
    down() && route.request().method() === 'GET'
      ? route.fulfill({ status: 500, json: { message: 'down' } })
      : route.fallback(),
  );

test('the Signal Tower that couldn’t be read twice warns before a reload, and “Try again” keeps the round', async ({
  page,
}) => {
  let offline = false;
  const tried: string[] = [];
  const received: string[] = [];
  const session = (body: unknown) => (body as SaveSessionArgs).p_session;
  page.on('requestfinished', (r) => {
    if (r.url() === rpc('save_session_on')) received.push(session(r.postDataJSON()));
  });
  await signedIn(page, [], [], MORSE);
  await readsFail(page, () => offline);
  let saveDown = true;
  await playRound(page, (route) => {
    tried.push(session(route.request().postDataJSON()));
    return saveDown ? route.abort() : route.fallback();
  });
  offline = true;
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  await page.getByRole('button', { name: '← Tower hall' }).click();
  await expectFailedCard(page, TOWER_UNREAD);
  await expect(reload(page)).toHaveCount(0);

  // Still off: the card comes back, now with “Reload”, which says what it would cost.
  await tryAgain(page).click();
  await expect(reload(page)).toBeVisible();
  await expectFailedCard(page, TOWER_UNREAD);
  await reload(page).click();
  await expect(page.getByRole('alert').filter({ hasText: TOWER_UNREAD })).toContainText(
    ANY_WARNING,
  );
  await expect(anyway(page)).toHaveCount(0);
  expect(await stayed(page)).toBe(true);

  offline = false;
  saveDown = false;
  await tryAgain(page).click();
  await page
    .getByRole('tabpanel')
    .getByRole('button', { name: /^Lessons/ })
    .click();
  await playShortRound(page);
  // The round that was waiting, then the new one: each received once.
  await expect.poll(() => received.length).toBe(2);
  expect(received[0]).toBe(tried[0]);
  expect(received[1]).not.toBe(tried[0]);
  expect(await stayed(page)).toBe(true);
});

test('“Try again” opens the innkeeper’s table after its sentences didn’t load, and keeps the round', async ({
  page,
}) => {
  const tried: string[] = [];
  const received: string[] = [];
  const session = (body: unknown) => (body as SaveSessionArgs).p_session;
  page.on('requestfinished', (r) => {
    if (r.url() === rpc('save_session_on')) received.push(session(r.postDataJSON()));
  });
  const nextPhraseDue = await coachGuest(page);
  let saveDown = true;
  await page.route(rpc('save_session_on'), (route) => {
    tried.push(session(route.request().postDataJSON()));
    return saveDown ? route.abort() : route.fallback();
  });
  await page.goto('/caravanserai?open=chat');
  await coachRound(page);
  await page.evaluate(() => Object.assign(window, { stayed: true }));

  const sentences = '**/assets/ownSentences-*.js*';
  await page.route(sentences, fail);
  const table = page.getByRole('button', { name: /^The innkeeper’s table/ });
  await page.getByRole('button', { name: '← Caravanserai' }).click();
  await table.click();
  await expectFailedCard(page, 'The innkeeper’s table couldn’t load.');

  await page.unroute(sentences);
  await tryAgain(page).click();
  await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible();
  expect(await stayed(page)).toBe(true);

  saveDown = false;
  // The phrase whose review waits isn't offered again (#1335): another has come due.
  nextPhraseDue();
  await page.getByRole('button', { name: 'Sit and talk' }).click();
  await coachRound(page);
  // The round that was waiting, then the new one: each received once.
  await expect.poll(() => received.length).toBe(2);
  expect(received[0]).toBe(tried[0]);
  expect(received[1]).not.toBe(tried[0]);
  expect(await stayed(page)).toBe(true);
});

/** Something on the screen has the keyboard, not the page itself. */
const focusInSight = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => {
        const e = document.activeElement;
        if (!e || e === document.body) return 'on the page itself';
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top < innerHeight && r.bottom > 0
          ? 'in sight'
          : 'out of sight';
      }),
    )
    .toBe('in sight');

/** Tabs on until `button` has the keyboard. */
async function tabTo(page: Page, button: Locator) {
  await expect(button).toBeVisible();
  for (let i = 0; i < 8; i++) {
    if (await button.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(button).toBeFocused();
}

test('by keyboard, a station that couldn’t be read is tried again twice without losing your place', async ({
  page,
}) => {
  let offline = false;
  // While set, a read waits for it: the second try's answer comes after the card has gone.
  let gate: Promise<void> | null = null;
  await signedIn(page, [], [], MORSE);
  await readsFail(page, () => offline);
  // Every read waits, so none fails ahead of the others and takes the waiting line with it.
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/**`, async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto('/signal-tower');
  const sign = page.getByRole('tabpanel').getByRole('button', { name: /^Lessons/ });
  await expect(sign).toBeVisible();
  offline = true;
  await sign.focus();
  // A player gets there by a key (Tab), which ends the guard against a doubled press.
  await page.keyboard.press('Shift');
  await page.keyboard.press('Enter');
  await expectFailedCard(page, TOWER_UNREAD);
  await focusInSight(page);

  await tabTo(page, tryAgain(page));
  let answer = () => {};
  gate = new Promise((resolve) => (answer = resolve));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Lighting the lamps…')).toBeVisible();
  answer();
  await expect(reload(page)).toBeVisible();
  // On the card that came back.
  const card = page.getByRole('alert').filter({ hasText: TOWER_UNREAD });
  await expect
    .poll(() =>
      card.evaluate((el) => {
        const at = document.activeElement;
        if (!at || at === document.body || at.tagName === 'MAIN') return false;
        return el.contains(at) || at.contains(el);
      }),
    )
    .toBe(true);

  await tabTo(page, tryAgain(page));
  offline = false;
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Begin' })).toBeVisible();
  await focusInSight(page);
});

// The corner view's strip under the room is small at large text: the warning starts in sight,
// and “Reload” has a place of its own under it.
for (const [width, height] of [
  [320, 568],
  [320, 400],
  [568, 320],
] as const)
  test(`at ${width}x${height}, text at 200%, the corner’s warning starts in sight, “Reload” covers none of it and the list opens in sight (#1332)`, async ({
    page,
    isMobile,
  }) => {
    await page.setViewportSize({ width, height });
    const room = WHERE.find((w) => w.path === '/house?view=corner') as Where;
    await arrive(page, room, fail);
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await reload(page).click();
    await expect(page.getByRole('alert').filter({ hasText: ANY_WARNING })).toBeVisible();
    const off = () =>
      page.locator('.corner__failed').evaluate((line) => {
        const strip = (line.parentElement as HTMLElement).getBoundingClientRect();
        const words = 'Your progress';
        const texts = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        for (let text = texts.nextNode(); text; text = texts.nextNode()) {
          const at = text.textContent?.indexOf(words) ?? -1;
          if (at < 0) continue;
          const range = document.createRange();
          range.setStart(text, at);
          range.setEnd(text, at + words.length);
          const r = range.getBoundingClientRect();
          // Pixels above or below the strip that scrolls.
          return Math.max(0, strip.top - r.top, r.bottom - strip.bottom);
        }
        return NaN;
      });
    await expect.poll(off).toBeLessThan(1);
    // And the button with it, under the strip the words scroll in, so it lies over none of them.
    await expect(reload(page)).toBeInViewport({ ratio: 1 });
    const lap = await reload(page).evaluate(
      (button) =>
        (document.querySelector('.corner__foot') as HTMLElement).getBoundingClientRect().bottom -
        button.getBoundingClientRect().top,
    );
    expect(lap).toBeLessThan(1);
    await reload(page).click({ trial: true });

    // The list opens under the strip’s edge: it brings its first thing into sight.
    const list = page.getByRole('button', { name: 'In this room' });
    const first = page
      .getByRole('navigation', { name: 'In this room' })
      .getByRole('button')
      .first();
    // An unread room lists only its openers, and a two-line one (106px) is taller than the strip at
    // 320 wide: it starts in sight with every word whole, and where it fits it is whole (#1387).
    const firstInSight = async () => {
      await expect
        .poll(() =>
          first.evaluate((item) => {
            const strip = (item.closest('.corner__foot') as HTMLElement).getBoundingClientRect();
            const words = document.createRange();
            words.selectNodeContents(item);
            // Pixels above or below the strip that scrolls.
            return Math.max(
              0,
              strip.top - item.getBoundingClientRect().top,
              words.getBoundingClientRect().bottom - strip.bottom,
            );
          }),
        )
        .toBeLessThan(1);
      // Narrower, the strip itself must be on the screen: most of the item is.
      await expect(first).toBeInViewport({ ratio: width > height ? 1 : 0.8 });
    };
    await (isMobile ? list.tap() : list.click());
    await firstInSight();
    if (process.env.SHOT)
      await page.screenshot({ path: `${process.env.SHOT}-list-${width}x${height}.png` });
    await (isMobile ? list.tap() : list.click());
    await list.press('Enter');
    await firstInSight();
  });

test('a kept round doesn’t stand in a reload’s way, and goes out after it', async ({ page }) => {
  let saveDown = true;
  const received: unknown[] = [];
  page.on('requestfinished', (r) => {
    if (r.url() === rpc('save_session_on')) received.push(r.postDataJSON());
  });
  await signedIn(page, [], [], MORSE);
  await playRound(page, (route) => (saveDown ? route.abort() : route.fallback()));
  await expect(page.getByRole('alert')).toContainText('It’s kept on this device');
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  await page.route(rpc('my_home'), (route) => route.fulfill({ status: 500, json: {} }));
  saveDown = false;
  // Reloading goes ahead with no warning, and the next visit sends the round.
  await page.goto('/house?view=corner');
  await reload(page).click();
  await expect.poll(() => stayed(page)).not.toBe(true);
  await expect.poll(() => received.length).toBe(1);
});

test('a kept round: “Try again” from the keyboard leaves the focus on the line that says so', async ({
  page,
}) => {
  let saveDown = true;
  await signedIn(page, [], [], MORSE);
  await playRound(page, (route) => (saveDown ? route.abort() : route.fallback()));
  const again = page.getByRole('button', { name: 'Try again', exact: true });
  await expect(page.getByRole('alert')).toContainText('It’s kept on this device');
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-kept.png` });
  saveDown = false;
  await again.press('Enter');
  const saved = page.getByRole('status').filter({ hasText: 'It’s saved now.' });
  await expect(saved).toBeFocused();
  await expect(again).toHaveCount(0);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-saved.png` });
});
