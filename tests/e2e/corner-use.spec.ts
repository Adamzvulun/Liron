import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { cellAt, COLS, floorPoint, ROWS } from '../../src/core/home/corner/grid.ts';
import {
  blockedCells,
  FURNITURE_PIECES,
  ROOF_STARTER,
  STARTER,
  STARTER_PIECES,
  STYLES,
  type Facing,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import { cellKey, findPath, type Cell } from '../../src/core/home/path.ts';
import { doubledOnBack } from './doubled-back.ts';
import { linesSaid } from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

// Using the room in Your House from the corner (#1024), at /house?view=corner: walking, sitting
// and each thing in the room. Left out: decorating (#442 tests, and "can't be decorated"
// of a room that failed to load) for #1025; a friend's roof for #1026; the roof (#472) for #1027.

const DEFS = new Map([...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]));
const OWNED = FURNITURE_PIECES.map((d) => d.id);
const BASMA = '00000000-0000-0000-0000-0000000000b2';
const DOOR: Cell = [0, 4];

const at = (id: string, col: number, row: number, facing: Facing = 'right'): Placed => ({
  id,
  at: [col, row],
  facing,
});
const hung = (id: string, slot: number): Placed => ({ id, slot });
const room = (...pieces: Placed[]): Layout => ({ ...STARTER, pieces });
const WALL = [hung('home:lantern', 1), hung('home:letterbox', 2), hung('home:shelf', 3)];
const MUST = [at('home:cupboard', 11, 0, 'left'), at('home:desk', 8, 0), ...WALL];

const PANELS = [
  ['home:cupboard', 'Cupboard: open the wardrobe', 'Wardrobe', 'Save my look'],
  ['home:shelf', 'Shelf: see your trophies', 'Trophies', 'Achievements'],
  ['home:desk', 'Desk: read your ledger', 'Ledger', 'Ledger'],
  ['home:letterbox', 'Letterbox: open the Fellowship', 'Fellowship', 'Fellowship'],
] as const;

const scene = (page: Page) => page.locator('.corner__scene');
const piece = (page: Page, id: string) => scene(page).locator(`image[data-piece="${id}"]`);
/** The figure, as the walk (#1023) draws it: `data-facing` is its side and whether mirrored. */
const figure = (page: Page) => scene(page).locator('g[data-facing]');
const walkGroup = (page: Page) => page.getByRole('group', { name: /^Your room, seen/ });
/** The one gold button: what the figure stands beside. */
const gold = (page: Page) => page.locator('.corner .btn--main');
const listButton = (page: Page) =>
  page.getByRole('button', { name: /^(In this room|On the roof)$/ });
const list = (page: Page) => page.getByRole('navigation', { name: /^(In this room|On the roof)$/ });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });
const back = (page: Page, name: string) =>
  dialog(page, name).getByRole('button', { name: 'Back to the room' });
const said = (page: Page, line: string) => page.getByRole('status').filter({ hasText: line });
const cozy = (page: Page) => page.locator('p', { hasText: /^Coziness:/ });

/** What the room says to a screen reader, line by line, from here on (#1387). */
const newsOf = (page: Page) => linesSaid(page, '.corner__news');

/** The room is all in: every piece this build knows, and the figure. */
async function furnished(page: Page, layout: Layout) {
  await expect(scene(page).locator('image[data-piece]')).toHaveCount(
    layout.pieces.filter((p) => DEFS.has(p.id)).length,
  );
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  for (const p of layout.pieces) if (DEFS.has(p.id)) await expect(piece(page, p.id)).toBeVisible();
}

async function open(page: Page, layout: Layout = STARTER, extras: Extras = {}, hash = '') {
  await signedIn(page, [], [], null, [], { owned: OWNED, home: layout, ...extras });
  await page.goto(`/house?view=corner${hash}`);
  await furnished(page, layout);
}

/** The walk is over: the walk (#1023) keeps `data-walking` on the scene while it lasts. */
const stopped = (page: Page) =>
  expect(scene(page)).not.toHaveAttribute('data-walking', /.*/, { timeout: 10_000 });

async function arrived(page: Page, [col, row]: Cell) {
  await expect(scene(page)).toHaveAttribute('data-at', `${col},${row}`);
  await stopped(page);
}

/** Walks to a square by arrow presses, round what stands: for getting there, on either screen. */
async function goTo(page: Page, layout: Layout, to: Cell) {
  await stopped(page);
  // The walk itself isn't what's looked at here: each step lands at once, as under reduced motion.
  const reduced = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (!reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  const taken = blockedCells(layout, DEFS);
  const free = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < COLS && y < ROWS && !taken.has(cellKey([x, y]));
  let from = ((await scene(page).getAttribute('data-at')) ?? '').split(',').map(Number) as [
    number,
    number,
  ];
  for (const next of findPath(free, from, to) ?? []) {
    const [dx, dy] = [next[0] - from[0], next[1] - from[1]];
    const key = dx ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowDown' : 'ArrowUp';
    await walkGroup(page).press(key);
    from = [next[0], next[1]];
  }
  await arrived(page, to);
  if (!reduced) await page.emulateMedia({ reducedMotion: 'no-preference' });
}

/** The screen point of a point of the stage, through the view as it stands. */
const onScreen = (page: Page, point: readonly [number, number]) =>
  scene(page).evaluate((svg: SVGSVGElement, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM() as DOMMatrix);
    return [p.x, p.y] as const;
  }, point);

async function tapFloor(page: Page, [col, row]: Cell) {
  await page.mouse.click(...(await onScreen(page, floorPoint(col + 0.5, row + 0.5))));
}

/**
 * Where a player would put a finger on a piece: a painted point of its picture that nothing is
 * drawn over, on screen; on its own squares if it can be, else (a wall piece) anywhere on it.
 */
async function pointOn(page: Page, layout: Layout, id: string): Promise<[number, number]> {
  const spots = await scene(page).evaluate(async (svg: SVGSVGElement, id) => {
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
    const toStage = (svg.getScreenCTM() as DOMMatrix).inverse();
    const out: { x: number; y: number; sx: number; sy: number }[] = [];
    for (let py = 3; py < own.h; py += 5)
      for (let px = 3; px < own.w; px += 5) {
        if (!solid(own, px, py)) continue;
        const s = new DOMPoint(own.box.x + px * own.kx, own.box.y + py * own.ky).matrixTransform(
          own.el.getScreenCTM() as DOMMatrix,
        );
        const under = document.elementFromPoint(s.x, s.y);
        if (!under || !svg.contains(under)) continue;
        const covered = all.slice(i + 1).some((p) => {
          const q = s.matrixTransform((p.el.getScreenCTM() as DOMMatrix).inverse());
          return solid(p, Math.floor((q.x - p.box.x) / p.kx), Math.floor((q.y - p.box.y) / p.ky));
        });
        if (covered) continue;
        const stage = s.matrixTransform(toStage);
        out.push({ x: s.x, y: s.y, sx: stage.x, sy: stage.y });
      }
    return out;
  }, id);
  const placed = layout.pieces.find((p) => p.id === id);
  const def = DEFS.get(id);
  const mine = spots.filter((s) => {
    const cell = cellAt(s.sx, s.sy);
    if (!cell || !placed || !def || !('at' in placed)) return false;
    const [c, r] = [cell[0] - placed.at[0], cell[1] - placed.at[1]];
    return c >= 0 && r >= 0 && c < def.size[0] && r < def.size[1];
  });
  const from = mine.length ? mine : spots;
  expect(from.length, `${id} is in view and can be tapped`).toBeGreaterThan(0);
  const mx = from.reduce((sum, s) => sum + s.x, 0) / from.length;
  const my = from.reduce((sum, s) => sum + s.y, 0) / from.length;
  const best = from.reduce((a, b) =>
    Math.hypot(a.x - mx, a.y - my) <= Math.hypot(b.x - mx, b.y - my) ? a : b,
  );
  return [best.x, best.y];
}

