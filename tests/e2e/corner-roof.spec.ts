import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { seatOn } from '../../src/core/home/corner/use.ts';
import { wallPoint, WALL_PLACES } from '../../src/core/home/corner/walls.ts';
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  type Facing,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import type { Cell } from '../../src/core/home/path.ts';
import { expect, test } from './fixtures.ts';
import { overFigure, roundTheRoof, SMALL_PHONES } from './over-figure.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

// The roof seen from the corner (#1027), at /house?view=corner#roof: what home.spec.ts checks of
// today's roof (#472), and walking and sitting on its own 12 × 5 squares. The walk, the pet, the
// panels and the seats themselves are corner-walk's and corner-use's; friends live on the roof are
// visiting-live's; decorating up there comes with the second half.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const CARIM = '00000000-0000-0000-0000-0000000000c3';
const OWNED = FURNITURE_PIECES.map((d) => d.id);

const at = (id: string, col: number, row: number, facing: Facing = 'right'): Placed => ({
  id,
  at: [col, row],
  facing,
});
const roofWith = (...pieces: Placed[]): Layout => ({ ...ROOF_STARTER, pieces });
/** Furniture to the roof's far edges, turned and not, and on its walls. */
const FULL = roofWith(
  at('home-chair', 2, 2),
  at('home-cushion', 11, 4),
  at('home-bench', 4, 0),
  at('home-window-seat', 8, 0, 'away'),
  at('home-table', 5, 2),
  at('home-plant', 11, 0, 'to-left'),
  at('home-kilim', 8, 2),
  { id: 'home-clock', slot: 0 },
  { id: 'home-harbor', slot: 5 },
);

const scene = (page: Page) => page.locator('.corner__scene');
const figure = (page: Page) => scene(page).locator('g[data-facing]:not([data-friend])');
const piece = (page: Page, id: string) => scene(page).locator(`image[data-piece="${id}"]`);
const roof = (page: Page, whose = 'Your') =>
  page.getByRole('group', { name: new RegExp(`^${whose} roof, seen from the corner`) });
const room = (page: Page, whose = 'Your') =>
  page.getByRole('group', { name: new RegExp(`^${whose} room, seen from the corner`) });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const list = (page: Page) => page.getByRole('navigation', { name: 'In this room' });
const ask = (page: Page) => page.getByRole('group', { name: 'Open the roof' });
const said = (page: Page, line: string) => page.getByRole('status').filter({ hasText: line });
const cozy = (page: Page) => page.locator('p', { hasText: /^Coziness:/ });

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

/** The screen point of a point of the stage, through the view as it stands. */
const onScreen = (page: Page, point: readonly [number, number]) =>
  scene(page).evaluate((svg: SVGSVGElement, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix);
    return [p.x, p.y] as const;
  }, point);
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
      // Decorating up there is the second half (#1027): the room's must not be offered here.
      await expect(button(page, 'Decorate')).toHaveCount(0);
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

  test('a link to the roof opens on it, and a bare roof offers nothing to use', async ({
    page,
  }) => {
    await openRoof(page);
    await expect(heading(page, 'Your roof')).toBeFocused();
    await standsAt(page, [0, 4]);
    await expect(button(page, 'Down to your room')).toBeVisible();
    // As today's room, which lists nothing when there is nothing to use.
    await expect(button(page, 'In this room')).toHaveCount(0);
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
    await expect(said(page, 'The roof is yours.')).toBeVisible();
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
    const answer = await askSlowly(page);
    await button(page, 'Decorate').click();
    await page.locator('[data-cell="9,3"]').press('Enter');
    await button(page, 'Store the travel chest').click();
    await answer();
    await button(page, 'Done').click();
    await expect(button(page, 'Up to the roof')).toBeVisible();
    await expect(said(page, 'The roof is yours.')).toBeVisible();
    await expect(button(page, 'Decorate')).toBeFocused();
    await expect(scene(page)).toHaveAttribute('data-room', 'home');
    await expect(piece(page, 'home:chest')).toHaveCount(0);
  });

  test('after Not now, a roof that opens doesn’t carry you up', async ({ page }) => {
    const answer = await askSlowly(page);
    await button(page, 'Not now').click();
    await expect(ask(page)).toHaveCount(0);
    await answer();
    await expect(said(page, 'The roof is yours.')).toBeVisible();
    await expect(button(page, 'Up to the roof')).toBeFocused();
    await expect(scene(page)).toHaveAttribute('data-room', 'home');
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
    // The first words of each status line that appears from here on.
    await page.evaluate(() => {
      const first: string[] = [];
      Object.assign(window, { first });
      new MutationObserver((all) => {
        for (const node of all.flatMap((m) => [...m.addedNodes]))
          if (node instanceof Element)
            for (const el of [node, ...node.querySelectorAll('*')])
              if (el.matches('.corner__said')) first.push(el.textContent ?? '');
      }).observe(document.body, { childList: true, subtree: true });
    });
    answer();
    await arrivedIn(page, 'roof');
    await expect(said(page, 'The roof is yours.')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { first: string[] }).first)).toEqual([
      '',
    ]);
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

  test('the keys stop at the roof’s own edges, 12 by 5', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openRoof(page);
    for (const [key, times, end] of [
      ['ArrowDown', 2, [0, 4]],
      ['ArrowLeft', 2, [0, 4]],
      ['ArrowRight', 14, [11, 4]],
      ['ArrowDown', 2, [11, 4]],
      ['ArrowUp', 6, [11, 0]],
      ['ArrowRight', 2, [11, 0]],
      ['ArrowLeft', 14, [0, 0]],
      ['ArrowUp', 2, [0, 0]],
    ] as const) {
      for (let i = 0; i < times; i++) await roof(page).press(key);
      await expect(scene(page)).toHaveAttribute('data-at', end.join(','));
      await standsAt(page, end);
      // The view goes with the figure to each edge.
      await expect(figure(page)).toBeInViewport({ ratio: 1 });
    }
  });

  test('a tap off the roof does nothing, though the room has squares there', async ({ page }) => {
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
    await nothing([2, 6], [0, 4]);
    for (let i = 0; i < 11; i++) await roof(page).press('ArrowRight');
    for (let i = 0; i < 2; i++) await roof(page).press('ArrowUp');
    await nothing([12, 2], [11, 2]);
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
    await button(page, 'In this room').click();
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
        ['ArrowUp', 4],
        ['ArrowRight', 11],
        ['ArrowDown', 4],
        ['ArrowLeft', 11],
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
      await reach('Down to your room');
      await clearOfFigure('Down to your room');
      await expect(page.getByRole('link', { name: '← Back to your house' })).toBeInViewport({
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
