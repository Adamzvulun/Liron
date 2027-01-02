import type { Browser, Locator, Page } from '@playwright/test';
import { STARTER } from '../../src/core/home/layout.ts';
import { aMoment, lift, saves, said, stands, steppedBack, tapCell } from './decorating.ts';
import { enter, expect, pastDoubleTap, roundOver, test } from './fixtures.ts';
import {
  fakeSupabase,
  FAKE_SUPABASE_URL,
  friendCard,
  signedIn,
  TODAY,
  WALLET,
  type Extras,
} from './fake-supabase.ts';

// The browser's Back and a phone's Back gesture close the window open in Your House or the
// Market, before they leave the place (#1407). Every journey starts on the square, so there is
// always somewhere further back to fall to.

const UNSAVED =
  'Your new look isn’t saved. Press Save my look to keep it, or go back again to leave without it.';

const WARDROBE = ['Wardrobe', 'Cupboard: open the wardrobe'] as const;

test.beforeEach(async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 });
});

// ---- Where the player is ----

const scene = (page: Page) => page.locator('.corner__scene');
const dialogs = (page: Page) => page.getByRole('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function onSquare(page: Page) {
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: /^Your House: / })).toBeAttached();
  await expect(scene(page)).toHaveCount(0);
}

/** In your own house, the room in sight and no window over it. */
async function inHouse(page: Page, address = /\/house$/) {
  await expect(page).toHaveURL(address);
  await expect(scene(page)).toHaveAttribute('data-room', 'home', { timeout: 10_000 });
  await expect(page.getByRole('heading', { name: 'Your House' })).toBeAttached();
  await expect(dialogs(page)).toHaveCount(0);
}

async function inMarket(page: Page) {
  await expect(page).toHaveURL(/\/market$/);
  await expect(page.getByRole('button', { name: /^Buy Red tarboosh/ })).toBeAttached();
  await expect(dialogs(page)).toHaveCount(0);
}

async function walkHome(page: Page, extras: Extras = {}, updates: unknown[] = []) {
  await signedIn(page, updates, [], null, [], extras);
  await page.goto('/');
  await enter(page, 'Your House');
  await inHouse(page);
}

// ---- A window of the house ----

const inRoom = (page: Page) => page.getByRole('navigation', { name: 'In this room' });
const entryOf = (page: Page, entry: string | RegExp) =>
  inRoom(page).getByRole('button', { name: entry, exact: true });

/** Picked from “In this room”, and past its first moment, when it takes no press. */
async function openWindow(page: Page, [name, entry]: readonly [string, string | RegExp]) {
  // A tap on the spot just tapped, within half a second, is a double tap’s second (#1194).
  await pastDoubleTap(page);
  if (!(await inRoom(page).isVisible())) await button(page, 'In this room').click();
  await entryOf(page, entry).click();
  const panel = page.getByRole('dialog', { name });
  await expect(panel).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  return panel;
}

/** The focus is on what opened the window: its line in the list, or the list's button. */
async function focusOnOpener(page: Page, entry: string | RegExp) {
  const opener = (await inRoom(page).isVisible())
    ? entryOf(page, entry)
    : button(page, 'In this room');
  await expect(opener).toBeFocused();
}
const unsavedLine = (panel: Locator) => panel.getByRole('status').filter({ hasText: UNSAVED });
const pick = (panel: Locator, choice: string) =>
  panel.locator('label', { hasText: choice }).first().click();
const curls = (panel: Locator) => panel.getByRole('radio', { name: 'Curls' });

test('Back closes a window of the house and shows the room, again the square (#1407)', async ({
  page,
}) => {
  const [, entry] = WARDROBE;
  await walkHome(page);
  // Twice: the second time round is as good as the first.
  for (let again = 0; again < 2; again++) {
    await openWindow(page, WARDROBE);
    await page.goBack();
    await inHouse(page);
    await focusOnOpener(page, entry);
  }
  await page.goBack();
  await onSquare(page);
});

