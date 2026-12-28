import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { floorPoint, GRIDS } from '../../src/core/home/corner/grid.ts';
import { seatOn } from '../../src/core/home/corner/use.ts';
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import type { Cell } from '../../src/core/home/path.ts';
import {
  at,
  BARE,
  button,
  diamond,
  diamonds,
  editing,
  focusKept,
  hangs,
  keyTo,
  lift,
  onScreen,
  piece,
  region,
  said,
  saves,
  scene,
  stands,
  tabTo,
  tapCell,
  aMoment,
} from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { overFigure } from './over-figure.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

// The roof seen from the corner (#1027), at /house?view=corner#roof: the roof’s own
// things (#472), walking and sitting on its own squares, and decorating up there. The
// walk, the pet, the panels and the seats themselves are corner-walk's and corner-use's; friends
// live on the roof are visiting-live's; what Decorate does in either place is corner-decorate's.
// Done in Decorate saves; Cancel and leaving send nothing.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const CARIM = '00000000-0000-0000-0000-0000000000c3';
const OWNED = FURNITURE_PIECES.map((d) => d.id);
const { cols: COLS, rows: ROWS } = GRIDS.roof;

const roofWith = (...pieces: Placed[]): Layout => ({ ...ROOF_STARTER, pieces });

const figure = (page: Page) => scene(page).locator('g[data-facing]:not([data-friend])');
const roof = (page: Page, whose = 'Your') =>
  page.getByRole('group', { name: new RegExp(`^${whose} roof, seen from the corner`) });
const room = (page: Page, whose = 'Your') =>
  page.getByRole('group', { name: new RegExp(`^${whose} room, seen from the corner`) });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const list = (page: Page) => page.getByRole('navigation', { name: /^(In this room|On the roof)$/ });
const ask = (page: Page) => page.getByRole('group', { name: 'Open the roof' });

/** What each Done sent the server. */
const roomsSent = (sent: string[]) => sent.map((body) => JSON.parse(body) as unknown);

/** A place is all in: its own group, its pictures, and the figure. */
async function arrivedIn(
  page: Page,
  where: 'home' | 'roof',
  group = where === 'roof' ? roof : room,
) {
  await expect(group(page)).toBeVisible({ timeout: 10_000 });
  await expect(scene(page)).toHaveAttribute('data-room', where);
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  await expect(figure(page).locator('[data-part="legL"]')).toBeAttached();
}

async function open(page: Page, extras: Extras = {}, hash = '') {
  await signedIn(page, [], [], null, [], { owned: OWNED, ...extras });
  await page.goto(`/house?view=corner${hash}`);
}
/** Starts on an open roof. */
async function openRoof(page: Page, layout: Layout = ROOF_STARTER, extras: Extras = {}) {
  await open(page, { roof: layout, ...extras }, '#roof');
  await arrivedIn(page, 'roof');
  await expect(scene(page).locator('image[data-piece]')).toHaveCount(layout.pieces.length);
}

const stopped = (page: Page) =>
  expect(scene(page)).not.toHaveAttribute('data-walking', /.*/, { timeout: 10_000 });

const middle = ([col, row]: Cell) => floorPoint(col + 0.5, row + 0.5);
const standsAt = (page: Page, cell: Cell) => {
  const [x, y] = middle(cell);
  return expect(figure(page)).toHaveAttribute('transform', `translate(${x} ${y})`);
};

/** A tap on a square of the grid, on the roof or off it. */
async function tapSquare(page: Page, cell: Cell) {
  await page.mouse.click(...(await onScreen(page, middle(cell))));
}

/** Keeps the console: nothing may be said there that a developer would have to explain. */
function consoleNoise(page: Page) {
  const seen: string[] = [];
  page.on('pageerror', (e) => seen.push(e.message));
  page.on('console', (m) => {
    // The fake server has no `admin_listed`, so every screen logs that one 404.
    if (m.location().url.includes('/rpc/admin_listed')) return;
    if (m.type() === 'error' || m.type() === 'warning') seen.push(m.text());
  });
  return seen;
}

