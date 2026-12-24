import type { Page } from '@playwright/test';
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { BARE, scene } from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// The walk in Your House from the corner (#1023, ADR 0069), at /house?view=corner.

const figure = (page: Page) => scene(page).locator('g[data-facing]');
const pet = (page: Page) => scene(page).locator('g[data-pet]');
const room = (page: Page) => page.getByRole('group', { name: /^Your room, seen/ });

async function open(page: Page, gear: Record<string, string> = {}) {
  const avatar = { gear: { legs: 'breeches', feet: 'boots', torso: 'tunic', ...gear } };
  await signedIn(page, [], [], null, [], { owned: Object.values(gear), avatar });
  await page.goto('/house?view=corner');
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  await expect(figure(page).locator('[data-part="legL"]')).toBeVisible();
}

/** Where a `translate(x y)` of the figure's or the pet's group has its feet. */
async function feet(group: ReturnType<typeof figure>) {
  const t = (await group.getAttribute('transform')) ?? '';
  const [x = NaN, y = NaN] = (t.match(/-?[\d.]+/g) ?? []).map(Number);
  return { x, y };
}
const middle = (col: number, row: number) => {
  const [x, y] = floorPoint(col + 0.5, row + 0.5);
  return { x, y };
};

async function tap(page: Page, col: number, row: number) {
  const { x, y } = middle(col, row);
  const [sx, sy] = await scene(page).evaluate(
    (svg: SVGSVGElement, [px, py]) => {
      const p = new DOMPoint(px, py).matrixTransform(svg.getScreenCTM() as DOMMatrix);
      return [p.x, p.y] as const;
    },
    [x, y] as const,
  );
  await page.mouse.click(sx, sy);
}

const stopped = (page: Page) => expect(scene(page)).not.toHaveAttribute('data-walking');

test('a tap walks there on its own legs, and the figure stands still at the end', async ({
  page,
}) => {
  await open(page);
  await tap(page, 4, 6);
  // Mid-walk: a leg is leaned from its hip.
  await expect(figure(page).locator('[data-part="legL"] > g')).toHaveAttribute(
    'transform',
    /^matrix\((?!1 0 0 1 0 0\))/,
  );
  await stopped(page);
  await expect.poll(() => feet(figure(page))).toEqual(middle(4, 6));
  // Its shadow is on the floor under it, and painted there.
  const shadow = scene(page).locator('[data-shadow]');
  await expect.poll(() => feet(shadow)).toEqual(middle(4, 6));
  await expect(shadow).not.toHaveAttribute('clip-path');
  for (const part of ['legL', 'legR', 'armL', 'armR'])
    await expect(figure(page).locator(`[data-part="${part}"] > g`)).toHaveAttribute(
      'transform',
      'matrix(1 0 0 1 0 0)',
    );
});

// The new size, in the plan's own numbers (#1294): 18 × 13.
test('the house is 18 by 13: the keys stop at its edges, and a tap finds each corner', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Only the panels' pieces, against the back wall: every corner is floor.
  await signedIn(page, [], [], null, [], { home: BARE });
  await page.goto('/house?view=corner');
  await expect(figure(page).locator('[data-part="legL"]')).toBeVisible();
  const press = async (key: string, times: number) => {
    for (let i = 0; i < times; i++) await room(page).press(key);
  };
  const at = async (col: number, row: number) => {
    await expect(scene(page)).toHaveAttribute('data-at', `${col},${row}`);
    expect(await feet(figure(page))).toEqual(middle(col, row));
    await expect(figure(page)).toBeInViewport({ ratio: 1 });
  };
  // The back corner, from two squares off.
  await press('ArrowUp', 2);
  await tap(page, 0, 0);
  await at(0, 0);
  // Down the left wall and round: more presses than there are squares, so it stops at the edge,
  // then two squares back and a tap on the corner.
  for (const [key, times, corner, back] of [
    ['ArrowDown', 14, [0, 12], 'ArrowUp'],
    ['ArrowRight', 20, [17, 12], 'ArrowLeft'],
    ['ArrowUp', 14, [17, 0], 'ArrowDown'],
  ] as const) {
    const [col, row] = corner;
    await press(key, times);
    await at(col, row);
    await press(back, 2);
    await tap(page, col, row);
    await at(col, row);
  }
});

test('taps and arrows in the middle of a walk end on the last one asked for', async ({ page }) => {
  await open(page);
  // Squares near enough to the door to be in a phone’s view.
  await tap(page, 3, 4);
  await tap(page, 2, 7);
  await tap(page, 4, 5);
  await room(page).press('ArrowRight');
  await expect(scene(page)).toHaveAttribute('data-at', '5,5');
  await stopped(page);
  expect(await feet(figure(page))).toEqual(middle(5, 5));
  // The square it stands on: nothing to walk.
  await tap(page, 5, 5);
  await stopped(page);
  expect(await feet(figure(page))).toEqual(middle(5, 5));
});

