import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { floorPoint, GRIDS } from '../../src/core/home/corner/grid.ts';
import { seatOn } from '../../src/core/home/corner/use.ts';
import { wallPoint, WALL_PLACES } from '../../src/core/home/corner/walls.ts';
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import type { Cell } from '../../src/core/home/path.ts';
import {
  at,
  axe,
  BARE,
  button,
  diamond,
  diamonds,
  freePlaces,
  lineInSight,
  editing,
  everyDiamond,
  focusKept,
  hangs,
  hung,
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
  holding,
  wordsAsAdded,
  aMoment,
} from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { overFigure, roundTheRoof, SMALL_PHONES, viewSet } from './over-figure.ts';
import { wireRelay } from './fake-realtime.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

// The roof seen from the corner (#1027), at /house?view=corner#roof: the roof’s own
// things (#472), walking and sitting on its own squares, and decorating up there. The
// walk, the pet, the panels and the seats themselves are corner-walk's and corner-use's; friends
// live on the roof are visiting-live's; what Decorate does in either place is corner-decorate's.
// Done in Decorate saves; Cancel and leaving send nothing.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const CARIM = '00000000-0000-0000-0000-0000000000c3';
const ADAM = '00000000-0000-0000-0000-000000000001';
const OWNED = FURNITURE_PIECES.map((d) => d.id);
const { cols: COLS, rows: ROWS } = GRIDS.roof;

const roofWith = (...pieces: Placed[]): Layout => ({ ...ROOF_STARTER, pieces });
/** Furniture to the roof's far edges, turned and not, and on its walls. */
const FULL = roofWith(
  at('home-chair', 2, 2),
  at('home-cushion', COLS - 1, ROWS - 1),
  at('home-bench', 4, 0),
  at('home-window-seat', 8, 0, 'away'),
  at('home-table', 5, 2),
  at('home-plant', COLS - 1, 0, 'to-left'),
  at('home-kilim', 8, 2),
  { id: 'home-clock', slot: 0 },
  { id: 'home-harbor', slot: 5 },
);

const figure = (page: Page) => scene(page).locator('g[data-facing]:not([data-friend])');
const roof = (page: Page, whose = 'Your') =>
  page.getByRole('group', { name: new RegExp(`^${whose} roof, seen from the corner`) });
const room = (page: Page, whose = 'Your') =>
  page.getByRole('group', { name: new RegExp(`^${whose} room, seen from the corner`) });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const list = (page: Page) => page.getByRole('navigation', { name: /^(In this room|On the roof)$/ });
