import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { drawing, fromTheSquare, turnsLate as drawingTurnsLate } from './opening.ts';

// A place whose code or answer never comes says so after 10 seconds, with a way to try again,
// instead of waiting for good in silence (#1204).

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const LATE = 'This is taking longer than it should.';

const rpc = (name: string) => `${FAKE_SUPABASE_URL}/rest/v1/rpc/${name}`;
const CODE = '**/assets/placeViews-*.js';
const STYLES = '**/assets/placeViews-*.css';
const ARENA_ANSWER = rpc('my_challenges');
const RECORDS = `${FAKE_SUPABASE_URL}/rest/v1/profiles*`;

/** Holds back every request for `url`, for good unless the test lets it through. */
async function holdBack(page: Page, url: string) {
  const waiting: Route[] = [];
  let through = false;
  await page.route(url, async (route) => {
    if (through) await route.fallback();
    else waiting.push(route);
  });
  const end = async (how: (route: Route) => Promise<void>) => {
    through = true;
    await Promise.all(waiting.splice(0).map(how));
  };
  return {
    asked: () => waiting.length,
    /** New requests get through; what was asked for already never arrives. */
    open: () => {
      through = true;
    },
    /** What was asked for arrives after all. */
    arrive: () => end((route) => route.fallback()),
    /** What was asked for fails after all. */
    fail: () => end((route) => route.fulfill({ status: 500, json: { message: 'down' } })),
  };
}

/** Signed in on a clock the test can move, walking to `path` with `url` held back. */
async function visit(page: Page, path: string, url: string) {
  const extras: Extras = { fellowship: { friends: [] } };
  if (path.startsWith('/house/visit/'))
    extras.fellowship = { friends: [friendCard(BASMA, 'Basma')] };
  await signedIn(page, [], [], null, [], extras);
  // After `signedIn`: the route added last is asked first.
  const hold = await holdBack(page, url);
  await page.clock.install();
  const records = page.waitForResponse(RECORDS);
  await fromTheSquare(page, path);
  // The wait that lasts has begun: the held thing was asked for, and the player's records are
  // in (a wait for them may come first, and its ten seconds are not these).
  await expect.poll(hold.asked, { intervals: [50] }).toBeGreaterThan(0);
  await records;
  return hold;
}

const again = (page: Page) => page.getByRole('button', { name: 'Try again' });
const lateStatus = (page: Page) => page.getByRole('status').filter({ hasText: LATE });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
/** Only the open Arena has this, for a player with no friends. */
const arenaOpen = (page: Page) => page.getByText(/Friends challenge each other here/);

/** Nothing more at 5 seconds, then by 11 the line and the button. The clock also runs by itself,
 * so the first step stays well short of 10 for a slow runner. */
async function turnsLate(page: Page) {
  await page.clock.runFor(5_000);
  await expect(page.getByText(LATE)).toHaveCount(0);
  await expect(again(page)).toHaveCount(0);
  await page.clock.runFor(6_000);
  await expect(lateStatus(page)).toHaveCount(1);
  await expect(again(page)).toBeVisible();
}

async function noLongerLate(page: Page) {
  await expect(page.getByText(LATE)).toHaveCount(0);
  await expect(again(page)).toHaveCount(0);
}

type Held = {
  name: string;
  path: string;
  held: string;
  /** Today's waiting words; none where today's screen shows no line while it waits. */
  words?: string;
  /** Only the open place has it. */
  opened: (page: Page) => ReturnType<Page['getByText']>;
};

const arena = { path: '/arena', words: 'Opening the gates…', opened: arenaOpen };
const friend = {
  path: `/house/visit/${BASMA}`,
  words: 'Knocking at the door…',
  opened: (page: Page) => page.getByRole('heading', { name: 'Basma’s house' }),
};
const house = {
  path: '/house',
  opened: (page: Page) => page.getByRole('button', { name: 'Decorate' }),
};
const market = {
  path: '/market',
  opened: (page: Page) => page.getByRole('heading', { name: 'Today’s wares' }),
};
const board = { path: '/notice-board' };