test('a held arrow key stops soon after it is let go', async ({ page }) => {
  await open(page);
  await room(page).focus();
  // Each `down` after the first is a repeat.
  for (let i = 0; i < 12; i++) await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  const col = Number(((await scene(page).getAttribute('data-at')) ?? '').split(',')[0]);
  expect(col).toBeGreaterThan(0);
  expect(col).toBeLessThanOrEqual(3);
  await stopped(page);
  expect(await feet(figure(page))).toEqual(middle(col, 4));
});

test('a pet starts beside the figure and ends a square behind it', async ({ page }) => {
  await open(page, { pet: 'sand-cat' });
  await expect(pet(page).locator('path').first()).toBeAttached();
  const start = await feet(pet(page));
  expect(start.y).toBe((await feet(figure(page))).y);
  expect(start.x).toBeGreaterThan((await feet(figure(page))).x + 40);
  await tap(page, 3, 4);
  await stopped(page);
  await expect.poll(() => feet(pet(page))).toEqual(middle(2, 4));
  // Its shadow is on the floor under it.
  expect(await feet(scene(page).locator('[data-pet-shadow]'))).toEqual(middle(2, 4));
});

test('after one step the pet is in sight, in the middle of the square left', async ({ page }) => {
  await open(page, { pet: 'sand-cat' });
  await expect(pet(page).locator('path').first()).toBeAttached();
  await room(page).press('ArrowRight');
  await stopped(page);
  expect(await feet(figure(page))).toEqual(middle(1, 4));
  expect(await feet(pet(page))).toEqual(middle(0, 4));
  expect(await feet(scene(page).locator('[data-pet-shadow]'))).toEqual(middle(0, 4));
});

test('a figure turning back past its pet never throws it aside', async ({ page }) => {
  await open(page, { pet: 'sand-cat' });
  await expect(pet(page).locator('path').first()).toBeAttached();
  await tap(page, 3, 4);
  await stopped(page);
  // The pet and its shadow, every time either is moved.
  await scene(page).evaluate((svg) => {
    const groups = ['[data-pet]', '[data-pet-shadow]'].map((s) => svg.querySelector(s) as Element);
    const seen: number[][] = [];
    const look = () =>
      seen.push(
        groups.flatMap((g) =>
          (g.getAttribute('transform')?.match(/-?[\d.]+/g) ?? []).slice(0, 2).map(Number),
        ),
      );
    const watch = new MutationObserver(look);
    for (const g of groups) watch.observe(g, { attributeFilter: ['transform'] });
    Object.assign(window, { seen });
  });
  await tap(page, 0, 4);
  await stopped(page);
  const seen = await page.evaluate(() => (window as unknown as { seen: number[][] }).seen);
  expect(seen.length).toBeGreaterThan(5);
  const { x: x0, y: y0 } = middle(0, 4);
  for (const [x = NaN, , sx = NaN, sy = NaN] of seen) {
    expect(x).toBe(sx);
    // On the middle line of row 4, which is the whole way there.
    expect(Math.abs(sy - y0 - (sx - x0) / 2)).toBeLessThan(1);
  }
});

test('a hidden tab draws no frames, and coming back doesn’t leap', async ({ page }) => {
  await open(page);
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await tap(page, 6, 7);
  await hide(true);
  const before = await feet(figure(page));
  await page.waitForTimeout(400);
  expect(await feet(figure(page))).toEqual(before);
  await hide(false);
  await stopped(page);
  expect(await feet(figure(page))).toEqual(middle(6, 7));
});

test('with reduced motion a tap and the pet are there at once, limbs straight', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, { pet: 'sand-cat' });
  await tap(page, 3, 4);
  // Read once, without waiting: a walk would still be on its way.
  expect(await scene(page).getAttribute('data-walking')).toBeNull();
  expect(await feet(figure(page))).toEqual(middle(3, 4));
  expect(await feet(pet(page))).toEqual(middle(2, 4));
});

test('a pet whose file fails to load is asked for again, and comes', async ({ page }) => {
  // Twice: the figure asks for the pet's file too, so once would be made up for without a retry.
  let asks = 0;
  await page.route(/\/assets\/sand-cat-[\w-]{8}\.json$/, (route) =>
    ++asks <= 2 ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue(),
  );
  await open(page, { pet: 'sand-cat' });
  await expect(pet(page).locator('path').first()).toBeAttached({ timeout: 10_000 });
  expect(asks).toBe(3);
});