const ask = (page: Page) => page.getByRole('group', { name: 'Open the roof' });
const cozy = (page: Page) => page.locator('p', { hasText: /^Coziness:/ });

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

  // Done keeps the changed room until you leave the house (#1025): a climb isn't leaving.
  test('a room as Decorate left it is still so after a climb', async ({ page }) => {
    await open(page, { roof: ROOF_STARTER });
    await arrivedIn(page, 'home');
    await button(page, 'Decorate').click();
    await page.locator('[data-cell="9,3"]').press('Enter');
    await button(page, 'Store the travel chest').click();
    await button(page, 'Done').click();
    await expect(piece(page, 'home:chest')).toHaveCount(0);
    await button(page, 'Up to the roof').click();
    await arrivedIn(page, 'roof');
    await button(page, 'Down to your room').click();
    await arrivedIn(page, 'home');
    await expect(piece(page, 'home:bed')).toBeVisible();
    await expect(piece(page, 'home:chest')).toHaveCount(0);
  });

  // Opened on the roof, the room is asked for twice: the answer that comes last mustn’t win.
  test('a slow first read of the room doesn’t undo what Decorate left there', async ({ page }) => {
    await signedIn(page, [], [], null, [], { owned: OWNED, roof: ROOF_STARTER });
    let answer = () => {};
    const slow = new Promise<void>((done) => (answer = done));
    let held = false;
    await page.route('**/rest/v1/rpc/my_home', async (route) => {
      const { p_room } = route.request().postDataJSON() as { p_room?: string };
      if (p_room === 'home' && !held) {
        held = true;
        await slow;
      }
      await route.fallback();
    });
    await page.goto('/house?view=corner#roof');
    await arrivedIn(page, 'roof');
    await climbDown(page);
    await button(page, 'Decorate').click();
    await page.locator('[data-cell="9,3"]').press('Enter');
    await button(page, 'Store the travel chest').click();
    await button(page, 'Done').click();
    const late = page.waitForResponse('**/rest/v1/rpc/my_home');
    answer();
    await late;
    await climbUp(page);
    await climbDown(page);
    await expect(piece(page, 'home:bed')).toBeVisible();
    await expect(piece(page, 'home:chest')).toHaveCount(0);
  });

  test('a link to the roof opens on it, and a bare roof offers nothing to use', async ({
    page,
  }) => {
    await openRoof(page);
    await expect(heading(page, 'Your roof')).toBeFocused();
    await standsAt(page, [0, 4]);
    await expect(button(page, 'Down to your room')).toBeVisible();
    // Nothing to use, so nothing is listed.
    await expect(button(page, 'On the roof')).toHaveCount(0);
    await expect(page.locator('.corner .btn--main')).toHaveCount(0);
  });

  test('a link to a roof not opened yet shows the room, which offers it', async ({ page }) => {
    await open(page, { gems: 20 }, '#roof');
    await arrivedIn(page, 'home');
    await expect(button(page, 'The roof…')).toBeVisible();
    await expect(button(page, 'Up to the roof')).toHaveCount(0);
    await expect(ask(page)).toHaveCount(0);
  });

  test('climbing from a chair, or in the middle of a walk, leaves both behind', async ({
    page,
  }) => {
    const home: Layout = {
      v: 1,
      wallpaper: 'plaster',
      floor: 'planks',
      pieces: [at('home-chair', 2, 4), at('home-cushion', 9, 8)],
    };
    await open(page, { home, roof: ROOF_STARTER });
    await arrivedIn(page, 'home');
    await button(page, 'In this room').click();
    await list(page).getByRole('button', { name: 'Chair: sit down' }).click();
    await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
    for (const from of ['the chair', 'a walk']) {
      await test.step(from, async () => {
        if (from === 'a walk') {
          await button(page, 'In this room').click();
          await list(page).getByRole('button', { name: 'Cushion: sit down' }).click();
          await expect(scene(page)).toHaveAttribute('data-walking', /.*/);
        }
        await button(page, 'Up to the roof').click();
        await arrivedIn(page, 'roof');
        // Nothing may happen: longer than the walk left behind would have taken to end and sit.
        if (from === 'a walk') await page.waitForTimeout(1_000);
        await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
        await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
        await standsAt(page, [0, 4]);
        await button(page, 'Down to your room').click();
        await arrivedIn(page, 'home');
        await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
      });
    }
  });
});

