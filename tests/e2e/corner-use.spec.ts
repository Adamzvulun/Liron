import { ROOF_STARTER } from '../../src/core/home/layout.ts';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { cellAt, COLS, floorPoint, ROWS } from '../../src/core/home/corner/grid.ts';
import {
  blockedCells,
  FURNITURE_PIECES,
  STARTER,
  STARTER_PIECES,
  type Facing,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import { cellKey, findPath, type Cell } from '../../src/core/home/path.ts';
import { doubledOnBack } from './doubled-back.ts';
import { linesSaid } from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';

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
  test(
    'a tap walks there and opens it, and closing gives the room focus back',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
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
    },
  );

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
  for (const { seat, id, name, layout, faces } of SEATS.filter(
    (s) => s.seat === 'chair facing the room',
  )) {
    test(
      `${seat}: a tap sits you on it, and a tap on the floor gets you up`,
      { tag: '@phone' },
      async ({ page }, info) => {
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
      },
    );
  }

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
});

test.describe('notes, trophies and coziness', () => {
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
});

test.describe('walking', () => {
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
  // Long names on the gold button, at the door and at the front corner: too wide for one row
  // beside the coziness line.
  [640, 360, 200, room(at('home:cupboard', 1, 4, 'left'), at('home:desk', COLS - 3, ROWS - 1))],
] as const) {
  const where = layout === STARTER ? '' : ', beside long names';
  test(
    `at ${width}x${height}, text at ${text}%${where}, nothing hides the figure or is cut off`,
    { tag: '@phone' },
    async ({ page }) => {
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
              return wide > 0 && high > 0
                ? [`${el.textContent}: ${Math.round(wide * high)}px²`]
                : [];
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
    },
  );
}

// Where the way back lies there is a link, or the room itself (#1194 play, a phone).
test(
  'the second tap of a double tap on the way back presses nothing beneath',
  { tag: '@phone' },
  async ({ page, hasTouch }) => {
    test.setTimeout(90_000);
    for (const address of ['/house']) {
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
  },
);

// The list keeps clear of what else is pressed (#1332). A friend's house has no Decorate, so
// their list starts high.
for (const [width, height, text] of [[320, 400, 200]] as const)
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
