// The house and roof on an upright phone or tablet (#1473): seen from farther, from the back
// corner to the front one, a finger slides to the sides, and taps forgive. A computer is as it was.
import type { CDPSession, Page } from '@playwright/test';
import listing from '../../src/assets/corner/corner.json' with { type: 'json' };
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { ROOF_STARTER, STARTER } from '../../src/core/home/layout.ts';
import { piece, pointOn, scene } from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { viewSet } from './over-figure.ts';

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, 'a finger’s view; a computer is left as it was');
});

type Spot = readonly [number, number];
const [boxX = 0, , boxW = 0] = listing.box;
/** The floor's edges, and in the house the walls' outermost points. */
const FLOOR: Spot[] = [floorPoint(0, 0), floorPoint(18, 0), floorPoint(18, 13), floorPoint(0, 13)];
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

test(
  'a finger slides to every corner, held at the room’s edges, and never walks',
  { tag: '@phone' },
  async ({ page }) => {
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
  },
);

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

test(
  'a free corner is walked to, and every piece is used, by tap',
  { tag: '@phone' },
  async ({ page }) => {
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
  },
);