test.describe('up there and back', () => {
  test('the stairs go up and down, again and again, each time to the new heading', async ({
    page,
  }) => {
    const noise = consoleNoise(page);
    await open(page, { roof: ROOF_STARTER });
    await arrivedIn(page, 'home');
    await expect(button(page, 'The roof…')).toHaveCount(0);
    // Walk away from the door first: the roof starts at its own way in all the same.
    await room(page).press('ArrowRight');
    await expect(scene(page)).toHaveAttribute('data-at', '1,4');
    for (const press of ['click', 'Enter'] as const) {
      if (press === 'click') await button(page, 'Up to the roof').click();
      else await button(page, 'Up to the roof').press('Enter');
      await arrivedIn(page, 'roof');
      await expect(heading(page, 'Your roof')).toBeFocused();
      await expect(scene(page)).toHaveAttribute('data-at', '0,4');
      await standsAt(page, [0, 4]);
      await expect(scene(page).locator('image[href*="/roof-"]')).toBeVisible();
      await expect(scene(page).locator('image[href*="walls-"]')).toHaveCount(0);
      await expect(button(page, 'Up to the roof')).toHaveCount(0);
      if (press === 'click') await button(page, 'Down to your room').click();
      else await button(page, 'Down to your room').press('Enter');
      await arrivedIn(page, 'home');
      await expect(heading(page, 'Your House')).toBeFocused();
      await expect(scene(page).locator('image[href*="/roof-"]')).toHaveCount(0);
      await expect(button(page, 'Down to your room')).toHaveCount(0);
      await expect(button(page, 'Decorate')).toBeVisible();
    }
    // A hurried second tap doesn't take you straight down again.
    await button(page, 'Up to the roof').dblclick();
    await arrivedIn(page, 'roof');
    await expect(scene(page)).toHaveAttribute('data-room', 'roof');
    expect(noise).toEqual([]);
  });
});

