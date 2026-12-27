import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { cellAt, floorPoint } from '../../src/core/home/corner/grid.ts';
import { wallPoint } from '../../src/core/home/corner/walls.ts';
import {
  FURNITURE_PIECES,
  STARTER,
  STARTER_PIECES,
  type Facing,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import type { Cell } from '../../src/core/home/path.ts';
import { expect } from './fixtures.ts';

// What a player sees and does while decorating from the corner, in the room (#1025) and on the
// roof (#1027). Each diamond is a <button data-cell="col,row">.

export const DEFS = new Map([...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]));

export const at = (id: string, col: number, row: number, facing: Facing = 'right'): Placed => ({
  id,
  at: [col, row],
  facing,
});
export const hung = (id: string, slot: number): Placed => ({ id, slot });
/** The four panels and the lantern, and an empty floor; wall place 0 is free. */
export const BARE: Layout = {
  ...STARTER,
  pieces: [
    at('home:cupboard', 11, 0, 'left'),
    at('home:desk', 8, 0),
    hung('home:lantern', 1),
    hung('home:letterbox', 2),
    hung('home:shelf', 3),
  ],
};

// ---- What is on the screen ----

export const scene = (page: Page) => page.locator('.corner__scene');
export const piece = (page: Page, id: string) => scene(page).locator(`image[data-piece="${id}"]`);
export const diamonds = (page: Page) => page.locator('[data-cell]');
export const diamond = (page: Page, [col, row]: Cell) =>
  page.locator(`[data-cell="${col},${row}"]`);
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const region = (page: Page) => page.getByRole('region', { name: 'Decorate' });
export const said = (page: Page, line: string) =>
  page.getByRole('status').filter({ hasText: line });
const WALL_NAMES = new Set([...DEFS.values()].flatMap((d) => (d.place === 'wall' ? [d.name] : [])));
export const holding = (name: string) =>
  WALL_NAMES.has(name)
    ? `Holding the ${name}. Tap a marked place, or use the arrow keys and Enter.`
    : `Holding the ${name}. Tap where it goes, or use the arrow keys and Enter.`;
export const editing = (page: Page, word: 'room' | 'roof' = 'room') =>
  page.getByRole('group', { name: new RegExp(`^Your ${word}.*decorating`) });
/** A piece on the wall is a button of its own, named for it: not a diamond, nor the tray’s. */
export const onWall = (page: Page, name: string) =>
  page
    .getByRole('button', { name: new RegExp(`^(?!Pick up|Store|Turn).*\\b${name}\\b`, 'i') })
    .and(page.locator(':not([data-cell])'));

/** Every save the page sends: this view must send none. */
export function saves(page: Page) {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/rpc/save_home')) sent.push(r.postData() ?? '');
  });
  return sent;
}

// ---- Where a piece is drawn ----

export const views = (id: string) =>
  (
    JSON.parse(
      readFileSync(
        new URL(`../../src/assets/corner/pieces/${id.replace(':', '-')}.json`, import.meta.url),
        'utf8',
      ),
    ) as { views: Record<string, { box: number[] }> }
  ).views;

export async function drawnFrom(
  page: Page,
  id: string,
  anchor: readonly [number, number],
  way: string,
) {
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
export async function stands(page: Page, id: string, [col, row]: Cell, way = 'room') {
  await drawnFrom(page, id, floorPoint(col, row), way);
  await expect(piece(page, id)).toHaveAttribute(
    'href',
    way === 'room' ? /^(?!.*\.(away|to-left|to-right)\b)/ : new RegExp(`\\.${way}\\b`),
  );
}

/** A wall piece is drawn hanging from this place: 0 to 2 on the left wall, 3 to 5 on the right. */
export async function hangs(page: Page, id: string, slot: number) {
  const anchor = wallPoint(slot);
  if (!anchor) throw new Error(`no wall place ${slot}`);
  await drawnFrom(page, id, anchor, slot < 3 ? 'left' : 'right');
}

// ---- What a player does with a finger or a mouse ----

export const onScreen = (page: Page, point: readonly [number, number]) =>
  scene(page).evaluate((svg: SVGSVGElement, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix);
    return [p.x, p.y] as const;
  }, point);