test('a look not saved, also after a failed save: Back asks, then closes without it (#1407, #1398)', async ({
  page,
}) => {
  await walkHome(page);
  let tried = 0;
  await page.route('**/rest/v1/profiles**', (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    tried++;
    return route.fulfill({ status: 500, json: { message: 'no' } });
  });
  const panel = await openWindow(page, WARDROBE);
  await pick(panel, 'Curls');
  await panel.getByRole('button', { name: 'Save my look' }).click();
  await expect(
    panel.getByRole('status').filter({ hasText: 'Couldn’t save your look' }),
  ).toBeVisible();
  await page.goBack();
  await expect(unsavedLine(panel)).toBeVisible();
  await expect(curls(panel)).toBeChecked();
  await expect(page).toHaveURL(/\/house$/);
  await aMoment(page);
  await page.goBack();
  await inHouse(page);
  await focusOnOpener(page, WARDROBE[1]);
  // Nothing was sent by closing it.
  expect(tried).toBe(1);
  await expect(curls(await openWindow(page, WARDROBE))).not.toBeChecked();
  await page.goBack();
  await inHouse(page);
  await page.goBack();
  await onSquare(page);
});

// ---- The Market ----

async function walkToMarket(page: Page) {
  await signedIn(page);
  await page.goto('/');
  await enter(page, 'Market');
  await inMarket(page);
}

test('Back closes a ware’s window in the Market, again the square (#1407)', async ({ page }) => {
  await walkToMarket(page);
  const tryIt = button(page, 'Try it on: Red tarboosh');
  for (let again = 0; again < 2; again++) {
    await pastDoubleTap(page);
    await tryIt.click();
    const dialog = page.getByRole('dialog', { name: 'Red tarboosh' });
    await expect(
      dialog.getByRole('img', { name: 'Your traveler wearing: Red tarboosh' }),
    ).toBeVisible({ timeout: 10_000 });
    await pastDoubleTap(page);
    await page.goBack();
    await inMarket(page);
    await expect(tryIt).toBeFocused();
  }
  await page.goBack();
  await onSquare(page);
});

// ---- What lies on top of a screen (#1679) ----
// One Back closes only that, and the screen under it stays. Closed another way, no dead step is
// left behind. Double Back, a reload or Forward, and a busy dialog are unit tests.

const ELSEWHERE = 'http://elsewhere.test/';

/** On a page of another website: what a Back too many would fall to. */
async function fromAnotherWebsite(page: Page) {
  await page.route(ELSEWHERE, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Another website</h1>' }),
  );
  await page.goto(ELSEWHERE);
}

const leftWaymark = (page: Page) => expect(page).toHaveURL(ELSEWHERE);

/** A player of their own for one row of a table, in a browser with nothing kept. */
async function tabFor(browser: Browser, extras: Extras = {}, subject: object | null = null) {
  const tab = await (await browser.newContext()).newPage();
  await tab.setViewportSize({ width: 1280, height: 800 });
  await signedIn(tab, [], [], subject, [], extras);
  await fromAnotherWebsite(tab);
  return tab;
}

/** A window closed by its own means has taken its history entry out again. */
const noStepLeft = (page: Page) =>
  page.waitForFunction(() => !(history.state as { wmStep?: number } | null)?.wmStep);

const square = async (page: Page) => {
  await page.goto('/');
  await onSquare(page);
};
const inTower = async (page: Page) => {
  await square(page);
  await enter(page, 'Signal Tower');
  await expect(rankPlate(page)).toBeVisible();
};
const rankPlate = (page: Page) => page.getByRole('button', { name: /^Your rank:/ });
const chapterName = (page: Page) => page.getByRole('button', { name: /^Chapter \d/ });
const pairs = (page: Page) => page.getByRole('button', { name: /^Pairs/ });
const goalChip = (page: Page) => page.getByRole('button', { name: /^Daily goal/ });
const questsButton = (page: Page) => page.getByRole('button', { name: /^\d+ quests?$/ });
const ware = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });

type Layer = {
  name: string;
  extras?: Extras;
  /** To the screen it lies over, by the app’s own ways. */
  arrive: (page: Page) => Promise<unknown>;
  opener: (page: Page) => Locator;
  layer: (page: Page) => Locator;
  /** Its own way to close, besides Escape. */
  close: (page: Page) => Locator;
  /** The screen under it, as it was. */
  under: (page: Page) => Promise<unknown>;
  /** Where the next Back leads once it is closed. */
  behind: (page: Page) => Promise<unknown>;
};