test.describe('opening the roof', () => {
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

  const UNREAD = 'Couldn’t read your roof. Reload the page to try again.';
  const RECORDS = 'Your records couldn’t be read. Check your connection.';

  test('paid, the answer lost and the roof unread: it says to reload, by no dead button (#1387)', async ({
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
    await expect(page.getByText('try again.', { exact: false })).toHaveCount(1);
  });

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
      await expect(
        said(page, 'Couldn’t read your roof. Reload the page to try again.'),
      ).toBeVisible();
      await expect(button(page, 'The roof…')).toHaveCount(0);
      await expect(button(page, 'Up to the roof')).toHaveCount(0);
      // Still so after a round of Decorate, so still said: it is why there is no button.
      await button(page, 'Decorate').click();
      await button(page, 'Done').click();
      await expect(
        said(page, 'Couldn’t read your roof. Reload the page to try again.'),
      ).toBeVisible();
    });

  /** Asks to open the roof; the database answers when the test says, and the roof is then read. */
  async function askSlowly(page: Page) {
    await open(page, { gems: 20 });
    await arrivedIn(page, 'home');
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/open_roof', async (route) => {
      await held;
      await route.fallback();
    });
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await expect(button(page, 'Opening…')).toBeDisabled();
    return async () => {
      const read = page.waitForResponse('**/rest/v1/rpc/my_home');
      answer();
      await (await read).finished();
    };
  }

  test('a roof that opens while you decorate leaves your round alone', async ({ page }) => {
    await page.clock.install();
    const answer = await askSlowly(page);
    await button(page, 'Decorate').click();
    await page.locator('[data-cell="9,3"]').press('Enter');
    await button(page, 'Store the travel chest').click();
    await answer();
    // Past the moment a line takes to be put on the page: the round goes on.
    await page.clock.runFor(1_000);
    const added = await wordsAsAdded(page, '.corner__said');
    await button(page, 'Done').click();
    await expect(button(page, 'Up to the roof')).toBeVisible();
    await expect(said(page, 'The roof is yours.')).toBeVisible();
    // Put in once the line is on the page, or a screen reader doesn't say it.
    expect(await added()).toEqual(['']);
    await expect(button(page, 'Decorate')).toBeFocused();
    await expect(scene(page)).toHaveAttribute('data-room', 'home');
    await expect(piece(page, 'home:chest')).toHaveCount(0);
  });

  for (const how of ['Not now', 'Escape'] as const)
    test(`after ${how}, a roof that opens doesn’t carry you up`, async ({ page }) => {
      await page.clock.install();
      const answer = await askSlowly(page);
      if (how === 'Escape') await heading(page, 'The roof').press(how);
      else await button(page, how).click();
      await expect(ask(page)).toHaveCount(0);
      await answer();
      await expect(said(page, 'The roof is yours.')).toBeVisible();
      await expect(button(page, 'Up to the roof')).toBeFocused();
      await expect(scene(page)).toHaveAttribute('data-room', 'home');
      // Said already, it doesn’t come back after a round of Decorate.
      await button(page, 'Decorate').click();
      await button(page, 'Done').click();
      await expect(button(page, 'Decorate')).toBeFocused();
      await page.clock.runFor(1_000);
      expect(await said(page, 'The roof is yours.').count()).toBe(0);
    });

  for (const what of ['a tap on the offer’s own heading and edge', 'Not now and The roof… again'])
    test(`after ${what}, you are still at the offer and are taken up`, async ({ page }) => {
      const answer = await askSlowly(page);
      if (what.startsWith('Not now')) {
        await button(page, 'Not now').click();
        await button(page, 'The roof…').click();
      } else {
        await heading(page, 'The roof').click();
        await page.locator('.corner__offer .panel').click({ position: { x: 3, y: 3 } });
      }
      await expect(button(page, 'Opening…')).toBeDisabled();
      await answer();
      await expect(scene(page)).toHaveAttribute('data-room', 'roof');
    });

  // The room’s own line says what to do; one more arriving under it would move it.
  test('a room that can’t be read says only that, though the roof’s read failed too', async ({
    page,
  }) => {
    await page.clock.install();
    await signedIn(page, [], [], null, [], { owned: OWNED });
    await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
    const roofRead = page.waitForResponse((r) => !!r.request().postData()?.includes('roof'));
    await page.goto('/house?view=corner');
    await (await roofRead).finished();
    await expect(page.getByRole('alert')).toContainText('Your room couldn’t be loaded');
    // Past the moment a line takes to be put on the page.
    await page.clock.runFor(1_000);
    expect(await said(page, 'Couldn’t read your roof.').count()).toBe(0);
  });

  test('stays busy until the new roof is in, then is said in a line already there', async ({
    page,
  }) => {
    await open(page, { gems: 20 }, '#wardrobe');
    await arrivedIn(page, 'home');
    await page.keyboard.press('Escape');
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route('**/rest/v1/rpc/my_home', async (route) => {
      await held;
      await route.fallback();
    });
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await expect(button(page, 'Opening…')).toBeDisabled();
    const added = await wordsAsAdded(page, '.corner__said');
    answer();
    await arrivedIn(page, 'roof');
    await expect(said(page, 'The roof is yours. Decorate it with anything you own.')).toBeVisible();
    expect(await added()).toEqual(['']);
    // Nothing from the address opens over it.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await roof(page).press('ArrowRight');
    await expect(said(page, 'The roof is yours.')).toHaveCount(0);
  });
});

test('a climb reads nothing again, and two quick taps on the stairs climb once', async ({
  page,
  isMobile,
}) => {
  await openRoof(page);
  // Each floor is read the first time it is seen.
  await button(page, 'Down to your room').click();
  await arrivedIn(page, 'home');
  await button(page, 'Up to the roof').click();
  await arrivedIn(page, 'roof');
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/rest/v1/')) asked.push(r.url());
  });
  const down = button(page, 'Down to your room');
  if (isMobile) {
    const box = await down.boundingBox();
    if (!box) throw new Error('no stairs');
    const xy = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await page.touchscreen.tap(...xy);
    await page.touchscreen.tap(...xy);
  } else await down.dblclick();
  await arrivedIn(page, 'home');
  await expect(cozy(page)).toBeVisible();
  await button(page, 'Up to the roof').click();
  await arrivedIn(page, 'roof');
  await expect(cozy(page)).toBeVisible();
  expect(asked).toEqual([]);
});