async function tapPiece(page: Page, layout: Layout, id: string) {
  await page.mouse.click(...(await pointOn(page, layout, id)));
}

/** Opens "In this room" if it is closed, and picks a thing from it. */
async function pick(page: Page, name: string) {
  if (!(await list(page).isVisible())) await listButton(page).click();
  await list(page).getByRole('button', { name, exact: true }).click();
}

/** Whether the lamp's light is painted. */
const lit = (page: Page) =>
  scene(page)
    .locator('image[width="520"]')
    .evaluateAll((all) =>
      all.some((el) => {
        const s = getComputedStyle(el);
        return s.visibility !== 'hidden' && s.opacity !== '0';
      }),
    );

test.describe('each piece that opens something', () => {
  test('a tap walks there and opens it, and closing gives the room focus back', async ({
    page,
    isMobile,
  }) => {
    await open(page);
    for (const [id, , name, inside] of PANELS) {
      await test.step(name, async () => {
        // A phone sees part of the room: go where the piece is in view.
        if (isMobile) await goTo(page, STARTER, id === 'home:letterbox' ? DOOR : [10, 2]);
        else await stopped(page);
        await tapPiece(page, STARTER, id);
        await expect(dialog(page, name).getByText(inside, { exact: true }).first()).toBeVisible();
        await expect(back(page, name)).toBeFocused();
        await back(page, name).click();
        await expect(dialog(page, name)).toHaveCount(0);
        await expect(walkGroup(page)).toBeFocused();
      });
    }
  });

  test('“In this room” lists what can be used, opens each, and gives focus back', async ({
    page,
  }) => {
    await open(page);
    await expect(list(page)).toBeHidden();
    await listButton(page).click();
    await expect(list(page).getByRole('button')).toHaveText([
      'Bed: sit down',
      'Desk: read your ledger',
      'Cupboard: open the wardrobe',
      'Lantern: light or put out',
      'Letterbox: open the Fellowship',
      'Shelf: see your trophies',
    ]);
    for (const [, button, name, inside] of PANELS) {
      await test.step(name, async () => {
        // Twice: the second time round is as good as the first.
        for (let again = 0; again < 2; again++) {
          await pick(page, button);
          await expect(dialog(page, name).getByText(inside, { exact: true }).first()).toBeVisible();
          await expect(back(page, name)).toBeFocused();
          await page.keyboard.press('Escape');
          await expect(dialog(page, name)).toHaveCount(0);
          // Back where it was: the thing in the list, or the list's button if it closed.
          const opener = (await list(page).isVisible())
            ? list(page).getByRole('button', { name: button, exact: true })
            : listButton(page);
          await expect(opener).toBeFocused();
        }
      });
    }
  });

  test('by keyboard: Enter uses what you stand by and face', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const layout = room(at('home:bed', 3, 0), ...MUST);
    await page.clock.install();
    await open(page, layout);
    await walkGroup(page).focus();
    const use = async (name: string, ...keys: string[]) => {
      for (const k of keys) await page.keyboard.press(k);
      await page.keyboard.press('Enter');
      await expect(back(page, name)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog(page, name)).toHaveCount(0);
      await expect(walkGroup(page)).toBeFocused();
    };
    const ups = (n: number) => Array<string>(n).fill('ArrowUp');
    await use('Fellowship', ...ups(4));
    await use(
      'Ledger',
      ...Array<string>(4).fill('ArrowDown'),
      ...Array<string>(8).fill('ArrowRight'),
      ...ups(3),
    );
    // Along to the cupboard, then a press into it, to face it.
    await use('Wardrobe', 'ArrowRight', 'ArrowRight', 'ArrowRight');
    await expect(scene(page)).toHaveAttribute('data-at', '10,1');
    // Up to the back wall, under the shelf: facing the wall, what hangs there wins.
    await use('Trophies', 'ArrowUp');
    await expect(scene(page)).toHaveAttribute('data-at', '10,0');
    // Held on the way back, Enter doesn’t use the piece again (#1194).
    await page.keyboard.press('Enter');
    await expect(back(page, 'Trophies')).toBeFocused();
    await page.waitForTimeout(400); // past the panel’s first moment
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter'); // the key repeats while held
    await page.keyboard.up('Enter');
    await expect(walkGroup(page)).toBeFocused();
    await expect(dialog(page, 'Trophies')).toHaveCount(0);
    await doubledOnBack(page, walkGroup(page), dialog(page, 'Trophies'));
  });

  test('by keyboard: the list opens from its button too', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await open(page);
    await listButton(page).press('Enter');
    await list(page).getByRole('button', { name: 'Desk: read your ledger' }).press('Enter');
    await expect(back(page, 'Ledger')).toBeFocused();
    await page.waitForTimeout(400); // in a dialog’s first moment a key presses nothing (#1194)
    await back(page, 'Ledger').press('Enter');
    await expect(dialog(page, 'Ledger')).toHaveCount(0);
  });

  test('a fast second tap opens one wardrobe, and it stays closed once closed', async ({
    page,
    isMobile,
  }) => {
    await open(page);
    if (isMobile) await goTo(page, STARTER, [10, 2]);
    const [x, y] = await pointOn(page, STARTER, 'home:cupboard');
    await page.mouse.dblclick(x, y);
    await expect(back(page, 'Wardrobe')).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await back(page, 'Wardrobe').click();
    await stopped(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a tap elsewhere on the way changes your mind: nothing opens, nobody sits', async ({
    page,
  }) => {
    const layout = room(at('home-chair', 2, 2), ...MUST);
    await open(page, layout);
    await tapPiece(page, layout, 'home:letterbox');
    await tapFloor(page, [1, 4]);
    await arrived(page, [1, 4]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await tapPiece(page, layout, 'home-chair');
    await tapFloor(page, DOOR);
    await arrived(page, DOOR);
    await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
  });

  test('a link to the Fellowship opens the room with it open', async ({ page }) => {
    await open(page, STARTER, {}, '#fellowship');
    await expect(back(page, 'Fellowship')).toBeFocused();
    await back(page, 'Fellowship').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('body')).not.toBeFocused();
    await expect(listButton(page)).toBeVisible();
  });

  test('a room that can’t be read can still be used', async ({ page }) => {
    await signedIn(page);
    await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} }));
    await page.goto('/house?view=corner');
    await expect(page.getByRole('alert')).toContainText('Your room couldn’t be loaded');
    await pick(page, 'Desk: read your ledger');
    await expect(back(page, 'Ledger')).toBeFocused();
  });
});

