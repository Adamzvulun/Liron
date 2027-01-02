import { describe, expect, it } from 'vitest';
import {
  blockedCells,
  FURNITURE_PIECES,
  STARTER,
  STARTER_PIECES,
  type Facing,
  type Layout,
  type PieceDef,
  type Placed,
} from '../layout.ts';
import type { Cell } from '../path.ts';
import { STEPS, thingName } from '../uses.ts';
import type { Places } from './friends.ts';
import { floorPoint, GRIDS } from './grid.ts';
import { besideIn, besideSeat, pickStand, seatOn, standsFor, toWaitOn } from './use.ts';

const def = (id: string) => DEFS.get(id) as PieceDef;
const DEFS = new Map([...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]));
const UP: Cell = [0, -1];
const room = (...pieces: Placed[]): Layout => ({ ...STARTER, pieces });
/** The button’s words from a square, looking a way; null for no button. */
const words = (layout: Layout, here: Cell, dir: Cell) => {
  const def = DEFS.get(besideIn(layout, here, dir) ?? '');
  return def ? thingName(def) : null;
};
const floor = (id: string, col: number, row: number, facing: Facing = 'right'): Placed => ({
  id,
  at: [col, row],
  facing,
});

describe('the gold button’s words', () => {
  it.each([
    ['home:bed', 'Bed: sit down'],
    ['home:desk', 'Desk: read your ledger'],
    ['home:cupboard', 'Cupboard: open the wardrobe'],
    ['home:chest', 'Travel chest: look'],
    ['home-chair', 'Chair: sit down'],
    ['home-bench', 'Bench: sit down'],
    ['home-table', 'Table: look'],
    ['home-plant', 'Plant: look'],
    ['home-bookcase', 'Bookcase: look'],
    ['home-cushion', 'Cushion: sit down'],
    ['home-stove', 'Stove: look'],
    ['home-window-seat', 'Window seat: sit down'],
    ['home-canopy-bed', 'Canopy bed: sit down'],
    ['home-divan', 'Long divan: sit down'],
    ['home-lamp-tree', 'Lamp tree: light or put out'],
    ['home-fountain', 'Courtyard fountain: look'],
    ['home-pearl-cabinet', 'Pearl cabinet: look'],
    ['home-screen', 'Carved screen: look'],
    ['home-lemon-tree', 'Lemon tree: look'],
    ['home-loom', 'Standing loom: look'],
  ])('%s, from the square to its left', (id, expected) => {
    expect(words(room(floor(id, 4, 3)), [3, 3], [1, 0])).toBe(expected);
  });

  it.each([
    ['home:lantern', 'Lantern: light or put out'],
    ['home:picture', 'Picture: look'],
    ['home:shelf', 'Shelf: see your trophies'],
    ['home:letterbox', 'Letterbox: open the Fellowship'],
    ['home-clock', 'Clock: look'],
    ['home-desert', 'Desert picture: look'],
    ['home-harbor', 'Harbor picture: look'],
    ['home-banner-signal', 'Signalers’ banner: look'],
    ['home-banner-crossing', 'Crossing banner: look'],
  ])('%s, under it on either wall', (id, expected) => {
    expect(words(room({ id, slot: 0 }), [0, 2], [-1, 0])).toBe(expected);
    expect(words(room({ id, slot: 3 }), [9, 0], UP)).toBe(expected);
  });

  it('is nothing beside nothing, and by a rug', () => {
    expect(words(STARTER, [0, 6], [1, 0])).toBeNull();
    expect(words(room(floor('home:rug', 4, 3)), [3, 3], [1, 0])).toBeNull();
    expect(words(room(), [0, 0], UP)).toBeNull();
  });

  it('names the one you face of two, and the wall you face over the floor beside you', () => {
    const two = room(floor('home:cupboard', 7, 1), floor('home:chest', 5, 3));
    expect(words(two, [6, 2], [1, 0])).toBe('Cupboard: open the wardrobe');
    expect(words(two, [6, 2], [0, 1])).toBe('Travel chest: look');
    const corner = room(floor('home:cupboard', 11, 0), { id: 'home:shelf', slot: 3 });
    expect(words(corner, [10, 0], UP)).toBe('Shelf: see your trophies');
  });
});