test.describe('walking on the roof', () => {
  test('a tap walks there, on a phone too', async ({ page }) => {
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

  // The new size, in the plan's own numbers (#1294): 18 × 13.
  test('the roof is 18 by 13: the keys stop at its edges, and a tap finds each corner', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoof(page);
    const press = async (key: string, times: number) => {
      for (let i = 0; i < times; i++) await roof(page).press(key);
    };
    for (const [key, times, corner, back] of [
      ['ArrowDown', 14, [0, 12], 'ArrowUp'],
      ['ArrowRight', 20, [17, 12], 'ArrowLeft'],
      ['ArrowUp', 14, [17, 0], 'ArrowDown'],
      ['ArrowLeft', 20, [0, 0], 'ArrowRight'],
    ] as const) {
      // More presses than there are squares: it stops at the edge.
      await press(key, times);
      await expect(scene(page)).toHaveAttribute('data-at', corner.join(','));
      await standsAt(page, corner);
      // The view goes with the figure to each edge.
      await expect(figure(page)).toBeInViewport({ ratio: 1 });
      // Two squares away, and a tap back on the corner.
      await press(back, 2);
      await tapSquare(page, corner);
      await expect(scene(page)).toHaveAttribute('data-at', corner.join(','));
      await standsAt(page, corner);
    }
  });

  test('a tap past the roof’s last squares does nothing', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoof(page);
    const nothing = async (off: Cell, here: Cell) => {
      await tapSquare(page, off);
      // Dealt with inside the click itself. Read once: the line would clear itself while a
      // retrying check waited.
      expect(await said(page, 'Can’t get there.').count()).toBe(0);
      await expect(scene(page)).toHaveAttribute('data-at', here.join(','));
      await standsAt(page, here);
    };
    for (let i = 4; i < ROWS - 1; i++) await roof(page).press('ArrowDown');
    await nothing([1, ROWS], [0, ROWS - 1]);
    for (let i = 0; i < COLS - 1; i++) await roof(page).press('ArrowRight');
    for (let i = 2; i < ROWS - 1; i++) await roof(page).press('ArrowUp');
    await nothing([COLS, 2], [COLS - 1, 2]);
  });
});

