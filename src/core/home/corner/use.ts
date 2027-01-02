// Using a piece in the room seen from the corner (#1024): the squares to use it from, and where
// a seat puts the figure. Pure.
import {
  blockedCells,
  isFloor,
  ROOM,
  standCells,
  type Layout,
  type PieceDef,
  type Placed,
} from '../layout.ts';
import { cellKey, type Cell } from '../path.ts';
import { DEFS, faced } from '../uses.ts';
import { isFull, type Places } from './friends.ts';
import { floorPoint, HALF_H, HALF_W, GRIDS, type Pt } from './grid.ts';
import { UNIT } from './walk.ts';
import { WALL_PLACES } from './walls.ts';

const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];

/**
 * The squares to use a piece from: beside a floor piece, or the first free square out from each
 * place of the wall it hangs on. `toward` is the grid direction from such a square to the piece.
 */
export function standsFor(
  p: Placed,
  def: PieceDef,
  blocked: ReadonlyMap<string, string>,
  grid = GRIDS.home,
): { cell: Cell; toward: Cell }[] {
  const left = !isFloor(p) && WALL_PLACES[p.slot]?.wall === 'left';
  return standCells(p, def, { ...ROOM, ...grid }, blocked).map((cell) => {
    if (!isFloor(p)) return { cell, toward: left ? [-1, 0] : [0, -1] };
    const [x, y] = cell;
    const [w, d] = def.size;
    const toward: Cell =
      x < p.at[0] ? [1, 0] : x >= p.at[0] + w ? [-1, 0] : y >= p.at[1] + d ? [0, -1] : [0, 1];
    return { cell, toward };
  });
}

/**
 * A tab from before #1029 held a sitter's `c` on the old 12 × 5 floor, so a friend on the seat at `square`
 * is walked to a square it is used from: `end` if it is one, else the nearest. null: no seat
 * there, or no way onto it, so their `c` serves.
 */
export function besideSeat(
  layout: Layout,
  square: Cell,
  end: Cell,
  grid = GRIDS.home,
): Cell | null {
  const blocked = blockedCells(layout, DEFS);
  const id = blocked.get(cellKey(square));
  const piece = layout.pieces.find((p) => p.id === id);
  const def = piece && DEFS.get(piece.id);
  if (!piece || def?.does !== 'sit') return null;
  const far = ([x, y]: Cell) => Math.abs(x - end[0]) + Math.abs(y - end[1]);
  const stands = standsFor(piece, def, blocked, grid).map((s) => s.cell);
  return stands.sort((a, b) => far(a) - far(b))[0] ?? null;
}

/**
 * The squares beside a full seat, the one to wait on first (#1694): one nobody stands on; then, by
 * a seat for three or a deep one, an end of the sitters’ row before the front, and behind it last
 * (who is behind it is hardly seen, who is in front hides the sitters); of equals, the nearest.
 */