test.describe('opening the roof', () => {
  const UNREAD = 'Couldn’t read your roof. Try again in a moment.';

  test('opens once for 15 gems, from the room, and stays open', async ({ page }) => {
    await open(page, { gems: 20 });
    await arrivedIn(page, 'home');
    let asked = 0;
    page.on('request', (r) => {
      if (r.url().includes('/rpc/open_roof')) asked++;
    });
    await button(page, 'The roof…').click();
    await expect(ask(page)).toContainText(
      'Stairs lead up to a flat roof over the city, a second room to set out what you own.',
    );
    await expect(ask(page)).toContainText('It opens for 15 gems, once; you have 20.');
    await button(page, 'Open the roof for 15 gems').dblclick();
    await arrivedIn(page, 'roof');
    await expect(heading(page, 'Your roof')).toBeFocused();
    await expect(said(page, 'The roof is yours. Decorate it with anything you own.')).toBeVisible();
    await expect(ask(page)).toHaveCount(0);
    expect(asked).toBe(1);
    await button(page, 'Down to your room').click();
    await arrivedIn(page, 'home');
    await expect(button(page, 'The roof…')).toHaveCount(0);
    await button(page, 'Up to the roof').click();
    await arrivedIn(page, 'roof');
    await expect(said(page, 'The roof is yours.')).toHaveCount(0);
    await page.goto('/house?view=corner');
    await arrivedIn(page, 'home');
    await expect(button(page, 'Up to the roof')).toBeVisible();
    await expect(button(page, 'The roof…')).toHaveCount(0);
  });

  for (const paid of [true, false])
    test(`with the answer lost and the roof ${paid ? 'paid for' : 'not paid for'}, it shows what became of it (#1283)`, async ({
      page,
    }) => {
      const account: Extras = { owned: OWNED, gems: 20 };
      await signedIn(page, [], [], null, [], account);
      await page.route('**/rest/v1/rpc/open_roof', (route) => {
        if (paid) Object.assign(account, { gems: 5, roof: ROOF_STARTER });
        return route.abort();
      });
      await page.goto('/house?view=corner');
      await arrivedIn(page, 'home');
      await button(page, 'The roof…').click();
      await button(page, 'Open the roof for 15 gems').click();
      await expect(ask(page)).toHaveCount(0);
      if (paid) {
        await arrivedIn(page, 'roof');
        await expect(
          said(page, 'The roof is yours. Decorate it with anything you own.'),
        ).toBeVisible();
      } else {
        await expect(
          said(page, 'We couldn’t reach Waymark. Check your connection and try again.'),
        ).toBeVisible();
        await button(page, 'The roof…').click();
        await expect(button(page, 'Open the roof for 15 gems')).toBeEnabled();
      }
    });

  test('waits, with how many gems are missing, and Not now closes the offer', async ({ page }) => {
    await open(page, { gems: 2 });
    await arrivedIn(page, 'home');
    for (let again = 0; again < 2; again++) {
      await button(page, 'The roof…').click();
      await expect(ask(page)).toContainText('It opens for 15 gems, once; you have 2.');
      await expect(button(page, 'Open the roof for 15 gems')).toBeDisabled();
      await expect(ask(page)).toContainText(
        '13 more gems to go. Achievements and chests give gems.',
      );
      await button(page, 'Not now').click();
      await expect(ask(page)).toHaveCount(0);
      await expect(page.locator('body')).not.toBeFocused();
    }
    // Its own button closes it too, as “In this room” does.
    await button(page, 'The roof…').click();
    await button(page, 'The roof…').click();
    await expect(ask(page)).toHaveCount(0);
    await expect(button(page, 'The roof…')).toHaveAttribute('aria-expanded', 'false');
    await expect(scene(page)).toHaveAttribute('data-room', 'home');
  });

  const RECORDS = 'Your records couldn’t be read. Check your connection.';

  test('with the gems unread too, the offer says so instead of an old number (#1387)', async ({
    page,
  }) => {
    await open(page, { gems: 20 });
    await arrivedIn(page, 'home');
    await page.route('**/rest/v1/rpc/open_roof', async (route) => {
      await page.route('**/rest/v1/**', (r) => r.abort());
      await route.abort();
    });
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await expect(said(page, RECORDS)).toBeVisible();
    await button(page, 'The roof…').click();
    await expect(ask(page)).toContainText(RECORDS);
    await expect(ask(page)).not.toContainText('you have 20');
  });

  for (const [what, line, fail] of [
    ['the gems were spent elsewhere', 'Not enough gems yet.', '**/rest/v1/rpc/open_roof'],
    [
      'the new roof can’t be read',
      'The roof is yours. Reload the page to see it.',
      '**/rest/v1/rpc/my_home',
    ],
  ] as const)
    test(`when ${what}, it says so and you stay in the room`, async ({ page }) => {
      await open(page, { gems: 20 });
      await arrivedIn(page, 'home');
      // Registered after the fake server's routes, so it answers first.
      await page.route(fail, (route) =>
        fail.endsWith('open_roof')
          ? route.fulfill({ status: 400, json: { message: 'too few gems' } })
          : route.fulfill({ status: 500, json: { message: 'boom' } }),
      );
      await button(page, 'The roof…').click();
      await button(page, 'Open the roof for 15 gems').click();
      await expect(said(page, line)).toBeVisible();
      await expect(ask(page)).toHaveCount(0);
      // Refused again in the same words: said again, though a step had cleared the line.
      if (fail.endsWith('open_roof')) {
        // Again at once, no step between: the line empties and gets the words again.
        const words = await page.locator('.corner__said').evaluateHandle((el) => {
          const seen: string[] = [];
          new MutationObserver(() => seen.push(el.textContent ?? '')).observe(el, {
            subtree: true,
            childList: true,
            characterData: true,
          });
          return seen;
        });
        await button(page, 'The roof…').click();
        await button(page, 'Open the roof for 15 gems').click();
        await expect.poll(() => words.jsonValue()).toEqual(['', line]);
        await room(page).press('ArrowRight');
        await expect(said(page, line)).toHaveCount(0);
        await button(page, 'The roof…').click();
        await button(page, 'Open the roof for 15 gems').click();
        await expect(said(page, line)).toBeVisible();
      }
      await expect(scene(page)).toHaveAttribute('data-room', 'home');
      // Paid for and unread, it isn't offered again.
      if (fail.endsWith('open_roof')) await expect(button(page, 'The roof…')).toBeVisible();
      else {
        await expect(button(page, 'The roof…')).toHaveCount(0);
        await expect(heading(page, 'Your House')).toBeFocused();
      }
    });

  for (const [what, answer] of [
    ['read', { status: 500, json: { message: 'boom' } }],
    ['understood', { status: 200, json: { v: 99 } }],
  ] as const)
    test(`a roof that can’t be ${what} is said, not sold`, async ({ page }) => {
      await open(page, { gems: 20 });
      await page.route('**/rest/v1/rpc/my_home', (route) =>
        route.request().postData()?.includes('roof') ? route.fulfill(answer) : route.fallback(),
      );
      await page.reload();
      await arrivedIn(page, 'home');
      await expect(said(page, 'Couldn’t read your roof. Try again in a moment.')).toBeVisible();
      await expect(button(page, 'The roof…')).toHaveCount(0);
      await expect(button(page, 'Up to the roof')).toHaveCount(0);
      // Still so after a round of Decorate, so still said: it is why there is no button.
      await button(page, 'Decorate').click();
      await button(page, 'Done').click();
      await expect(said(page, 'Couldn’t read your roof. Try again in a moment.')).toBeVisible();
    });

  test('paid, the answer lost and the roof unread: it says so, by no dead button (#1387)', async ({
    page,
  }) => {
    const account: Extras = { owned: OWNED, gems: 20 };
    await signedIn(page, [], [], null, [], account);
    await page.goto('/house?view=corner');
    await arrivedIn(page, 'home');
    await page.route('**/rest/v1/rpc/open_roof', async (route) => {
      Object.assign(account, { gems: 5, roof: ROOF_STARTER });
      await page.route('**/rest/v1/rpc/my_home', (r) => r.abort());
      await route.abort();
    });
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await expect(said(page, UNREAD)).toBeVisible();
    await expect(button(page, 'The roof…')).toHaveCount(0);
    await expect(page.getByText('Try again in a moment.', { exact: false })).toHaveCount(1);
  });

  test('“Decorate it” isn’t said where there is no Decorate (#1387)', async ({ page }) => {
    await page.route(/\/assets\/roof-[\w-]+\.avif$/, (route) => route.abort());
    await open(page, { gems: 20 });
    await arrivedIn(page, 'home');
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await expect(page.getByRole('alert')).toContainText('The roof’s pictures couldn’t be loaded.');
    await expect(button(page, 'Decorate')).toHaveCount(0);
    await expect(said(page, 'The roof is yours.')).toHaveText('The roof is yours.');
  });
});