describe('where a sitter is', () => {
  const chair = def('home-chair');
  it.each([
    ['right', [0, 1]],
    ['to-right', [1, 0]],
    ['away', [0, -1]],
    ['to-left', [-1, 0]],
  ] as const)('looks the way a chair saved %s faces', (facing, dir) => {
    expect(seatOn(floor('home-chair', 2, 2, facing), chair)?.dir).toEqual(dir);
  });

  it('faces the room on a seat whose saved turn has no picture', () => {
    expect(seatOn(floor('home-bench', 1, 2, 'away'), def('home-bench'))?.dir).toEqual([0, 1]);
  });

  it('puts the feet on the floor in front of the cushion, not on it', () => {
    const y = seatOn(floor('home-cushion', 2, 2), def('home-cushion'))?.feet[1];
    expect(y).toBeGreaterThan(floorPoint(2.5, 2.5)[1] + 15);
  });

  it.each([
    // The near edge of the bed; the long run of the divan, right of its short one.
    ['home-canopy-bed', 2, 3.3, 65],
    ['home-divan', 2.7, 0.85, 42],
  ] as const)('sits on the %s where it is to be sat on (#1908)', (id, across, deep, high) => {
    const seat = seatOn(floor(id, 2, 2), def(id));
    // A chair's feet give how far under its 48 px seat a sitter's feet are drawn.
    const chair = seatOn(floor('home-chair', 2, 2), def('home-chair'))?.feet[1] ?? 0;
    const under = chair - floorPoint(2.5, 2.5)[1] + 48;
    expect(seat?.dir).toEqual([0, 1]);
    expect(seat?.feet[1]).toBeCloseTo(floorPoint(2 + across, 2 + deep)[1] - high + under);
  });

  it('is between the sides of the seat, and there is none on what you can’t sit on', () => {
    const x = seatOn(floor('home:bed', 0, 0), def('home:bed'))?.feet[0];
    expect(x).toBeGreaterThan(floorPoint(0, 4)[0]);
    expect(x).toBeLessThan(floorPoint(3, 0)[0]);
    expect(seatOn(floor('home:desk', 0, 0), def('home:desk'))).toBeNull();
    expect(seatOn({ id: 'home:shelf', slot: 3 }, def('home:shelf'))).toBeNull();
  });
});

describe('the square a sitter is walked to (#1026)', () => {
  const layout = room(floor('home-chair', 3, 8));

  it('is where they already are beside the seat, else the nearest such square', () => {
    expect(besideSeat(layout, [3, 8], [2, 8])).toEqual([2, 8]);
    // Today's floor ends at row 4, so that is all their own square can say.
    const near = besideSeat(layout, [3, 8], [2, 4]) as Cell;
    expect(Math.abs(near[0] - 3) + Math.abs(near[1] - 8)).toBe(1);
    expect(near).toEqual([3, 7]);
  });

  it('is nothing where there is no seat', () => {
    expect(besideSeat(layout, [9, 9], [2, 4])).toBeNull();
    expect(besideSeat(room(floor('home:desk', 3, 8)), [3, 8], [2, 8])).toBeNull();
  });
});

it('walks a roof sitter to a square that is on the roof (#1027)', () => {
  // A chair on the roof's last row: the walk to it from beyond must not leave the floor.
  const layout = room(floor('home-chair', 3, 12));
  // The 18 × 13 roof's last row (#1294).
  expect(besideSeat(layout, [3, 12], [3, 16], GRIDS.roof)).toEqual([3, 11]);
});

