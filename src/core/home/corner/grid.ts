// The grid of the house seen from the corner and above (ADR 0069): 18 columns run down to the
// right along one wall, 13 rows down to the left along the other, and each square is a diamond
// twice as wide as high. Pure: a square to a point of the 1920 × 1080 stage and back, and what
// to draw before what. The numbers are the approved picture's, `house_room` on a computer
// (docs/design/redrawn-v0/mockup/rooms.py, its `Cam` in toon.py).
import type { RoomId } from '../layout.ts';
import type { Cell } from '../path.ts';

export const COLS = 18;
export const ROWS = 13;

/** A point of the 1920 × 1080 stage. */
export type Pt = readonly [x: number, y: number];

export interface Grid {
  cols: number;
  rows: number;
}
/** Each room's squares: `ROOMS`' own, as numbers, so this loads without home.json (#991). */
export const GRIDS: Readonly<Record<RoomId, Grid>> = {
  home: { cols: COLS, rows: ROWS },
  roof: { cols: COLS, rows: ROWS },
};

// Half a diamond's width: a square of U = 0.87, turned 45°, by a flat (ortho) camera that
// fits 21.4 units into 1920 px.
export const HALF_W = (0.87 * Math.SQRT1_2 * 1920) / 21.4;
// The camera looks 30° down, which foreshortens the floor by sin 30°.
export const HALF_H = HALF_W / 2;

// The back corner. The approved picture's 14 × 10 floor put its middle, square line (7, 5), at
// (1920 / 2 − 44, 625); the floor grew away from the corner, so it and every old square stay.
export const CORNER: Pt = [916 - (7 - 5) * HALF_W, 625 - (7 + 5) * HALF_H];

/** A point of the floor, by (fractional) column and row, on the stage. */
export const floorPoint = (col: number, row: number): Pt => [
  CORNER[0] + (col - row) * HALF_W,
  CORNER[1] + (col + row) * HALF_H,
];

/** The square under a point of the stage, as a tap finds it, or null off the floor. */
export function cellAt(x: number, y: number, { cols, rows } = GRIDS.home): Cell | null {
  const across = (x - CORNER[0]) / HALF_W;
  const down = (y - CORNER[1]) / HALF_H;
  const col = Math.floor((down + across) / 2);
  const row = Math.floor((down - across) / 2);
  return col >= 0 && col < cols && row >= 0 && row < rows ? [col, row] : null;
}

/** What stands on the floor, for drawing: its back square, its size, and whether it lies flat. */
export interface Footprint {
  at: Cell;
  size: readonly [width: number, depth: number];
  /** A rug: drawn under everything that stands. */
  flat?: boolean;
}

// The strip of the picture, left to right, that a footprint takes, in half diamonds.
const left = ({ at, size }: Footprint) => at[0] - at[1] - size[1];
const right = ({ at, size }: Footprint) => at[0] - at[1] + size[0];

/**
 * Whether `a` must be drawn before `b`: it ends before `b` begins, along the columns or the
 * rows, and they share some of the picture's width. Pieces that don't share it can't hide
 * each other; counting them too would let three long pieces each be behind the next.
 */
export const behind = (a: Footprint, b: Footprint): boolean =>
  (a.at[0] + a.size[0] <= b.at[0] || a.at[1] + a.size[1] <= b.at[1]) &&
  left(a) < right(b) &&
  left(b) < right(a);

// Where `behind` says nothing, the farther middle first, as art may overhang its squares.
const depth = ({ at, size }: Footprint) => at[0] + at[1] + (size[0] + size[1]) / 2;

/** The pieces in the order to draw them: what lies flat, then the rest, each back to front. */
export function drawOrder<T extends Footprint>(pieces: readonly T[]): T[] {
  const todo = [...pieces].sort(
    (a, b) =>
      Number(!!b.flat) - Number(!!a.flat) ||
      depth(a) - depth(b) ||
      a.at[0] - b.at[0] ||
      a.at[1] - b.at[1],
  );
  const out: T[] = [];
  while (todo.length) {
    const next = todo.findIndex((a) => !todo.some((b) => !!b.flat === !!a.flat && behind(b, a)));
    // -1 only if pieces that stand on each other made a ring: draw one anyway.
    out.push(...todo.splice(Math.max(0, next), 1));
  }
  return out;
}