test.describe('what is up there', () => {
  test('every piece is on its square or its wall place', async ({ page }) => {
    await openRoof(page, FULL);
    for (const p of FULL.pieces) {
      const { views } = JSON.parse(
        readFileSync(`src/assets/corner/pieces/${p.id}.json`, 'utf8'),
      ) as { views: Record<string, { box: number[] }> };
      const onFloor = 'at' in p;
      const anchor = onFloor ? floorPoint(...p.at) : wallPoint(p.slot);
      const way = onFloor
        ? views[p.facing]
          ? p.facing
          : 'room'
        : (WALL_PLACES[p.slot]?.wall ?? '');
      const [x = 0, y = 0, w = 0, h = 0] = views[way]?.box ?? [];
      await expect(piece(page, p.id)).toBeVisible();
      const drawn = await piece(page, p.id).evaluate((el: SVGImageElement) => {
        const b = el.getBBox();
        return [b.x, b.y, b.width, b.height];
      });
      const want = [(anchor?.[0] ?? NaN) + x, (anchor?.[1] ?? NaN) + y, w, h];
      for (const [i, n] of drawn.entries()) expect(n, p.id).toBeCloseTo(want[i] ?? NaN, 0);
    }
  });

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

  test('the coziness is the house’s, up there as downstairs', async ({ page }) => {
    await open(page, { roof: ROOF_STARTER, held: OWNED.slice(0, 3) });
    await arrivedIn(page, 'home');
    await expect(cozy(page)).toHaveText(/^Coziness: /);
    const line = (await cozy(page).textContent()) ?? '';
    await button(page, 'Up to the roof').click();
    await arrivedIn(page, 'roof');
    await expect(cozy(page)).toHaveText(line);
  });

  test('a picture that fails to load is said, and the way down still works', async ({ page }) => {
    await page.route(/\/assets\/roof-[\w-]+\.avif$/, (route) => route.abort());
    await open(page, { roof: roofWith(at('home-chair', 2, 2)) }, '#roof');
    await expect(page.getByRole('alert')).toContainText('The roof’s pictures couldn’t be loaded.');
    await expect(scene(page)).toHaveAttribute('data-room', 'roof');
    await expect(button(page, 'Reload')).toBeVisible();
    // Nothing stands in the sky.
    await expect(piece(page, 'home-chair')).toBeHidden();
    await button(page, 'Down to your room').click();
    await arrivedIn(page, 'home');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('screens', () => {
  test('a very wide screen shows no bare strip beside the picture', async ({
    page,
    isMobile,
  }, info) => {
    test.skip(isMobile, 'sizes of its own: once is enough');
    const { box } = JSON.parse(readFileSync('src/assets/corner/roof.json', 'utf8')) as {
      box: [number, number, number, number];
    };
    const [bx, by, bw, bh] = box;
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoof(page);
    // Turned to the size after it opened; 915 × 350 is a phone on its side under the browser's bars.
    for (const [width, height] of [
      [915, 350],
      [844, 320],
      [2560, 900],
      [412, 839],
    ] as const) {
      await page.setViewportSize({ width, height });
      // To each corner of the roof, where the view stops at what is painted.
      for (const [key, times] of [
        ['ArrowUp', ROWS - 1],
        ['ArrowRight', COLS - 1],
        ['ArrowDown', ROWS - 1],
        ['ArrowLeft', COLS - 1],
      ] as const) {
        for (let i = 0; i < times; i++) await roof(page).press(key);
        // What of the stage the screen's own edges show.
        await expect
          .poll(
            () =>
              scene(page).evaluate(
                (svg: SVGSVGElement, [bx, by, bw, bh]) => {
                  const back = (svg.getScreenCTM() as DOMMatrix).inverse();
                  const a = new DOMPoint(0, 0).matrixTransform(back);
                  const b = new DOMPoint(innerWidth, innerHeight).matrixTransform(back);
                  // Above the picture the sky goes on, a picture’s height of it.
                  return Math.max(bx - a.x, by - bh - a.y, b.x - bx - bw, b.y - by - bh);
                },
                [bx, by, bw, bh] as const,
              ),
            { message: `stage units past the picture at ${width}x${height}` },
          )
          .toBeLessThan(1);
        await expect(figure(page)).toBeInViewport({ ratio: 1 });
      }
      // For looking at: SHOTS=<folder>.
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/${info.project.name}-roof-${width}x${height}.png`,
        });
    }
  });

  test('a small phone, upright and sideways, has every button in reach', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone’s screens');
    const reach = async (name: string) => {
      const b = button(page, name);
      await b.scrollIntoViewIfNeeded();
      await expect(b).toBeInViewport({ ratio: 1 });
      expect((await b.boundingBox())?.height, name).toBeGreaterThanOrEqual(44);
      await b.click({ trial: true });
    };
    const clearOfFigure = async (name: string) => {
      const a = await button(page, name).boundingBox();
      const b = await figure(page).boundingBox();
      if (!a || !b) throw new Error('no box');
      const over =
        Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
        Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
      expect(over, `“${name}” over the figure, in px²`).toBe(0);
    };
    await open(page, { gems: 20 });
    for (const [width, height] of [
      [360, 640],
      [640, 360],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.reload();
      await arrivedIn(page, 'home');
      await reach('The roof…');
      await clearOfFigure('The roof…');
      await button(page, 'The roof…').click();
      await reach('Open the roof for 15 gems');
      await reach('Not now');
      await button(page, 'Not now').click();
    }
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await arrivedIn(page, 'roof');
    for (const [width, height] of [
      [360, 640],
      [640, 360],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const name of ['Down to your room', 'Decorate']) {
        await reach(name);
        await clearOfFigure(name);
      }
      await expect(page.getByRole('link', { name: '← Back to the square' })).toBeInViewport({
        ratio: 1,
      });
    }
  });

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

// The view passes down over the taller picture, and up over the sky, by what the buttons cover.
for (const size of SMALL_PHONES)
  test(`at ${size[0]}x${size[1]}, text at ${size[2]}%, nothing hides the figure on the roof`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone’s screens');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoof(page);
    await roundTheRoof(page, figure(page), roof(page), size);
  });

// The lines move up for the gold button by its own height: it is whole, and so is the figure.
test('at 320x568, text at 200%, the gold button comes and nothing hides the figure or it', async ({
  page,
  isMobile,
}) => {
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
});

// With a friend home, one line too many stands over the figure: the coziness line gives way.
for (const text of [175, 200])
  test(`at 320x568, text at ${text}%, a friend in the house and the gold button, nothing hides the figure`, async ({
    page,
    browser,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone’s screen');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const relay = wireRelay();
    const guest = await (await browser.newContext()).newPage();
    await relay.connect(page);
    await relay.connect(guest);
    const layout = roofWith(at('home-chair', 3, 4));
    await openRoof(page, layout, {
      me: { id: BASMA, name: 'Basma' },
      fellowship: { friends: [friendCard(ADAM, 'Adam')] },
    });
    await signedIn(guest, [], [], null, [], {
      fellowship: { friends: [friendCard(BASMA, 'Basma')] },
    });
    await guest.goto(`/house/visit/${BASMA}?view=corner`);
    await expect(page.locator('.corner__company')).toContainText('Adam');
    await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
    for (let i = 0; i < 2; i++) await roof(page).press('ArrowRight');
    await expect(button(page, 'Chair: sit down')).toBeInViewport({ ratio: 1 });
    await stopped(page);
    await viewSet(page);
    expect(await overFigure(figure(page))).toEqual([]);
    await guest.context().close();
  });

// The lowest way out and the lines at the foot keep apart, sat down at very large text (#1332).
test('at 320x400, text at 200%, “Down to your room” lies over no line while you sit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 400 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openRoof(page, roofWith(at('home-chair', 2, 2)));
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await viewSet(page);
  await tapSquare(page, [2, 2]);
  await expect(scene(page)).toHaveAttribute('data-seated', 'true');
  const under = await button(page, 'Down to your room').evaluate((down) => {
    const a = down.getBoundingClientRect();
    return [...document.querySelectorAll('.corner__bar p, .corner .btn--main')].flatMap((el) => {
      const b = el.getBoundingClientRect();
      return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        ? [el.textContent]
        : [];
    });
  });
  expect(under).toEqual([]);
});

// With nothing to use there is no “On the roof” to read it in (#1332).
test('at 320x400, text at 200%, a roof with nothing to use still shows its coziness', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 400 });
  await openRoof(page);
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await expect(button(page, 'On the roof')).toHaveCount(0);
  await expect
    .poll(async () => (await page.locator('.room-cozy__line').boundingBox())?.width)
    .toBeGreaterThan(100);
  await expect
    .poll(() => overFigure(page.locator('.corner__scene g[data-facing]:not([data-friend])')))
    .toEqual([]);
});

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
/** The diamond at the foot of each wall place, 0 to 5: where they were on the smaller roof. */
const FEET = [
  [0, 2],
  [0, 1],
  [0, 0],
  [9, 0],
  [10, 0],
  [11, 0],
] as const;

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

  test('a roof just opened is ready, empty-handed too, and a double tap opens it once', async ({
    page,
  }) => {
    await open(page, { gems: 20, owned: [] });
    await arrivedIn(page, 'home');
    await button(page, 'The roof…').click();
    await button(page, 'Open the roof for 15 gems').click();
    await arrivedIn(page, 'roof');
    await expect(button(page, 'Decorate')).toBeVisible();
    await button(page, 'Decorate').dblclick();
    await expect(editing(page, 'roof')).toBeVisible();
    await expect(region(page)).toHaveCount(1);
    await expect(diamonds(page)).toHaveCount(COLS * ROWS);
    await expect(
      region(page).getByText('No furniture yet. The Market sells it, and chests hold some.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Pick up/ })).toHaveCount(0);
    // No panel has to stand up here: an empty roof is fine.
    await leaveBy(page, 'Done');
  });

  test('takes furniture only: no starter piece, and what stands in your room stays down there', async ({
    page,
    isMobile,
  }) => {
    // Opened on the roof by its link: the room below was never on screen.
    await decorateRoof(page, ROOF_STARTER, {
      home: ROOM_CHAIR,
      owned: ['home-chair', 'home-plant', 'home-clock'],
    });
    const picks = region(page).getByRole('button', { name: /^Pick up/ });
    await expect(picks).toHaveText(['Pick up the plant', 'Pick up the clock']);
    await button(page, 'Pick up the plant').click();
    await tapCell(page, isMobile, [6, 2]);
    await setDown(page, 'plant');
    await button(page, 'Pick up the clock').click();
    await tapCell(page, isMobile, [0, 2]);
    await setDown(page, 'clock');
    await expect(picks).toHaveCount(0);
    // Today's words, with the last of them placed.
    await expect(region(page).getByText('Everything else you own is downstairs.')).toBeVisible();
  });

  test('keeps its own floor and walls: nothing to choose, though your room has', async ({
    page,
  }) => {
    await open(page, {
      roof: ROOF_STARTER,
      owned: [...OWNED, 'wallpaper-zellige', 'floor-terracotta'],
    });
    await arrivedIn(page, 'home');
    await button(page, 'Decorate').click();
    await region(page).getByRole('combobox', { name: 'Floor' }).selectOption('terracotta');
    await region(page).getByRole('combobox', { name: 'Wallpaper' }).selectOption('zellige');
    await button(page, 'Done').click();
    await climbUp(page);
    await enterRoof(page);
    await expect(region(page).getByRole('combobox')).toHaveCount(0);
    await expect(scene(page).locator('image[href*="/roof-"]')).toBeVisible();
    await expect(scene(page).locator('image[href*="walls-"], image[href*="floor-"]')).toHaveCount(
      0,
    );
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

  test('by tap: place, turn, move and put away, as far as the roof’s own edges', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorateRoof(page);
    await button(page, 'Pick up the chair').click();
    await tapCell(page, isMobile, [6, 2]);
    await setDown(page, 'chair');
    await stands(page, 'home-chair', [6, 2]);
    await lift(page, isMobile, roofWith(at('home-chair', 6, 2)), 'home-chair');
    await button(page, 'Turn the chair').click();
    await expect(said(page, 'The chair, facing right.')).toBeVisible();
    await tapCell(page, isMobile, [9, 3]);
    await setDown(page, 'chair');
    await stands(page, 'home-chair', [9, 3], 'to-right');
    // Bigger pieces keep on the floor.
    await button(page, 'Pick up the table').click();
    await tapCell(page, isMobile, [COLS - 1, ROWS - 1]);
    await setDown(page, 'table');
    await stands(page, 'home-table', [COLS - 2, ROWS - 2]);
    await button(page, 'Pick up the bench').click();
    await tapCell(page, isMobile, [COLS - 1, 0]);
    await setDown(page, 'bench');
    await stands(page, 'home-bench', [COLS - 3, 0]);
    const now = roofWith(
      at('home-chair', 9, 3, 'to-right'),
      at('home-table', COLS - 2, ROWS - 2),
      at('home-bench', COLS - 3, 0),
    );
    await lift(page, isMobile, now, 'home-chair');
    await button(page, 'Store the chair').click();
    await expect(said(page, 'Stored the chair in the tray.')).toBeVisible();
    await expect(piece(page, 'home-chair')).toHaveCount(0);
    await expect(button(page, 'Pick up the chair')).toBeVisible();
    expect(sent).toEqual([]);
  });

  test('by tap: a wall piece hangs on each of the six places, and comes down', async ({
    page,
    isMobile,
  }) => {
    await decorateRoof(page);
    await button(page, 'Pick up the clock').click();
    for (const [slot, foot] of FEET.entries()) {
      if (slot) await lift(page, isMobile, roofWith(hung('home-clock', slot - 1)), 'home-clock');
      await tapCell(page, isMobile, foot);
      await setDown(page, 'clock');
      await hangs(page, 'home-clock', slot);
    }
    await lift(page, isMobile, roofWith(hung('home-clock', 5)), 'home-clock');
    await button(page, 'Store the clock').click();
    await expect(piece(page, 'home-clock')).toHaveCount(0);
  });

  test('a tap past the roof’s last squares sets nothing down', async ({ page, isMobile }) => {
    await decorateRoof(page);
    await button(page, 'Pick up the plant').click();
    for (const off of [
      [2, ROWS],
      [COLS, 2],
      [COLS + 1, 4],
    ] as const) {
      await tapCell(page, isMobile, off);
      // Dealt with inside the click itself, so each is read once.
      expect(await said(page, holding('plant')).isVisible()).toBe(true);
      expect(await button(page, 'Put it back').isVisible()).toBe(true);
      expect(await piece(page, 'home-plant').count()).toBe(0);
    }
    await tapCell(page, isMobile, [2, 2]);
    await setDown(page, 'plant');
  });

  test('says why it refuses: the way up, a piece, the wall, and cutting one off', async ({
    page,
    isMobile,
  }) => {
    // The cushion in the front corner has one free neighbor left, the square behind it.
    await decorateRoof(
      page,
      roofWith(
        at('home-cushion', COLS - 1, ROWS - 1),
        at('home-chair', COLS - 2, ROWS - 1, 'left'),
        hung('home-clock', 0),
      ),
    );
    await axe(page);
    await button(page, 'Pick up the plant').click();
    await axe(page);
    for (const [cell, why] of [
      [[0, 4], 'That would block the door.'],
      [[COLS - 2, ROWS - 1], 'The plant would stand on the chair.'],
      [[COLS - 1, ROWS - 2], 'That would block the way to the cushion.'],
    ] as const) {
      await tapCell(page, isMobile, cell);
      await expect(said(page, why)).toBeVisible();
      await expect(button(page, 'Put it back')).toBeVisible();
    }
    await tapCell(page, isMobile, [6, 2]);
    await setDown(page, 'plant');
    await button(page, 'Pick up the harbor picture').click();
    await tapCell(page, isMobile, [0, 2]);
    await expect(said(page, 'The clock already hangs there.')).toBeVisible();
    await axe(page);
  });

  test('the arrows keep a held piece on the roof, and step along its own wall places', async ({
    page,
    isMobile,
  }) => {
    await decorateRoof(page, roofWith(at('home-chair', COLS - 2, ROWS - 1)));
    await diamond(page, [COLS - 2, ROWS - 1]).press('Enter');
    const stuck = said(page, 'The chair can’t go any farther that way.');
    await page.keyboard.press('ArrowDown');
    await expect(stuck).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(diamond(page, [COLS - 1, ROWS - 1])).toBeFocused();
    await expect(said(page, holding('chair'))).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(stuck).toBeVisible();
    await page.keyboard.press('Enter');
    await setDown(page, 'chair');
    await stands(page, 'home-chair', [COLS - 1, ROWS - 1]);

    await button(page, 'Pick up the clock').click();
    await expect(page.locator('[data-slot]')).toHaveCount(6);
    // A place in sight has the focus; which one depends on the screen. Start from the first.
    await expect(page.locator('[data-slot]:focus')).toHaveCount(1);
    await button(page, 'Left wall, place 1').focus();
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Left wall, place 2')).toBeFocused();
    await page.keyboard.press('Enter');
    await setDown(page, 'clock');
    await hangs(page, 'home-clock', 1);
    // And by a finger on a marked place.
    await lift(page, isMobile, roofWith(hung('home-clock', 1)), 'home-clock');
    const place = button(page, 'Right wall, place 2');
    if (isMobile) await place.tap();
    else await place.click();
    await setDown(page, 'clock');
    await hangs(page, 'home-clock', 4);
    await expect(page.locator('[data-slot]')).toHaveCount(0);
  });

  test('a clock from low in the tray brings the line and a free place of the roof’s into view', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await decorateRoof(page);
    // Looked away: down to the front of the house, where no wall place is in view.
    await page.locator('.corner__room').evaluate((el) => el.scrollTo(1e5, 1e5));
    await button(page, 'Pick up the clock').click();
    await lineInSight(page, 'Holding the clock.');
    await expect(button(page, 'Put it back')).toBeInViewport({ ratio: 1 });
    await expect.poll(() => freePlaces(page, 'roof')).toBeGreaterThan(0);
    await expect(page.locator('[data-slot]:focus')).toHaveAttribute('aria-label', /place \d$/);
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

  test(`${COLS * ROWS} named diamonds, each 24 px or more at 360 px wide, on their squares, in reach`, async ({
    page,
  }, info) => {
    test.slow();
    if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 640 });
    await decorateRoof(page);
    // It opens on the roof, not on the sky or the city.
    await expect(diamond(page, [6, 2])).toBeInViewport({ ratio: 1 });
    await everyDiamond(page, COLS, ROWS);
  });

  for (const [width, height] of [
    [360, 640],
    [640, 360],
  ] as const) {
    test(`at ${width} × ${height} the tray and buttons are in reach, and roof is left to tap`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'a phone’s screens');
      await page.setViewportSize({ width, height });
      await decorateRoof(page, CHAIR_UP);
      await lift(page, true, CHAIR_UP, 'home-chair');
      for (const name of [
        'Turn the chair',
        'Store the chair',
        'Put it back',
        'Done',
        'Cancel',
        'Pick up the plant',
      ]) {
        const b = button(page, name);
        await b.scrollIntoViewIfNeeded();
        await expect(b).toBeInViewport({ ratio: 1 });
        expect((await b.boundingBox())?.height, name).toBeGreaterThanOrEqual(24);
        await b.click({ trial: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await tapCell(page, true, [4, 3]);
      await setDown(page, 'chair');
    });
  }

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

test('on the roof with downstairs unread, nothing is listed or counted while it loads (#1387)', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'the same on both');
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  // Something up there to list.
  const cushion = { id: 'home-cushion', at: [4, 4] as [number, number], facing: 'right' as const };
  await signedIn(page, [], [], null, [], {
    owned: OWNED,
    roof: { ...ROOF_STARTER, pieces: [cushion] },
  });
  await page.route(/\/assets\/roof-.*\.avif/, async (route) => {
    await held;
    await route.fallback();
  });
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    (route.request().postDataJSON() as { p_room?: string }).p_room === 'home'
      ? route.fulfill({ status: 500, json: {} })
      : route.fallback(),
  );
  const counted = page.waitForResponse('**/rest/v1/rpc/my_home_held');
  await page.goto('/house?view=corner#roof');
  await expect(page.getByRole('alert')).toContainText('so the roof can’t be decorated');
  await (await counted).finished();
  const list = page.getByRole('button', { name: 'On the roof', exact: true });
  await expect(list).toHaveCount(0);
  await expect(page.getByText(/^Coziness:/)).toHaveCount(0);
  arrive();
  await expect(list).toBeVisible();
});