it('walks a square a press by WASD, as by the arrows (#1807)', () => {
  expect([STEPS.w, STEPS.a, STEPS.s, STEPS.d]).toEqual(
    ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].map((key) => STEPS[key]),
  );
});

describe('the square to wait on by a full seat (#1694)', () => {
  const bench = floor('home-bench', 2, 6);
  const at = (...cells: Cell[]) => cells.map((cell, far) => ({ cell, far }));
  const order = (holds: number, cells: Cell[], taken: string = '') =>
    toWaitOn(
      at(...cells),
      bench,
      holds,
      (s) => s.far,
      (c) => c.join() === taken,
    ).map((s) => s.cell.join());

  it('is an end of a seat for three, then its front, then behind it, however near', () => {
    expect(() => order(3, [])).not.toThrow();
    expect(
      order(3, [
        [3, 5],
        [3, 7],
        [5, 6],
      ]),
    ).toEqual(['5,6', '3,7', '3,5']);
  });

  it('is the nearest by a smaller seat, and never one somebody stands on while another is free', () => {
    expect(() => order(1, [[3, 5]])).not.toThrow();
    expect(
      order(1, [
        [3, 5],
        [5, 6],
      ]),
    ).toEqual(['3,5', '5,6']);
    expect(
      order(
        3,
        [
          [5, 6],
          [3, 5],
        ],
        '5,6',
      ),
    ).toEqual(['3,5', '5,6']);
  });
});

describe('where to wait by a grand seat (#1908)', () => {
  // The row sat on: the divan’s long run is its back row, the canopy bed’s sitters its front one.
  it.each([
    ['home-divan', 0],
    ['home-canopy-bed', 3],
  ] as const)('%s: an end of the sitters’ row, then the front, behind last', (id, row) => {
    const p = floor(id, 6, 4);
    const [w, d] = def(id).size;
    const stands = standsFor(p, def(id), blockedCells(room(p), DEFS));
    const holds = seatOn(p, def(id))?.holds ?? 0;
    // None on the piece itself.
    for (const { cell } of stands)
      expect(cell[0] >= 6 && cell[0] < 6 + w && cell[1] >= 4 && cell[1] < 4 + d).toBe(false);
    // Nearest to behind it, which is still last.
    const order = toWaitOn(
      stands,
      p,
      holds,
      (s) => s.cell[1],
      () => false,
    ).map((s) => s.cell);
    expect(order.slice(0, 2).sort()).toEqual(
      [
        [6 + w, 4 + row],
        [5, 4 + row],
      ].sort(),
    );
    expect(order.at(-1)?.[1]).toBeLessThan(4 + row);
  });
});

describe('the square you walk to (#1694)', () => {
  const bench = floor('home-bench', 2, 6);
  const on = { id: 'home-bench', holds: 3 };
  const full: Places = new Map(['a', 'b', 'c'].map((id, place) => [id, { seat: on.id, place }]));
  // Behind the bench one step away, an end three, the other end five.
  const way = (cell: Cell, steps: number) => ({ cell, path: Array<Cell>(steps).fill(cell) });
  const stands = [way([5, 6], 5), way([3, 5], 1), way([1, 6], 3)];
  const pick = (places: Places, waiting: Cell[] = []) =>
    pickStand(stands, bench, on, places, waiting)?.cell;

  it('is an end of a full bench, though behind it is nearer', () => {
    expect(() => pick(full)).not.toThrow();
    expect(pick(full)).toEqual([1, 6]);
  });

  it('is the nearest while there is room, or for what is no seat', () => {
    expect(() => pick(new Map())).not.toThrow();
    expect(pick(new Map())).toEqual([3, 5]);
    expect(pickStand(stands, bench, null, full, [])?.cell).toEqual([3, 5]);
  });

  it('is not one a friend waits on', () => {
    expect(() => pick(full, [[1, 6]])).not.toThrow();
    expect(pick(full, [[1, 6]])).toEqual([5, 6]);
  });
});