const chair = (facing: Facing) => room(at('home-chair', 2, 2, facing), ...MUST);
/** Every piece whose `does` is `sit`, each way it can face, and the way the sitter looks. */
const SEATS = [
  { seat: 'bed', id: 'home:bed', name: 'Bed', layout: STARTER, faces: /^front (true|false)$/ },
  {
    seat: 'chair facing the room',
    id: 'home-chair',
    name: 'Chair',
    layout: chair('left'),
    faces: /^front true$/,
  },
  {
    seat: 'chair turned right',
    id: 'home-chair',
    name: 'Chair',
    layout: chair('to-right'),
    faces: /^front false$/,
  },
  {
    seat: 'chair facing the wall',
    id: 'home-chair',
    name: 'Chair',
    layout: chair('away'),
    faces: /^back true$/,
  },
  {
    seat: 'chair turned left',
    id: 'home-chair',
    name: 'Chair',
    layout: chair('to-left'),
    faces: /^back false$/,
  },
  {
    seat: 'bench',
    id: 'home-bench',
    name: 'Bench',
    layout: room(at('home-bench', 1, 2), ...MUST),
    faces: /^front true$/,
  },
  {
    seat: 'cushion',
    id: 'home-cushion',
    name: 'Cushion',
    layout: room(at('home-cushion', 2, 2), ...MUST),
    faces: /^front (true|false)$/,
  },
  {
    seat: 'window seat facing the room',
    id: 'home-window-seat',
    name: 'Window seat',
    layout: room(at('home-window-seat', 1, 2), ...MUST),
    faces: /^front true$/,
  },
  {
    seat: 'window seat facing the wall',
    id: 'home-window-seat',
    name: 'Window seat',
    layout: room(at('home-window-seat', 1, 2, 'away'), ...MUST),
    faces: /^back true$/,
  },
];

/** The figure is on the seat: between its left and right corners, and no lower than its front. */
async function sitting(page: Page, layout: Layout, id: string, faces: RegExp) {
  await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });
  await stopped(page);
  await expect(figure(page)).toHaveAttribute('data-facing', faces);
  // The view goes with the figure onto the seat, however far that is from where it stood.
  await expect(figure(page)).toBeInViewport({ ratio: 1 });
  const placed = layout.pieces.find((p) => p.id === id);
  const [w, d] = DEFS.get(id)?.size ?? [0, 0];
  if (!placed || !('at' in placed)) throw new Error(`${id} isn’t on the floor`);
  const [col, row] = placed.at;
  const feet = () =>
    figure(page).evaluate((g: SVGGElement) => {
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

/** Up again, on the floor square that was asked for. */
async function standingOn(page: Page, [col, row]: Cell) {
  await arrived(page, [col, row]);
  await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
  const [x, y] = floorPoint(col + 0.5, row + 0.5);
  await expect(figure(page)).toHaveAttribute('transform', `translate(${x} ${y})`);
}

test.describe('sitting', () => {
  for (const { seat, id, name, layout, faces } of SEATS) {
    test(`${seat}: a tap sits you on it, and a tap on the floor gets you up`, async ({
      page,
    }, info) => {
      await open(page, layout);
      await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
      const news = await newsOf(page);
      const down = `You sit down on the ${name.toLowerCase()}.`;
      await tapPiece(page, layout, id);
      await sitting(page, layout, id, faces);
      await expect.poll(news).toEqual([down]);
      await expect(gold(page)).toHaveText(`${name}: get up`);
      // Seen from the front, the sitter is in front of the seat.
      if (faces.source.startsWith('^front'))
        expect(
          await scene(page)
            .locator('image[data-piece], g[data-facing]')
            .evaluateAll((all, id) => {
              const order = all.map((el) => el.getAttribute('data-piece') ?? 'figure');
              return order.indexOf('figure') > order.indexOf(id);
            }, id),
        ).toBe(true);
      // Pictures of each seat, to look at: SHOTS=<folder>.
      if (process.env.SHOTS)
        await page.screenshot({
          path: `${process.env.SHOTS}/${info.project.name}-${seat.replaceAll(' ', '-')}.png`,
        });
      // A second tap on the seat changes nothing.
      await tapPiece(page, layout, id);
      await sitting(page, layout, id, faces);
      await tapFloor(page, DOOR);
      await standingOn(page, DOOR);
      await expect.poll(news).toEqual([down, 'You get up.']);
      await pick(page, `${name}: sit down`);
      await sitting(page, layout, id, faces);
      await expect.poll(news).toEqual([down, 'You get up.', down]);
    });
  }

  test('while you sit, the gold button and the list say “get up”, and each gets you up (#1387)', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'the same on both');
    const layout = room(at('home-chair', 2, 2, 'left'), at('home-cushion', 5, 4), ...MUST);
    const entry = (name: string) => list(page).getByRole('button', { name, exact: true });
    const up = () => expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
    await open(page, layout);
    const news = await newsOf(page);
    const down = 'You sit down on the chair.';
    await pick(page, 'Chair: sit down');
    await sitting(page, layout, 'home-chair', /^front true$/);
    // The button, by keyboard: it keeps the focus and says what it does next.
    await expect(gold(page)).toHaveText('Chair: get up');
    await gold(page).press('Enter');
    await up();
    await expect(gold(page)).toHaveText('Chair: sit down');
    await expect(gold(page)).toBeFocused();
    await expect.poll(news).toEqual([down, 'You get up.']);
    // And again, by the list: only the seat you are on says it.
    await gold(page).click();
    await sitting(page, layout, 'home-chair', /^front true$/);
    await listButton(page).click();
    await expect(entry('Chair: get up')).toBeVisible();
    await expect(entry('Chair: sit down')).toHaveCount(0);
    await expect(entry('Cushion: sit down')).toBeVisible();
    await entry('Chair: get up').click();
    await up();
    await stopped(page);
    await expect(gold(page)).toHaveText('Chair: sit down');
    await expect.poll(news).toEqual([down, 'You get up.', down, 'You get up.']);
    await pick(page, 'Chair: sit down');
    await sitting(page, layout, 'home-chair', /^front true$/);
  });

  // Walking moves the view at most 8 stage px a frame; so does sitting down (#1029).
  test('sitting down glides the view onto the seat, no jump', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone’s view follows the figure');
    await open(page, STARTER);
    await tapPiece(page, STARTER, 'home:bed');
    await sitting(page, STARTER, 'home:bed', /^front/);
    // Up and straight back down from where you stand: no walk, so only the sit moves the view.
    await scene(page).evaluate((svg) => {
      const seen: number[][] = [];
      (window as unknown as { seen: number[][] }).seen = seen;
      const read = (box: string) => box.split(' ').slice(0, 2).map(Number);
      new MutationObserver((all) => {
        for (const m of all) seen.push(read(m.oldValue ?? ''));
        seen.push(read(svg.getAttribute('viewBox') ?? ''));
      }).observe(svg, { attributeFilter: ['viewBox'], attributeOldValue: true });
    });
    await expect(gold(page)).toHaveText('Bed: get up');
    await gold(page).click();
    await expect(scene(page)).not.toHaveAttribute('data-seated', /.*/);
    await expect(gold(page)).toHaveText('Bed: sit down');
    // By key: a click on the same spot this soon is a double tap’s (#1387).
    await gold(page).press('Enter');
    await sitting(page, STARTER, 'home:bed', /^front/);
    const steps = await page.evaluate(() =>
      (window as unknown as { seen: number[][] }).seen.map(([x = 0, y = 0], i, all) =>
        Math.hypot(x - (all[i - 1]?.[0] ?? x), y - (all[i - 1]?.[1] ?? y)),
      ),
    );
    expect(Math.max(...steps)).toBeLessThanOrEqual(8.01);
  });

  test('by keyboard: Enter sits, and an arrow gets you up', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const layout = chair('left');
    await open(page, layout);
    await walkGroup(page).focus();
    for (const k of ['ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight'])
      await page.keyboard.press(k);
    const news = await newsOf(page);
    await page.keyboard.press('Enter');
    await sitting(page, layout, 'home-chair', /^front true$/);
    await expect.poll(news).toEqual(['You sit down on the chair.']);
    await page.keyboard.press('ArrowLeft');
    await standingOn(page, [0, 2]);
    // Where the walk ended may follow it.
    await expect
      .poll(async () => (await news()).filter((l) => l === 'You get up.'))
      .toHaveLength(1);
  });
});