test.describe('walking on the roof', () => {
  test('a tap walks there, on a phone too', { tag: '@phone' }, async ({ page }) => {
    await openRoof(page);
    for (const cell of [
      [2, 2],
      [3, 3],
      [5, 2],
    ] as const) {
      await tapSquare(page, cell);
      await expect(scene(page)).toHaveAttribute('data-at', cell.join(','));
      await stopped(page);
      await standsAt(page, cell);
    }
  });
});

test.describe('what is up there', () => {
  test('a chair is sat on by tap and from “In this room”, and got up from', async ({ page }) => {
    const chair = at('home-chair', 2, 2);
    await openRoof(page, roofWith(chair));
    const def = FURNITURE_PIECES.find((d) => d.id === 'home-chair');
    const seat = def && seatOn(chair, def);
    const sitting = async () => {
      await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
      await stopped(page);
      await expect(figure(page)).toHaveAttribute(
        'transform',
        `translate(${seat?.feet[0]} ${seat?.feet[1]})`,
      );
    };
    await tapSquare(page, [2, 2]);
    await sitting();
    await tapSquare(page, [1, 4]);
    await stopped(page);
    await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
    await standsAt(page, [1, 4]);
    await button(page, 'On the roof').click();
    await expect(list(page).getByRole('button')).toHaveText(['Chair: sit down']);
    await list(page).getByRole('button', { name: 'Chair: sit down' }).click();
    await sitting();
  });
});

test.describe('screens', () => {
  test('passes axe, with the offer open and on the roof', async ({ page }) => {
    const check = async (what: string) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
        what,
      ).toEqual([]);
    };
    await open(page, { gems: 20 });
    await arrivedIn(page, 'home');
    await button(page, 'The roof…').click();
    await check('the offer');
    await button(page, 'Open the roof for 15 gems').click();
    await arrivedIn(page, 'roof');
    await check('the roof');
  });
});

// The lines move up for the gold button by its own height: it is whole, and so is the figure.
test(
  'at 320x568, text at 200%, the gold button comes and nothing hides the figure or it',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone’s screen');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoof(page, roofWith(at('home-chair', 3, 4)));
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    for (let i = 0; i < 2; i++) await roof(page).press('ArrowRight');
    const gold = button(page, 'Chair: sit down');
    await expect(gold).toBeInViewport({ ratio: 1 });
    await gold.click({ trial: true });
    expect(await overFigure(figure(page))).toEqual([]);
  },
);

