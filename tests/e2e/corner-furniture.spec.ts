import places from '../../src/assets/places/places.json' with { type: 'json' };
import type { Locator, Page } from '@playwright/test';
import {
  behind,
  cellAt,
  COLS,
  CORNER,
  floorPoint,
  ROWS,
  type Footprint,
} from '../../src/core/home/corner/grid.ts';
import { cellKey } from '../../src/core/home/path.ts';
import { WALL_PLACES } from '../../src/core/home/corner/walls.ts';
import {
  blockedCells,
  checkLayout,
  FURNITURE_PIECES,
  isFloor,
  STARTER,
  STARTER_PIECES,
  type Facing,
  type Layout,
  type Placed,
} from '../../src/core/home/layout.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { drawing, fromTheSquare } from './opening.ts';

// The furniture in Your House from the corner (#1017, #1018), at /house?view=corner.

const DEFS = new Map([...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]));
const OWNED = FURNITURE_PIECES.map((d) => d.id);
const DOOR = '0,4';
/** How high the walls stand over the floor, on the stage (pictures.ts). */
const WALL_HEIGHT = 262;
const HALF_W = floorPoint(1, 0)[0] - floorPoint(0, 0)[0];

const at = (id: string, col: number, row: number, facing: Facing = 'right'): Placed => ({
  id,
  at: [col, row],
  facing,
});
const hung = (id: string, slot: number): Placed => ({ id, slot });
const room = (...pieces: Placed[]): Layout => ({ ...STARTER, pieces });
/** What every room must have: the four pieces that open something. */
const MUST = [
  at('home:cupboard', 11, 0, 'left'),
  at('home:desk', 8, 0),
  hung('home:shelf', 3),
  hung('home:letterbox', 2),
];

// Three rooms that between them hold every piece to buy, the chair and window seat turned.
const BOUGHT = [
  room(
    ...MUST,
    at('home-chair', 3, 2, 'to-left'),
    at('home-bench', 0, 0),
    at('home-table', 5, 2),
    at('home-window-seat', 4, 0, 'away'),
    at('home-kilim', 1, 3),
    hung('home-clock', 0),
    hung('home-desert', 1),
  ),
  room(
    ...MUST,
    at('home-chair', 3, 2, 'away'),
    at('home-plant', 2, 0),
    at('home-bookcase', 4, 0),
    at('home-cushion', 6, 3),
    at('home-stove', 10, 2),
    hung('home-harbor', 0),
    hung('home-banner-signal', 1),
  ),
  room(
    ...MUST,
    at('home-chair', 3, 2, 'to-right'),
    at('home-window-seat', 4, 0),
    hung('home-banner-crossing', 0),
  ),
];
/** Everything that fits at once: every floor piece and rug, and all six wall places taken. */
const MOST = room(
  at('home:bed', 0, 0),
  at('home:rug', 4, 1),
  at('home:desk', 3, 0),
  at('home:cupboard', 11, 0, 'left'),
  at('home:chest', 10, 3, 'left'),
  at('home-chair', 3, 2),
  at('home-bench', 4, 2),
  at('home-table', 8, 2),
  at('home-plant', 6, 4),
  at('home-bookcase', 5, 0),
  at('home-cushion', 5, 4),
  at('home-stove', 10, 0),
  at('home-window-seat', 7, 0),
  at('home-kilim', 8, 3),
  hung('home:letterbox', 0),
  hung('home:picture', 1),
  hung('home:lantern', 2),
  hung('home:shelf', 3),
);

const scene = (page: Page) => page.locator('.corner__scene');
const pieces = (page: Page) => scene(page).locator('image[data-piece]');
const piece = (page: Page, id: string) => scene(page).locator(`image[data-piece="${id}"]`);
const figure = (page: Page) => scene(page).locator('svg');
const walkGroup = (page: Page) => page.getByRole('group', { name: /^Your room, seen/ });

async function open(page: Page, home?: Layout) {
  await signedIn(page, [], [], null, [], { owned: OWNED, ...(home && { home }) });
  await page.goto('/house?view=corner');
  await expect(scene(page)).toHaveAttribute('data-at', DOOR);
}

/** The room is all in: every piece is there, and the figure with it. */
async function furnished(page: Page, layout: Layout) {
  await expect(pieces(page)).toHaveCount(layout.pieces.length);
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  await expect(figure(page)).toBeVisible();
}

async function press(page: Page, ...keys: string[]) {
  for (const key of keys) await walkGroup(page).press(`Arrow${key}`);
}