test.describe('the lantern and looking', () => {
  test('a tap puts the lantern out and lights it; after leaving or a reload it is lit', async ({
    page,
  }) => {
    await open(page);
    const lantern = piece(page, 'home:lantern');
    await expect(lantern).toHaveAttribute('data-state', 'lit');
    const out = async () => {
      await expect(lantern).not.toHaveAttribute('data-state', 'lit');
      await expect.poll(() => lit(page)).toBe(false);
    };
    const on = async () => {
      await expect(lantern).toHaveAttribute('data-state', 'lit');
      await expect.poll(() => lit(page)).toBe(true);
    };
    // Nothing is said of it until it is touched.
    const news = await newsOf(page);
    const [OUT, LIT] = ['The lantern is out.', 'The lantern is lit.'];
    await tapPiece(page, STARTER, 'home:lantern');
    await stopped(page);
    await out();
    await expect.poll(news).toEqual([OUT]);
    await tapPiece(page, STARTER, 'home:lantern');
    await stopped(page);
    await on();
    await expect.poll(news).toEqual([OUT, LIT]);
    // Twice in a hurry, from the list: out, and lit again.
    await pick(page, 'Lantern: light or put out');
    await pick(page, 'Lantern: light or put out');
    await stopped(page);
    await on();
    await pick(page, 'Lantern: light or put out');
    await out();
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await furnished(page, STARTER);
    await on();
    await pick(page, 'Lantern: light or put out');
    await out();
    // Coming back to it lit again said nothing: each touch, and only those.
    await expect.poll(news).toEqual([OUT, LIT, OUT, LIT, OUT, OUT]);
    await page.reload();
    await furnished(page, STARTER);
    await on();
  });

  test('a piece that opens nothing says its line, each time', async ({ page, isMobile }) => {
    await open(page);
    await tapPiece(page, STARTER, 'home:picture');
    await expect(said(page, 'A map, with the way marked in red.')).toBeVisible();
    if (isMobile) await goTo(page, STARTER, [7, 4]);
    else await stopped(page);
    await tapPiece(page, STARTER, 'home:chest');
    await expect(said(page, 'Packed for the road, as always.')).toBeVisible();
    await stopped(page);
    await expect(gold(page)).toHaveText('Travel chest: look');
    // Gone, then said again.
    await expect(said(page, 'Packed for the road')).toHaveCount(0);
    await gold(page).click();
    await expect(said(page, 'Packed for the road, as always.')).toBeVisible();
  });
});