test('a friend’s roof is seen from the corner too, when they have one', async ({ page }) => {
  await signedIn(page, [], [], null, [], {
    fellowship: {
      friends: [friendCard(BASMA, 'Basma'), friendCard(CARIM, 'Carim')],
      roofs: { [BASMA]: roofWith(at('home-chair', 6, 2, 'away')), [CARIM]: null },
    },
  });
  // No roof, no stairs.
  await page.goto(`/house/visit/${CARIM}?view=corner`);
  await arrivedIn(page, 'home', (p) => room(p, 'Carim’s'));
  await expect(button(page, 'Up to their roof')).toHaveCount(0);

  await page.goto(`/house/visit/${BASMA}?view=corner`);
  await arrivedIn(page, 'home', (p) => room(p, 'Basma’s'));
  for (let again = 0; again < 2; again++) {
    await button(page, 'Up to their roof').click();
    await arrivedIn(page, 'roof', (p) => roof(p, 'Basma’s'));
    await expect(heading(page, 'Basma’s roof')).toBeFocused();
    await expect(scene(page)).toHaveAttribute('data-at', '0,4');
    await expect(piece(page, 'home-chair')).toBeVisible();
    await expect(button(page, 'Decorate')).toHaveCount(0);
    await button(page, 'Down to their room').click();
    await arrivedIn(page, 'home', (p) => room(p, 'Basma’s'));
    await expect(heading(page, 'Basma’s house')).toBeFocused();
    await expect(piece(page, 'home-chair')).toHaveCount(0);
  }
});

// ---- Decorate up there ----

/** A room with a chair in it, and nothing else on its floor but the panels'. */
const ROOM_CHAIR: Layout = { ...BARE, pieces: [...BARE.pieces, at('home-chair', 2, 6)] };
const CHAIR_UP = roofWith(at('home-chair', 2, 2));

async function enterRoof(page: Page) {
  const start = button(page, 'Decorate');
  await expect(start).toBeVisible();
  await start.click();
  await expect(editing(page, 'roof')).toBeVisible();
  await expect(diamonds(page)).toHaveCount(COLS * ROWS);
}
async function decorateRoof(page: Page, layout: Layout = ROOF_STARTER, extras: Extras = {}) {
  await openRoof(page, layout, extras);
  await enterRoof(page);
}
/** Done or Cancel: back on the roof, not down in the room, with the focus on Decorate. */
async function leaveBy(page: Page, how: 'Done' | 'Cancel') {
  await button(page, how).click();
  await arrivedIn(page, 'roof');
  await expect(diamonds(page)).toHaveCount(0);
  await expect(region(page)).toHaveCount(0);
  await expect(button(page, 'Decorate')).toBeFocused();
  // Decorate lies where Done was, on a wide screen: pressed this soon it’s the same tap.
  await aMoment(page);
}
async function climbUp(page: Page) {
  await button(page, 'Up to the roof').click();
  await arrivedIn(page, 'roof');
}
async function climbDown(page: Page) {
  await button(page, 'Down to your room').click();
  await arrivedIn(page, 'home');
}
/** Picks up what is on a diamond and puts it away in the tray. */
async function putAway(page: Page, cell: Cell, name: string) {
  await diamond(page, cell).press('Enter');
  await button(page, `Store the ${name}`).click();
  await expect(said(page, `Stored the ${name} in the tray.`)).toBeVisible();
}
const setDown = (page: Page, name: string) =>
  expect(said(page, `Set down the ${name}.`)).toBeVisible();

