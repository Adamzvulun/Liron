// The house and roof on an upright phone or tablet (#1473): seen from farther, from the back
// corner to the front one, a finger slides to the sides, and taps forgive. A computer is as it was.
import type { CDPSession, Page } from '@playwright/test';
import listing from '../../src/assets/corner/corner.json' with { type: 'json' };
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { ROOF_STARTER, STARTER } from '../../src/core/home/layout.ts';
import { at, BARE, piece, pointOn, scene } from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { viewSet } from './over-figure.ts';

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, 'a finger’s view; a computer is left as it was');
});

type Spot = readonly [number, number];
const [boxX = 0, boxY = 0, boxW = 0] = listing.box;
/** The floor's edges, and in the house the walls' outermost points. */
const FLOOR: Spot[] = [floorPoint(0, 0), floorPoint(18, 0), floorPoint(18, 13), floorPoint(0, 13)];
/** The back corner’s top and the front corner. */
const BACK_TO_FRONT: Spot[] = [[floorPoint(0, 0)[0], boxY + 12], floorPoint(18, 13)];
async function open(
  page: Page,
  { hash = '', home = STARTER as unknown, owned = [] as string[] } = {},
) {
  await signedIn(page, [], [], null, [], { home, roof: ROOF_STARTER, owned });
  await page.goto(`/house?view=corner${hash}`);
  await ready(page);
}
async function ready(page: Page) {
  await expect(page.locator('g[data-facing] [data-part="legL"]')).toBeVisible();
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  await viewSet(page);
}

/** Points of the stage that are off the screen, or have a button or a line over them. */
const hidden = (page: Page, points: readonly Spot[]) =>
  scene(page).evaluate(
    (svg: SVGSVGElement, points) =>
      points.filter(([x, y]) => {
        const s = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix);
        return !document.elementFromPoint(s.x, s.y)?.closest('.corner__scene');
      }),
    points,
  );
const onScreen = (page: Page, [x, y]: Spot) =>
  scene(page).evaluate(
    (svg: SVGSVGElement, [x, y]) => {
      const s = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix);
      return [s.x, s.y] as [number, number];
    },
    [x, y] as const,
  );
const view = async (page: Page) =>
  ((await scene(page).getAttribute('viewBox')) ?? '').split(' ').map(Number);
/** Fingers, as the browser hears them. */
async function fingers(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: Spot[]) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at.map(([x, y], id) => ({ x, y, id })),
    });
}
type Touch = Awaited<ReturnType<typeof fingers>>;
async function drag(touch: Touch, [x, y]: Spot, [dx, dy]: Spot) {
  await touch('touchStart', [x, y]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [x + (dx * i) / 8, y + (dy * i) / 8]);
  // At rest before the finger lifts: Chromium takes a tap after a fling as what stops it, and
  // gives it no click.
  await new Promise((done) => setTimeout(done, 150));
  await touch('touchMove', [x + dx, y + dy]);
  await touch('touchEnd');
}
test('entering shows the house and the roof from the back corner to the front, and you', async ({
  page,
}) => {
  await open(page);
  const figure = page.locator('g[data-facing]');
  for (const place of ['home', 'roof']) {
    if (place === 'roof') {
      await page.getByRole('button', { name: 'Up to the roof' }).click();
      await expect(scene(page)).toHaveAttribute('data-room', 'roof');
      await ready(page);
    }
    for (const [width, height] of [
      [320, 568],
      [360, 640],
      [390, 844],
      [430, 932],
      [768, 1024],
    ] as const) {
      await page.setViewportSize({ width, height });
      const where = `${place} ${width}x${height}`;
      await expect.poll(() => hidden(page, BACK_TO_FRONT), { message: where }).toEqual([]);
      const you = await figure.boundingBox();
      expect((you?.x ?? -1) >= 0 && (you?.x ?? 0) + (you?.width ?? 0) <= width, where).toBe(true);
      // 1,100 across 390, or farther only to fit the height; never past the room’s width.
      // Waited for: the view takes the new size’s shape a frame or more after the screen does.
      const least = Math.min(1760, (1100 / 390) * width) - 1;
      await expect
        .poll(
          async () => {
            const [, , w = 0, h = 0] = await view(page);
            const r = await scene(page).boundingBox();
            const its = !!r && Math.abs(w / h - r.width / r.height) < 0.005;
            return its && w >= least && w <= boxW + 1 ? 'fits' : `${w} × ${h}`;
          },
          { message: where },
        )
        .toBe('fits');
    }
  }
  await expect(page.getByRole('button', { name: /Closer|Whole/ })).toHaveCount(0);
});