test.describe('the gold button', () => {
  const WORDS = room(
    at('home:cupboard', 7, 1, 'left'),
    at('home:desk', 3, 0),
    at('home:chest', 5, 3),
    at('home-chair', 2, 2),
    hung('home:picture', 0),
    ...WALL,
  );

  test('names what you stand beside, one of two by which you face, and nothing by nothing', async ({
    page,
  }) => {
    await open(page, WORDS);
    await expect(gold(page)).toHaveCount(0);
    await tapFloor(page, [2, 3]);
    await arrived(page, [2, 3]);
    await expect(gold(page)).toHaveText('Chair: sit down');
    for (const [square, words] of [
      [[0, 2], 'Picture: look'],
      [[0, 1], 'Lantern: light or put out'],
      [[0, 0], 'Letterbox: open the Fellowship'],
      [[3, 1], 'Desk: read your ledger'],
      [[4, 3], 'Travel chest: look'],
      [[10, 0], 'Shelf: see your trophies'],
      [[6, 1], 'Cupboard: open the wardrobe'],
    ] as const) {
      await goTo(page, WORDS, square);
      await expect(gold(page)).toHaveText(words);
    }
    // Between the cupboard and the chest: the one you press toward.
    await goTo(page, WORDS, [6, 2]);
    for (const [key, words] of [
      ['ArrowRight', 'Cupboard: open the wardrobe'],
      ['ArrowDown', 'Travel chest: look'],
      ['ArrowRight', 'Cupboard: open the wardrobe'],
    ] as const) {
      await walkGroup(page).press(key);
      await expect(gold(page)).toHaveText(words);
      await expect(scene(page)).toHaveAttribute('data-at', '6,2');
    }
    await goTo(page, WORDS, DOOR);
    await expect(gold(page)).toHaveCount(0);
  });

  test('does what it says, by tap and by keyboard, and keeps the focus', async ({ page }) => {
    await open(page, WORDS);
    await goTo(page, WORDS, [6, 1]);
    for (const press of ['click', 'Enter'] as const) {
      if (press === 'click') await gold(page).click();
      else await gold(page).press('Enter');
      await expect(back(page, 'Wardrobe')).toBeFocused();
      await back(page, 'Wardrobe').click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(gold(page)).toBeFocused();
    }
    await gold(page).dblclick();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await back(page, 'Wardrobe').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await tapFloor(page, [6, 2]);
    await goTo(page, WORDS, [2, 3]);
    await gold(page).click();
    await sitting(page, WORDS, 'home-chair', /^front true$/);
  });

  test('is in reach on a small phone, upright and sideways, and leaves the figure in sight', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone’s screens');
    for (const [width, height] of [
      [360, 640],
      [640, 360],
    ] as const) {
      await page.setViewportSize({ width, height });
      await open(page);
      await goTo(page, STARTER, [12, 1]);
      await expect(gold(page)).toHaveText('Cupboard: open the wardrobe');
      for (const button of [gold(page), listButton(page)]) {
        await expect(button).toBeInViewport({ ratio: 1 });
        expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        await button.click({ trial: true });
      }
      const a = await gold(page).boundingBox();
      const b = await figure(page).boundingBox();
      if (!a || !b) throw new Error('no box');
      const over =
        Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
        Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
      expect(over, `the button over the figure at ${width}x${height}, in px²`).toBe(0);
      await listButton(page).click();
      for (const thing of await list(page).getByRole('button').all()) {
        await thing.scrollIntoViewIfNeeded();
        await expect(thing).toBeInViewport({ ratio: 1 });
        await thing.click({ trial: true });
      }
    }
  });

  test('on a wide screen nothing covers a corner of the room', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a wide screen');
    await page.setViewportSize({ width: 1920, height: 1080 });
    await open(page, STARTER, {
      fellowship: {
        friends: [friendCard(BASMA, 'Basma')],
        notes: [{ id: 1, from: BASMA, name: 'Basma', note: 'tea', day: '2026-11-02' }],
      },
    });
    await goTo(page, STARTER, [10, 2]);
    await expect(gold(page)).toBeVisible();
    await expect(cozy(page)).toBeVisible();
    const { top } = JSON.parse(readFileSync('src/assets/corner/corner.json', 'utf8')) as {
      top: number;
    };
    // Each corner of the floor and of the walls' tops, and a little way along from it.
    const up = (col: number, row: number) => {
      const [x, y] = floorPoint(col, row);
      return [x, y - top] as const;
    };
    const spots = [
      floorPoint(COLS, ROWS),
      floorPoint(COLS - 1, ROWS),
      floorPoint(COLS, ROWS - 1),
      floorPoint(0, ROWS),
      floorPoint(1, ROWS),
      floorPoint(COLS, 0),
      floorPoint(COLS, 1),
      floorPoint(0, 0),
      up(0, 0),
      up(COLS, 0),
      up(0, ROWS),
    ];
    const points = [];
    for (const spot of spots) points.push(await onScreen(page, spot));
    // Read from the boxes, so what lets taps through is counted too.
    const covering = await page.evaluate((points) => {
      const svg = document.querySelector('.corner__scene') as Element;
      const drawn = [...document.body.querySelectorAll('*')].filter((el) => {
        if (svg.contains(el) || el.contains(svg) || !el.checkVisibility()) return false;
        const { width, height } = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return (
          width > 1 &&
          height > 1 &&
          (/^(BUTTON|A|NAV)$/.test(el.tagName) ||
            s.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
            [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
        );
      });
      return points.flatMap(([x, y], i) => {
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return [`${i}: off screen`];
        return drawn
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
          })
          .map((el) => `${i}: ${el.outerHTML.slice(0, 80)}`);
      });
    }, points);
    expect(covering).toEqual([]);
  });
});

test.describe('notes, trophies and coziness', () => {
  test('a new player has a plain letterbox and shelf, and is told they just moved in', async ({
    page,
  }) => {
    await open(page);
    await expect(cozy(page)).toHaveText(
      'Coziness: Just moved in · 1 more new thing to set out for Settling in',
    );
    await page.waitForLoadState('networkidle');
    await expect(piece(page, 'home:letterbox')).not.toHaveAttribute('data-state', /.*/);
    await expect(piece(page, 'home:shelf')).not.toHaveAttribute('data-state', /.*/);
    await pick(page, 'Letterbox: open the Fellowship');
    await expect(dialog(page, 'Fellowship')).toContainText('No friends here yet.');
    await page.keyboard.press('Escape');
    await pick(page, 'Shelf: see your trophies');
    await expect(dialog(page, 'Trophies')).toContainText('0 of 25 earned');
  });

  test('a note shows in the letterbox, and is there to read', async ({ page }) => {
    await open(page, STARTER, {
      fellowship: {
        friends: [friendCard(BASMA, 'Basma')],
        notes: [{ id: 1, from: BASMA, name: 'Basma', note: 'tea', day: '2026-11-02' }],
      },
    });
    await expect(piece(page, 'home:letterbox')).toHaveAttribute('data-state', 'mail');
    await expect(piece(page, 'home:letterbox')).toBeVisible();
    await tapPiece(page, STARTER, 'home:letterbox');
    await expect(dialog(page, 'Fellowship')).toContainText('The tea is very hot.');
    await expect(dialog(page, 'Fellowship')).toContainText('Basma');
    await back(page, 'Fellowship').click();
    await expect(piece(page, 'home:letterbox')).toHaveAttribute('data-state', 'mail');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('a trophy shows on the shelf, and is there to see', async ({ page }) => {
    await open(page, STARTER, { earned: ['first-light'] });
    await expect(piece(page, 'home:shelf')).toHaveAttribute('data-state', 'trophies');
    await expect(piece(page, 'home:shelf')).toBeVisible();
    await pick(page, 'Shelf: see your trophies');
    await expect(dialog(page, 'Trophies')).toContainText('1 of 25 earned');
    await page.reload();
    await furnished(page, STARTER);
    await expect(piece(page, 'home:shelf')).toHaveAttribute('data-state', 'trophies');
  });

  test('a room that has held everything is at its coziest, with nothing more to do', async ({
    page,
  }) => {
    const held = [...OWNED, ...STYLES.map((s) => s.id)].slice(0, 15);
    await open(page, STARTER, { held });
    await expect(cozy(page)).toHaveText('Coziness: Warm as fresh bread');
  });

  test('records that can’t be read leave the room plain and usable', async ({ page }) => {
    await signedIn(page, [], [], null, [], { earned: ['first-light'] });
    await page.route(/\/rpc\/(my_notes|my_achievements|my_home_held)$/, (route) =>
      route.fulfill({ status: 500, json: {} }),
    );
    await page.goto('/house?view=corner');
    await furnished(page, STARTER);
    await page.waitForLoadState('networkidle');
    for (const id of ['home:letterbox', 'home:shelf'])
      await expect(piece(page, id)).not.toHaveAttribute('data-state', /.*/);
    await expect(cozy(page)).toHaveCount(0);
    for (const [, button, name] of PANELS) {
      await pick(page, button);
      await expect(back(page, name)).toBeFocused();
      await page.keyboard.press('Escape');
    }
  });
});

test.describe('walking', () => {
  test('says so when a square can’t be reached, and stays put', async ({ page, isMobile }) => {
    // A chair and a cushion close the back corner, 0,0, in: a square nothing is drawn over.
    const layout = room(...MUST, at('home-chair', 1, 0, 'left'), at('home-cushion', 0, 1));
    await open(page, layout);
    if (isMobile) await goTo(page, layout, [2, 3]);
    const from = (await scene(page).getAttribute('data-at')) ?? '';
    await tapFloor(page, [0, 0]);
    // Upright, a tap means what is within a finger’s reach (#1473): one of the two seats.
    if (isMobile) return expect(scene(page)).toHaveAttribute('data-seated', 'true');
    await expect(said(page, 'Can’t get there.')).toBeVisible();
    await expect(scene(page)).toHaveAttribute('data-at', from);
  });

  test('WASD walks too, a square a press, and not into a piece', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await open(page);
    await walkGroup(page).focus();
    for (const k of ['d', 'd']) await page.keyboard.press(k);
    await arrived(page, [2, 4]);
    // The bed is right behind.
    await page.keyboard.press('w');
    await arrived(page, [2, 4]);
    for (const k of ['a', 's']) await page.keyboard.press(k);
    await arrived(page, [1, 5]);
  });

  test('a walk by arrow is said once it ends: the square or the thing, what is in the way, the wall (#1387)', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, room(at('home-chair', 3, 4, 'left'), ...MUST));
    await walkGroup(page).focus();
    const news = await newsOf(page);
    const lines: string[] = [];
    const press = async (key: string, line: string) => {
      await page.keyboard.press(key);
      lines.push(line);
      await expect.poll(news).toEqual(lines);
    };
    await press('ArrowRight', 'Column 2, row 5');
    await press('ArrowRight', 'By the chair.');
    // Each press into it is answered, a second one too.
    await press('ArrowRight', 'The chair is in the way.');
    await press('ArrowRight', 'The chair is in the way.');
    await arrived(page, [2, 4]);
    await press('ArrowLeft', 'Column 2, row 5');
    await press('ArrowLeft', 'Column 1, row 5: the door');
    await press('ArrowLeft', 'You can’t go any farther that way.');
    await press('ArrowLeft', 'You can’t go any farther that way.');
    await arrived(page, DOOR);
  });

  test('a held arrow key is said once, where the walk ends (#1387)', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no keyboard on the phone');
    await open(page, room(...MUST));
    await walkGroup(page).focus();
    const news = await newsOf(page);
    const column = async () =>
      Number((await scene(page).getAttribute('data-at'))?.split(',')[0] ?? 0);
    // Down again before it is up repeats it, as a held key does.
    await expect
      .poll(
        async () => {
          await page.keyboard.down('ArrowRight');
          return column();
        },
        { intervals: [50] },
      )
      .toBeGreaterThanOrEqual(6);
    await page.keyboard.up('ArrowRight');
    await stopped(page);
    const at = await column();
    await expect.poll(news).toEqual([`Column ${at + 1}, row 5`]);
  });

  test('a saved room it can’t read is the starter’s', async ({ page }) => {
    await signedIn(page, [], [], null, [], { home: { v: 9, nonsense: true } });
    await page.goto('/house?view=corner');
    await furnished(page, STARTER);
    await arrived(page, DOOR);
    await tapFloor(page, [1, 5]);
    await arrived(page, [1, 5]);
  });
});

