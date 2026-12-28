import type { Page } from '@playwright/test';
import { expect, expectCrash, test } from './fixtures.ts';
import { safari } from './engine.ts';
import {
  emailLinkFragment,
  FAKE_SUPABASE_URL,
  fakeSession,
  fakeSupabase,
  friendCard,
  signedIn,
} from './fake-supabase.ts';
import {
  drawing,
  GATES,
  hasLeft,
  hold,
  isUp,
  keyboardStaysOut,
  LATE,
  openBehindIt,
  readOut,
  seen,
  skipTo,
  turnsLate,
  watch,
} from './opening.ts';

// One loading screen on every other link (#1620, ask #1599): the drawing stays until the first
// page's own content is there, so no second waiting line shows between.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const INVITE = 'ab'.repeat(32);
const rest = (path: string) => `${FAKE_SUPABASE_URL}/rest/v1/${path}`;
const rpc = (name: string) => rest(`rpc/${name}`);
const chunk = (name: string) => `**/assets/${name}-*.js`;

const member = (page: Page) =>
  signedIn(page, [], [], null, [], { fellowship: { friends: [friendCard(BASMA, 'Basma')] } });
const stranger = async (page: Page) => {
  await fakeSupabase(page);
  await page.route('**/api/join', (route) => route.fulfill({ json: { open: true } }));
};

interface Link {
  name: string;
  path: string;
  signedOut?: true;
  /** The file the page's code is in, and the line the app shows today while it comes. */
  code?: [url: string, words: string];
  /** The first answer the page waits for, and the line shown meanwhile. */
  answer?: [url: string, words: string];
  content: (page: Page) => ReturnType<Page['locator']>;
}

const heading = (name: string | RegExp) => (page: Page) => page.getByRole('heading', { name });
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const records = rest('subject_progress*');

const LINKS: Link[] = [
  {
    name: 'a lesson link',
    path: '/signal-tower?open=koch',
    code: [chunk('TowerHall'), 'Opening the doors…'],
    answer: [records, 'Lighting the lamps…'],
    content: heading('Hear K and M'),
  },
  {
    name: 'the Signal Tower',
    path: '/signal-tower',
    code: [chunk('TowerHall'), 'Opening the doors…'],
    answer: [records, 'Lighting the lamps…'],
    content: rooms,
  },
  {
    name: 'the Caravanserai',
    path: '/caravanserai',
    code: [chunk('Caravanserai'), 'Opening the doors…'],
    answer: [records, 'Lighting the lamps…'],
    content: rooms,
  },
  {
    name: 'the Market',
    path: '/market',
    code: [chunk('placeViews'), 'Setting out the wares…'],
    answer: [rpc('market_today'), 'Setting out the wares…'],
    content: heading('Today’s wares'),
  },
  {
    name: 'Your House',
    path: '/house',
    code: [chunk('placeViews'), 'Opening the doors…'],
    answer: [rpc('my_home'), 'Opening the doors…'],
    content: (page) => page.getByRole('button', { name: 'Decorate' }),
  },
  {
    name: 'the Arena',
    path: '/arena',
    code: [chunk('placeViews'), GATES],
    answer: [rpc('my_challenges'), GATES],
    content: (page) => page.getByText(/Friends challenge each other here/),
  },
  {
    name: 'the Notice Board',
    path: '/notice-board',
    code: [chunk('placeViews'), 'Reading the notices…'],
    answer: [rpc('today_status'), 'Reading the notices…'],
    // Its quests are in the app itself; the chests come with the code.
    content: heading('Chests'),
  },
  {
    name: 'a friend’s house',
    path: `/house/visit/${BASMA}`,
    code: [chunk('placeViews'), 'Knocking at the door…'],
    answer: [rpc('home_of'), 'Knocking at the door…'],
    content: heading('Basma’s house'),
  },
  {
    name: 'the Guidebook',
    path: '/guidebook',
    // Nothing stands in the page while this one comes.
    code: [chunk('Guidebook'), ''],
    content: heading('The city'),
  },
  {
    name: 'a link to a guild’s page',
    path: '/guidebook?page=guild-morse',
    code: [chunk('guide'), 'Opening the doors…'],
    content: heading('The Signal Tower'),
  },
  {
    name: 'sign-in',
    path: '/login',
    signedOut: true,
    code: [chunk('AuthScreens'), GATES],
    content: heading('Sign in'),
  },
  {
    name: 'an invite link',
    path: `/join#${INVITE}`,
    signedOut: true,
    code: [chunk('AuthScreens'), GATES],
    answer: ['**/api/join', 'Checking your invite…'],
    content: (page) => page.getByLabel('Email'),
  },
  {
    name: 'a reset link',
    path: `/${emailLinkFragment('recovery')}`,
    signedOut: true,
    code: [chunk('AuthScreens'), GATES],
    answer: [`${FAKE_SUPABASE_URL}/auth/v1/user*`, GATES],
    content: heading('Set your password'),
  },
];