/** Taps the middle of a square, through the view as it stands. */
async function tap(page: Page, col: number, row: number) {
  const [x, y] = await scene(page).evaluate(
    (svg: SVGSVGElement, [sx, sy]) => {
      const p = new DOMPoint(sx, sy).matrixTransform(svg.getScreenCTM() as DOMMatrix);
      return [p.x, p.y] as const;
    },
    floorPoint(col + 0.5, row + 0.5),
  );
  await page.mouse.click(x, y);
}

/** The pieces and the figure as the document has them: what is later is drawn in front. */
const drawn = (page: Page) =>
  scene(page)
    .locator('image[data-piece], svg')
    .evaluateAll((all) => all.map((el) => el.getAttribute('data-piece') ?? 'figure'));

const inFront = async (page: Page, id: string) => {
  const order = await drawn(page);
  return order.indexOf('figure') > order.indexOf(id);
};

/** Walls under the floor, rugs under what stands, and what stands back to front (ADR 0069). */
async function inOrder(page: Page, layout: Layout) {
  const order = await drawn(page);
  const [col, row] = ((await scene(page).getAttribute('data-at')) ?? '').split(',').map(Number);
  type Thing = Footprint & { id: string; layer: number };
  const things: Thing[] = layout.pieces.flatMap((p) => {
    const def = DEFS.get(p.id);
    if (!def) return [];
    const floor = isFloor(p);
    return [
      {
        id: p.id,
        layer: !floor ? 0 : def.place === 'rug' ? 1 : 2,
        at: floor ? p.at : ([0, 0] as const),
        size: def.size,
      },
    ];
  });
  things.push({ id: 'figure', layer: 2, at: [col ?? 0, row ?? 0], size: [1, 1] });
  const wrong = things.flatMap((a) =>
    things
      .filter((b) => a.layer < b.layer || (a.layer === 2 && b.layer === 2 && behind(a, b)))
      .filter((b) => order.indexOf(a.id) > order.indexOf(b.id))
      .map((b) => `${a.id} is drawn over ${b.id}`),
  );
  expect(wrong).toEqual([]);
}

/** What of the stage each piece's picture paints solid; a picture that can't be decoded throws. */
const painted = (page: Page) =>
  scene(page).evaluate(async (svg: SVGSVGElement) => {
    const toStage = (svg.getScreenCTM() as DOMMatrix).inverse();
    const out: Record<string, { x0: number; y0: number; x1: number; y1: number }> = {};
    for (const el of svg.querySelectorAll<SVGImageElement>('image[data-piece]')) {
      const image = new Image();
      image.src = el.getAttribute('href') ?? '';
      await image.decode();
      const { naturalWidth: nw, naturalHeight: nh } = image;
      const canvas = document.createElement('canvas');
      canvas.width = nw;
      canvas.height = nh;
      const g = canvas.getContext('2d') as CanvasRenderingContext2D;
      g.drawImage(image, 0, 0);
      const data = g.getImageData(0, 0, nw, nh).data;
      let [left, top, right, bottom] = [nw, nh, 0, 0];
      for (let y = 0; y < nh; y++)
        for (let x = 0; x < nw; x++)
          if ((data[(y * nw + x) * 4 + 3] ?? 0) > 200) {
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x + 1);
            bottom = Math.max(bottom, y + 1);
          }
      // Where the element puts the picture, as preserveAspectRatio and any transform have it.
      const box = el.getBBox();
      const fit = el.preserveAspectRatio.baseVal;
      let [kx, ky, x, y] = [box.width / nw, box.height / nh, box.x, box.y];
      if (fit.align !== SVGPreserveAspectRatio.SVG_PRESERVEASPECTRATIO_NONE) {
        kx = ky = fit.meetOrSlice === 2 ? Math.max(kx, ky) : Math.min(kx, ky);
        x += (box.width - nw * kx) * (((fit.align - 2) % 3) / 2);
        y += (box.height - nh * ky) * (Math.floor((fit.align - 2) / 3) / 2);
      }
      const m = toStage.multiply(el.getScreenCTM() as DOMMatrix);
      const a = new DOMPoint(x + left * kx, y + top * ky).matrixTransform(m);
      const b = new DOMPoint(x + right * kx, y + bottom * ky).matrixTransform(m);
      out[el.getAttribute('data-piece') ?? ''] = {
        x0: Math.min(a.x, b.x),
        y0: Math.min(a.y, b.y),
        x1: Math.max(a.x, b.x),
        y1: Math.max(a.y, b.y),
      };
    }
    return out;
  });