test('axe finds nothing in the room, with the list open, or with each panel open', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const check = async (what: string) => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
      what,
    ).toEqual([]);
  };
  await open(page);
  await goTo(page, STARTER, [10, 2]);
  await expect(gold(page)).toBeVisible();
  await check('the room, with its gold button');
  await listButton(page).click();
  await expect(list(page)).toBeVisible();
  await check('the list open');
  for (const [, button, name, inside] of PANELS) {
    await pick(page, button);
    await expect(dialog(page, name).getByText(inside, { exact: true }).first()).toBeVisible();
    await check(`${name} open`);
    await page.keyboard.press('Escape');
    await expect(dialog(page, name)).toHaveCount(0);
  }
});

// Small screens and large text: the buttons and the coziness line leave the figure in sight.
for (const [width, height, text, layout = STARTER] of [
  [320, 568, 100],
  [320, 568, 200],
  [375, 667, 100],
  [375, 667, 200],
  [640, 360, 100],
  [640, 360, 200],
  [900, 600, 100],
  [1280, 720, 200],
  // Long names on the gold button, at the door and at the front corner: too wide for one row
  // beside the coziness line.
  [640, 360, 200, room(at('home:cupboard', 1, 4, 'left'), at('home:desk', COLS - 3, ROWS - 1))],
] as const) {
  const where = layout === STARTER ? '' : ', beside long names';
  test(`at ${width}x${height}, text at ${text}%${where}, nothing hides the figure or is cut off`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, layout);
    await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
    const parts = page.locator(
      '.corner__ways > .btn, .corner__things > .btn, .room-cozy__line, .corner .btn--main',
    );
    const inSight = async () => {
      await stopped(page);
      const under = await figure(page)
        .locator('path, ellipse, circle, rect, polygon')
        .evaluateAll((all) => {
          const boxes = all.map((el) => el.getBoundingClientRect()).filter((r) => r.width);
          const [left, top] = [
            Math.min(...boxes.map((r) => r.left)),
            Math.min(...boxes.map((r) => r.top)),
          ];
          const right = Math.max(...boxes.map((r) => r.right));
          const bottom = Math.max(...boxes.map((r) => r.bottom));
          return [
            ...document.querySelectorAll(
              '.corner__ways > .btn, .corner__things > .btn, .room-cozy__line, .corner .btn--main',
            ),
          ].flatMap((el) => {
            const r = el.getBoundingClientRect();
            const wide = Math.min(right, r.right) - Math.max(left, r.left);
            const high = Math.min(bottom, r.bottom) - Math.max(top, r.top);
            return wide > 0 && high > 0 ? [`${el.textContent}: ${Math.round(wide * high)}px²`] : [];
          });
        });
      expect(under, 'what lies over the figure').toEqual([]);
      for (const part of await parts.all()) await expect(part).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    };
    await inSight();
    if (layout !== STARTER) await expect(gold(page)).toHaveText('Cupboard: open the wardrobe');
    // Round the floor: a press into a thing only turns the figure.
    for (const [key, times] of [
      ['ArrowDown', ROWS - 1],
      ['ArrowRight', COLS - 1],
      ['ArrowUp', ROWS - 1],
      ['ArrowLeft', COLS - 1],
    ] as const) {
      for (let i = 0; i < times; i++) await walkGroup(page).press(key);
      await inSight();
      // The front corner, facing the desk beside it.
      if (layout !== STARTER && key === 'ArrowRight')
        await expect(gold(page)).toHaveText('Desk: read your ledger');
    }
    await listButton(page).click();
    const last = list(page).getByRole('button').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
    await last.click({ trial: true });
  });
}