/** No second loading line, at any frame, under or after the drawing. */
async function nothingBetween(page: Page, content: ReturnType<Page['locator']>) {
  await expect(content).toBeVisible();
  await hasLeft(page);
  expect((await seen(page)).waits, 'waiting lines a player saw').toEqual([]);
}

test.describe('every link shows the drawing, then the page', () => {
  test('the square', async ({ page }) => {
    await member(page);
    await watch(page);
    await openBehindIt(page, '/');
    await nothingBetween(page, page.getByRole('link', { name: /Signal Tower/ }).first());
  });

  for (const link of LINKS) {
    test(`${link.name}`, async ({ page }) => {
      await (link.signedOut ? stranger : member)(page);
      await watch(page);
      await openBehindIt(page, link.path);
      await expect(page.locator('html')).not.toHaveAttribute('data-opening', 'square');
      await nothingBetween(page, link.content(page));
    });

    for (const [what, held] of [
      ['code', link.code],
      ['answer', link.answer],
    ] as const) {
      if (!held) continue;
      test(`${link.name}, its ${what} held back: the drawing stays until it has come`, async ({
        page,
      }) => {
        const [url, words] = held;
        await (link.signedOut ? stranger : member)(page);
        await watch(page);
        await page.clock.install();
        const late = await hold(page, url);
        await page.goto(link.path, { waitUntil: 'domcontentloaded' });
        await late.asked();
        // The app has come to its own wait, under the drawing.
        if (words) await expect(page.locator('#root')).toContainText(words);
        await isUp(page);
        // It waits for as long as it takes, unlike for the square's picture (1.5 s).
        // Two seconds more, without sitting them out: the page's timers run on by as much, and so
        // does each of the drawing's style animations, from where it is.
        await page.clock.runFor(2_000);
        await skipTo(page, 2_000, true);
        await isUp(page);
        await late.arrive();
        await nothingBetween(page, link.content(page));
      });
    }
  }

  // The service can answer, and auth-js clear the address, before the app's first screen (#1780):
  // here React is kept from starting until it has.
  test('a reset link answered before the first screen still asks for a password', async ({
    page,
  }) => {
    await stranger(page);
    await page.addInitScript(() => {
      // How React asks for its next turn.
      const post = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function (this: MessagePort, message: unknown) {
        const later = () => {
          if (location.hash) setTimeout(later, 20);
          else post.call(this, message);
        };
        later();
      };
    });
    await page.goto(`/${emailLinkFragment('recovery')}`);
    await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
  });

  test('a kept sign-in that must be renewed first', async ({ page }) => {
    await member(page);
    await page.addInitScript(() => {
      const key = 'sb-127-auth-token';
      const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as { expires_at?: number };
      localStorage.setItem(key, JSON.stringify({ ...kept, expires_at: 1 }));
    });
    await page.route(`${FAKE_SUPABASE_URL}/auth/v1/token**`, (route) =>
      route.fulfill({ json: fakeSession() }),
    );
    await watch(page);
    const renewal = await hold(page, `${FAKE_SUPABASE_URL}/auth/v1/token**`);
    await page.goto('/arena', { waitUntil: 'domcontentloaded' });
    await renewal.asked();
    await expect(page.locator('#root')).toContainText(GATES);
    await isUp(page);
    await renewal.arrive();
    await nothingBetween(page, page.getByText(/Friends challenge each other here/));
  });
});

