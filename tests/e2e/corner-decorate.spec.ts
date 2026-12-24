import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { cellAt, COLS, floorPoint, ROWS } from '../../src/core/home/corner/grid.ts';
import { wallPoint } from '../../src/core/home/corner/walls.ts';
import {
  FURNITURE_PIECES,
  ROOF_STARTER,
  STARTER,
  STARTER_PIECES,
  type Facing,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import { cellFeet } from '../../src/core/home/projection.ts';
import type { Cell } from '../../src/core/home/path.ts';
import { expect, test } from './fixtures.ts';
import { signedIn, type Extras } from './fake-supabase.ts';

// Decorating Your House from the corner (#1025), at /house?view=corner: today's Decorate on a
// 14 × 10 floor of diamonds. It is a preview and saves nothing until #1029. Each diamond is a
// <button data-cell="col,row"> (as the walk has data-at and data-piece); its words aren't pinned.

const DEFS = new Map([...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]));
const OWNED = FURNITURE_PIECES.map((d) => d.id);

const at = (id: string, col: number, row: number, facing: Facing = 'right'): Placed => ({
  id,
  at: [col, row],
  facing,
});
const hung = (id: string, slot: number): Placed => ({ id, slot });
const plus = (...pieces: Placed[]): Layout => ({
  ...STARTER,
  pieces: [...STARTER.pieces, ...pieces],
});
/** The four panels and the lantern, and an empty floor; wall place 0 is free. */
const BARE: Layout = {
  ...STARTER,
  pieces: [
    at('home:cupboard', 11, 0, 'left'),
    at('home:desk', 8, 0),
    hung('home:lantern', 1),
    hung('home:letterbox', 2),
    hung('home:shelf', 3),
  ],
};
const bare = (...pieces: Placed[]): Layout => ({ ...BARE, pieces: [...BARE.pieces, ...pieces] });
const CHAIR = bare(at('home-chair', 2, 6));
/** The clock on the first wall place, and the second one free. */
const HUNG: Layout = {
  ...BARE,
  pieces: [...BARE.pieces.filter((p) => p.id !== 'home:lantern'), hung('home-clock', 0)],
};

// ---- What is on the screen ----

const scene = (page: Page) => page.locator('.corner__scene');
const piece = (page: Page, id: string) => scene(page).locator(`image[data-piece="${id}"]`);
const diamonds = (page: Page) => page.locator('[data-cell]');
const diamond = (page: Page, [col, row]: Cell) => page.locator(`[data-cell="${col},${row}"]`);
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const region = (page: Page) => page.getByRole('region', { name: 'Decorate' });
const said = (page: Page, line: string) => page.getByRole('status').filter({ hasText: line });
const WALL_NAMES = new Set([...DEFS.values()].flatMap((d) => (d.place === 'wall' ? [d.name] : [])));
const holding = (name: string) =>
  WALL_NAMES.has(name)
    ? `Holding the ${name}. It goes on the wall: tap a marked place, or use the arrow keys and Enter.`
    : `Holding the ${name}. Tap where it goes, or use the arrow keys and Enter.`;
const editing = (page: Page) => page.getByRole('group', { name: /^Your room.*decorating/ });
/** A piece on the wall is a button of its own, named for it: not a diamond, nor the tray’s. */
const onWall = (page: Page, name: string) =>
  page
    .getByRole('button', { name: new RegExp(`^(?!Pick up|Store|Turn).*\\b${name}\\b`, 'i') })
    .and(page.locator(':not([data-cell])'));
const ELSEWHERE =
  'The clock goes on the wall. Tap a marked place, or use the arrow keys and Enter.';

/** The room is all in: every piece this build knows. */
async function furnished(page: Page, layout: Layout) {
  await expect(scene(page).locator('image[data-piece]')).toHaveCount(
    layout.pieces.filter((p) => DEFS.has(p.id)).length,
  );
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  for (const p of layout.pieces) await expect(piece(page, p.id)).toBeVisible();
}

async function open(page: Page, layout: Layout = STARTER, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], { owned: OWNED, home: layout, ...extras });
  await page.goto('/house?view=corner');
  await furnished(page, layout);
}

async function enter(page: Page) {
  const start = button(page, 'Decorate');
  await expect(start).toBeVisible();
  await start.click();
  await expect(editing(page)).toBeVisible();
  await expect(diamonds(page)).toHaveCount(COLS * ROWS);
}

/** Straight in, where the way in isn't what's tested: then every picture must decode. */
async function decorate(page: Page, layout: Layout = STARTER, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], { owned: OWNED, home: layout, ...extras });
  await page.goto('/house?view=corner');
  // It waits for the button, which comes once the room and the roof are read.
  await button(page, 'Decorate').click();
  await expect(diamonds(page)).toHaveCount(COLS * ROWS);
  const pictures = scene(page).locator('image[data-piece]');
  await expect(pictures).toHaveCount(layout.pieces.filter((p) => DEFS.has(p.id)).length);
  for (const p of layout.pieces) await expect(piece(page, p.id)).toBeVisible();
  await scene(page).evaluate((svg) =>
    Promise.all(
      [...svg.querySelectorAll('image')].map((el) => {
        const image = new Image();
        image.src = el.getAttribute('href') ?? '';
        return image.decode();
      }),
    ),
  );
}

/** Every save the page sends: this view must send none. */
function saves(page: Page) {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/rpc/save_home')) sent.push(r.postData() ?? '');
  });
  return sent;
}

// ---- Where a piece is drawn ----