const HELD: Held[] = [
  { ...arena, name: 'the Arena, its answer', held: ARENA_ANSWER },
  { ...arena, name: 'the Arena, its code file', held: CODE },
  { ...arena, name: 'the Arena, its stylesheet', held: STYLES },
  { ...friend, name: 'a friend’s house, its code file', held: CODE },
  { ...friend, name: 'a friend’s house, its answer', held: rpc('home_of') },
  { ...house, name: 'Your House, its code file', held: CODE, words: 'Opening the doors…' },
  { ...house, name: 'Your House, its room', held: rpc('my_home') },
  {
    name: 'Your House from the corner, its room',
    path: '/house?view=corner',
    held: rpc('my_home'),
    words: 'Opening the doors…',
    opened: (page) => page.locator('.corner__scene'),
  },
  { ...market, name: 'the Market, its code file', held: CODE, words: 'Setting out the wares…' },
  {
    ...market,
    name: 'the Market, its answer',
    held: rpc('market_today'),
    words: 'Setting out the wares…',
  },
  {
    ...board,
    name: 'the Notice Board, its code file',
    held: CODE,
    opened: (page) => page.getByRole('heading', { name: 'Chests' }),
  },
  {
    ...board,
    name: 'the Notice Board, its answer',
    held: rpc('today_status'),
    opened: (page) => page.getByText(/^Daily goal /),
  },
];

