import type { Page } from '@playwright/test';
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import type { Layout, Placed } from '../../src/core/home/layout.ts';
import type { Cell } from '../../src/core/home/path.ts';
import {
  aMoment,
  at,
  BARE,
  button,
  diamonds,
  editing,
  focusKept,
  holding,
  keyTo,
  lift,
  linesSaid,
  piece,
  pointOn,
  said,
  saves,
  scene,
  stands,
  tabTo,
  tapCell,
} from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

// The grand pieces (#1908): treasures, not sold yet, so the player here already owns them. What
// every piece does (turn, double tap, Back, a failed save, the roof) is the other corner specs’.

const BED = 'home-canopy-bed'; // 4 × 4
const DIVAN = 'home-divan'; // 5 × 3
const FOUNTAIN = 'home-fountain'; // 3 × 3
const LAMP = 'home-lamp-tree'; // 1 × 1
/** What the lamp tree says, as the lantern does. */
const LAMP_OUT = 'The lamp tree is out.';
const LAMP_LIT = 'The lamp tree is lit.';
/** The fountain’s line in a friend’s house: its own says “your own roof”, untrue there. */
const THEIR_FOUNTAIN = /^Cool water under (?!your)[\w ]+\.$/;
const BASMA = '00000000-0000-0000-0000-0000000000b2';

const plus = (...pieces: Placed[]): Layout => ({ ...BARE, pieces: [...BARE.pieces, ...pieces] });
const walkGroup = (page: Page) => page.getByRole('group', { name: /^Your room, seen/ });
const newsOf = (page: Page) => linesSaid(page, '.corner__news');
const gold = (page: Page) => page.locator('.corner .btn--main');
const listButton = (page: Page) => page.getByRole('button', { name: 'In this room', exact: true });
const entry = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'In this room' }).getByRole('button', { name, exact: true });

async function pick(page: Page, name: string) {
  if (!(await entry(page, name).isVisible())) await listButton(page).click();
  await entry(page, name).click();
}

/** The room is all in, each piece of it drawn. */
async function furnished(page: Page, layout: Layout) {
  for (const p of layout.pieces) await expect(piece(page, p.id)).toBeVisible();
  await expect(scene(page).locator('image[data-piece]')).toHaveCount(layout.pieces.length);
  await expect(page.locator('.corner__loading')).toHaveCount(0);
}

async function open(page: Page, layout: Layout, extras: Extras) {
  await signedIn(page, [], [], null, [], { home: layout, ...extras });
  await page.goto('/house?view=corner');
  await furnished(page, layout);
}

async function decorate(page: Page) {
  await button(page, 'Decorate').click();
  await expect(diamonds(page).first()).toBeVisible();
}

/** The walk is over, and the figure is on the seat that stands from `at`, `size` squares. */
async function sitting(page: Page, [col, row]: Cell, [w, d]: [number, number]) {
  await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
  await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
  const figure = scene(page).locator('g[data-facing]:not([data-friend])');
  await expect(figure).toBeInViewport({ ratio: 1 });
  const feet = () =>
    figure.evaluate((g: SVGGElement) => {
      const r = g.getBoundingClientRect();
      const svg = g.ownerSVGElement as SVGSVGElement;
      const p = new DOMPoint(r.x + r.width / 2, r.bottom).matrixTransform(
        (svg.getScreenCTM() as DOMMatrix).inverse(),
      );
      return { x: p.x, y: p.y };
    });
  await expect.poll(async () => (await feet()).x).toBeGreaterThan(floorPoint(col, row + d)[0]);
  const { x, y } = await feet();
  expect(x).toBeLessThan(floorPoint(col + w, row)[0]);
  expect(y).toBeGreaterThan(floorPoint(col, row)[1] - 80);
  expect(y).toBeLessThan(floorPoint(col + w, row + d)[1] + 20);
}

test(
  'the canopy bed is set down, moved, still there after a reload, sat on, and stored',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.setTimeout(90_000);
    await open(page, BARE, { owned: [BED] });
    await decorate(page);
    await expect(button(page, 'Pick up the canopy bed')).toBeVisible();
    await button(page, 'Pick up the canopy bed').click();
    await tapCell(page, isMobile, [4, 8]);
    await expect(said(page, 'Set down the canopy bed.')).toBeVisible();
    await stands(page, BED, [3, 5]);
    // Picked straight up again: sooner than this it is a double tap’s second.
    await aMoment(page);
    await lift(page, isMobile, plus(at(BED, 3, 5)), BED);
    await tapCell(page, isMobile, [8, 10]);
    await expect(said(page, 'Set down the canopy bed.')).toBeVisible();
    await stands(page, BED, [7, 7]);
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeVisible();

    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    const moved = plus(at(BED, 7, 7));
    await page.goto('/house?view=corner'); // a fresh load
    await furnished(page, moved);
    await stands(page, BED, [7, 7]);

    const news = await newsOf(page);
    await pick(page, 'Canopy bed: sit down');
    await sitting(page, [7, 7], [4, 4]);
    await expect.poll(news).toEqual(['You sit down on the canopy bed.']);

    await decorate(page);
    await lift(page, isMobile, moved, BED);
    await button(page, 'Store the canopy bed').click();
    await expect(said(page, 'Stored the canopy bed in the tray.')).toBeVisible();
    await expect(button(page, 'Pick up the canopy bed')).toBeVisible();
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeVisible();
    await page.reload();
    await furnished(page, BARE);
    await expect(piece(page, BED)).toHaveCount(0);
  },
);