// A pet is put in its place when the look changes, not only when you walk (#1239 review).
test('a companion chosen in the wardrobe stands beside the figure at once', async ({ page }) => {
  await open(page, STARTER, { owned: [...OWNED, 'sand-cat', 'fennec'] });
  const pet = scene(page).locator('g[data-pet]');
  const feet = async (group: typeof pet) => {
    const t = (await group.getAttribute('transform')) ?? '';
    const [x = NaN, y = NaN] = (t.match(/-?[\d.]+/g) ?? []).map(Number);
    return { x, y };
  };
  const wear = async (name: string) => {
    await pick(page, 'Cupboard: open the wardrobe');
    const row = page.getByRole('group', { name: 'Companion' });
    await row.locator('label', { hasText: name }).click();
    await page.getByRole('button', { name: 'Save my look' }).click();
    await back(page, 'Wardrobe').click();
    await stopped(page);
  };
  const beside = async () => {
    await expect(pet.locator('path').first()).toBeAttached();
    const [you, its] = [await feet(figure(page)), await feet(pet)];
    expect(Math.abs(its.x - you.x)).toBeLessThan(120);
    expect(Math.abs(its.y - you.y)).toBeLessThan(60);
  };
  await expect(pet).toHaveCount(0);
  // Walk to the cupboard first, so choosing is all that happens after.
  await pick(page, 'Cupboard: open the wardrobe');
  await back(page, 'Wardrobe').click();
  await stopped(page);
  await wear('Sand cat');
  await beside();
  await wear('Fennec fox');
  await beside();
  await wear('None');
  await expect(pet).toHaveCount(0);
  await expect(scene(page).locator('[data-pet-shadow]')).toHaveCount(0);
  await wear('Sand cat');
  await beside();
});

// A far panel opens as you set off; the lamp and a seat wait to be reached (#1239 review).
test('a far panel opens on the way, and the lamp and a seat only once reached', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const far = room(
    at('home-chair', 12, 8),
    at('home:cupboard', 11, 0, 'left'),
    at('home:desk', 8, 0),
    hung('home:lantern', 5),
    hung('home:letterbox', 2),
    hung('home:shelf', 3),
  );
  const onTheWay = scene(page).and(page.locator('[data-walking]'));

  await open(page, far);
  await pick(page, 'Lantern: light or put out');
  await expect(onTheWay).toBeVisible();
  await expect(piece(page, 'home:lantern')).toHaveAttribute('data-state', 'lit');
  await expect(onTheWay).toHaveCount(1);
  await stopped(page);
  await expect(piece(page, 'home:lantern')).not.toHaveAttribute('data-state', 'lit');

  await open(page, far);
  await pick(page, 'Chair: sit down');
  await expect(onTheWay).toBeVisible();
  await expect(scene(page).locator('[data-shadow]')).not.toHaveAttribute('visibility', 'hidden');
  await expect(onTheWay).toHaveCount(1);
  await expect(scene(page)).toHaveAttribute('data-seated', 'true', { timeout: 10_000 });

  await open(page, far);
  await pick(page, 'Cupboard: open the wardrobe');
  await expect(
    page.locator('.corner:has(.corner__scene[data-walking]) ~ [role="dialog"]'),
  ).toBeVisible();
  await expect(back(page, 'Wardrobe')).toBeFocused();
});

// The list doesn't stay open over what the keyboard moves on to (WCAG 2.4.11).
test('tabbing out of “In this room” closes the list', async ({ page }) => {
  await open(page);
  await listButton(page).click();
  await list(page).getByRole('button').first().focus();
  await page.keyboard.press('Shift+Tab');
  await expect(listButton(page)).toBeFocused();
  await expect(list(page)).toBeVisible();
  await list(page).getByRole('button').last().focus();
  await page.keyboard.press('Tab');
  await expect(gold(page)).toBeFocused();
  await expect(list(page)).toBeHidden();
});

// The second tap of a double tap lands in the panel the first one opened (#1239 play).
test('a panel ignores a press just as it opens, but not the keyboard’s', async ({ page }) => {
  // The half second runs on a clock the test stops, so a slow runner can’t use it up.
  await page.clock.install();
  const hold = async () => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  for (const address of ['/house?view=corner', '/house']) {
    await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER });
    await page.goto(address);
    const cupboard = 'Cupboard: open the wardrobe';
    const open = () => pick(page, cupboard);
    await open();
    const umber = page.getByRole('radio', { name: 'Umber' });
    const swatch = page.locator('label[title="Umber"]');
    // Where the swatch lies, then the panel opened afresh and pressed there at once, as a second
    // tap would: a locator would wait until it can be pressed.
    await swatch.scrollIntoViewIfNeeded();
    const box = await swatch.boundingBox();
    if (!box) throw new Error('no swatch');
    const there = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await back(page, 'Wardrobe').click();
    await hold();
    // A long walk’s panel opens on the way, so the figure may still be going: let it get there.
    await page.clock.runFor(10_000);
    await open();
    // All but the last millisecond of it: the panel’s content comes in meanwhile.
    await page.clock.runFor(499);
    await expect(umber).toBeAttached();
    await page.mouse.click(...there);
    await expect(umber).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Save my look' })).toBeDisabled();
    await expect(back(page, 'Wardrobe')).toBeFocused();
    await page.clock.runFor(1);
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    await page.mouse.click(...there);
    await expect(umber).toBeChecked();
    // A look that isn’t saved would be asked about first (#1398).
    await page.getByRole('button', { name: 'Undo changes' }).click();
    await back(page, 'Wardrobe').click();
    await open();
    await page.clock.runFor(499);
    await umber.press('Space');
    await expect(umber).toBeChecked();
    await expect(page.locator('.room-panel--opening')).toHaveCount(1);
    await page.clock.resume();
  }
});

// A press on what moves when the list closes must still land (#1239 play).
test('with the list open, one press on Reload reloads', async ({ page }) => {
  await page.route(/\/assets\/.*\.avif$/, (r) => r.abort());
  await signedIn(page, [], [], null, [], { home: STARTER });
  await page.goto('/house?view=corner');
  await expect(page.locator('.corner__failed')).toBeVisible();
  await listButton(page).click();
  const reloaded = page.waitForEvent('load', { timeout: 3000 });
  await page.getByRole('button', { name: 'Reload' }).click();
  await reloaded;
});

// A walk to where you already stand is no walk: the gold button stays, and takes the focus back.
test('the gold button has the focus again after its panel, straight after the list', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'no keyboard on the phone');
  test.setTimeout(60_000);
  const letterbox = ['Letterbox: open the Fellowship', 'Fellowship'] as const;
  const cupboard = ['Cupboard: open the wardrobe', 'Wardrobe'] as const;
  for (const things of [
    [letterbox, cupboard],
    [letterbox, ['Shelf: see your trophies', 'Trophies'] as const],
    [cupboard, ['Desk: read your ledger', 'Ledger'] as const],
  ]) {
    await open(page);
    for (const [thing, panel] of things) {
      await pick(page, thing);
      await expect(back(page, panel)).toBeFocused();
      await page.keyboard.press('Escape');
      await stopped(page);
    }
    const panel = things[1]?.[1] ?? 'Ledger';
    await gold(page).focus();
    await page.keyboard.press('Enter');
    await expect(back(page, panel)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(gold(page)).toBeFocused();
  }
});