/** Each piece's paint is where its squares are, or on its stretch of wall. */
async function standing(page: Page, layout: Layout) {
  const boxes = await painted(page);
  for (const p of layout.pieces) {
    const def = DEFS.get(p.id);
    if (!def) continue;
    const { x0, y0, x1, y1 } = boxes[p.id] ?? { x0: NaN, y0: NaN, x1: NaN, y1: NaN };
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const [w, d] = def.size;
    let left: number;
    let right: number;
    let over: number; // how far a picture may reach past its squares
    if (isFloor(p)) {
      const [col, row] = p.at;
      [left, right] = [floorPoint(col, row + d)[0], floorPoint(col + w, row)[0]];
      over = HALF_W / 2;
      const back = floorPoint(col, row)[1];
      const front = floorPoint(col + w, row + d)[1];
      expect.soft(y1, `${p.id}: not past its front corner`).toBeLessThanOrEqual(front + over);
      expect.soft(y1, `${p.id}: down on its squares`).toBeGreaterThan((back + front) / 2 - over);
      if (def.place === 'rug')
        expect.soft(y0, `${p.id}: lies flat`).toBeGreaterThanOrEqual(back - over);
    } else {
      const places = Array.from({ length: w }, (_, i) => WALL_PLACES[p.slot + i]);
      const squares = places.map((s) => s?.square ?? NaN);
      const [lo, hi] = [Math.min(...squares), Math.max(...squares) + 1];
      [left, right] =
        places[0]?.wall === 'left'
          ? [floorPoint(0, hi)[0], floorPoint(0, lo)[0]]
          : [floorPoint(lo, 0)[0], floorPoint(hi, 0)[0]];
      over = HALF_W * 0.75;
      // The foot of the wall under the picture's middle.
      const foot = CORNER[1] + Math.abs(cx - CORNER[0]) / 2;
      expect.soft(cy, `${p.id}: on the wall, not above it`).toBeGreaterThan(foot - WALL_HEIGHT);
      expect.soft(cy, `${p.id}: hangs, not on the floor`).toBeLessThan(foot - 60);
    }
    expect.soft(x0, `${p.id}: left edge`).toBeGreaterThanOrEqual(left - over);
    expect.soft(x1, `${p.id}: right edge`).toBeLessThanOrEqual(right + over);
    expect.soft(x1 - x0, `${p.id}: big enough`).toBeGreaterThan(0.3 * (right - left));
    expect
      .soft(Math.abs(cx - (left + right) / 2), `${p.id}: in the middle`)
      .toBeLessThan(HALF_W * 0.6);
  }
}

/** Records the figure's feet on the stage and whether it is over `id`, frame by frame. */
async function record(page: Page, id = '') {
  await scene(page).evaluate(
    (svg: SVGSVGElement, [start, id]) => {
      const stage = (x: number, y: number) =>
        new DOMPoint(x, y).matrixTransform((svg.getScreenCTM() as DOMMatrix).inverse());
      const body = () => (svg.querySelector('svg') as SVGSVGElement).getBoundingClientRect();
      const screen = new DOMPoint(...start).matrixTransform(svg.getScreenCTM() as DOMMatrix);
      // From the figure's picture to the middle of the square it rests on.
      const [dx, dy] = [screen.x - body().x, screen.y - body().y];
      const frames: { x: number; y: number; over: boolean }[] = [];
      const state = { frames, done: false };
      (window as unknown as { walked: typeof state }).walked = state;
      let still = 0;
      const step = () => {
        const b = body();
        const p = stage(b.x + dx, b.y + dy);
        const last = frames.at(-1);
        const moved = !!last && Math.hypot(p.x - last.x, p.y - last.y) > 0.5;
        const on = id ? svg.querySelector(`image[data-piece="${id}"]`) : null;
        const over = !!(
          on &&
          on.compareDocumentPosition(svg.querySelector('svg') as Node) &
            Node.DOCUMENT_POSITION_FOLLOWING
        );
        frames.push({ x: p.x, y: p.y, over });
        const set = frames.some((f) => Math.hypot(f.x - p.x, f.y - p.y) > 5);
        still = set && !moved ? still + 1 : 0;
        if (still < 30) requestAnimationFrame(step);
        else state.done = true;
      };
      step();
    },
    [
      floorPoint(
        ...(((await scene(page).getAttribute('data-at')) ?? '')
          .split(',')
          .map((n) => Number(n) + 0.5) as [number, number]),
      ),
      id,
    ] as const,
  );
  return async () => {
    await page.waitForFunction(
      () => (window as unknown as { walked: { done: boolean } }).walked.done,
    );
    return page.evaluate(
      () =>
        (window as unknown as { walked: { frames: { x: number; y: number; over: boolean }[] } })
          .walked.frames,
    );
  };
}