test('the lamp tree is put out and lit again, says so, and the lantern keeps its own light', async ({
  page,
}) => {
  await open(page, plus(at(LAMP, 3, 3)), { owned: [LAMP] });
  const lamp = piece(page, LAMP);
  const lantern = piece(page, 'home:lantern');
  await expect(lamp).toHaveAttribute('data-state', 'lit');
  await expect(lantern).toHaveAttribute('data-state', 'lit');
  const news = await newsOf(page);
  await pick(page, 'Lamp tree: light or put out');
  await expect(lamp).not.toHaveAttribute('data-state', 'lit');
  await expect.poll(news).toEqual([LAMP_OUT]);
  await expect(lantern).toHaveAttribute('data-state', 'lit');
  // Beside it now: the gold button lights it again.
  await expect(gold(page)).toHaveText('Lamp tree: light or put out');
  await aMoment(page);
  await gold(page).click();
  await expect(lamp).toHaveAttribute('data-state', 'lit');
  await expect.poll(news).toEqual([LAMP_OUT, LAMP_LIT]);
  await pick(page, 'Lantern: light or put out');
  await expect(lantern).not.toHaveAttribute('data-state', 'lit');
  await expect(lamp).toHaveAttribute('data-state', 'lit');
});

test('a fountain over the desk, or across the way from the door, is refused and nothing is lost', async ({
  page,
  isMobile,
}) => {
  test.setTimeout(60_000);
  // A chair and a plant beside the door leave one way in, which the fountain can close.
  const before = plus(at('home-chair', 0, 3), at('home-plant', 0, 5), at(FOUNTAIN, 3, 8));
  const sent = saves(page);
  await open(page, before, { owned: [FOUNTAIN, 'home-chair', 'home-plant'] });
  await decorate(page);
  await lift(page, isMobile, before, FOUNTAIN);
  const line = page.locator('.deco__say');
  await tapCell(page, isMobile, [9, 2]);
  await expect(line).toHaveText(/^The courtyard fountain would stand on the desk\./);
  await tapCell(page, isMobile, [2, 5]);
  await expect(line).toHaveText(/^That would block the way to the [a-z ]+\./);
  // Still in hand: Done puts it back where it stood.
  await expect(button(page, 'Put it back')).toBeVisible();
  await button(page, 'Done').click();
  await expect(button(page, 'Decorate')).toBeVisible();
  await page.reload();
  await furnished(page, before);
  await stands(page, FOUNTAIN, [3, 8]);
  for (const body of sent) {
    const { p_layout } = JSON.parse(body) as { p_layout: Layout };
    expect(p_layout.pieces).toHaveLength(before.pieces.length);
    expect(p_layout.pieces).toEqual(expect.arrayContaining(before.pieces));
  }
});

test('by keyboard: the long divan is set down, sat on, and got up from', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'no keyboard on the phone');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, BARE, { owned: [DIVAN] });
  await tabTo(page, button(page, 'Decorate'));
  await page.keyboard.press('Enter');
  await expect(editing(page)).toBeVisible();
  await tabTo(page, button(page, 'Pick up the long divan'));
  await page.keyboard.press('Enter');
  await expect(said(page, holding('long divan'))).toBeVisible();
  await keyTo(page, [4, 8]);
  await page.keyboard.press('Enter');
  await expect(said(page, 'Set down the long divan.')).toBeVisible();
  await focusKept(page);
  await stands(page, DIVAN, [2, 6]);
  await tabTo(page, button(page, 'Done'));
  await page.keyboard.press('Enter');
  await expect(button(page, 'Decorate')).toBeFocused();

  const news = await newsOf(page);
  await tabTo(page, listButton(page));
  await page.keyboard.press('Enter');
  await tabTo(page, entry(page, 'Long divan: sit down'));
  await page.keyboard.press('Enter');
  await sitting(page, [2, 6], [5, 3]);
  await expect.poll(news).toEqual(['You sit down on the long divan.']);
  await focusKept(page);
  await walkGroup(page).press('ArrowLeft');
  await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
  await expect.poll(news).toContain('You get up.');
});

test('in a friend’s house: their fountain, divan and lamp tree stand there and can be used', async ({
  page,
  isMobile,
}) => {
  const theirs = plus(at(LAMP, 3, 3), at(FOUNTAIN, 3, 8), at(DIVAN, 9, 8));
  const sent = saves(page);
  await signedIn(page, [], [], null, [], {
    fellowship: { friends: [friendCard(BASMA, 'Basma')], homes: { [BASMA]: theirs } },
  });
  await page.goto(`/house/visit/${BASMA}?view=corner`);
  await furnished(page, theirs);
  // A piece to look at isn’t in “In this room”: a tap on it walks there.
  await page.mouse.click(...(await pointOn(page, isMobile, theirs, FOUNTAIN)));
  await expect(page.locator('.corner__said')).toHaveText(THEIR_FOUNTAIN);
  const news = await newsOf(page);
  await pick(page, 'Lamp tree: light or put out');
  await expect(piece(page, LAMP)).not.toHaveAttribute('data-state', 'lit');
  await expect.poll(news).toContain(LAMP_OUT);
  await pick(page, 'Long divan: sit down');
  await sitting(page, [9, 8], [5, 3]);
  await expect.poll(news).toContain('You sit down on the long divan.');
  expect(sent).toEqual([]);
});