const inHall = {
  arrive: inTower,
  close: (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Close' }),
  under: async (page: Page) => {
    await expect(page).toHaveURL(/\/signal-tower$/);
    await expect(rankPlate(page)).toBeVisible();
  },
  behind: onSquare,
};

const LAYERS: Layer[] = [
  {
    name: 'the daily goal',
    arrive: square,
    opener: goalChip,
    layer: (page) => page.getByRole('group', { name: 'Daily goal' }),
    close: (page) => button(page, 'Close daily goal'),
    under: onSquare,
    behind: leftWaymark,
  },
  {
    name: 'the quests',
    arrive: square,
    opener: questsButton,
    layer: (page) => page.getByRole('region', { name: 'Quests' }),
    close: questsButton,
    under: onSquare,
    behind: leftWaymark,
  },
  {
    name: 'a hall’s rank',
    ...inHall,
    opener: rankPlate,
    layer: (page) => page.getByRole('dialog'),
  },
  {
    name: 'a hall’s story',
    ...inHall,
    opener: chapterName,
    layer: (page) => page.getByRole('dialog'),
  },
  {
    name: 'a locked thing in a hall',
    ...inHall,
    opener: pairs,
    layer: (page) => page.getByRole('dialog', { name: 'Pairs' }),
  },
  {
    name: 'giving a gift',
    extras: {
      gold: 500,
      fellowship: { friends: [friendCard('00000000-0000-0000-0000-0000000000f1', 'Basma')] },
    },
    arrive: async (page) => {
      await square(page);
      await enter(page, 'Market');
      await inMarket(page);
    },
    opener: (page) => ware(page).getByRole('button', { name: 'Give to a friend' }),
    layer: (page) => page.getByRole('group', { name: 'Give Red tarboosh to a friend' }),
    close: (page) => ware(page).getByRole('button', { name: 'Cancel', exact: true }),
    under: inMarket,
    behind: onSquare,
  },
  {
    name: 'delete my account',
    arrive: async (page) => {
      await square(page);
      await page.getByRole('link', { name: 'Settings', exact: true }).click();
    },
    opener: (page) => button(page, 'Delete my account'),
    layer: (page) => page.getByRole('dialog', { name: 'Delete your account?' }),
    close: (page) => button(page, 'Keep my account'),
    under: (page) => expect(page).toHaveURL(/\/settings$/),
    behind: onSquare,
  },
  {
    name: '“In this room”',
    arrive: async (page) => {
      await square(page);
      await enter(page, 'Your House');
      await inHouse(page);
    },
    opener: (page) => button(page, 'In this room'),
    layer: inRoom,
    close: (page) => button(page, 'In this room'),
    under: inHouse,
    behind: onSquare,
  },
  {
    name: 'the roof offer',
    arrive: async (page) => {
      await square(page);
      await enter(page, 'Your House');
      await inHouse(page);
    },
    opener: (page) => button(page, 'The roof…'),
    layer: (page) => page.getByRole('group', { name: 'Open the roof' }),
    close: (page) => button(page, 'Not now'),
    under: inHouse,
    behind: onSquare,
  },
];

/** A player’s next press: the last one was too long ago to be a double tap. */
async function press(target: Locator) {
  await pastDoubleTap(target.page());
  await target.click();
}

test('one Back closes a list or panel and the screen under it stays; closed any way, the next Back is one step (#1679)', async ({
  browser,
  isMobile,
}) => {
  test.skip(isMobile, 'the screen decides none of it');
  test.slow();
  for (const row of LAYERS) {
    await test.step(row.name, async () => {
      const page = await tabFor(browser, row.extras);
      await row.arrive(page);
      const layer = row.layer(page);
      const open = async () => {
        await press(row.opener(page));
        await expect(layer).toBeVisible();
        // A dialog takes no key press in its first moment.
        await pastDoubleTap(page);
      };

      await open();
      await page.goBack();
      await expect(layer, row.name).toHaveCount(0);
      await row.under(page);
      await expect(row.opener(page), row.name).toBeFocused();

      // Its own way to close, then Escape, as today.
      await open();
      await press(row.close(page));
      await expect(layer).toHaveCount(0);
      await noStepLeft(page);
      await open();
      await page.keyboard.press('Escape');
      await expect(layer).toHaveCount(0);
      await row.under(page);
      await noStepLeft(page);

      await page.goBack();
      await row.behind(page);
      await page.context().close();
    });
  }
});

// ---- Dialogs that come by themselves ----

type Once = {
  name: string;
  extras?: Extras;
  subject?: object;
  /** To the moment the dialog is up; returns the dialog. */
  arrive: (page: Page) => Promise<Locator>;
  /** After the Back that closes it: what is still there, and each Back from there. */
  after: (page: Page) => Promise<unknown>;
};

/** Rank saves sent, by page. */
const saved = new WeakMap<Page, number>();

const DIALOGS: Once[] = [
  {
    name: 'the daily goal reached, over the goal list',
    arrive: async (page) => {
      await square(page);
      await goalChip(page).click();
      await button(page, '5 minutes a day').click();
      return page.getByRole('dialog', { name: '3 days' });
    },
    after: async (page) => {
      const list = page.getByRole('group', { name: 'Daily goal' });
      await expect(list).toBeVisible();
      await expect(button(page, '5 minutes a day')).toBeFocused();
      await page.goBack();
      await expect(list).toHaveCount(0);
      await onSquare(page);
      await page.goBack();
      await leftWaymark(page);
    },
  },
  {
    name: 'a level up, over the round that earned it',
    arrive: async (page) => {
      await page.clock.install();
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session_on`, (route) =>
        route.fulfill({
          json: {
            duplicate: false,
            award: {
              ...WALLET,
              xp: 140,
              xp_earned: 12,
              gold_earned: 26,
              gems_earned: 1,
              level_before: 4,
              level: 5,
              today: TODAY,
            },
          },
        }),
      );
      await page.goto('/signal-tower?run=short');
      await page.getByRole('button', { name: /Instant Recognition/ }).click();
      await button(page, 'Start round').click();
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      await page.getByLabel('Letter keys').getByRole('button', { name: 'K', exact: true }).click();
      await roundOver(page);
      const up = page.getByRole('dialog', { name: 'Level 5' });
      await expect(up).toBeVisible({ timeout: 20_000 });
      return up;
    },
    after: async (page) => {
      // Still on the round’s result: the Back was the dialog’s.
      await expect(page).toHaveURL(/\/signal-tower\?run=short$/);
      await expect(button(page, 'Play again')).toBeVisible();
      await page.goBack();
      await expect(rankPlate(page)).toBeVisible();
      await expect(button(page, 'Play again')).toHaveCount(0);
      await page.goBack();
      await leftWaymark(page);
    },
  },
  {
    name: 'an opened chest, its reward kept',
    extras: { chests: [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }] },
    arrive: async (page) => {
      await square(page);
      const sign = page.getByRole('link', { name: /^Notice Board: / });
      await sign.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
      await sign.click();
      await press(
        page.getByRole('region', { name: 'Chests' }).getByRole('button', { name: 'Open' }),
      );
      return page.getByRole('dialog', { name: 'Brass chest' });
    },
    after: async (page) => {
      await expect(page).toHaveURL(/\/notice-board$/);
      // As with Collect and Escape: what opened it went with its chest.
      await expect(page.getByRole('heading', { level: 1, name: 'Notice Board' })).toBeFocused();
      await expect(page.getByRole('region', { name: 'Chests' })).not.toContainText('Brass chest');
      await page.goBack();
      await onSquare(page);
    },
  },
  {
    name: 'a new rank: Back puts it off, as Escape does',
    subject: { lesson: 8, done: true, guest: true },
    arrive: async (page) => {
      page.on('request', (r) => {
        if (r.url().endsWith('/rpc/save_session_on')) saved.set(page, (saved.get(page) ?? 0) + 1);
      });
      await square(page);
      const sign = page.getByRole('link', { name: /^Caravanserai: / });
      await sign.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
      await sign.click();
      return page.getByRole('dialog', { name: 'Guest' });
    },
    after: async (page) => {
      await expect(page).toHaveURL(/\/caravanserai$/);
      await expect(rankPlate(page)).toBeVisible();
      expect(saved.get(page), 'the rank was taken').toBeUndefined();
      await page.goBack();
      await onSquare(page);
    },
  },
  {
    name: 'the first page',
    extras: { firstPage: true },
    arrive: async (page) => {
      await page.goto('/');
      return page.getByRole('dialog', { name: 'Waymark' });
    },
    after: async (page) => {
      await onSquare(page);
      await page.goBack();
      await leftWaymark(page);
    },
  },
];

test('one Back closes a dialog that came by itself, and only it (#1679)', async ({
  browser,
  isMobile,
}) => {
  test.skip(isMobile, 'the screen decides none of it');
  test.slow();
  for (const row of DIALOGS) {
    await test.step(row.name, async () => {
      const page = await tabFor(browser, row.extras, row.subject);
      const dialog = await row.arrive(page);
      await expect(dialog).toBeVisible();
      await page.goBack();
      await expect(dialog, row.name).toHaveCount(0);
      await row.after(page);
      await page.context().close();
    });
  }
});

test('by keyboard: after Back closes it, the focus is on what opened it (#1679)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a keyboard is the computer’s');
  await signedIn(page);
  await fromAnotherWebsite(page);
  const opens = async (opener: Locator, layer: Locator) => {
    await pastDoubleTap(page);
    await opener.press('Enter');
    await expect(layer).toBeVisible();
    await page.goBack();
    await expect(layer).toHaveCount(0);
    await expect(opener).toBeFocused();
  };

  await square(page);
  await opens(goalChip(page), page.getByRole('group', { name: 'Daily goal' }));
  await enter(page, 'Signal Tower');
  await opens(rankPlate(page), page.getByRole('dialog'));
  await page.goBack();
  await enter(page, 'Your House');
  await inHouse(page);
  await opens(button(page, 'In this room'), inRoom(page));
});

// ---- Decorate and the sign-in page ----

const DECORATING_UNSAVED =
  'Your changes aren’t saved. Press Done to keep them, or go back again to leave without them.';

test('in Decorate the sign and Back both lead to the room, asking first about what isn’t saved (#1679)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the screen decides none of it');
  const sent = saves(page);
  await signedIn(page, [], [], null, [], { home: STARTER });
  await fromAnotherWebsite(page);
  await square(page);
  const diamonds = page.locator('[data-cell]');
  const sign = page.getByRole('main').getByText('← Back to your room', { exact: true });
  const asks = page.locator('.deco__say');
  const decorate = async () => {
    await enter(page, 'Your House');
    await inHouse(page);
    await press(button(page, 'Decorate'));
    await expect(diamonds.first()).toBeVisible();
  };
  const moveChest = async () => {
    await lift(page, isMobile, STARTER, 'home:chest');
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
  };
  /** Out of Decorate into the room as saved, and the next Back is the square. */
  const inRoomThenSquare = async () => {
    await expect(diamonds).toHaveCount(0);
    await inHouse(page);
    await stands(page, 'home:chest', [9, 3]);
    await noStepLeft(page);
    await page.goBack();
    await onSquare(page);
  };

  // Nothing changed: the sign, then the browser’s Back.
  await decorate();
  await press(sign);
  await inRoomThenSquare();
  await decorate();
  await page.goBack();
  await inRoomThenSquare();

  // Something moved: both ask once and stay, and the second time leave without it.
  await decorate();
  await moveChest();
  await press(sign);
  await expect(asks).toHaveText(DECORATING_UNSAVED);
  await expect(diamonds.first()).toBeVisible();
  await press(sign);
  await inRoomThenSquare();
  await decorate();
  await moveChest();
  await page.goBack();
  await expect(asks).toHaveText(DECORATING_UNSAVED);
  await steppedBack(page);
  await page.goBack();
  await inRoomThenSquare();
  expect(sent).toEqual([]);
});

test('from “Reset your password” Back leads to Sign in, not out of Waymark (#1679)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the screen decides none of it');
  await fakeSupabase(page);
  await fromAnotherWebsite(page);
  await page.goto('/login');
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });
  const forgot = button(page, 'Forgot your password?');
  await page.getByLabel('Email').fill('adam@example.com');

  await press(forgot);
  await expect(heading('Reset your password')).toBeVisible();
  await page.goBack();
  await expect(heading('Sign in')).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('adam@example.com');
  await expect(forgot).toBeFocused();

  // By its own button too, and then one Back leaves: no dead step.
  await press(forgot);
  await press(button(page, 'Back to sign in'));
  await expect(heading('Sign in')).toBeVisible();
  await noStepLeft(page);
  await page.goBack();
  await leftWaymark(page);
});