test('the starter room shows its nine pieces, each on its own squares, the lantern lit', async ({
  page,
}) => {
  for (const home of [STARTER, MOST]) expect(checkLayout(home, DEFS)).toBeNull();
  await open(page);
  await furnished(page, STARTER);
  for (const { id } of STARTER.pieces) await expect(piece(page, id)).toBeVisible();
  await expect(piece(page, 'home:lantern')).toHaveAttribute('data-state', 'lit');
  // A new player has no letters waiting, and the rest have no second state.
  for (const id of ['bed', 'rug', 'desk', 'cupboard', 'chest', 'picture', 'letterbox'])
    await expect(piece(page, `home:${id}`)).not.toHaveAttribute('data-state', 'lit');
  await standing(page, STARTER);
  await inOrder(page, STARTER);
  await expect(page.getByRole('alert')).toHaveCount(0);
  // Out to the house and back again: the room is furnished as before.
  await page.getByRole('link', { name: '← Back to the square' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await furnished(page, STARTER);
  await expect(piece(page, 'home:lantern')).toHaveAttribute('data-state', 'lit');
});

test('bought and turned pieces show on their squares, and only this room’s pictures are asked for', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const rooms = [STARTER, ...BOUGHT, MOST];
  for (const home of rooms) expect(checkLayout(home, DEFS)).toBeNull();
  expect(new Set(BOUGHT.flatMap((r) => r.pieces.map((p) => p.id)))).toEqual(
    new Set([...MUST.map((p) => p.id), ...OWNED]),
  );
  await signedIn(page, [], [], null, [], { owned: OWNED });
  let home = STARTER;
  await page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ json: home }));
  const asked = new Set<string>();
  // The square's own pictures are asked for once the page is idle, for the way back (App.tsx).
  const { pictures, stage } = places.square;
  const square = [
    ...pictures,
    places.square.tall,
    ...Object.values(stage.places).flatMap((p) => ('lit' in p ? p.lit : [])),
  ].map(({ file }) => `/assets/${file.replace('.avif', '-')}`);
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    if (r.resourceType() === 'image' && pathname.startsWith('/assets/'))
      if (!/\/(floor|walls|glow)-/.test(pathname) && !square.some((s) => pathname.startsWith(s)))
        asked.add(pathname);
  });
  const visits: { asked: string[]; shown: string[] }[] = [];
  /** By piece and facing: which picture, and whether it is mirrored. */
  const looks: Record<string, Map<string, string>> = {};
  for (home of rooms) {
    asked.clear();
    await page.goto('/house?view=corner');
    await furnished(page, home);
    await standing(page, home);
    await inOrder(page, home);
    await page.waitForLoadState('networkidle');
    const shown = await pieces(page).evaluateAll((all) =>
      all.map((el) => ({
        id: el.getAttribute('data-piece') ?? '',
        href: el.getAttribute('href') ?? '',
        mirrored: ((el as SVGImageElement).getScreenCTM()?.a ?? 1) < 0,
      })),
    );
    for (const { id, href, mirrored } of shown) {
      const facing = home.pieces.find((p) => p.id === id);
      if (facing && isFloor(facing))
        (looks[id] ??= new Map()).set(facing.facing, `${href} ${mirrored}`);
    }
    visits.push({ asked: [...asked], shown: shown.map((s) => s.href) });
  }
  const every = visits.flatMap((v) => v.shown);
  for (const [i, { asked, shown }] of visits.entries()) {
    const others = new Set(every.filter((href) => !shown.includes(href)));
    const paths = (hrefs: Iterable<string>) =>
      [...hrefs].filter((h) => !h.startsWith('data:')).map((h) => new URL(h, page.url()).pathname);
    expect(
      asked.filter((a) => paths(others).includes(a)),
      `room ${i}: pictures of pieces it hasn’t got`,
    ).toEqual([]);
    // One each, and at most the other state of the lantern, shelf and letterbox.
    expect(asked.length, `room ${i}: pictures asked for`).toBeLessThanOrEqual(shown.length + 3);
    for (const path of paths(shown)) expect(asked).toContain(path);
  }
  const ways = (id: string) => new Set(looks[id]?.values()).size;
  expect(ways('home-chair')).toBe(4);
  expect(ways('home-window-seat')).toBe(2);
});