/** Whether a point of the screen is room that nothing else lies over. */
export const inRoom = (page: Page, [x, y]: readonly [number, number]) =>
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
export async function drag(page: Page, mobile: boolean, dx: number, dy: number) {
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
  // Chrome reads the finger’s speed from these times: a move every 16 ms, then a rest before the
  // lift, so no fling carries the view on, however close together the events really arrive.
  let time = Date.now() / 1000;
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number }[],
    after = 0.016,
  ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints, timestamp: (time += after) });
  await touch('touchStart', [{ x, y }]);
  for (let i = 1; i <= 8; i++)
    await touch('touchMove', [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }]);
  await touch('touchMove', [{ x: x + dx, y: y + dy }], 0.1);
  await touch('touchEnd', []);
  await cdp.detach();
}

/** Moves the view until a point of the stage can be tapped, and says where it is on screen. */
export async function show(page: Page, mobile: boolean, point: readonly [number, number]) {
  for (let i = 0; i < 20; i++) {
    const xy = await onScreen(page, point);
    if (await inRoom(page, xy)) return xy;
    const size = page.viewportSize();
    if (!size) throw new Error('no viewport');
    const most = (n: number, side: number) => Math.max(-side / 3, Math.min(side / 3, n));
    // Across, then up or down: Chrome takes a steep drag as up and down only, and where the floor
    // stops that, the view would never go across. A drag shorter than a finger’s slop is a tap.
    const dx = most(size.width / 2 - xy[0], size.width);
    const dy = most(size.height * 0.4 - xy[1], size.height);
    if (Math.abs(dx) >= 24) await drag(page, mobile, dx, 0);
    if (Math.abs(dy) >= 24) await drag(page, mobile, 0, dy);
    // A thrown view glides, and a tap on it then only stops it: wait until it rests.
    let was = '';
    await expect
      .poll(
        async () => {
          const before = was;
          was = await page
            .locator('.corner__room')
            .evaluate((el) => `${el.scrollLeft},${el.scrollTop}`);
          return was === before;
        },
        { intervals: [200] },
      )
      .toBe(true);
  }
  throw new Error(`the view can’t be moved to ${point.join(',')}`);
}

/**
 * One press of its own. Chromium counts a finger’s tap on the same spot, soon after, as the second
 * of a double tap: a tap far off first, on the bare top corner, ends that count.
 */
export async function press(page: Page, mobile: boolean, [x, y]: readonly [number, number]) {
  if (mobile) {
    await page.touchscreen.tap((page.viewportSize()?.width ?? 0) - 2, 2);
    await page.touchscreen.tap(x, y);
  } else await page.mouse.click(x, y);
}

/** Taps a diamond where the picture has it, moving the view there first. */
export async function tapCell(page: Page, mobile: boolean, [col, row]: Cell) {
  await press(page, mobile, await show(page, mobile, floorPoint(col + 0.5, row + 0.5)));
}

/**
 * Where a finger goes on a piece's drawing: painted, on screen, with nothing drawn over it.
 * `over` asks for a point where that piece is painted behind; `above` for one off its squares.
 */
export async function pointOn(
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
export async function lift(page: Page, mobile: boolean, layout: Layout, id: string) {
  await press(page, mobile, await pointOn(page, mobile, layout, id));
  await expect(said(page, holding(DEFS.get(id)?.name ?? id))).toBeVisible();
}

// ---- By keyboard alone ----

export async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let i = 0; i < 250; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target, 'reached with Tab').toBeFocused();
}

/** To a diamond: by the arrows where they move between diamonds, else by Tab. */
export async function keyTo(page: Page, [col, row]: Cell) {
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
export const focusKept = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() => !!document.activeElement && document.activeElement !== document.body),
    )
    .toBe(true);