export function toWaitOn<T extends { cell: Cell }>(
  stands: readonly T[],
  p: Placed,
  holds: number,
  far: (s: T) => number,
  taken: (c: Cell) => boolean,
): T[] {
  // A seat for three lies along a row: its ends are on it, its front is the rows after. On a deep
  // piece (`SPOT`) that is the row sat on, and the canopy bed hides who stands behind it.
  const deep = SPOT[p.id]?.[1];
  const row = isFloor(p) ? p.at[1] + Math.floor(deep ?? 0) : 0;
  const along = holds >= 3 || deep !== undefined;
  const rank = ([, y]: Cell) => (!along || y === row ? 0 : y > row ? 1 : 2);
  const cost = (s: T) => [Number(taken(s.cell)), rank(s.cell), far(s)] as const;
  return [...stands].sort((a, b) => {
    const [x, y] = [cost(a), cost(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}

/**
 * Which of the squares with a way to them you walk to: the nearest; to a full seat, where to wait,
 * off those friends stand on (#1694).
 */
export function pickStand<T extends { cell: Cell; path?: readonly Cell[] | null }>(
  stands: readonly T[],
  p: Placed,
  on: { id: string; holds: number } | null,
  places: Places,
  waiting: readonly Cell[],
): T | undefined {
  const far = (s: T) => s.path?.length ?? 0;
  if (!on || !isFull(places, '', on)) return [...stands].sort((a, b) => far(a) - far(b))[0];
  const theirs = new Set(waiting.map(cellKey));
  return toWaitOn(stands, p, on.holds, far, (c) => theirs.has(cellKey(c)))[0];
}

/** The piece the gold button names: the one faced from `here` looking `dir`, or one stood by. */
export function besideIn(layout: Layout, here: Cell, dir: Cell, grid = GRIDS.home): string | null {
  const blocked = blockedCells(layout, DEFS);
  return faced(
    layout.pieces,
    blocked,
    here,
    dir,
    (p, def) => standsFor(p, def, blocked, grid).some((s) => same(s.cell, here)),
    // What hangs on the wall you face wins over what else you stand by.
    (p) => {
      const def = DEFS.get(p.id);
      return (
        !!def && !isFloor(p) && standsFor(p, def, blocked, grid).some((s) => same(s.toward, dir))
      );
    },
  );
}

/** Stage px from the floor to the top of each seat (art/corner/pieces). The cushion is 29, but it
 * gives: sunk into it, the feet reach the floor in front instead of resting on it. */
const HEIGHT: Readonly<Record<string, number>> = {
  'home:bed': 69,
  'home-chair': 48,
  'home-bench': 49,
  'home-cushion': 10,
  'home-window-seat': 49,
  'home-canopy-bed': 65,
  'home-divan': 42,
};
/** Where on its squares a seat is sat on (squares across, then from its back), if not the middle:
 * the canopy bed on its near edge, clear of the roof; the divan on its long run, right of the short. */
const SPOT: Readonly<Record<string, Cell>> = {
  'home-canopy-bed': [2, 3.3],
  'home-divan': [2.7, 0.85],
};
/** Of a wide seat that holds fewer than its three: the canopy bed is a bed. */
const HOLDS: Readonly<Record<string, number>> = { 'home-canopy-bed': 2 };
/** In the sitting art: how high its seat is over its feet, and how far behind them. */
const SAT = 62;
const BACK_OF_FEET = 13;
/** How far the body comes down to sit (parts/*.json `sit.move`), for a sitter seen from behind. */
export const SIT_DROP = 27.3 * UNIT;

const TURNED: Readonly<Record<string, Cell>> = {
  away: [0, -1],
  'to-left': [-1, 0],
  'to-right': [1, 0],
};

/** Where the figure sits on a seat: where its feet are drawn, and the way it looks. */
export function seatOn(
  p: Placed,
  def: PieceDef,
): { id: string; feet: Pt; dir: Cell; step: Pt; holds: number } | null {
  if (def.does !== 'sit' || !isFloor(p)) return null;
  // A saved turn with no picture is drawn facing the room, so it is sat on that way.
  const turned = def.turns?.some((t) => t === p.facing) ? TURNED[p.facing] : undefined;
  const [w, d] = def.size;
  // The bed is long: you sit on its side, facing into the room, clear of the footboard.
  const bed = d > w;
  const dir: Cell = turned ?? (bed ? [1, 0] : [0, 1]);
  const [across, deep] = SPOT[p.id] ?? [bed ? w - 0.45 : w / 2, bed ? d * 0.6 : d / 2];
  const [x, y] = floorPoint(p.at[0] + across, p.at[1] + deep);
  const front = dir[0] + dir[1] > 0;
  // Seen from the front the art's feet are before the body, to its mirrored side.
  const lean = front ? (dir[1] !== 0 ? -1 : 1) * BACK_OF_FEET * UNIT : 0;
  // One place along the seat, for who else sits on it: toward the viewer, then away. The bed
  // holds two, the second toward the headboard: a third would sit across the footboard’s post.
  const [ax, ay]: Cell = [Math.abs(dir[1]), Math.abs(dir[0])];
  // The canopy bed’s goes that way too: to the other, the front post is drawn under the sitter.
  const apart = bed || HOLDS[p.id] ? -0.9 : 0.9;
  const step: Pt = [(ax - ay) * HALF_W * apart, (ax + ay) * HALF_H * apart];
  const holds = HOLDS[p.id] ?? (bed ? 2 : ax * w + ay * d > 1 ? 3 : 1);
  const feet: Pt = [x + lean, y - (HEIGHT[p.id] ?? 48) + SAT * UNIT];
  return { id: p.id, feet, dir, step, holds };
}
