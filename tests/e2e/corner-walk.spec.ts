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

test(
  'a tap walks there on its own legs, and the figure stands still at the end',
  { tag: '@phone' },
  async ({ page }) => {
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
  },
);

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

const withLamp = {
  // What isn’t owned is taken off the look, and never asked for.
  owned: ['sand-cat', 'lamp', 'boots'],
  avatar: {
    gear: { legs: 'breeches', feet: 'boots', torso: 'tunic', pet: 'sand-cat', hand: 'lamp' },
  },
};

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