// The piece you went to and used is the one the gold button names, until you walk on (#1024).
test('the gold button names what you used', async ({ page }) => {
  await open(page);
  for (const name of [
    'Lantern: light or put out',
    'Letterbox: open the Fellowship',
    'Shelf: see your trophies',
    'Desk: read your ledger',
  ]) {
    await pick(page, name);
    await stopped(page);
    if (!name.startsWith('Lantern')) {
      await expect(page.getByRole('dialog')).toBeVisible();
      // Escape before the focus is in the panel closes nothing.
      await expect(page.getByRole('dialog').locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
    }
    await expect(gold(page)).toHaveText(name);
  }
  await pick(page, 'Lantern: light or put out');
  await stopped(page);
  await walkGroup(page).press('ArrowDown');
  await stopped(page);
  await expect(gold(page).filter({ hasText: 'Lantern' })).toHaveCount(0);
  // A tap on the floor walks you on too.
  await pick(page, 'Lantern: light or put out');
  await stopped(page);
  await expect(gold(page)).toHaveText('Lantern: light or put out');
  const [col = 0, row = 0] = ((await scene(page).getAttribute('data-at')) ?? '')
    .split(',')
    .map(Number);
  await tapFloor(page, [col + 2, row + 2]);
  await arrived(page, [col + 2, row + 2]);
  await expect(gold(page).filter({ hasText: 'Lantern' })).toHaveCount(0);
});

// A press on the gold button puts the list away, as a tap on the room does (#1239 review).
test('pressing the gold button closes “In this room”', async ({ page }) => {
  await open(page);
  await pick(page, 'Lantern: light or put out');
  await stopped(page);
  await listButton(page).click();
  await expect(list(page)).toBeVisible();
  await gold(page).click();
  await expect(list(page)).toBeHidden();
});

/** What the open “In this room” list lies over, of the ways out, the gold button and the lines. */
const covered = (page: Page) =>
  list(page).evaluate((nav) => {
    const a = nav.getBoundingClientRect();
    return [...document.querySelectorAll('.corner__ways > .btn, .corner .btn--main')].flatMap(
      (el) => {
        const b = el.getBoundingClientRect();
        return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          ? [el.textContent]
          : [];
      },
    );
  });

// The list keeps clear of what else is pressed (#1332). A friend's house has no Decorate, so
// their list starts high.
for (const [width, height, text] of [
  [320, 568, 200],
  [320, 400, 200],
  [568, 320, 100],
] as const)
  test(`at ${width}x${height}, text at ${text}%, the open list covers no way out, nor the gold button`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // One thing to use up there, or the roof has no list.
    const roof: Layout = {
      ...ROOF_STARTER,
      pieces: [{ id: 'home-chair', at: [2, 2], facing: 'right' }],
    };
    await signedIn(page, [], [], null, [], {
      home: STARTER,
      roof,
      fellowship: { friends: [friendCard(BASMA, 'Basma')], roofs: { [BASMA]: ROOF_STARTER } },
    });
    for (const [at, room] of [
      ['/house?view=corner', STARTER],
      [`/house/visit/${BASMA}?view=corner`, STARTER],
      // Where “Down to your room” is.
      ['/house?view=corner#roof', roof],
    ] as const) {
      await page.goto(at);
      await furnished(page, room);
      await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
      await listButton(page).click();
      await expect(list(page)).toBeVisible();
      expect.soft(await covered(page), at).toEqual([]);
      // Still a list to use: its first thing can be pressed.
      const first = list(page).getByRole('button').first();
      await first.click({ trial: true });
      // Fitted again, as when a friend takes a step, it keeps your place in it.
      if (height === 400) {
        const [before, after] = await list(page).evaluate((nav) => {
          nav.scrollTop = nav.scrollHeight;
          const was = nav.scrollTop;
          window.dispatchEvent(new Event('resize'));
          return [was, nav.scrollTop] as const;
        });
        expect(before, at).toBeGreaterThan(0);
        expect.soft(after, at).toBe(before);
      }
    }
  });

// Where the way back lies there is a link, or the room itself (#1194 play, a phone).
test('the second tap of a double tap on the way back presses nothing beneath', async ({
  page,
  hasTouch,
}) => {
  test.setTimeout(90_000);
  for (const address of ['/house?view=corner', '/house']) {
    await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER });
    await page.goto(address);
    /** The clicks that reached the page. */
    await page.evaluate(() => {
      const seen = window as unknown as { clicks: number };
      seen.clicks = 0;
      document.addEventListener('click', () => seen.clicks++);
    });
    const clicks = () => page.evaluate(() => (window as unknown as { clicks: number }).clicks);
    let spot = [0, 0] as [number, number];
    const press = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
    const later = async () => {
      const then = await page.evaluate(() => performance.now());
      await page.waitForFunction((t) => performance.now() - t > 500, then);
    };
    for (const [, name, title] of PANELS) {
      await later(); // what opens the next one may lie on the spot just pressed
      await pick(page, name);
      await expect(back(page, title)).toBeVisible();
      await expect(page.locator('.room-panel--opening')).toHaveCount(0);
      const box = await back(page, title).boundingBox();
      if (!box) throw new Error('no way back');
      spot = [box.x + box.width / 2, box.y + box.height / 2];
      const before = await clicks();
      await press();
      await press();
      await expect(dialog(page, title)).toHaveCount(0);
      expect(await clicks(), `${address}: ${title}`).toBe(before + 1);
      await expect(page).toHaveURL(new RegExp(`${address.replace('?', '\\?')}(#.*)?$`));
    }
    // A press elsewhere works at once, and one on the same spot works later.
    const before = await clicks();
    const [x, y] = spot;
    spot = [4, 4];
    await press();
    expect(await clicks()).toBe(before + 1);
    spot = [x, y];
    await later();
    await press();
    expect(await clicks()).toBe(before + 2);
  }
});

test('a double tap or a held key on the gold button, or a held Enter, gets you up once (#1387)', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'the same on both');
  const layout = room(at('home-chair', 2, 2, 'left'), ...MUST);
  await open(page, layout);
  const news = await newsOf(page);
  const sit = async () => {
    await pick(page, 'Chair: sit down');
    await expect(gold(page)).toHaveText('Chair: get up');
    await expect(scene(page)).toHaveAttribute('data-seated', /.*/);
  };
  const down = 'You sit down on the chair.';
  await sit();
  // Two clicks that each count as one, as WebKit sends a touch double tap (#981).
  const box = await gold(page).boundingBox();
  if (!box) throw new Error('no button');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(x, y);
  await page.mouse.click(x, y);
  await expect(gold(page)).toHaveText('Chair: sit down');
  await expect.poll(news).toEqual([down, 'You get up.']);
  // The button last: a key it was pressed with is guarded against for a moment after.
  for (const target of [walkGroup(page), gold(page)]) {
    await sit();
    const before = (await news()).length;
    await target.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(gold(page)).toHaveText('Chair: sit down');
    await expect.poll(async () => (await news()).slice(before)).toEqual(['You get up.']);
  }
});