test.describe('a place that keeps you waiting (#1204)', () => {
  for (const { name, path, held, words, opened } of HELD) {
    test(`${name} held back: says so after 10 seconds, and still opens`, async ({ page }) => {
      const hold = await visit(page, path, held);
      // React keeps the answer's line in the page, hidden, while the code's line stands in for it.
      await expect(
        words ? page.getByText(words).filter({ visible: true }) : title(page),
      ).toBeVisible();
      await turnsLate(page);
      if (words) await expect(lateStatus(page)).toContainText(words);
      // On the screen without scrolling; only the board's chests wait under what is already open.
      if (name !== 'the Notice Board, its code file') {
        await expect(lateStatus(page)).toBeInViewport({ ratio: 1 });
        await expect(again(page)).toBeInViewport({ ratio: 1 });
      }
      await hold.arrive();
      await expect(opened(page)).toBeVisible();
      await noLongerLate(page);
    });
  }

  // The player’s records are read before the square opens, so only a direct load can be kept
  // waiting for them, and that wait is the opening drawing’s (#1619).
  test('Your House, its records held back: the drawing says so after 10 seconds, and still opens', async ({
    page,
  }) => {
    await signedIn(page);
    const hold = await holdBack(page, RECORDS);
    await page.goto(house.path, { waitUntil: 'domcontentloaded' });
    await expect.poll(hold.asked).toBeGreaterThan(0);
    await drawingTurnsLate(page);
    await expect(drawing(page).getByRole('button', { name: 'Try again' })).toBeInViewport({
      ratio: 1,
    });
    await hold.arrive();
    await expect(house.opened(page)).toBeVisible();
    await noLongerLate(page);
  });

  // The room's box is taller than a short screen: the line can't wait under it.
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
  ] as const) {
    test(`the house’s room held at ${width}×${height}: the line and the button are on the screen`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'a computer’s and a turned phone’s windows; the phone’s own is above');
      await page.setViewportSize({ width, height });
      await visit(page, '/house', rpc('my_home'));
      await expect(title(page)).toBeVisible();
      await turnsLate(page);
      await expect(lateStatus(page)).toBeInViewport({ ratio: 1 });
      await expect(again(page)).toBeInViewport({ ratio: 1 });
    });
  }

  test('one status says it all; the button takes no focus, and Tab and Enter reach it', async ({
    page,
  }) => {
    const hold = await visit(page, '/arena', ARENA_ANSWER);
    await expect(title(page)).toBeFocused();
    const status = page.getByRole('status').filter({ hasText: 'Opening the gates…' });
    await expect(status).toHaveText('Opening the gates…');
    // Marked, to see that the same live region gets the line: a new one may not be read out.
    await status.evaluate((el) => el.setAttribute('data-first', 'yes'));
    await turnsLate(page);
    await expect(status).toHaveCount(1);
    await expect(status).toHaveText(
      /^Opening the gates…\s*This is taking longer than it should\.$/,
    );
    await expect(status).toHaveAttribute('data-first', 'yes');
    await expect(status.getByRole('button')).toHaveCount(0);
    await expect(title(page)).toBeFocused();

    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);

    await page.keyboard.press('Tab');
    await expect(again(page)).toBeFocused();
    hold.open();
    await page.keyboard.press('Enter');
    await expect(arenaOpen(page)).toBeVisible();
    await noLongerLate(page);
  });

  test('“Try again” loads the page afresh, and the Arena opens', async ({ page }) => {
    const hold = await visit(page, '/arena', ARENA_ANSWER);
    await expect(page.getByText('Opening the gates…')).toBeVisible();
    await turnsLate(page);
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    hold.open();
    await again(page).click();
    await expect(arenaOpen(page)).toBeVisible();
    expect(await page.evaluate(() => 'stayed' in window)).toBe(false);
    await noLongerLate(page);
  });

  test('leaving and coming back starts the wait over; an answer in time says nothing', async ({
    page,
  }) => {
    const hold = await visit(page, '/arena', ARENA_ANSWER);
    await expect(page.getByText('Opening the gates…')).toBeVisible();
    await turnsLate(page);
    const back = page.getByRole('link', { name: 'Back to the square' });
    await back.click();
    await expect(page).toHaveURL(/\/$/);
    await noLongerLate(page);
    await page.goBack();
    await expect(page.getByText('Opening the gates…')).toBeVisible();
    await turnsLate(page);
    await back.click();
    await expect(page).toHaveURL(/\/$/);
    hold.open();
    await page.goBack();
    await expect(arenaOpen(page)).toBeVisible();
    await page.clock.runFor(11_000);
    await noLongerLate(page);
  });

  test('an answer that fails after the line says so, and the line goes', async ({ page }) => {
    const hold = await visit(page, '/arena', ARENA_ANSWER);
    await expect(page.getByText('Opening the gates…')).toBeVisible();
    await turnsLate(page);
    await hold.fail();
    await expect(page.getByRole('alert')).toContainText('The Arena’s records couldn’t be read.');
    // The line and its button are gone; the one “Try again” is the failed card’s own (#1311).
    await expect(page.getByText(LATE)).toHaveCount(0);
    await expect(page.locator('.place-wait')).toHaveCount(0);
    await expect(again(page)).toHaveCount(1);
    await expect(page.getByRole('alert').getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('at 320 px with 200% text, nothing scrolls sideways and the button is whole', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await visit(page, '/arena', ARENA_ANSWER);
    await expect(page.getByText('Opening the gates…')).toBeVisible();
    // Twice the city's own 112.5%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
    await turnsLate(page);
    await again(page).scrollIntoViewIfNeeded();
    await expect(again(page)).toBeInViewport({ ratio: 1 });
    expect(
      await again(page).evaluate(
        (el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
      ),
    ).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
  });

  // The corner view is a fixed screen: its late box has to scroll by itself.
  test('the corner view at 320 px with 200% text: the button and the way back are reachable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const hold = await visit(page, '/house?view=corner', rpc('my_home'));
    await expect(page.getByText('Opening the doors…')).toBeVisible();
    await turnsLate(page);
    // The longest it gets: the line with the sentence about unsaved progress, as after a press.
    await lateStatus(page).evaluate((el) =>
      el.append(
        ' Your progress isn’t all saved yet, and reloading now would lose it. Go back to the square and finish a lesson in the Signal Tower and one in the Caravanserai to save it.',
      ),
    );
    // At the common text size that sentence put the button under the strip, which lets presses
    // through, so a press wouldn't tell.
    await expect(again(page)).toBeInViewport({ ratio: 1 });
    // Unseen rather than hidden, so its lines are still read out.
    const strip = page.locator('.corner__bar');
    await expect(strip).toHaveCSS('opacity', '0');
    await again(page).click({ trial: true });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
    await page.getByRole('link', { name: 'Back to the square' }).click({ trial: true });
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    hold.open();
    await again(page).click({ timeout: 5_000 });
    await expect(page.locator('.corner__scene')).toBeVisible();
    await expect(strip).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => 'stayed' in window)).toBe(false);
  });

  test('the corner view, unread and without its pictures, at 200% text: one way to reload, uncovered', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 839 });
    await signedIn(page);
    await page.route(rpc('my_home'), (route) => route.fulfill({ status: 500, json: {} }));
    // Never answered.
    await page.route('**/assets/{walls,floor}-*.avif', () => {});
    await page.clock.install();
    await page.goto('/house?view=corner', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('alert')).toContainText('Your room couldn’t be loaded');
    await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
    await page.clock.runFor(11_000);
    const ways = page.getByRole('button', { name: /^(Reload|Try again)$/ });
    await expect(ways).toHaveCount(1);
    await expect(ways).toBeInViewport({ ratio: 1 });
    // A trial click fails if anything lies over it.
    await ways.click({ trial: true, timeout: 5_000 });
    await page.getByRole('link', { name: 'Back to the square' }).click({ trial: true });
  });
});