test('a finger slides to every corner, held at the room’s edges, and never walks', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const touch = await fingers(page);
  const before = await view(page);
  expect(before[2]).toBeCloseTo(1100, 0);
  await drag(touch, [200, 400], [-120, -60]);
  const slid = await view(page);
  expect(slid[0]).toBeGreaterThan((before[0] ?? 0) + 100);
  // The room’s whole height fits, so it doesn’t move up or down.
  expect(slid[1]).toBeCloseTo(before[1] ?? 0, 0);
  for (const corner of FLOOR) {
    for (let i = 0; i < 4 && (await hidden(page, [corner])).length; i++) {
      const [x] = await onScreen(page, corner);
      await drag(touch, [195, 420], [Math.max(-150, Math.min(150, 195 - x)), 0]);
    }
    expect(await hidden(page, [corner]), `corner ${corner.join(',')}`).toEqual([]);
  }
  // Far past each edge: it stops with the edge in sight, and comes back at once.
  for (let i = 0; i < 6; i++) await drag(touch, [50, 400], [300, 0]);
  expect((await view(page))[0]).toBeCloseTo(boxX, 0);
  await drag(touch, [300, 400], [-100, 0]);
  expect((await view(page))[0]).toBeGreaterThan(boxX + 100);
  for (let i = 0; i < 6; i++) await drag(touch, [350, 400], [-300, 0]);
  const [left = 0, , wide = 0] = await view(page);
  expect(left + wide).toBeCloseTo(boxX + boxW, 0);
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
  // A walk brings the view back to the figure, without a jump.
  const [was = 0, now = 0] = await scene(page).evaluate((svg) => {
    const x = () => Number(svg.getAttribute('viewBox')?.split(' ')[0]);
    const before = x();
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    return [before, x()];
  });
  expect(Math.abs(now - was)).toBeLessThanOrEqual(8.5);
  await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
  const at = floorPoint(0.5, 5.5)[0];
  await expect
    .poll(async () => {
      const [x = 0, , w = 0] = await view(page);
      return Math.round(x + w / 2 - Math.max(boxX + w / 2, at));
    })
    .toBe(0);
});

test('two fingers and a drag that ends outside the room walk nothing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const touch = await fingers(page);
  // On the floor, where one finger’s tap would walk.
  const floor = await onScreen(page, floorPoint(9.5, 6.5));
  // Side by side, so no pinch: that one zooms, and has its own test.
  const two = (dx: number): Spot[] => [
    [floor[0] - 30 + dx, floor[1]],
    [floor[0] + 30 + dx, floor[1]],
  ];
  const before = await view(page);
  for (const to of [0, -90]) {
    await touch('touchStart', ...two(0));
    await touch('touchMove', ...two(to));
    await touch('touchEnd');
  }
  await viewSet(page);
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  expect(await view(page)).toEqual(before);
  // A second finger set down during a walk changes nothing of it.
  await page.getByRole('group', { name: /^Your room, seen/ }).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await touch('touchStart', ...two(0));
  await touch('touchEnd');
  await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
  await expect(scene(page)).toHaveAttribute('data-at', '6,4');
  // A drag that ends over the way back walks and leaves nothing.
  await drag(touch, floor, [30 - floor[0], 30 - floor[1]]);
  await viewSet(page);
  await expect(scene(page)).toHaveAttribute('data-at', '6,4');
  await expect(page).toHaveURL(/view=corner/);
  await page.touchscreen.tap(...(await onScreen(page, floorPoint(8.5, 8.5))));
  await expect(scene(page)).toHaveAttribute('data-at', '8,8');
});

