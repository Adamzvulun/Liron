// Using a piece in the room seen from the corner (#1024): the squares to use it from, and where
// a seat puts the figure. Pure.
import {
  blockedCells,
  isFloor,
  ROOM,
  slotsOf,
  standCells,
  type Layout,
  type PieceDef,
  type Placed,
} from '../layout.ts';
import { cellKey, type Cell } from '../path.ts';
import type { Pt } from '../projection.ts';
import { DEFS, faced } from '../uses.ts';
import { floorPoint, GRIDS } from './grid.ts';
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
  if (isFloor(p))
    return standCells(p, def, { ...ROOM, ...grid }, blocked).map((cell) => {
      const [x, y] = cell;
      const [w, d] = def.size;
      const toward: Cell =
        x < p.at[0] ? [1, 0] : x >= p.at[0] + w ? [-1, 0] : y >= p.at[1] + d ? [0, -1] : [0, 1];
      return { cell, toward };
    });
  return (slotsOf(p, def, ROOM) ?? []).flatMap(({ slot }) => {
    const place = WALL_PLACES[slot];
    if (!place) return [];
    const left = place.wall === 'left';
    for (let out = 0; out < (left ? grid.cols : grid.rows); out++) {
      const cell: Cell = left ? [out, place.square] : [place.square, out];
      if (!blocked.has(cellKey(cell)))
        return [{ cell, toward: (left ? [-1, 0] : [0, -1]) as Cell }];
    }
    return [];
  });
}

/**
 * A sitter's `c` is held on today's floor (`cornerStanding`), so a friend on the seat at `square`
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
export function seatOn(p: Placed, def: PieceDef): { id: string; feet: Pt; dir: Cell } | null {
  if (def.does !== 'sit' || !isFloor(p)) return null;
  // A saved turn with no picture is drawn facing the room, so it is sat on that way.
  const turned = def.turns?.some((t) => t === p.facing) ? TURNED[p.facing] : undefined;
  const [w, d] = def.size;
  // The bed is long: you sit on its side, facing into the room, clear of the footboard.
  const bed = d > w;
  const dir: Cell = turned ?? (bed ? [1, 0] : [0, 1]);
  const [x, y] = floorPoint(p.at[0] + (bed ? w - 0.45 : w / 2), p.at[1] + (bed ? d * 0.6 : d / 2));
  const front = dir[0] + dir[1] > 0;
  // Seen from the front the art's feet are before the body, to its mirrored side.
  const lean = front ? (dir[1] !== 0 ? -1 : 1) * BACK_OF_FEET * UNIT : 0;
  return { id: p.id, feet: [x + lean, y - (HEIGHT[p.id] ?? 48) + SAT * UNIT], dir };
}