test('the figure is drawn behind a piece and in front of it, at rest and as it walks', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const home = room(...MUST, at('home:chest', 5, 3, 'left'));
  await open(page, home);
  await furnished(page, home);
  // Behind the chest.
  await press(page, 'Up', 'Up', 'Right', 'Right', 'Right', 'Right', 'Right');
  await expect(scene(page)).toHaveAttribute('data-at', '5,2');
  await expect.poll(() => inFront(page, 'home:chest')).toBe(false);
  await inOrder(page, home);
  // Round its side, to the front of it.
  await press(page, 'Left', 'Down', 'Down', 'Down', 'Right');
  await expect(scene(page)).toHaveAttribute('data-at', '5,5');
  await expect.poll(() => inFront(page, 'home:chest')).toBe(true);
  await inOrder(page, home);
  // And back again on foot: it goes behind on the way, not before it sets out or once it is there.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const walked = await record(page, 'home:chest');
  await press(page, 'Left', 'Up', 'Up', 'Up', 'Right');
  await expect(scene(page)).toHaveAttribute('data-at', '5,2');
  const frames = await walked();
  const [start, end] = [frames[0], frames.at(-1)];
  expect(start?.over).toBe(true);
  expect(end?.over).toBe(false);
  const turned = frames.find((f) => !f.over) ?? { x: NaN, y: NaN };
  expect(Math.hypot(turned.x - (start?.x ?? 0), turned.y - (start?.y ?? 0))).toBeGreaterThan(20);
  expect(Math.hypot(turned.x - (end?.x ?? 0), turned.y - (end?.y ?? 0))).toBeGreaterThan(20);
  await inOrder(page, home);
});

test('the figure walks round a piece and never through it, and over a rug', async ({ page }) => {
  const home = room(...MUST, at('home:chest', 1, 3), at('home:rug', 4, 2));
  expect(checkLayout(home, DEFS)).toBeNull();
  await open(page, home);
  await furnished(page, home);
  // Onto the chest, by arrow and by tap, twice over: the figure stays. The step up shows it was
  // still by the door.
  await press(page, 'Right', 'Right');
  await tap(page, 1, 4);
  await tap(page, 2, 3);
  await tap(page, 1, 4);
  await expect(scene(page)).toHaveAttribute('data-at', DOOR);
  await press(page, 'Up');
  await expect(scene(page)).toHaveAttribute('data-at', '0,3');
  await press(page, 'Down');
  await expect(scene(page)).toHaveAttribute('data-at', DOOR);
  // The walk down is over before the next one is watched.
  await page.waitForTimeout(600);
  // To the far side of the chest: every square on the way is a free one.
  const walked = await record(page);
  await tap(page, 3, 4);
  await expect(scene(page)).toHaveAttribute('data-at', '3,4');
  const squares = new Set((await walked()).map((f) => String(cellAt(f.x, f.y))));
  expect([...squares].filter((s) => ['1,3', '2,3', '1,4', '2,4'].includes(s))).toEqual([]);
  expect(squares).toContain('3,4');
  await press(page, 'Left');
  await expect(scene(page)).toHaveAttribute('data-at', '3,4');
  // Onto the rug, which is under the figure.
  await press(page, 'Right');
  await expect(scene(page)).toHaveAttribute('data-at', '4,4');
  await expect.poll(() => inFront(page, 'home:rug')).toBe(true);
});

test('no piece shows before the walls and floor it stands against', async ({ page }) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route('**/assets/walls-*.avif', async (route) => {
    await held;
    await route.continue();
  });
  const fetched = new Set<string>();
  page.on('requestfinished', (request) => {
    const { pathname } = new URL(request.url());
    if (/\/home[-.].*\.avif$/.test(pathname)) fetched.add(pathname);
  });
  // Walked in: on a direct load the drawing covers the room, and every piece would be hidden anyway.
  await signedIn(page, [], [], null, [], { owned: OWNED, home: STARTER });
  await fromTheSquare(page, '/house?view=corner');
  await expect(scene(page)).toHaveAttribute('data-at', DOOR);
  await expect(pieces(page)).toHaveCount(STARTER.pieces.length);
  // Hidden pictures are still fetched, so they are there when the walls are.
  await expect.poll(() => fetched.size).toBe(STARTER.pieces.length);
  for (const { id } of STARTER.pieces) await expect(piece(page, id)).toBeHidden();
  arrive();
  for (const { id } of STARTER.pieces) await expect(piece(page, id)).toBeVisible();
});