// The browser’s own zoom stays, for who needs it: it takes the two fingers from the room.
test('a pinch zooms the page, and walks nothing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const touch = await fingers(page);
  const [x, y] = await onScreen(page, floorPoint(9.5, 6.5));
  const before = await view(page);
  await touch('touchStart', [x - 30, y], [x + 30, y]);
  for (let half = 40; half <= 120; half += 10)
    await touch('touchMove', [x - half, y], [x + half, y]);
  await touch('touchEnd');
  await expect.poll(() => page.evaluate(() => window.visualViewport?.scale)).toBeGreaterThan(1.2);
  await viewSet(page);
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
  expect(await view(page)).toEqual(before);
});

test('a slide, then the phone on its side: a tap still walks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await drag(await fingers(page), [200, 400], [-120, 0]);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(scene(page)).not.toHaveAttribute('data-drag', /.*/);
  await viewSet(page);
  await page.touchscreen.tap(...(await onScreen(page, floorPoint(6.5, 6.5))));
  await expect(scene(page)).toHaveAttribute('data-at', '6,6');
});

test('a small piece wins a tap beside it, but not on the next square’s middle', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cushion = at('home-cushion', 8, 8);
  await open(page, { home: { ...BARE, pieces: [...BARE.pieces, cushion] }, owned: [cushion.id] });
  await expect(piece(page, cushion.id)).toBeVisible();
  // The next square’s middle is within a finger’s reach of the cushion, and is walked to.
  await page.touchscreen.tap(...(await onScreen(page, floorPoint(9.5, 8.5))));
  await expect(scene(page)).toHaveAttribute('data-at', '9,8');
  await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
  await expect(scene(page)).not.toHaveAttribute('data-seated', 'true');
  await viewSet(page);
  // The same square, but off its middle and beside the cushion: the cushion is meant.
  const [mx, my] = floorPoint(9.5, 8.5);
  await page.touchscreen.tap(...(await onScreen(page, [mx - 3, my - 21])));
  await expect(scene(page)).toHaveAttribute('data-seated', 'true');
});

/** The most the view moves from `was`, then in each 16 ms frame after, and all it moved: stage px. */
async function moves(page: Page, was: readonly number[], frames: number) {
  let [most, all] = [0, 0];
  let [x = 0, y = 0] = was;
  for (let i = 0; i < frames; i++) {
    // The first look is at what the tap itself did.
    if (i) await page.clock.runFor(16);
    const [nx = 0, ny = 0] = await view(page);
    const by = Math.hypot(nx - x, ny - y);
    [most, all, x, y] = [Math.max(most, by), all + by, nx, ny];
  }
  return { most, all };
}

test('after a slide, no frame of the way back moves the view more than a walk does', async ({
  page,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await drag(await fingers(page), [200, 400], [-130, 0]);
  const spot = await onScreen(page, floorPoint(9.5, 6.5));
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const slid = await view(page);
  await page.touchscreen.tap(...spot);
  const { most, all } = await moves(page, slid, 150);
  // 5.5 squares a second along a side of the grid is 5.4 stage px in 16 ms (2 px of this screen).
  expect(all).toBeGreaterThan(100);
  expect(most).toBeLessThanOrEqual(5.6);
  await expect(scene(page)).toHaveAttribute('data-at', '9,6');
});

test('a double tap after a slide ends on the square first tapped', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await drag(await fingers(page), [200, 400], [-130, 0]);
  const spot = await onScreen(page, floorPoint(9.5, 6.5));
  await page.touchscreen.tap(...spot);
  await page.waitForTimeout(200);
  await page.touchscreen.tap(...spot);
  await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
  await expect(scene(page)).toHaveAttribute('data-at', '9,6');
});

