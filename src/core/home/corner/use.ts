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
  'home-divan': [2.8, 0.85],
};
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
): { id: string; feet: Pt; dir: Cell; step: Pt } | null {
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
  // One place along the seat, for who else sits on it: toward the viewer, then away.
  const [ax, ay]: Cell = [Math.abs(dir[1]), Math.abs(dir[0])];
  const apart = ax * w + ay * d > 1 ? 0.6 : 0.35;
  const step: Pt = [(ax - ay) * HALF_W * apart, (ax + ay) * HALF_H * apart];
  return { id: p.id, feet: [x + lean, y - (HEIGHT[p.id] ?? 48) + SAT * UNIT], dir, step };
}