test.describe('Decorate up there', () => {
  test('is offered on your own roof, not on a friend’s, and brings you back there each time', async ({
    page,
  }) => {
    const sent = saves(page);
    await open(page, {
      roof: CHAIR_UP,
      fellowship: { friends: [friendCard(BASMA, 'Basma')], roofs: { [BASMA]: CHAIR_UP } },
    });
    await page.goto(`/house/visit/${BASMA}?view=corner`);
    await arrivedIn(page, 'home', (p) => room(p, 'Basma’s'));
    await button(page, 'Up to their roof').click();
    await arrivedIn(page, 'roof', (p) => roof(p, 'Basma’s'));
    await expect(button(page, 'Decorate')).toHaveCount(0);

    await page.goto('/house?view=corner#roof');
    await arrivedIn(page, 'roof');
    for (const how of ['Done', 'Cancel', 'Done'] as const) {
      await enterRoof(page);
      await focusKept(page);
      await expect(heading(page, 'Your roof')).toBeAttached();
      await expect(region(page).getByRole('heading', { name: 'In the tray' })).toBeVisible();
      await expect(scene(page).locator('image[href*="/roof-"]')).toBeVisible();
      await expect(scene(page).locator('image[href*="walls-"]')).toHaveCount(0);
      for (const gone of ['Down to your room', 'On the roof'])
        await expect(button(page, gone)).toBeHidden();
      await leaveBy(page, how);
      await expect(button(page, 'Down to your room')).toBeVisible();
      await stands(page, 'home-chair', [2, 2]);
    }
    // Each Done sent the roof as it was; Cancel sent nothing.
    expect(roomsSent(sent)).toEqual([
      { p_room: 'roof', p_layout: CHAIR_UP },
      { p_room: 'roof', p_layout: CHAIR_UP },
    ]);
  });

  test('what Decorate takes up or brings down in one place, the other knows', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await open(page, {
      home: ROOM_CHAIR,
      roof: roofWith(at('home-plant', 8, 2)),
      owned: ['home-chair', 'home-plant'],
    });
    await arrivedIn(page, 'home');
    const chair = button(page, 'Pick up the chair');
    const plant = button(page, 'Pick up the plant');

    // Put away downstairs, then Cancel: it never left the room.
    await button(page, 'Decorate').click();
    await putAway(page, [2, 6], 'chair');
    await button(page, 'Cancel').click();
    await climbUp(page);
    await enterRoof(page);
    await expect(chair).toHaveCount(0);
    await expect(plant).toHaveCount(0);
    await leaveBy(page, 'Cancel');
    await climbDown(page);

    // With Done it can go up, and the plant can come down.
    await button(page, 'Decorate').click();
    await expect(plant).toHaveCount(0);
    await putAway(page, [2, 6], 'chair');
    await button(page, 'Done').click();
    await climbUp(page);
    await enterRoof(page);
    await chair.click();
    await tapCell(page, isMobile, [3, 1]);
    await setDown(page, 'chair');
    await putAway(page, [8, 2], 'plant');
    await leaveBy(page, 'Done');
    await climbDown(page);
    await button(page, 'Decorate').click();
    await expect(plant).toBeVisible();
    await expect(chair).toHaveCount(0);
    await button(page, 'Cancel').click();

    // And a Cancel upstairs brings nothing down.
    await climbUp(page);
    await stands(page, 'home-chair', [3, 1]);
    await enterRoof(page);
    await putAway(page, [3, 1], 'chair');
    await leaveBy(page, 'Cancel');
    await climbDown(page);
    await button(page, 'Decorate').click();
    await expect(plant).toBeVisible();
    await expect(chair).toHaveCount(0);
    // The two Dones, in order; no Cancel sent anything.
    expect(roomsSent(sent)).toEqual([
      { p_room: 'home', p_layout: BARE },
      { p_room: 'roof', p_layout: roofWith(at('home-chair', 3, 1)) },
    ]);
  });

  test('Done saves the changed roof, Cancel puts it back, leaving forgets what wasn’t saved', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorateRoof(page, CHAIR_UP);
    const move = async () => {
      await lift(page, isMobile, CHAIR_UP, 'home-chair');
      await tapCell(page, isMobile, [8, 3]);
      await setDown(page, 'chair');
      await stands(page, 'home-chair', [8, 3]);
    };
    await move();
    await leaveBy(page, 'Cancel');
    await stands(page, 'home-chair', [2, 2]);
    await enterRoof(page);
    await move();
    await leaveBy(page, 'Done');
    await stands(page, 'home-chair', [8, 3]);
    await standsAt(page, [0, 4]);
    await climbDown(page);
    await expect(piece(page, 'home-chair')).toHaveCount(0);
    await climbUp(page);
    await stands(page, 'home-chair', [8, 3]);
    await enterRoof(page);
    await leaveBy(page, 'Cancel');
    await stands(page, 'home-chair', [8, 3]);

    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await arrivedIn(page, 'home');
    await climbUp(page);
    await stands(page, 'home-chair', [8, 3]);
    await enterRoof(page);
    await lift(page, isMobile, roofWith(at('home-chair', 8, 3)), 'home-chair');
    await tapCell(page, isMobile, [4, 1]);
    await setDown(page, 'chair');
    await stands(page, 'home-chair', [4, 1]);
    await page.reload();
    await arrivedIn(page, 'home');
    await climbUp(page);
    await expect(editing(page, 'roof')).toHaveCount(0);
    await stands(page, 'home-chair', [8, 3]);
    expect(roomsSent(sent)).toEqual([
      { p_room: 'roof', p_layout: roofWith(at('home-chair', 8, 3)) },
    ]);
  });

  // One round; turning, putting back and putting away by keys are corner-decorate’s.
  test('by keyboard alone: place a chair in the far corner, hang a clock, Done', async ({
    page,
  }) => {
    const sent = saves(page);
    await openRoof(page, ROOF_STARTER, { owned: ['home-chair', 'home-clock'] });
    const enter = () => page.keyboard.press('Enter');
    const through = async (name: string) => {
      await tabTo(page, button(page, name));
      await enter();
    };
    await through('Decorate');
    await expect(editing(page, 'roof')).toBeVisible();
    await focusKept(page);
    await through('Pick up the chair');
    await keyTo(page, [COLS - 1, ROWS - 1]);
    await enter();
    await setDown(page, 'chair');
    await stands(page, 'home-chair', [COLS - 1, ROWS - 1]);
    await through('Pick up the clock');
    await keyTo(page, [11, 0]);
    await enter();
    await setDown(page, 'clock');
    await hangs(page, 'home-clock', 5);
    await through('Done');
    await expect(button(page, 'Decorate')).toBeFocused();
    await hangs(page, 'home-clock', 5);
    expect(roomsSent(sent)).toEqual([
      {
        p_room: 'roof',
        p_layout: roofWith(at('home-chair', COLS - 1, ROWS - 1, 'left'), {
          id: 'home-clock',
          slot: 5,
        }),
      },
    ]);
  });

  test('a roof or a room that can’t be read or drawn isn’t offered for decorating', async ({
    page,
  }) => {
    await openRoof(page);
    await expect(button(page, 'Decorate')).toBeVisible();
    const unread = (which: 'home' | 'roof') => (route: Route) =>
      (route.request().postDataJSON() as { p_room?: string }).p_room === which
        ? route.fulfill({ status: 500, json: {} })
        : route.fallback();
    const reopen = async (hash = '') => {
      await page.goto(`/house?view=corner${hash}`);
      await page.reload();
    };

    // The room unread: what stands down there is unknown, so nothing is set out up here.
    await page.route('**/rest/v1/rpc/my_home', unread('home'));
    await reopen();
    await expect(page.getByText(/can’t be decorated/)).toBeVisible();
    // Up there the line names what is wrong there: the roof itself is the player’s own.
    const roofLine = 'Your room couldn’t be read, so the roof can’t be decorated. Reload';
    await climbUp(page);
    await expect(page.getByRole('alert')).toHaveText(new RegExp(roofLine.slice(0, -7)));
    await expect(button(page, 'Down to your room')).toBeVisible();
    await expect(button(page, 'Decorate')).toHaveCount(0);
    // Opened straight on it too, on a small phone at large text, with Reload in reach.
    await reopen('#roof');
    await arrivedIn(page, 'roof');
    const size = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await expect(page.getByRole('alert')).toContainText(roofLine);
    await button(page, 'Reload').click({ trial: true });
    await expect(button(page, 'Decorate')).toHaveCount(0);
    await page.setViewportSize(size ?? { width: 1280, height: 720 });

    // The roof unread: there's no way up.
    await page.unroute('**/rest/v1/rpc/my_home');
    await page.route('**/rest/v1/rpc/my_home', unread('roof'));
    await reopen('#roof');
    await arrivedIn(page, 'home');
    await expect(button(page, 'Up to the roof')).toHaveCount(0);

    // The roof's picture lost: nothing to set pieces out on.
    await page.unroute('**/rest/v1/rpc/my_home');
    await page.route(/\/assets\/roof-[\w-]+\.avif$/, (route) => route.abort());
    await reopen('#roof');
    await expect(page.getByRole('alert')).toContainText('pictures couldn’t be loaded.');
    await expect(scene(page)).toHaveAttribute('data-room', 'roof');
    await expect(button(page, 'Decorate')).toHaveCount(0);

    await page.unroute(/\/assets\/roof-[\w-]+\.avif$/);
    await reopen('#roof');
    await arrivedIn(page, 'roof');
    await expect(button(page, 'Decorate')).toBeVisible();
  });
});