/** And where it lands is a control or the room, on the screen, to carry on from. */
export async function focusSensible(page: Page) {
  await focusKept(page);
  await expect(page.locator(':focus')).toBeInViewport();
  expect(
    await page.evaluate(
      () => !!document.activeElement?.closest('button, select, [role="button"], [role="group"]'),
    ),
  ).toBe(true);
}

export const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

/** Each diamond is a named button, 24 px or more, on its drawn square, and brought into view. */
export async function everyDiamond(page: Page, cols: number, rows: number) {
  await expect(diamonds(page).and(page.getByRole('button'))).toHaveCount(cols * rows);
  const names = await diamonds(page).evaluateAll((all) =>
    all.map((el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()),
  );
  expect(names.filter((n) => !n)).toEqual([]);
  expect(new Set(names).size, 'no two named alike').toBe(cols * rows);
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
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
            ].every(([dx = 0, dy = 0]) => el.contains(document.elementFromPoint(cx + dx, cy + dy))),
          };
        }, middle);
        expect(found.tag).toBe('BUTTON');
        expect(Math.min(found.wide, found.high), `${col},${row}`).toBeGreaterThanOrEqual(24);
        expect(found.off, `${col},${row} is on its drawn diamond`).toBeLessThan(6);
        expect(found.hit, `${col},${row} is under the finger`).toBe(true);
      }).toPass({ timeout: 3000 });
    }
}

/** The line lies within what is really seen of the controls: their own box, in the window. */
export async function lineInSight(page: Page, line: string) {
  const status = said(page, line);
  await expect(status).toBeVisible();
  await expect
    .poll(() =>
      status.evaluate((el) => {
        const a = el.getBoundingClientRect();
        const b = (el.closest('section') as HTMLElement).getBoundingClientRect();
        return Math.max(Math.max(b.top, 0) - a.top, a.bottom - Math.min(b.bottom, innerHeight), 0);
      }),
    )
    .toBeLessThan(1);
}

/** How many free wall places are whole in what is seen of the room. */
export const freePlaces = (page: Page, word: 'room' | 'roof' = 'room') =>
  editing(page, word).evaluate((room) => {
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

/** What each status line matching `css` holds as it is put on the page, from here on. */
export async function wordsAsAdded(page: Page, css: string) {
  await page.evaluate((css) => {
    const first: string[] = [];
    Object.assign(window, { first });
    new MutationObserver((all) => {
      for (const node of all.flatMap((m) => [...m.addedNodes]))
        if (node instanceof Element)
          for (const el of [node, ...node.querySelectorAll('*')])
            if (el.matches(css)) first.push(el.textContent ?? '');
    }).observe(document.body, { childList: true, subtree: true });
  }, css);
  return () => page.evaluate(() => (window as unknown as { first: string[] }).first);
}

/** Every line put into what matches `css`, in order, from here on: for a line that is said once, or
 * said again in the same words (a live region is read only when what it holds changes). */
export async function linesSaid(page: Page, css: string) {
  await page.evaluate((css) => {
    const lines: string[] = [];
    Object.assign(window, { lines });
    new MutationObserver((all) => {
      for (const m of all) {
        const at = m.target instanceof Element ? m.target : m.target.parentElement;
        if (!at?.closest(css)) continue;
        for (const node of m.type === 'characterData' ? [m.target] : m.addedNodes) {
          const line = node.textContent?.trim();
          if (line) lines.push(line);
        }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }, css);
  return () => page.evaluate(() => (window as unknown as { lines: string[] }).lines);
}

/**
 * After a Back that Decorate refused, its line shows before the app has stepped forward again
 * (backStep.ts). Chrome drops a Back ahead of that and cuts the save: dev too. Only a very slow
 * phone’s player is that fast, and stays in Decorate, draft kept.
 */
export const steppedBack = (page: Page) =>
  page.waitForFunction(() => !!(history.state as { wmStep?: number } | null)?.wmStep);

/** A second press counts once the first is too long ago to be a double tap (500 ms). */
export async function aMoment(page: Page) {
  const then = await page.evaluate(() => performance.now());
  await page.waitForFunction((t) => performance.now() - t > 600, then);
}