// A companion never covers what you hold (#1219): it starts on the empty hand's side.
for (const [hand, side] of [
  ['lamp', -1],
  ['staff', 1],
] as const)
  test(`with a ${hand} in hand the pet starts on the empty hand’s side`, async ({ page }) => {
    await open(page, { pet: 'sand-cat', hand });
    await expect(pet(page).locator('path').first()).toBeAttached();
    const [you, its] = [await feet(figure(page)), await feet(pet(page))];
    // A failure says which it was: the held thing not drawn, or the pet on its side of you.
    await expect(figure(page).locator(`[data-wear="${hand}"]`).first()).toBeAttached();
    await expect
      .poll(async () => {
        const [me, cat] = [await feet(figure(page)), await feet(pet(page))];
        return { side: Math.sign(cat.x - me.x), me, cat };
      })
      .toMatchObject({ side });
    expect(Math.abs(its.x - you.x)).toBeGreaterThan(40);
    expect((await feet(scene(page).locator('[data-pet-shadow]'))).x).toBe(
      (await feet(pet(page))).x,
    );
  });

/** Holds the lamp’s file until `answer` says what to do with each ask. */
const lampFile = (page: Page, answer: Parameters<Page['route']>[1]) =>
  page.route(/\/assets\/lamp-[\w-]{8}\.json$/, answer);

const withLamp = {
  // What isn’t owned is taken off the look, and never asked for.
  owned: ['sand-cat', 'lamp', 'boots'],
  avatar: {
    gear: { legs: 'breeches', feet: 'boots', torso: 'tunic', pet: 'sand-cat', hand: 'lamp' },
  },
};

/**
 * Read inside the page at every change, so no frame slips between two looks: the pet’s side the
 * first time it is painted, and the first time the lamp is.
 */
const watchSides = (page: Page) =>
  page.addInitScript(() => {
    const first: Record<string, number> = {};
    Object.assign(window, { first });
    const x = (el: Element) => Number(/-?[\d.]+/.exec(el.getAttribute('transform') ?? '')?.[0]);
    new MutationObserver(() => {
      const you = document.querySelector('.corner__scene g[data-facing]');
      const its = document.querySelector('.corner__scene g[data-pet]');
      // Neither is seen until the room’s pictures are in.
      if (!you || !its || you.getAttribute('visibility') === 'hidden') return;
      if (its.querySelector('path')) first.pet ??= Math.sign(x(its) - x(you));
      if (you.querySelector('[data-wear="lamp"]')) first.lamp ??= Math.sign(x(its) - x(you));
    }).observe(document, { subtree: true, childList: true, attributeFilter: ['visibility'] });
  });
const firstSides = (page: Page) =>
  page.evaluate(() => (window as unknown as { first: object }).first);

test('the pet is never painted on the side of a lamp that is slow to come', async ({ page }) => {
  let come = () => {};
  const held = new Promise<void>((done) => (come = done));
  await lampFile(page, async (route) => {
    await held;
    await route.continue();
  });
  await watchSides(page);
  await signedIn(page, [], [], null, [], withLamp);
  const cat = page.waitForResponse(/\/assets\/sand-cat-[\w-]{8}\.json$/);
  await page.goto('/house?view=corner');
  await (await cat).finished();
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  come();
  await expect(figure(page).locator('[data-wear="lamp"]').first()).toBeAttached();
  await expect(pet(page).locator('path').first()).toBeAttached();
  expect(await firstSides(page)).toEqual({ pet: -1, lamp: -1 });
});

// The boots that never come keep the look from ever being all in: the lamp alone moves the pet.
for (const [name, lost] of [
  ['a lamp that fails', false],
  ['a lamp that fails, with boots that keep failing,', true],
] as const)
  test(`${name} doesn’t keep the pet away, which is off it as it comes`, async ({ page }) => {
    if (lost)
      await page.route(/\/assets\/boots-[\w-]{8}\.json$/, (route) =>
        route.fulfill({ status: 404, body: 'Not found' }),
      );
    let asks = 0;
    let come = () => {};
    const held = new Promise<void>((done) => (come = done));
    await lampFile(page, async (route) => {
      if (++asks === 1) return route.fulfill({ status: 404, body: 'Not found' });
      await held;
      await route.continue();
    });
    await watchSides(page);
    await signedIn(page, [], [], null, [], withLamp);
    // The room is read once the lamp has failed: the figure then asks again by itself, ahead of
    // the room’s own next try.
    const failed = page.waitForResponse(/\/assets\/lamp-[\w-]{8}\.json$/);
    await page.route('**/rest/v1/rpc/my_home', async (route) => {
      await (await failed).finished();
      await route.fallback();
    });
    await page.goto('/house?view=corner');
    await expect(pet(page).locator('path').first()).toBeVisible();
    come();
    await expect(figure(page).locator('[data-wear="lamp"]').first()).toBeAttached();
    expect(await firstSides(page)).toEqual({ pet: 1, lamp: -1 });
  });