const views = (id: string) =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../../src/assets/corner/pieces/${id.replace(':', '-')}.json`, import.meta.url),
        'utf8',
      ),
    ) as { views: Record<string, { box: number[] }> }
  ).views;

async function drawnFrom(page: Page, id: string, anchor: readonly [number, number], way: string) {
  const [dx = 0, dy = 0] = views(id)[way]?.box ?? [];
  await expect(async () => {
    const [x, y] = await piece(page, id).evaluate((el) => [
      Number(el.getAttribute('x')),
      Number(el.getAttribute('y')),
    ]);
    expect(x, `${id} across`).toBeCloseTo(anchor[0] + dx, 0);
    expect(y, `${id} down`).toBeCloseTo(anchor[1] + dy, 0);
  }).toPass({ timeout: 5000 });
}

/** A floor piece is drawn standing from this back square, facing this way. */
async function stands(page: Page, id: string, [col, row]: Cell, way = 'room') {
  await drawnFrom(page, id, floorPoint(col, row), way);
  await expect(piece(page, id)).toHaveAttribute(
    'href',
    way === 'room' ? /^(?!.*\.(away|to-left|to-right)\b)/ : new RegExp(`\\.${way}\\b`),
  );
}

/** A wall piece is drawn hanging from this place: 0 to 2 on the left wall, 3 to 5 on the right. */
async function hangs(page: Page, id: string, slot: number) {
  const anchor = wallPoint(slot);
  if (!anchor) throw new Error(`no wall place ${slot}`);
  await drawnFrom(page, id, anchor, slot < 3 ? 'left' : 'right');
}

// ---- What a player does with a finger or a mouse ----

const onScreen = (page: Page, point: readonly [number, number]) =>
  scene(page).evaluate((svg: SVGSVGElement, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix);
    return [p.x, p.y] as const;
  }, point);

/** Whether a point of the screen is room that nothing else lies over. */
const inRoom = (page: Page, [x, y]: readonly [number, number]) =>
  page.evaluate(
    ([x, y]) =>
      x > 2 &&
      y > 2 &&
      x < innerWidth - 2 &&
      y < innerHeight - 2 &&
      !!document.elementFromPoint(x, y)?.closest('[data-cell], .corner__room, .corner__scene'),
    [x, y] as const,
  );

/** Drags across the room, a finger on a phone and the mouse on a computer, to move the view. */
async function drag(page: Page, mobile: boolean, dx: number, dy: number) {
  // Start on bare room, where the drag ends on the screen too.
  const from = await page.evaluate(
    ([dx, dy]) => {
      const boxes = [...document.querySelectorAll('.corner__scene image[data-piece]')].map((el) =>
        el.getBoundingClientRect(),
      );
      const spots: [number, number][] = [];
      for (let y = 20; y < innerHeight - 20; y += 16)
        for (let x = 20; x < innerWidth - 20; x += 16) spots.push([x, y]);
      const far = ([x, y]: [number, number]) =>
        Math.hypot(x + dx / 2 - innerWidth / 2, y + dy / 2 - innerHeight / 2);
      return spots
        .sort((a, b) => far(a) - far(b))
        .find(
          ([x, y]) =>
            x + dx > 4 &&
            y + dy > 4 &&
            x + dx < innerWidth - 4 &&
            y + dy < innerHeight - 4 &&
            !!document.elementFromPoint(x, y)?.closest('[data-cell], .corner__room') &&
            !boxes.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom),
        );
    },
    [dx, dy] as const,
  );
  if (!from) throw new Error('no bare room to drag');
  const [x, y] = from;
  if (!mobile) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number }[],
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', [{ x, y }]);
  for (let i = 1; i <= 8; i++)
    await touch('touchMove', [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }]);
  await touch('touchEnd', []);
  await cdp.detach();
}

/** A thrown view glides: waits until it has stood still for six frames. */
const atRest = (page: Page) =>
  editing(page).evaluate(
    (el) =>
      new Promise<void>((done) => {
        let [last, still] = ['', 0];
        const look = () => {
          const now = `${el.scrollLeft},${el.scrollTop}`;
          [last, still] = [now, now === last ? still + 1 : 0];
          if (still < 6) requestAnimationFrame(look);
          else done();
        };
        look();
      }),
  );

/** Moves the view until a point of the stage can be tapped, and says where it is on screen. */
async function show(page: Page, mobile: boolean, point: readonly [number, number]) {
  for (let i = 0; i < 20; i++) {
    const xy = await onScreen(page, point);
    if (await inRoom(page, xy)) return xy;
    const size = page.viewportSize();
    if (!size) throw new Error('no viewport');
    const most = (n: number, side: number) => Math.max(-side / 3, Math.min(side / 3, n));
    await drag(
      page,
      mobile,
      most(size.width / 2 - xy[0], size.width),
      most(size.height * 0.4 - xy[1], size.height),
    );
    await atRest(page);
  }
  throw new Error(`the view can’t be moved to ${point.join(',')}`);
}

async function press(page: Page, mobile: boolean, [x, y]: readonly [number, number]) {
  if (mobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

/** Taps a diamond where the picture has it, moving the view there first. */
async function tapCell(page: Page, mobile: boolean, [col, row]: Cell) {
  await press(page, mobile, await show(page, mobile, floorPoint(col + 0.5, row + 0.5)));
}

/**
 * Where a finger goes on a piece's drawing: painted, on screen, with nothing drawn over it.
 * `over` asks for a point where that piece is painted behind; `above` for one off its squares.
 */
async function pointOn(
  page: Page,
  mobile: boolean,
  layout: Layout,
  id: string,
  { over, above }: { over?: string; above?: boolean } = {},
): Promise<[number, number]> {
  const middle = await piece(page, id).evaluate((el: SVGImageElement) => {
    const b = el.getBBox();
    return [b.x + b.width / 2, b.y + b.height / 2] as const;
  });
  await show(page, mobile, middle);
  const spots = await scene(page).evaluate(
    async (svg: SVGSVGElement, { id, over }) => {
      const all = await Promise.all(
        [...svg.querySelectorAll<SVGImageElement>('image[data-piece]')].map(async (el) => {
          const image = new Image();
          image.src = el.getAttribute('href') ?? '';
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const g = canvas.getContext('2d') as CanvasRenderingContext2D;
          g.drawImage(image, 0, 0);
          const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
          const box = el.getBBox();
          const [kx, ky] = [box.width / canvas.width, box.height / canvas.height];
          return { el, data, w: canvas.width, h: canvas.height, box, kx, ky };
        }),
      );
      const i = all.findIndex((p) => p.el.getAttribute('data-piece') === id);
      const own = all[i];
      if (!own) return [];
      const solid = (p: (typeof all)[number], x: number, y: number) =>
        x >= 0 && x < p.w && y >= 0 && y < p.h && (p.data[(y * p.w + x) * 4 + 3] ?? 0) > 200;
      const hit = (p: (typeof all)[number], s: DOMPoint) => {
        const q = s.matrixTransform((p.el.getScreenCTM() as DOMMatrix).inverse());
        return solid(p, Math.floor((q.x - p.box.x) / p.kx), Math.floor((q.y - p.box.y) / p.ky));
      };
      const toStage = (svg.getScreenCTM() as DOMMatrix).inverse();
      const out: { x: number; y: number; sx: number; sy: number }[] = [];
      for (let py = 3; py < own.h; py += 4)
        for (let px = 3; px < own.w; px += 4) {
          if (!solid(own, px, py)) continue;
          const s = new DOMPoint(own.box.x + px * own.kx, own.box.y + py * own.ky).matrixTransform(
            own.el.getScreenCTM() as DOMMatrix,
          );
          const under = document.elementFromPoint(s.x, s.y);
          if (!under?.closest('[data-cell], .corner__room')) continue;
          if (all.slice(i + 1).some((p) => hit(p, s))) continue;
          if (
            over &&
            !all.slice(0, i).some((p) => p.el.getAttribute('data-piece') === over && hit(p, s))
          )
            continue;
          const stage = s.matrixTransform(toStage);
          out.push({ x: s.x, y: s.y, sx: stage.x, sy: stage.y });
        }
      return out;
    },
    { id, over },
  );
  const placed = layout.pieces.find((p) => p.id === id);
  const def = DEFS.get(id);
  const onSquares = (s: { sx: number; sy: number }) => {
    const cell = cellAt(s.sx, s.sy);
    if (!cell || !placed || !def || !('at' in placed)) return false;
    const [c, r] = [cell[0] - placed.at[0], cell[1] - placed.at[1]];
    return c >= 0 && r >= 0 && c < def.size[0] && r < def.size[1];
  };
  const own = spots.filter(onSquares);
  const from = above ? spots.filter((s) => !onSquares(s)) : !over && own.length ? own : spots;
  expect(from.length, `a place to tap on ${id}`).toBeGreaterThan(0);
  const mx = from.reduce((sum, s) => sum + s.x, 0) / from.length;
  const my = from.reduce((sum, s) => sum + s.y, 0) / from.length;
  const best = from.reduce((a, b) =>
    Math.hypot(a.x - mx, a.y - my) <= Math.hypot(b.x - mx, b.y - my) ? a : b,
  );
  return [best.x, best.y];
}

/** Picks a piece up by tapping its drawing. */
async function lift(page: Page, mobile: boolean, layout: Layout, id: string) {
  await press(page, mobile, await pointOn(page, mobile, layout, id));
  await expect(said(page, holding(DEFS.get(id)?.name ?? id))).toBeVisible();
}

// ---- By keyboard alone ----

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 250; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target, 'reached with Tab').toBeFocused();
}

/** To a diamond: by the arrows where they move between diamonds, else by Tab. */
async function keyTo(page: Page, [col, row]: Cell) {
  await expect(diamond(page, [col, row])).toHaveCount(1);
  const on = () =>
    page.evaluate(() => document.activeElement?.getAttribute('data-cell') ?? undefined);
  let arrows = true;
  for (let i = 0; i < 250; i++) {
    const now = await on();
    if (now === `${col},${row}`) return;
    if (now && arrows) {
      const [x = 0, y = 0] = now.split(',').map(Number);
      await page.keyboard.press(
        x < col ? 'ArrowRight' : x > col ? 'ArrowLeft' : y < row ? 'ArrowDown' : 'ArrowUp',
      );
      if ((await on()) === now) arrows = false;
    } else await page.keyboard.press('Tab');
  }
  await expect(diamond(page, [col, row]), 'reached by keyboard').toBeFocused();
}

/** After a step the focus is still on something, not dropped to the page. */
const focusKept = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => !!document.activeElement && document.activeElement !== document.body),
    )
    .toBe(true);

/** And where it lands is a control or the room, on the screen, to carry on from. */
async function focusSensible(page: Page) {
  await focusKept(page);
  await expect(page.locator(':focus')).toBeInViewport();
  expect(
    await page.evaluate(
      () => !!document.activeElement?.closest('button, select, [role="button"], [role="group"]'),
    ),
  ).toBe(true);
}

const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

// ---- The journeys ----

test.describe('the way in and back', () => {
  test('Decorate says it saves nothing; Done and Cancel bring you back, again and again', async ({
    page,
  }) => {
    const sent = saves(page);
    await open(page);
    await expect(diamonds(page)).toHaveCount(0);
    for (const leave of ['Done', 'Cancel', 'Done']) {
      await enter(page);
      await focusKept(page);
      await expect(
        page.getByText('This is a preview: changes here aren’t saved yet.', { exact: true }),
      ).toBeVisible();
      await expect(region(page).getByRole('heading', { name: 'In the tray' })).toBeVisible();
      // While decorating the room is for moving things, not using them.
      await expect(button(page, 'In this room')).toBeHidden();
      await button(page, leave).click();
      await expect(diamonds(page)).toHaveCount(0);
      await expect(editing(page)).toHaveCount(0);
      await expect(region(page)).toHaveCount(0);
      await expect(button(page, 'Decorate')).toBeFocused();
      await expect(button(page, 'In this room')).toBeVisible();
    }
    expect(sent).toEqual([]);
  });

  test('a double tap on Decorate still opens it, once', async ({ page }) => {
    await open(page);
    await expect(button(page, 'Decorate')).toBeVisible();
    await button(page, 'Decorate').dblclick();
    await expect(editing(page)).toBeVisible();
    await expect(region(page)).toHaveCount(1);
    await expect(diamonds(page)).toHaveCount(COLS * ROWS);
  });

  test('leaving by Cancel, the way back or a reload keeps the room as saved', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page);
    const moveChest = async () => {
      await lift(page, isMobile, STARTER, 'home:chest');
      await tapCell(page, isMobile, [6, 7]);
      await expect(said(page, 'Set down the travel chest.')).toBeVisible();
      await stands(page, 'home:chest', [6, 6]);
    };
    await moveChest();
    await button(page, 'Cancel').click();
    await stands(page, 'home:chest', [9, 3]);
    await enter(page);
    await moveChest();
    await page.getByRole('link', { name: '← Back to your house' }).click();
    await expect(page.locator('.room__stage')).toBeVisible();
    await page.goBack();
    await furnished(page, STARTER);
    await expect(editing(page)).toHaveCount(0);
    await stands(page, 'home:chest', [9, 3]);
    await enter(page);
    await moveChest();
    await page.reload();
    await furnished(page, STARTER);
    await expect(editing(page)).toHaveCount(0);
    await stands(page, 'home:chest', [9, 3]);
    expect(sent).toEqual([]);
  });

  test('after Done you stand at the door: the gold button drops what you went to use', async ({
    page,
  }) => {
    const layout = { ...STARTER, pieces: STARTER.pieces.filter((p) => p.id !== 'home:bed') };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, layout);
    await button(page, 'In this room').click();
    await page
      .getByRole('navigation', { name: 'In this room' })
      .getByRole('button', { name: /lantern/i })
      .click();
    const gold = page.locator('.corner .btn--main');
    await expect(gold).toHaveText(/lantern/i);
    await enter(page);
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeFocused();
    await expect(gold).toHaveCount(0);
  });

  test('Done keeps the changed room on screen until you leave', async ({ page, isMobile }) => {
    const sent = saves(page);
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await tapCell(page, isMobile, [6, 7]);
    await button(page, 'Done').click();
    await expect(diamonds(page)).toHaveCount(0);
    await stands(page, 'home:chest', [6, 6]);
    // Still there on looking in again, and after a Cancel of that look.
    await enter(page);
    await button(page, 'Cancel').click();
    await stands(page, 'home:chest', [6, 6]);
    await page.getByRole('link', { name: '← Back to your house' }).click();
    await expect(page.locator('.room__stage')).toBeVisible();
    await page.goBack();
    await furnished(page, STARTER);
    await stands(page, 'home:chest', [9, 3]);
    expect(sent).toEqual([]);
  });

  test('after a preview, today’s Decorate can still change the room and save it', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page);
    // A square today's room of 12 × 5 hasn't got.
    await lift(page, isMobile, STARTER, 'home:chest');
    await tapCell(page, isMobile, [13, 9]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeVisible();
    expect(sent).toEqual([]);

    await page.getByRole('link', { name: '← Back to your house' }).click();
    const room = page.locator('.room:not(.room--loading)');
    const stage = page.locator('.room__stage');
    await expect(stage).toBeVisible();
    await page.getByRole('button', { name: 'Decorate' }).click();
    await expect(room).toHaveAttribute('aria-label', /decorating/);
    const tap = async (col: number, row: number) => {
      const [x, y] = cellFeet(col, row);
      await room.evaluate((el, x) => {
        const s = el.querySelector('.room__stage') as HTMLElement;
        el.scrollTo({ left: (x * s.getBoundingClientRect().width) / 1920 - el.clientWidth / 2 });
      }, x);
      await room.scrollIntoViewIfNeeded();
      const box = await stage.boundingBox();
      if (!box) throw new Error('no room');
      await page.mouse.click(box.x + (x * box.width) / 1920, box.y + (y * box.width) / 1920);
    };
    await tap(9, 4);
    await expect(said(page, holding('travel chest'))).toBeVisible();
    await tap(6, 4);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await button(page, 'Done').click();
    await expect(page.getByRole('button', { name: 'Decorate' })).toBeVisible();
    expect(sent).toHaveLength(1);
    expect((JSON.parse(sent[0] ?? '{}') as { p_layout: Layout }).p_layout.pieces).toContainEqual({
      id: 'home:chest',
      at: [6, 3],
      facing: 'left',
    });
  });

  test('a room that couldn’t be read isn’t offered for decorating, and says so', async ({
    page,
  }) => {
    await signedIn(page);
    await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
    await page.goto('/house?view=corner');
    await furnished(page, STARTER);
    await expect(page.getByRole('alert')).toContainText(
      'Your room couldn’t be read, so this one is plain and can’t be decorated. Reload',
    );
    await expect(button(page, 'Decorate')).toHaveCount(0);
  });
});

test.describe('by tap', () => {
  test('move: tap the drawing, then a diamond anywhere on the 14 × 10 floor', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await focusKept(page);
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await focusKept(page);
    await stands(page, 'home:chest', [6, 6]);
    // Again, to the front corner: the chest keeps on the floor.
    const moved = STARTER.pieces.map((p) => (p.id === 'home:chest' ? at(p.id, 6, 6) : p));
    await lift(page, isMobile, { ...STARTER, pieces: moved }, 'home:chest');
    await tapCell(page, isMobile, [13, 9]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await stands(page, 'home:chest', [12, 8]);
    await expect(piece(page, 'home:chest')).toHaveCount(1);
    expect(sent).toEqual([]);
  });

  test('turn: four ways, kept when moved; a piece that can’t turn offers no Turn', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, CHAIR);
    await lift(page, isMobile, CHAIR, 'home-chair');
    const turn = button(page, 'Turn the chair');
    for (const way of ['facing right', 'facing the wall', 'facing left', 'facing the room']) {
      await turn.click();
      await expect(said(page, `The chair, ${way}.`)).toBeVisible();
      await expect(turn).toBeFocused();
    }
    await turn.click();
    await tapCell(page, isMobile, [4, 7]);
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await stands(page, 'home-chair', [4, 7], 'to-right');
    await lift(page, isMobile, BARE, 'home:desk');
    await expect(page.getByRole('button', { name: /^Turn/ })).toHaveCount(0);
  });

  test('put away, and place again from the tray; a panel piece stays in the room', async ({
    page,
    isMobile,
  }) => {
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await button(page, 'Store the travel chest').click();
    await expect(said(page, 'Stored the travel chest in the tray.')).toBeVisible();
    await expect(piece(page, 'home:chest')).toHaveCount(0);
    await focusKept(page);
    await button(page, 'Pick up the travel chest').click();
    await expect(said(page, holding('travel chest'))).toBeVisible();
    await focusKept(page);
    // Changed their mind, then took it out again.
    await button(page, 'Put it back').click();
    await expect(said(page, 'The travel chest is back in the tray.')).toBeVisible();
    await focusKept(page);
    await button(page, 'Pick up the travel chest').click();
    await tapCell(page, isMobile, [3, 7]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await stands(page, 'home:chest', [3, 6]);
    await expect(button(page, 'Pick up the travel chest')).toHaveCount(0);
    await lift(page, isMobile, STARTER, 'home:cupboard');
    await expect(page.getByRole('button', { name: /^Store/ })).toHaveCount(0);
  });

  test('hang: a wall piece goes where the diamond under the wall place is tapped', async ({
    page,
    isMobile,
  }) => {
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:picture');
    await button(page, 'Store the picture').click();
    await lift(page, isMobile, STARTER, 'home:lantern');
    // Its button on the wall is gone from under the finger: the focus is still on something.
    await focusKept(page);
    // Out on the floor there is no wall above: it stays held.
    await tapCell(page, isMobile, [6, 7]);
    await expect(button(page, 'Put it back')).toBeVisible();
    await tapCell(page, isMobile, [0, 2]);
    await expect(said(page, 'Set down the lantern.')).toBeVisible();
    await hangs(page, 'home:lantern', 0);
  });

  test('a wall piece fresh from the tray, tapped out on the floor, says to move it first', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the clock').click();
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, ELSEWHERE)).toBeVisible();
    await expect(button(page, 'Put it back')).toBeVisible();
  });

  test('picks up by the drawing, the front one first, and a rug by its square', async ({
    page,
    isMobile,
  }) => {
    const layout = bare(at('home-bookcase', 3, 6), at('home-chair', 4, 7), at('home-kilim', 3, 7));
    await decorate(page, layout);
    const tap = async (id: string, how: { over?: string; above?: boolean }, name: string) => {
      await press(page, isMobile, await pointOn(page, isMobile, layout, id, how));
      await expect(said(page, holding(name))).toBeVisible();
      await button(page, 'Put it back').click();
      await expect(said(page, `Put the ${name} back.`)).toBeVisible();
    };
    await tap('home-chair', { over: 'home-bookcase' }, 'chair');
    await tap('home-bookcase', {}, 'bookcase');
    // High on the drawing, over squares that aren't its own.
    await tap('home:cupboard', { above: true }, 'cupboard');
    await tapCell(page, isMobile, [3, 8]);
    await expect(said(page, holding('kilim'))).toBeVisible();
  });

  test('a double tap never loses or copies a piece', async ({ page, isMobile }) => {
    await decorate(page, CHAIR);
    const xy = await pointOn(page, isMobile, CHAIR, 'home-chair');
    if (isMobile) {
      await page.touchscreen.tap(...xy);
      await page.touchscreen.tap(...xy);
    } else await page.mouse.dblclick(...xy);
    await expect(said(page, 'chair')).toBeVisible();
    await expect(piece(page, 'home-chair')).toHaveCount(1);
    await stands(page, 'home-chair', [2, 6]);
    if (await button(page, 'Put it back').isVisible()) await button(page, 'Put it back').click();
    await lift(page, isMobile, CHAIR, 'home-chair');
    await button(page, 'Store the chair').dblclick();
    await expect(button(page, 'Pick up the chair')).toHaveCount(1);
    await button(page, 'Pick up the chair').dblclick();
    await tapCell(page, isMobile, [4, 7]);
    await expect(piece(page, 'home-chair')).toHaveCount(1);
    await expect(button(page, 'Pick up the chair')).toHaveCount(0);
  });

  test('Done with a piece still in hand puts it back, and saves nothing', async ({
    page,
    isMobile,
  }) => {
    const sent = saves(page);
    await decorate(page, CHAIR);
    await lift(page, isMobile, CHAIR, 'home-chair');
    await button(page, 'Done').click();
    await expect(button(page, 'Decorate')).toBeVisible();
    await expect(piece(page, 'home-chair')).toHaveCount(1);
    await stands(page, 'home-chair', [2, 6]);
    expect(sent).toEqual([]);
  });

  test('a wallpaper you own shows, and Cancel takes it down again', async ({ page }) => {
    await decorate(page, STARTER, { owned: [...OWNED, 'wallpaper-zellige'] });
    const walls = (name: string) => scene(page).locator(`image[href*="walls-${name}"]`);
    await page.getByLabel('Wallpaper').selectOption({ label: 'Zellige tiles' });
    await expect(walls('zellige')).toBeVisible();
    await button(page, 'Cancel').click();
    await expect(walls('plaster')).toBeVisible();
    await expect(walls('zellige')).toHaveCount(0);
  });
});

test.describe('by keyboard alone', () => {
  test('in, move with the arrows and Enter, and out with Done', async ({ page }) => {
    const sent = saves(page);
    await open(page, CHAIR);
    await tabTo(page, button(page, 'Decorate'));
    await page.keyboard.press('Enter');
    await expect(editing(page)).toBeVisible();
    await focusKept(page);
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('chair'))).toBeVisible();
    await focusKept(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await focusKept(page);
    await stands(page, 'home-chair', [4, 6]);
    await tabTo(page, button(page, 'Done'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Decorate')).toBeFocused();
    expect(sent).toEqual([]);
  });

  test('turn with R or the button, and Escape puts it back', async ({ page }) => {
    await decorate(page, CHAIR);
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('chair'))).toBeVisible();
    await page.keyboard.press('r');
    await expect(said(page, 'The chair, facing right.')).toBeVisible();
    await tabTo(page, button(page, 'Turn the chair'));
    await page.keyboard.press('Enter');
    await expect(said(page, 'The chair, facing the wall.')).toBeVisible();
    await expect(button(page, 'Turn the chair')).toBeFocused();
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Escape');
    await expect(said(page, 'Put the chair back.')).toBeVisible();
    await focusKept(page);
    await stands(page, 'home-chair', [2, 6]);
  });

  test('put away, and place from the tray on the far corner; Cancel undoes it', async ({
    page,
  }) => {
    await decorate(page, CHAIR);
    await keyTo(page, [2, 6]);
    await page.keyboard.press('Enter');
    await tabTo(page, button(page, 'Store the chair'));
    await page.keyboard.press('Enter');
    await expect(said(page, 'Stored the chair in the tray.')).toBeVisible();
    await focusKept(page);
    await tabTo(page, button(page, 'Pick up the chair'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('chair'))).toBeVisible();
    await focusKept(page);
    await keyTo(page, [13, 9]);
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the chair.')).toBeVisible();
    await stands(page, 'home-chair', [13, 9]);
    await tabTo(page, button(page, 'Cancel'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Decorate')).toBeFocused();
    await stands(page, 'home-chair', [2, 6]);
  });

  test('a wall piece from the tray hangs by keyboard', async ({ page }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await hangs(page, 'home-clock', 0);
  });

  test('a hanging piece is taken down and hung on another wall place', async ({ page }) => {
    const sent = saves(page);
    await decorate(page, HUNG);
    for (const name of ['clock', 'letterbox', 'shelf'])
      await expect(onWall(page, name)).toHaveCount(1);
    await tabTo(page, onWall(page, 'clock'));
    await expect(onWall(page, 'clock')).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await focusSensible(page);
    // One step along, to the second wall place.
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Left wall, place 2')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 1);
    await expect(piece(page, 'home-clock')).toHaveCount(1);
    // It is a button where it hangs now, too.
    await tabTo(page, onWall(page, 'clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(said(page, 'Put the clock back.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 1);
    expect(sent).toEqual([]);
  });

  test('a hanging piece is taken down and put away in the tray', async ({ page }) => {
    const sent = saves(page);
    await decorate(page, HUNG);
    await tabTo(page, onWall(page, 'clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await tabTo(page, button(page, 'Store the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, 'Stored the clock in the tray.')).toBeVisible();
    await expect(piece(page, 'home-clock')).toHaveCount(0);
    await expect(onWall(page, 'clock')).toHaveCount(0);
    await focusSensible(page);
    // And out of the tray again, onto the wall.
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Left wall, place 2')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 1);
    await expect(onWall(page, 'clock')).toHaveCount(1);
    expect(sent).toEqual([]);
  });
});

test.describe('refused, in today’s words', () => {
  /** The cushion in the front corner has one free neighbor left, [13, 8]. */
  const layout = plus(at('home-cushion', 13, 9), at('home-chair', 12, 9, 'left'));

  test('on a piece, on the door, on a rug, on the wall, and cutting a piece off', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, layout);
    const stillHeld = () => expect(button(page, 'Put it back')).toBeVisible();

    await lift(page, isMobile, layout, 'home:chest');
    await tapCell(page, isMobile, [1, 3]);
    await expect(said(page, 'The travel chest would stand on the bed.')).toBeVisible();
    await stillHeld();
    // Twice over: the same answer, and still in hand.
    await tapCell(page, isMobile, [1, 3]);
    await expect(said(page, 'The travel chest would stand on the bed.')).toBeVisible();
    await button(page, 'Put it back').click();
    await expect(said(page, 'Put the travel chest back.')).toBeVisible();
    await stands(page, 'home:chest', [9, 3]);

    await button(page, 'Pick up the plant').click();
    await tapCell(page, isMobile, [0, 4]);
    await expect(said(page, 'That would block the door.')).toBeVisible();
    await stillHeld();
    await tapCell(page, isMobile, [13, 8]);
    await expect(said(page, 'That would block the way to the cushion.')).toBeVisible();
    await stillHeld();
    await tapCell(page, isMobile, [6, 7]);
    await expect(said(page, 'Set down the plant.')).toBeVisible();

    await button(page, 'Pick up the kilim').click();
    await tapCell(page, isMobile, [5, 3]);
    await expect(said(page, 'The kilim would stand on the rug.')).toBeVisible();
    await button(page, 'Put it back').click();

    await lift(page, isMobile, layout, 'home:lantern');
    await tapCell(page, isMobile, [10, 0]);
    await expect(said(page, 'The shelf already hangs there.')).toBeVisible();
    await stillHeld();
    await axe(page);
  });
});

test.describe('the tray with nothing in it', () => {
  test('says everything you own is in the room', async ({ page }) => {
    await decorate(page, STARTER, { owned: [] });
    await expect(region(page).getByText('Everything you own is in the room.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Pick up/ })).toHaveCount(0);
  });

  test('says the rest is on the roof, and doesn’t offer what stands there', async ({ page }) => {
    await decorate(page, STARTER, {
      owned: ['home-chair'],
      roof: { ...ROOF_STARTER, pieces: [at('home-chair', 6, 2, 'left')] },
    });
    await expect(
      region(page).getByText('Everything else you own is up on the roof.'),
    ).toBeVisible();
    await expect(button(page, 'Pick up the chair')).toHaveCount(0);
  });
});

test.describe('the diamonds', () => {
  test('140 named buttons, each 24 px or more at 360 px wide, each brought into view', async ({
    page,
  }, info) => {
    test.slow();
    if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 640 });
    await decorate(page, BARE);
    await expect(diamonds(page).and(page.getByRole('button'))).toHaveCount(COLS * ROWS);
    const names = await diamonds(page).evaluateAll((all) =>
      all.map((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()),
    );
    expect(names.filter((n) => !n)).toEqual([]);
    expect(new Set(names).size, 'no two named alike').toBe(COLS * ROWS);
    for (let row = 0; row < ROWS; row++)
      for (let col = 0; col < COLS; col++) {
        const cell = diamond(page, [col, row]);
        await cell.focus();
        // The view is moved by now: measured where it is, against the picture under it.
        const middle = floorPoint(col + 0.5, row + 0.5);
        await expect(async () => {
          const found = await cell.evaluate((el, [x, y]) => {
            const r = el.getBoundingClientRect();
            const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
            const svg = document.querySelector('.corner__scene') as SVGSVGElement;
            const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix);
            return {
              tag: el.tagName,
              wide: r.width,
              high: r.height,
              off: Math.hypot(p.x - cx, p.y - cy),
              // 24 px across, both ways, under a finger.
              hit: [
                [0, 0],
                [-11.5, 0],
                [11.5, 0],
                [0, -11.5],
                [0, 11.5],
              ].every(([dx = 0, dy = 0]) =>
                el.contains(document.elementFromPoint(cx + dx, cy + dy)),
              ),
            };
          }, middle);
          expect(found.tag).toBe('BUTTON');
          expect(Math.min(found.wide, found.high), `${col},${row}`).toBeGreaterThanOrEqual(24);
          expect(found.off, `${col},${row} is on its drawn diamond`).toBeLessThan(6);
          expect(found.hit, `${col},${row} is under the finger`).toBe(true);
        }).toPass({ timeout: 3000 });
      }
  });

  test('on a phone, a finger moves the view to every corner, and keeps what it holds', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a touch screen only');
    await page.setViewportSize({ width: 360, height: 640 });
    await decorate(page, BARE);
    await button(page, 'Pick up the plant').tap();
    for (const corner of [
      [13, 9],
      [13, 0],
      [0, 9],
      [0, 0],
    ] as const) {
      await show(page, true, floorPoint(corner[0] + 0.5, corner[1] + 0.5));
      // Looking round is not setting down.
      await expect(button(page, 'Put it back')).toBeVisible();
      await expect(said(page, 'Set down')).toHaveCount(0);
    }
    await tapCell(page, true, [0, 9]);
    await expect(said(page, 'Set down the plant.')).toBeVisible();
    await stands(page, 'home-plant', [0, 9]);
  });

  for (const [width, height] of [
    [360, 640],
    [640, 360],
  ] as const) {
    test(`at ${width} × ${height} the tray and buttons are in reach, and floor is left to tap`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'a phone’s screens');
      await page.setViewportSize({ width, height });
      await decorate(page, CHAIR);
      await lift(page, true, CHAIR, 'home-chair');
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
        const box = await b.boundingBox();
        expect(box?.height, name).toBeGreaterThanOrEqual(24);
        await b.click({ trial: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await tapCell(page, true, [4, 7]);
      await expect(said(page, 'Set down the chair.')).toBeVisible();
    });
  }

  test('passes axe, with nothing held and with a piece in hand', async ({ page, isMobile }) => {
    await decorate(page, CHAIR);
    await axe(page);
    await lift(page, isMobile, CHAIR, 'home-chair');
    await axe(page);
  });
});

test.describe('what the review found', () => {
  test('after a refused spot, the square it was picked up by takes it again', async ({
    page,
    isMobile,
  }) => {
    await decorate(page);
    await tapCell(page, isMobile, [9, 4]);
    await expect(said(page, holding('travel chest'))).toBeVisible();
    await tapCell(page, isMobile, [1, 3]);
    await expect(said(page, 'The travel chest would stand on the bed.')).toBeVisible();
    await tapCell(page, isMobile, [9, 4]);
    await expect(said(page, 'Set down the travel chest.')).toBeVisible();
    await stands(page, 'home:chest', [9, 3]);
  });

  // Each held by a back square: the chest is 2 × 2 at [9, 3], the bed 3 × 4 at [0, 0].
  for (const [id, back, steps] of [
    [
      'home:chest',
      [9, 3],
      [
        ['ArrowDown', [9, 4], [9, 4]],
        ['ArrowUp', [9, 3], [9, 3]],
        ['ArrowLeft', [8, 3], [8, 3]],
        ['ArrowRight', [9, 3], [9, 3]],
      ],
    ],
    [
      'home:bed',
      [0, 0],
      [
        ['ArrowDown', [0, 1], [0, 1]],
        ['ArrowRight', [1, 1], [1, 1]],
        ['ArrowUp', [1, 0], [1, 0]],
        ['ArrowLeft', [0, 0], [0, 0]],
      ],
    ],
  ] as const) {
    test(`each arrow moves the held ${DEFS.get(id)?.name} one square that way`, async ({
      page,
    }) => {
      await decorate(page);
      await keyTo(page, [...back]);
      await page.keyboard.press('Enter');
      await expect(said(page, holding(DEFS.get(id)?.name ?? id))).toBeVisible();
      for (const [key, at, focus] of steps) {
        await page.keyboard.press(key);
        await stands(page, id, [...at]);
        await expect(diamond(page, [...focus])).toBeFocused();
      }
    });
  }

  test('an arrow into the edge says why the piece stays', async ({ page }) => {
    await decorate(page);
    await keyTo(page, [0, 0]);
    await page.keyboard.press('Enter');
    await expect(said(page, holding('bed'))).toBeVisible();
    for (const key of ['ArrowUp', 'ArrowLeft']) {
      await page.keyboard.press(key);
      await expect(said(page, 'The bed can’t go any farther that way.')).toBeVisible();
      await stands(page, 'home:bed', [0, 0]);
      await expect(diamond(page, [0, 0])).toBeFocused();
    }
    // Off the edge again, the line is the holding one.
    await page.keyboard.press('ArrowDown');
    await expect(said(page, holding('bed'))).toBeVisible();
    await stands(page, 'home:bed', [0, 1]);
  });

  test('a held wall piece says it goes on the wall, wherever else it is tried', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the clock').click();
    await expect(said(page, holding('clock'))).toBeVisible();
    // The window, between the two walls’ places: a part of the wall that takes nothing.
    // (The window starts left of the fourth place.)
    const [x, y] = wallPoint(3) as [number, number];
    await press(page, isMobile, await show(page, isMobile, [x - 150, y]));
    await expect(said(page, ELSEWHERE)).toBeVisible();
    await button(page, 'Put it back').click();
    await button(page, 'Pick up the clock').click();
    await editing(page).focus();
    await page.keyboard.press('Enter');
    await expect(said(page, ELSEWHERE)).toBeVisible();
    // After a place under a diamond, out on the floor still says so.
    await tapCell(page, isMobile, [0, 2]);
    await expect(said(page, 'Set down the clock.')).toBeVisible();
  });

  test('a tap on a wall place itself hangs it there; a double tap leaves it hung', async ({
    page,
    isMobile,
  }) => {
    await decorate(page, BARE);
    await button(page, 'Pick up the clock').click();
    const anchor = wallPoint(0) as [number, number];
    const xy = await show(page, isMobile, anchor);
    if (isMobile) {
      await page.touchscreen.tap(...xy);
      await page.touchscreen.tap(...xy);
    } else await page.mouse.dblclick(...xy);
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await hangs(page, 'home-clock', 0);
    await focusSensible(page);
  });

  test('by keyboard the wall places are named buttons, one with the focus from the start', async ({
    page,
  }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(said(page, holding('clock'))).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await axe(page);
    // Taken: it says by what, and stays in hand.
    await expect(button(page, 'Left wall, place 2: the lantern hangs here')).toHaveCount(1);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(said(page, 'The lantern already hangs there.')).toBeVisible();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await focusSensible(page);
    await hangs(page, 'home-clock', 0);
    await expect(page.getByRole('button', { name: /^Left wall/ })).toHaveCount(0);
  });

  const LOST =
    'The room’s pictures couldn’t be loaded. Check your connection. Reloading clears this preview.';
  for (const [what, file, owned, choose] of [
    [
      'a wallpaper',
      'walls-zellige*',
      ['wallpaper-zellige'],
      (page: Page) => page.getByLabel('Wallpaper').selectOption({ label: 'Zellige tiles' }),
    ],
    [
      'a piece from the tray',
      'home-chair*',
      [],
      async (page: Page) => {
        await button(page, 'Pick up the chair').click();
        await page.keyboard.press('ArrowDown');
      },
    ],
  ] as const) {
    test(`${what} whose picture fails to load is hidden and said`, async ({ page }) => {
      await page.route(`**/assets/${file}.avif`, (route) => route.abort());
      await decorate(page, BARE, { owned: [...OWNED, ...owned] });
      await expect(page.getByRole('alert')).toHaveCount(0);
      await choose(page);
      await expect(page.getByRole('alert')).toContainText(LOST);
      await expect(page.getByRole('alert').getByRole('button', { name: 'Reload' })).toBeVisible();
      await expect(scene(page).locator('image[visibility="hidden"]')).toHaveCount(1);
      // Still decorating: nothing was thrown away, and Cancel is the way out.
      await button(page, 'Cancel').click();
      await expect(button(page, 'In this room')).toBeVisible();
    });
  }

  test('a floor piece tapped over a hanging one keeps the focus in the room', async ({
    page,
    isMobile,
  }) => {
    // The cupboard stands against the left wall, over the clock.
    const layout: Layout = {
      ...HUNG,
      pieces: HUNG.pieces.map((p) =>
        p.id === 'home:cupboard' ? at('home:cupboard', 0, 2, 'right') : p,
      ),
    };
    await decorate(page, layout);
    const box = await onWall(page, 'clock').boundingBox();
    if (!box) throw new Error('no clock');
    await press(page, isMobile, [box.x + box.width / 2, box.y + box.height / 2]);
    await expect(said(page, holding('cupboard'))).toBeVisible();
    await focusKept(page);
    await page.keyboard.press('Escape');
    await expect(said(page, 'Put the cupboard back.')).toBeVisible();
  });

  test('the arrows step a held wall piece along the places, a wide one to where it fits', async ({
    page,
  }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(said(page, 'The clock can’t go any farther that way.')).toBeVisible();
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Right wall, place 1: the shelf hangs here')).toBeFocused();
    await expect(said(page, holding('clock'))).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(said(page, 'The clock is back in the tray.')).toBeVisible();
    // Three places wide, the shelf has one spot on each side of the window.
    await tabTo(page, onWall(page, 'shelf'));
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowLeft');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(button(page, 'Right wall, place 1')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(said(page, 'The shelf can’t go any farther that way.')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(said(page, 'The lantern already hangs there.')).toBeVisible();
  });

  // Held by a back square, a press on the focused diamond would put the piece's front row there.
  for (const [id, back, keys, refused, stays, on] of [
    ['home:bed', [0, 0], ['ArrowDown'], 'That would block the door.', [0, 1], [1, 1]],
    [
      'home:chest',
      [9, 3],
      Array<string>(7).fill('ArrowLeft'),
      'The travel chest would stand on the bed.',
      [2, 3],
      [3, 3],
    ],
  ] as const) {
    test(`Enter twice on a refused spot leaves the ${DEFS.get(id)?.name} where it is`, async ({
      page,
    }) => {
      await decorate(page);
      await keyTo(page, [...back]);
      await page.keyboard.press('Enter');
      await expect(said(page, holding(DEFS.get(id)?.name ?? id))).toBeVisible();
      for (const key of keys) await page.keyboard.press(key);
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press('Enter');
        await expect(said(page, refused)).toBeVisible();
        await expect(button(page, 'Put it back')).toBeVisible();
        await stands(page, id, [...stays]);
      }
      await page.keyboard.press('ArrowRight');
      await stands(page, id, [...on]);
    });
  }

  test('a wall piece hangs by Enter on the diamond under its place', async ({ page }) => {
    await decorate(page, BARE);
    await tabTo(page, button(page, 'Pick up the clock'));
    await page.keyboard.press('Enter');
    await expect(button(page, 'Left wall, place 1')).toBeFocused();
    await tabTo(page, diamond(page, [0, 2]));
    await page.keyboard.press('Enter');
    await expect(said(page, 'Set down the clock.')).toBeVisible();
    await hangs(page, 'home-clock', 0);
  });
});

test.describe('what the line says is in view', () => {
  /** The line lies within what is really seen of the controls: their own box, in the window. */
  async function inSight(page: Page, line: string) {
    const status = said(page, line);
    await expect(status).toBeVisible();
    await expect
      .poll(() =>
        status.evaluate((el) => {
          const a = el.getBoundingClientRect();
          const b = (el.closest('section') as HTMLElement).getBoundingClientRect();
          return Math.max(
            Math.max(b.top, 0) - a.top,
            a.bottom - Math.min(b.bottom, innerHeight),
            0,
          );
        }),
      )
      .toBeLessThan(1);
  }

  /** How many free wall places are whole in what is seen of the room. */
  const freePlaces = (page: Page) =>
    editing(page).evaluate((room) => {
      const b = room.getBoundingClientRect();
      return [...room.querySelectorAll('[data-panel]')].filter((el) => {
        const taken = room
          .querySelector(`[data-slot="${el.getAttribute('data-panel')}"]`)
          ?.getAttribute('aria-label')
          ?.includes('hangs here');
        const a = el.getBoundingClientRect();
        return (
          !taken &&
          a.left >= Math.max(b.left, 0) - 1 &&
          a.top >= Math.max(b.top, 0) - 1 &&
          a.right <= Math.min(b.right, innerWidth) + 1 &&
          a.bottom <= Math.min(b.bottom, innerHeight) + 1
        );
      }).length;
    });

  for (const [width, height, text, name] of [
    [360, 740, 100, 'clock'],
    [320, 568, 100, 'clock'],
    [360, 740, 200, 'clock'],
    [1280, 800, 100, 'Crossing banner'],
  ] as const) {
    test(`${name} from low in the tray, ${width} × ${height}, text at ${text}%`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await decorate(page, BARE);
      if (text > 100)
        await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
      await button(page, `Pick up the ${name}`).click();
      await inSight(page, `Holding the ${name}.`);
      if (text === 100) await expect(button(page, 'Put it back')).toBeInViewport({ ratio: 1 });
      await expect.poll(() => freePlaces(page)).toBeGreaterThan(0);
      // The ring is on a free place, and the arrows go on from it.
      await expect(page.locator('[data-slot]:focus')).toHaveAttribute('aria-label', /place \d$/);
    });
  }

  const toEnd = (page: Page) => region(page).evaluate((el) => el.scrollTo(0, el.scrollHeight));

  test('a refusal in the room, with the controls scrolled down', async ({ page, isMobile }) => {
    await decorate(page);
    await lift(page, isMobile, STARTER, 'home:chest');
    await toEnd(page);
    await tapCell(page, isMobile, [1, 3]);
    await inSight(page, 'The travel chest would stand on the bed.');
    // The same again: the same words, and in view again.
    await toEnd(page);
    await tapCell(page, isMobile, [1, 3]);
    await inSight(page, 'The travel chest would stand on the bed.');
  });

  test('a stored piece says so where it can be seen', async ({ page, isMobile }) => {
    const layout = plus(at('home-stove', 6, 7));
    await page.setViewportSize({ width: 360, height: 640 });
    await decorate(page, layout);
    await lift(page, isMobile, layout, 'home-stove');
    await button(page, 'Store the stove').click();
    await inSight(page, 'Stored the stove in the tray.');
    await focusSensible(page);
  });

  test('Done with a picture missing leaves the focus on Reload', async ({ page }) => {
    await page.route('**/assets/home-table*.avif', (route) => route.abort());
    await decorate(page, BARE);
    await button(page, 'Pick up the table').click();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await button(page, 'Done').press('Enter');
    await expect(button(page, 'Reload')).toBeFocused();
    await expect(button(page, 'Decorate')).toHaveCount(0);
  });
});
