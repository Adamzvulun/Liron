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
    name: 'records that couldn’t be read',
    breaks: (page) =>
      page.route(`${FAKE_SUPABASE_URL}/rest/v1/profiles*`, (route) =>
        route.fulfill({ status: 500, json: { message: 'down' } }),
      ),
    path: '/market',
    alert: /Your records couldn’t be read/,
    warning: UNSAVED,
  },
];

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

const [screen, records] = WHERE as [Where, Where];

test('after a crash with a round unsaved, “Reload” says so and keeps the page, “Reload anyway” reloads', async ({
  page,
}) => {
  await arrive(page, screen, fail);
  await expect(page.getByText(ANY_WARNING)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText(SAFE);
  await reload(page).click();
  await expect(page.getByRole('alert').filter({ hasText: screen.warning })).toBeVisible();
  await expect(reload(page)).toBeFocused();
  await expect(page.getByText(SAFE)).toHaveCount(0);
  // A second press changes nothing.
  await reload(page).dblclick();
  expect(await stayed(page)).toBe(true);
  // From the keyboard, at once.
  await page.keyboard.press('Tab');
  await expect(anyway(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => stayed(page)).toBe(false);
});

test('records that couldn’t be read, with a round unsaved: “Reload” says so and offers no way past', async ({
  page,
}) => {
  await arrive(page, records, fail);
  await reload(page).click();
  await expect(page.getByRole('alert').filter({ hasText: records.warning })).toBeVisible();
  await expect(reload(page)).toBeFocused();
  // “Reload anyway” is only after a crash, where the player may not be able to play on.
  await expect(anyway(page)).toHaveCount(0);
  await reload(page).dblclick();
  expect(await stayed(page)).toBe(true);
});

test('with nothing unsaved, “Reload” loads the page afresh', async ({ page }) => {
  await arrive(page, screen, null);
  await reload(page).click();
  await expect.poll(() => stayed(page)).toBe(false);
});

/** The middle of a button, for a real tap where a finger would land. */
async function middle(button: Locator) {
  const box = await button.boundingBox();
  if (!box) throw new Error('no button to press');
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

test(
  'after a crash, “Reload anyway” still reloads, though not on a double tap’s second tap',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    const press = ([x, y]: readonly [number, number]) =>
      isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
    await arrive(page, screen, fail);
    // Where the two buttons are, before and after the warning.
    const first = await middle(reload(page));
    await press(first);
    const second = await middle(anyway(page));
    // Away and back inside the app: the same screen again, not yet warned.
    await go(page, '/');
    await go(page, screen.path);
    await expect(anyway(page)).toHaveCount(0);
    expect(await middle(reload(page))).toEqual(first);
    await press(first);
    await press(second);
    // A reload takes a moment to start: give it one before looking.
    await page.waitForTimeout(500);
    expect(await stayed(page)).toBe(true);
    await press(second);
    await expect.poll(() => stayed(page)).toBe(false);
  },
);

test('at 320 px with 200% text, the warning and both buttons are reachable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await arrive(page, screen, fail);
  // Twice the city's own 112.5%.
  await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
  await reload(page).click();
  await expect(reload(page)).toBeInViewport({ ratio: 1 });
  await reload(page).click({ trial: true });
  await anyway(page).click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-reload.png` });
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