test.describe('what waits under the drawing', () => {
  test('is neither read out nor reached by keyboard', async ({ page }) => {
    test.skip(safari, 'what is read out is asked of Chromium');
    await member(page);
    // The place's title and way back are in the page, under the drawing.
    const code = await hold(page, chunk('placeViews'));
    await page.goto('/market', { waitUntil: 'domcontentloaded' });
    await code.asked();
    await expect(page.locator('#root a[href="/"]').first()).toBeAttached();
    await isUp(page);
    expect(await readOut(page)).toEqual(['status', `StaticText ${GATES}`]);
    await keyboardStaysOut(page);
    await code.arrive();
    await expect(page.getByRole('heading', { name: 'Today’s wares' })).toBeVisible();
    await expect(drawing(page)).toHaveCount(0);
    // Once it has left, everything is there again for both.
    await page.getByRole('link', { name: 'Back to the square' }).focus();
    await expect(page.getByRole('link', { name: 'Back to the square' })).toBeFocused();
    expect((await readOut(page)).join('\n')).toMatch(/^heading market$/im);
  });

  // Where the app puts the focus today (measured on `dev`, at d764f2c1 and a2e7aae7): the element
  // and its words.
  const FOCUS: [name: string, path: string, on: RegExp][] = [
    ['the Arena', '/arena', /^H1 The Arena/],
    ['the Market', '/market', /^H1 Market/],
    ['the Signal Tower', '/signal-tower', /^H1 Signal Tower/],
    ['the Caravanserai', '/caravanserai', /^H1 Caravanserai/],
    ['the Notice Board', '/notice-board', /^H1 Notice Board/],
    // Today the lesson's title or the hall's, whichever wins (both seen on a computer).
    ['a lesson link', '/signal-tower?open=koch', /^(H2 Hear K and M|H1 Signal Tower)/],
    ['a friend’s house', `/house/visit/${BASMA}`, /^H1 Basma’s house/],
    ['the Guidebook', '/guidebook', /^BODY/],
    ['sign-in', '/login', /^BODY/],
    ['an invite link', `/join#${INVITE}`, /^BODY/],
    ['a reset link', `/${emailLinkFragment('recovery')}`, /^BODY/],
  ];
  for (const [name, path, on] of FOCUS) {
    test(`${name}: the focus lands where it does today`, async ({ page }) => {
      await (/^\/(login|join|#)/.test(path) ? stranger : member)(page);
      await page.goto(path);
      await expect(page.getByRole('heading').first()).toBeVisible();
      await expect(drawing(page)).toHaveCount(0);
      await expect
        .poll(() =>
          page.evaluate(
            () => `${document.activeElement?.tagName} ${document.activeElement?.textContent}`,
          ),
        )
        .toMatch(on);
    });
  }

  test('a new player’s first page still has the focus on its button', async ({ page }) => {
    await signedIn(page, [], [], null, [], { firstPage: true });
    await page.goto('/');
    await expect(drawing(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Climb the Signal Tower' })).toBeFocused();
  });
});

test.describe('something that fails shows its error, not the drawing', () => {
  const UNREAD = 'Your records couldn’t be read.';
  const ANSWERS: [name: string, path: string, url: string, error: string][] = [
    ['the Arena’s answer', '/arena', rpc('my_challenges'), 'The Arena’s records couldn’t be read.'],
    ['the Market’s answer', '/market', rpc('market_today'), 'The stall couldn’t be set out.'],
    ['the house’s room', '/house', rpc('my_home'), 'Your room couldn’t be loaded'],
    ['the Notice Board’s records', '/notice-board', rpc('today_status'), UNREAD],
    [
      'a friend’s house',
      `/house/visit/${BASMA}`,
      rpc('home_of'),
      'Couldn’t reach this house just now.',
    ],
    ['the player’s records', '/market', rest('profiles*'), UNREAD],
    [
      'a hall’s records',
      '/signal-tower?open=koch',
      records,
      'The tower’s records couldn’t be read.',
    ],
  ];
  for (const [name, path, url, error] of ANSWERS) {
    test(`${name} fails`, async ({ page }) => {
      await member(page);
      await watch(page);
      const late = await hold(page, url);
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await late.asked();
      await isUp(page);
      await late.fail();
      await expect(page.getByText(error)).toBeVisible();
      await hasLeft(page);
      expect((await seen(page)).waits).toEqual([]);
    });
  }

  // It has no error of its own to show: sign-in comes, as it did before the drawing.
  test('a reset link’s answer fails', async ({ page }) => {
    await stranger(page);
    await watch(page);
    const late = await hold(page, `${FAKE_SUPABASE_URL}/auth/v1/user*`);
    await page.goto(`/${emailLinkFragment('recovery')}`, { waitUntil: 'domcontentloaded' });
    await late.asked();
    await isUp(page);
    await late.fail();
    await nothingBetween(page, page.getByRole('heading', { name: 'Sign in' }));
  });

  // Only a signed-in player is told (auth/linkError.ts).
  test('an expired reset link, opened signed in', async ({ page }) => {
    await member(page);
    await watch(page);
    await openBehindIt(page, '/#error=access_denied&error_code=otp_expired');
    await nothingBetween(page, page.getByText('That email link has expired.'));
  });

  test('an invite link that can’t be checked', async ({ page }) => {
    await fakeSupabase(page);
    await page.route('**/api/join', (route) => route.fulfill({ status: 500, json: {} }));
    await watch(page);
    await page.goto(`/join#${INVITE}`);
    await nothingBetween(page, page.getByText('Couldn’t check your invite.', { exact: false }));
  });

  test('a place’s code that fails', async ({ page }) => {
    expectCrash();
    await member(page);
    await watch(page);
    await page.route(chunk('placeViews'), (route) =>
      route.fulfill({ status: 404, body: 'Not found' }),
    );
    // A missing code file shows the alert, then the app loads itself once more (#990): what is
    // checked is the page after that, the one the player is left with.
    let loads = 0;
    page.on('domcontentloaded', () => loads++);
    await page.goto('/market', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => loads, { message: 'the app never loaded itself again' }).toBe(2);
    await expect(page.getByRole('alert').filter({ hasText: 'couldn’t open' })).toBeVisible();
    await hasLeft(page, { reloaded: true });
    expect(loads, 'it kept loading itself').toBe(2);
  });
});

test('a link that keeps you waiting: after 10 seconds the drawing’s words and Try again, once', async ({
  page,
}) => {
  await member(page);
  const answer = await hold(page, rpc('my_challenges'));
  await page.clock.install();
  const profile = page.waitForResponse(rest('profiles*'));
  await page.goto('/arena', { waitUntil: 'domcontentloaded' });
  await answer.asked();
  await profile;
  await expect(page.locator('#root')).toContainText(GATES);
  await isUp(page);
  // The app's own line under the drawing turns late on the page's clock, the drawing on its own.
  await page.clock.runFor(11_000);
  await turnsLate(page);
  await isUp(page);
  // Once: the app's own line and button, under the drawing, are not read out beside its own.
  if (!safari) {
    const told = await readOut(page);
    expect(told.filter((t) => t === 'status')).toEqual(['status']);
    // The app's own line under it says the same words: they are read once.
    expect(told.filter((t) => t === `StaticText ${GATES}`)).toHaveLength(1);
    expect(told.filter((t) => t.includes(LATE))).toEqual([`StaticText ${LATE}`]);
    expect(told.filter((t) => t.startsWith('button'))).toEqual(['button Try again']);
  }
  await keyboardStaysOut(page);
  const button = drawing(page).getByRole('button', { name: 'Try again' });
  await button.focus();
  await expect(button).toBeFocused();
  answer.open();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Friends challenge each other here/)).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
});

test('from the square to a hall and back: no drawing, and the waits of today', async ({ page }) => {
  await member(page);
  await watch(page);
  await page.goto('/');
  await hasLeft(page);
  const code = await hold(page, chunk('TowerHall'));
  await page
    .getByRole('link', { name: /Signal Tower/ })
    .first()
    .click();
  await code.asked();
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  await code.arrive();
  await expect(rooms(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: /Signal Tower/ }).first()).toBeVisible();
  await expect(drawing(page)).toHaveCount(0);
  expect((await seen(page)).back).toBe(false);
});

test('a link to the Market, then the square for the first time: no drawing there', async ({
  page,
}) => {
  await member(page);
  await watch(page);
  await openBehindIt(page, '/market');
  await expect(page.getByRole('heading', { name: 'Market', exact: true })).toBeVisible();
  await hasLeft(page);
  // By the place's own way back, inside the app: the page is not loaded afresh.
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  await page.getByRole('link', { name: '← Back to the square' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: /Signal Tower/ }).first()).toBeVisible();
  expect(await page.evaluate(() => 'stayed' in window)).toBe(true);
  await expect(drawing(page)).toHaveCount(0);
  expect((await seen(page)).back).toBe(false);
});