test('a staff that fails leaves the pet off the lamp the figure still holds', async ({ page }) => {
  await page.route(/\/assets\/staff-[\w-]{8}\.json$/, (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );
  await signedIn(page, [], [], null, [], withLamp);
  await page.goto('/house?view=corner#wardrobe');
  const lamp = figure(page).locator('[data-wear="lamp"]').first();
  await expect(lamp).toBeAttached();
  await page.locator('label', { hasText: 'Walking staff' }).click();
  await page.getByRole('button', { name: 'Save my look' }).click();
  await expect(page.getByRole('button', { name: 'Save my look' })).toBeDisabled();
  await page.getByRole('button', { name: '← Back to the room' }).click();
  await expect(pet(page).locator('path').first()).toBeVisible();
  await expect(lamp).toBeAttached();
  expect(Math.sign((await feet(pet(page))).x - (await feet(figure(page))).x)).toBe(-1);
});

test('the figure is drawn differently in each of the four ways it faces', async ({ page }) => {
  await open(page);
  const drawings = new Set<string>();
  for (const [key, facing] of [
    ['ArrowRight', 'front false'],
    ['ArrowDown', 'front true'],
    ['ArrowLeft', 'back false'],
    ['ArrowUp', 'back true'],
  ] as const) {
    await room(page).press(key);
    await stopped(page);
    await expect(figure(page)).toHaveAttribute('data-facing', facing);
    // The paths and the mirroring, without the limbs' own lean, which the walk sets.
    const drawn = await figure(page)
      .locator('svg')
      .evaluate((svg) => svg.innerHTML.replace(/ transform="(rotate|matrix)\([^"]*\)"/g, ''));
    drawings.add(drawn);
  }
  expect(drawings.size).toBe(4);
});

/** In the wardrobe, takes what `pick` names for the hand, saves and goes back to the room. */
async function changeHand(page: Page, name: string) {
  await page.locator('label:has(input[name="gear-hand"])', { hasText: name }).click();
  await page.getByRole('button', { name: 'Save my look' }).click();
  await expect(page.getByRole('button', { name: 'Save my look' })).toBeDisabled();
  await page.getByRole('button', { name: '← Back to the room' }).click();
}
const side = async (page: Page) =>
  Math.sign((await feet(pet(page))).x - (await feet(figure(page))).x);

test('the pet stays in sight while a new thing to hold is on its way (#1387)', async ({ page }) => {
  let come = () => {};
  const held = new Promise<void>((done) => (come = done));
  await page.route(/\/assets\/staff-[\w-]{8}\.json$/, async (route) => {
    await held;
    await route.continue();
  });
  await signedIn(page, [], [], null, [], withLamp);
  await page.goto('/house?view=corner#wardrobe');
  const lamp = figure(page).locator('[data-wear="lamp"]').first();
  await expect(lamp).toBeAttached();
  await changeHand(page, 'Walking staff');
  await expect(pet(page).locator('path').first()).toBeVisible();
  await expect(lamp).toBeAttached();
  expect(await side(page)).toBe(-1);
  come();
  await expect(figure(page).locator('[data-wear="staff"]').first()).toBeAttached();
  await expect(pet(page).locator('path').first()).toBeVisible();
});

test('with another file failing, the pet stays off the lamp the figure still holds (#1387)', async ({
  page,
}) => {
  await page.route(/\/assets\/boots-[\w-]{8}\.json$/, (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );
  await signedIn(page, [], [], null, [], withLamp);
  await page.goto('/house?view=corner#wardrobe');
  const lamp = figure(page).locator('[data-wear="lamp"]').first();
  await expect(lamp).toBeAttached();
  await changeHand(page, 'Plain');
  await expect(pet(page).locator('path').first()).toBeVisible();
  await expect(lamp).toBeAttached();
  expect(await side(page)).toBe(-1);
});

test('a lamp that comes late is drawn without a step, though the boots never do (#1387)', async ({
  page,
}) => {
  await page.route(/\/assets\/boots-[\w-]{8}\.json$/, (route) =>
    route.fulfill({ status: 404, body: 'Not found' }),
  );
  let asks = 0;
  await lampFile(page, (route) =>
    ++asks <= 2 ? route.fulfill({ status: 404, body: 'Not found' }) : route.continue(),
  );
  await signedIn(page, [], [], null, [], withLamp);
  await page.goto('/house?view=corner');
  await expect(figure(page).locator('[data-wear="lamp"]').first()).toBeAttached({
    timeout: 15_000,
  });
  expect(await side(page)).toBe(-1);
});