/** Slides the room until a point of the stage is well in from the sides. */
async function slideTo(page: Page, point: Spot) {
  const touch = await fingers(page);
  const { width = 0, height = 0 } = page.viewportSize() ?? {};
  for (let i = 0; i < 4; i++) {
    const [x] = await onScreen(page, point);
    if (x > 40 && x < width - 40) return;
    const dx = Math.max(-width / 3, Math.min(width / 3, width / 2 - x));
    const before = (await view(page))[0];
    await drag(touch, [width / 2, height / 2], [dx, 0]);
    if ((await view(page))[0] === before) return;
  }
}

test('a free corner is walked to, and every piece is used, by tap', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(page);
  for (const [col, row] of [
    [17, 12],
    [0, 12],
    [17, 0],
    [9, 6],
  ] as const) {
    const spot = floorPoint(col + 0.5, row + 0.5);
    await slideTo(page, spot);
    await page.touchscreen.tap(...(await onScreen(page, spot)));
    await expect(scene(page)).toHaveAttribute('data-at', `${col},${row}`);
  }
  await expect(scene(page)).not.toHaveAttribute('data-walking', /.*/);
  const tapPiece = async (id: string) => {
    const middle = await piece(page, id).evaluate((el: SVGImageElement) => {
      const b = el.getBBox();
      return [b.x + b.width / 2, b.y + b.height / 2] as const;
    });
    await slideTo(page, middle);
    await page.touchscreen.tap(...(await pointOn(page, true, STARTER, id)));
  };
  for (const [id, title] of [
    ['home:desk', /ledger/i],
    ['home:cupboard', /wardrobe/i],
    ['home:letterbox', /fellowship/i],
    ['home:shelf', /trophies/i],
  ] as const) {
    await tapPiece(id);
    const back = page.getByRole('dialog').getByRole('button', { name: /back|close/i });
    await expect(page.getByRole('dialog', { name: title }), id).toBeVisible();
    await back.first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await tapPiece('home:lantern');
  await expect(page.getByRole('log')).toContainText('The lantern is out.');
  await tapPiece('home:bed');
  await expect(scene(page)).toHaveAttribute('data-seated', 'true');
});

test('a near miss finds what is within a finger’s reach, and a far one does nothing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { home: BARE });
  const front = await onScreen(page, floorPoint(18, 13));
  // 40 px under the front corner: nothing is near.
  await page.touchscreen.tap(front[0], front[1] + 40);
  await viewSet(page);
  await expect(scene(page)).toHaveAttribute('data-at', '0,4');
  // 12 px under it: the front square is meant.
  await page.touchscreen.tap(front[0], front[1] + 12);
  await expect(scene(page)).toHaveAttribute('data-at', '17,12');
});

test('at twice the text the room is still seen, from farther', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await viewSet(page);
  const [, , w = 0] = await view(page);
  expect(w).toBeGreaterThan(1500);
  await expect(page.locator('g[data-facing] [data-part="legL"]')).toBeInViewport();
});

test('a phone on its side keeps its view, and no drag', async ({ page }) => {
  await page.setViewportSize({ width: 852, height: 393 });
  await open(page);
  await expect(scene(page)).not.toHaveAttribute('data-drag', /.*/);
  expect((await view(page))[3]).toBe(1000);
});

test('an upright phone loads the tall roof picture alone, and it reaches past every edge', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (r) => void (/\/roof[^/]*\.avif$/.test(r.url()) && asked.push(r.url())));
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { hash: '#roof' });
  const back = scene(page).locator('image[href*="roof-tall"]');
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    await viewSet(page);
    const r = await back.boundingBox();
    if (!r) throw new Error('no roof');
    expect(r.x, `${width}`).toBeLessThanOrEqual(0.5);
    expect(r.y, `${width}`).toBeLessThanOrEqual(0.5);
    expect(r.x + r.width, `${width}`).toBeGreaterThanOrEqual(width - 0.5);
    expect(r.y + r.height, `${width}`).toBeGreaterThanOrEqual(height - 0.5);
  }
  // Where very large text steps past the picture’s top, its own top color goes on.
  await expect(scene(page).locator('rect[fill="#38202f"]')).toHaveCount(1);
  expect(asked.filter((url) => !url.includes('roof-tall'))).toEqual([]);
});