test('a piece’s picture that fails is hidden and said, with a way to try again', async ({
  page,
}) => {
  await open(page);
  await furnished(page, STARTER);
  const href = (await piece(page, 'home:bed').getAttribute('href')) ?? '';
  expect(href, 'a picture of its own file').not.toMatch(/^data:/);
  const bed = new URL(href, page.url()).pathname;
  const fails = (url: URL) => url.pathname === bed;
  await page.route(fails, (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('couldn’t be loaded');
  await expect(piece(page, 'home:bed')).toBeHidden();
  for (const { id } of STARTER.pieces)
    if (id !== 'home:bed') await expect(piece(page, id)).toBeVisible();
  await expect(figure(page)).toBeVisible();
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  await press(page, 'Right');
  await expect(scene(page)).toHaveAttribute('data-at', '1,4');
  await page.unroute(fails);
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(piece(page, 'home:bed')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

const ODD = [
  { name: 'a room with only what it must have', home: room(...MUST) },
  { name: 'a room with all that fits', home: MOST },
  {
    name: 'a room with pieces this build doesn’t know',
    home: room(...MUST, at('home-hookah', 5, 3), hung('home-mirror', 0), at('home:chest', 9, 3)),
  },
];
for (const { name, home } of ODD) {
  test(`${name} shows what it can, without an error`, async ({ page }) => {
    const errors: string[] = [];
    // Not the room's: the host's analytics script and calls the fake database doesn't answer.
    page.on('console', (m) => {
      if (
        m.type() === 'error' &&
        !/\/_vercel\/|^http:\/\/127\.0\.0\.1:54321\//.test(m.location().url)
      )
        errors.push(`${m.text()} ${m.location().url}`);
    });
    await open(page, home);
    const known = { ...home, pieces: home.pieces.filter((p) => DEFS.has(p.id)) };
    await furnished(page, known);
    for (const { id } of known.pieces) await expect(piece(page, id)).toBeVisible();
    await standing(page, known);
    await inOrder(page, known);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await press(page, 'Down', 'Right');
    await expect(scene(page)).toHaveAttribute('data-at', '1,5');
    expect(errors).toEqual([]);
  });
}

const SCREENS = [
  { name: 'a phone', width: 360, height: 640 },
  { name: 'a small phone', width: 320, height: 568 },
  { name: 'a small phone on its side', width: 640, height: 360 },
  { name: 'a phone on its side', width: 740, height: 360 },
].flatMap((screen) => [100, 200].map((text) => ({ ...screen, text })));

const FAILURES = [
  {
    what: 'a failed picture',
    says: 'couldn’t be loaded',
    // The list’s button and coziness, at least.
    under: 2,
    // What the roof’s read, the last to answer, puts on the finished screen.
    last: (page: Page) => page.getByRole('button', { name: 'The roof…' }),
    fail: (page: Page) => page.route('**/assets/walls-*.avif', (route) => route.abort()),
  },
  {
    what: 'a room that can’t be read',
    says: 'couldn’t be loaded',
    // Only the list’s button: an unread room claims no coziness (#1387).
    under: 1,
    // Its read fails with the room’s, and says nothing under this line: no more is to come.
    last: (page: Page) => page.getByRole('alert'),
    fail: (page: Page) =>
      page.route('**/rest/v1/rpc/my_home', (route) => route.fulfill({ status: 500, json: {} })),
  },
];

const box = async (of: Locator) => (await of.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };

/** The squares on screen that the line about a failed picture takes the tap of. */
async function taken(page: Page) {
  const spots = Array.from({ length: COLS * ROWS }, (_, i) => {
    const [col, row] = [i % COLS, Math.floor(i / COLS)];
    return { square: `${col},${row}`, point: floorPoint(col + 0.5, row + 0.5) };
  });
  return scene(page).evaluate((svg: SVGSVGElement, spots) => {
    const free = [...document.querySelectorAll('.corner__back, .corner__failed button')].map((el) =>
      el.getBoundingClientRect(),
    );
    return spots.flatMap(({ square, point }) => {
      const p = new DOMPoint(...point).matrixTransform(svg.getScreenCTM() as DOMMatrix);
      // Past the scene's edge there is no floor to see, so none to take.
      const seen = svg.getBoundingClientRect();
      if (p.x < seen.left || p.x >= seen.right || p.y < seen.top || p.y >= seen.bottom) return [];
      const under = document.elementFromPoint(p.x, p.y);
      if (!under || under.closest('.corner__scene')) return [];
      // The way back and the button are there to be pressed.
      const meant = free.some(
        (b) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height,
      );
      return meant ? [] : [square];
    });
  }, spots);
}

/** The line and the way back are outside the scene, and the figure is all in it. */
async function uncovered(page: Page, height: number, parts: number) {
  await expect(figure(page).locator('path').first()).toBeAttached();
  // All in one go in the page, so nothing can move between two reads.
  const { body, said, seen, back, under } = await figure(page).evaluate((drawn) => {
    const rect = (css: string) => {
      const r = document.querySelector(css)?.getBoundingClientRect();
      return { x: r?.x ?? 0, y: r?.y ?? 0, width: r?.width ?? 0, height: r?.height ?? 0 };
    };
    const boxes = [...drawn.querySelectorAll('path, ellipse, circle, rect, polygon')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width);
    // What is under the room (#1024): the list's button, coziness and the gold button. As much of
    // each as is on screen, the strip scrolling, is clear of the figure and of the line.
    const under = [
      ...document.querySelectorAll('.corner__things > .btn, .room-cozy__line, .corner .btn--main'),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      const strip = el.closest('.corner__foot')?.getBoundingClientRect();
      const top = Math.max(r.top, strip?.height ? strip.top : r.top);
      const bottom = Math.min(r.bottom, strip?.height ? strip.bottom : r.bottom);
      return { what: el.textContent, left: r.left, right: r.right, top, bottom };
    });
    return {
      body: {
        left: Math.min(...boxes.map((r) => r.left)),
        top: Math.min(...boxes.map((r) => r.top)),
        right: Math.max(...boxes.map((r) => r.right)),
        bottom: Math.max(...boxes.map((r) => r.bottom)),
      },
      said: rect('[role="alert"]'),
      seen: rect('.corner__scene'),
      back: rect('.corner__back'),
      under,
    };
  });
  const covered =
    Math.max(0, Math.min(body.right, said.x + said.width) - Math.max(body.left, said.x)) *
    Math.max(0, Math.min(body.bottom, said.y + said.height) - Math.max(body.top, said.y));
  expect(covered, 'how much of the figure the line covers, in px²').toBe(0);
  expect(said.y, 'the line starts under the scene').toBeGreaterThanOrEqual(
    seen.y + seen.height - 1,
  );
  expect(back.height, 'the way back is there').toBeGreaterThan(0);
  expect(back.y + back.height, 'the way back ends over the scene').toBeLessThanOrEqual(seen.y + 1);
  expect(said.y + said.height, 'the line is on screen').toBeLessThanOrEqual(height + 1);
  expect(seen.height, 'the scene’s height').toBeGreaterThanOrEqual(height / 3);
  expect(body.left).toBeGreaterThanOrEqual(seen.x);
  expect(body.top).toBeGreaterThanOrEqual(seen.y);
  expect(body.right).toBeLessThanOrEqual(seen.x + seen.width);
  expect(body.bottom).toBeLessThanOrEqual(seen.y + seen.height);
  expect(await taken(page), 'squares the line covers').toEqual([]);
  expect(under.length, 'what stands under the room').toBeGreaterThanOrEqual(parts);
  const overlap = (a: typeof body, b: typeof body) =>
    Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const line = {
    left: said.x,
    right: said.x + said.width,
    top: said.y,
    bottom: said.y + said.height,
  };
  for (const part of under) {
    expect(overlap(part, body), `${part.what} over the figure, px²`).toBe(0);
    expect(overlap(part, line), `${part.what} over the line, px²`).toBeLessThan(1);
    expect(part.top, `${part.what} starts under the room`).toBeGreaterThanOrEqual(
      seen.y + seen.height - 1,
    );
  }
}

test('on a very short screen, text at 200%, the way back is whole and Reload can be reached', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 400 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedIn(page, [], [], null, [], { owned: OWNED });
  const [{ fail, says }] = FAILURES as [(typeof FAILURES)[number]];
  await fail(page);
  await page.goto('/house?view=corner');
  await expect(page.getByRole('alert')).toContainText(says);
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  const back = page.getByRole('link', { name: '← Back to the square' });
  await expect(back).toBeInViewport({ ratio: 1 });
  expect(
    await back.evaluate((el) => el.scrollHeight - el.clientHeight),
    'how much of the way back is cut off',
  ).toBeLessThanOrEqual(0);
  const reload = page.getByRole('button', { name: 'Reload' });
  await reload.scrollIntoViewIfNeeded();
  await expect(reload).toBeInViewport({ ratio: 1 });
  await reload.click({ trial: true });
  await page.getByRole('button', { name: 'In this room' }).click({ trial: true });
});

/** Taps the lowest free floor over the strip, and the figure goes there. */
async function tapAboveStrip(page: Page) {
  const seen = await box(scene(page));
  const m = await scene(page).evaluate((svg: SVGSVGElement) => {
    const { a, d, e, f } = svg.getScreenCTM() as DOMMatrix;
    return { a, d, e, f };
  });
  const at = await scene(page).getAttribute('data-at');
  const taken = blockedCells(STARTER, DEFS);
  const free = () => {
    for (let y = seen.y + seen.height - 2; y > seen.y; y -= 3)
      for (let x = seen.x + 2; x < seen.x + seen.width; x += 6) {
        const cell = cellAt((x - m.e) / m.a, (y - m.f) / m.d);
        if (cell && !taken.has(cellKey(cell)) && String(cell) !== at)
          return { x, y, square: String(cell) };
      }
    return { x: 0, y: 0, square: 'no floor to tap' };
  };
  const { x, y, square } = free();
  await page.mouse.click(x, y);
  await expect(scene(page)).toHaveAttribute('data-at', square);
}

for (const { what, says, last, fail, under } of FAILURES)
  for (const { name, width, height, text } of SCREENS) {
    test(`on ${name}, text at ${text}%, the line about ${what} covers nothing`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await signedIn(page, [], [], null, [], { owned: OWNED });
      await fail(page);
      await page.goto('/house?view=corner');
      await expect(page.getByRole('alert')).toContainText(says);
      await expect(last(page)).toBeAttached();
      if (under === 1) await expect(page.getByText(/coziness/i)).toHaveCount(0);
      if (text > 100)
        await page.addStyleTag({ content: `:root { font-size: ${text * 1.125}% !important }` });
      await expect(scene(page)).toHaveAttribute('data-at', DOOR);
      await uncovered(page, height, under);
      // To the front corner's square.
      await press(
        page,
        ...Array<string>(ROWS - 5).fill('Down'),
        ...Array<string>(COLS - 1).fill('Right'),
      );
      await expect(scene(page)).toHaveAttribute('data-at', `${COLS - 1},${ROWS - 1}`);
      await uncovered(page, height, under);
      await tapAboveStrip(page);
      await expect(page.getByRole('button', { name: 'Reload' })).toBeInViewport({ ratio: 1 });
      await page.getByRole('button', { name: 'Reload' }).click({ trial: true });
      await page.getByRole('button', { name: 'In this room' }).click({ trial: true });
    });
  }

test('no piece makes a layer of its own, or is filtered or blended', async ({ page }) => {
  await open(page);
  await furnished(page, STARTER);
  expect(
    await page.locator('.corner *').evaluateAll((all) =>
      all.flatMap((el) => {
        const s = getComputedStyle(el);
        return s.willChange !== 'auto' || s.filter !== 'none' || s.mixBlendMode !== 'normal'
          ? [[el.outerHTML.slice(0, 120), s.willChange, s.filter, s.mixBlendMode]]
          : [];
      }),
    ),
  ).toEqual([]);
});

// Guards what already holds: the scene is hidden from screen readers, and pieces must not undo it.
test('with the furniture in, a screen reader still hears only the room’s name', async ({
  page,
}) => {
  await open(page);
  await furnished(page, STARTER);
  expect(await page.locator('.corner__room').ariaSnapshot()).toBe(
    '- group "Your room, seen from the corner. Tap the floor, or use the arrow keys, to walk."',
  );
});

// #1017, left from the corner room: lamplight showed in the notch above the back corner.
test('no lamplight shows above the back corner, where there is no wall', async ({ page }) => {
  await open(page);
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  // Not photographed through the opening drawing.
  await expect(drawing(page)).toHaveCount(0);
  // The walls' picture, and the screen just above the back corner.
  const light = scene(page).locator('image[width="520"]');
  await expect(light).not.toHaveAttribute('visibility', 'hidden');
  const clip = await scene(page).evaluate((svg: SVGSVGElement, [x, y]) => {
    const m = svg.getScreenCTM() as DOMMatrix;
    const a = new DOMPoint(x - 40, y - 320).matrixTransform(m);
    const b = new DOMPoint(x + 40, y - 220).matrixTransform(m);
    const top = Math.max(0, Math.floor(a.y));
    return {
      x: Math.floor(a.x),
      y: top,
      width: Math.ceil(b.x - a.x),
      height: Math.ceil(b.y) - top,
    };
  }, CORNER);
  const lit = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
  await light.evaluate((el) => el.setAttribute('visibility', 'hidden'));
  const unlit = (await page.screenshot({ clip, scale: 'css' })).toString('base64');
  // Where the unlit screen is the bare page's color, the lit one must be too.
  const glowing = await page.evaluate(
    async ([lit, unlit]) => {
      const read = async (data: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const g = canvas.getContext('2d') as CanvasRenderingContext2D;
        g.drawImage(image, 0, 0);
        return g.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const [a, b] = [await read(lit ?? ''), await read(unlit ?? '')];
      const ground = getComputedStyle(document.querySelector('.corner') as Element)
        .backgroundColor.match(/\d+/g)
        ?.map(Number) ?? [0, 0, 0];
      let bare = 0;
      let changed = 0;
      for (let i = 0; i < b.length; i += 4) {
        if (![0, 1, 2].every((c) => Math.abs((b[i + c] ?? 0) - (ground[c] ?? 0)) <= 1)) continue;
        bare++;
        if ([0, 1, 2].some((c) => Math.abs((a[i + c] ?? 0) - (b[i + c] ?? 0)) > 2)) changed++;
      }
      return { bare, changed };
    },
    [lit, unlit],
  );
  expect(glowing.bare, 'bare page seen above the corner').toBeGreaterThan(0);
  // A pixel or two on the outline's soft edge is not the diamond, which is hundreds.
  expect(glowing.changed, 'bare pixels the lamplight falls on').toBeLessThan(20);
});
