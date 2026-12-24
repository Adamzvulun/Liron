// Friends in the room seen from the corner (#1026): what of a seat and a square goes over the
// line, and where a sitter is drawn among the furniture. Pure.
import { isFloor, ROOM, type PieceDef, type Placed, type RoomId } from '../layout.ts';
import type { Seat, Standing } from '../liveLink.ts';
import type { Cell } from '../path.ts';
import { floorPoint } from '../projection.ts';
import type { Drawn } from './pictures.ts';
import { seatOn } from './use.ts';

const within = (n: number, most: number) => Math.min(Math.max(n, 0), most);
/** The floor of a tab opened before #1029: it drops whoever it hears of past it. */
const OLD = { cols: 12, rows: 5 };

/**
 * A seat as it is said, from either view: the old view's point and row, which older tabs draw,
 * kept on the old floor; and the seat's own square and the way faced there.
 */
export function todaySeat(p: Placed, def: PieceDef): Seat {
  const [w = 1, d = 1] = isFloor(p) ? def.size : [];
  const [col, row] = isFloor(p) ? p.at : ROOM.door;
  const facing = seatOn(p, def)?.dir;
  return {
    point: floorPoint(within(col + w / 2, OLD.cols), within(row + d - 0.3, OLD.rows - 0.3)),
    row: within(row + d - 1, OLD.rows - 1),
    ...(facing && { square: [col, row] as Cell, facing }),
  };
}

/**
 * Where you say you are from the corner view. A sitter's cell is kept on the old floor, or an
 * older tab would not draw them at all; they are drawn by the seat.
 */
export const cornerStanding = (
  [col, row]: Cell,
  seat: Seat | null,
  room: RoomId = 'home',
): Standing => ({
  room,
  at: seat ? [within(col, OLD.cols - 1), within(row, OLD.rows - 1)] : [col, row],
  seat,
});

/** Moves a sitter to their seat: drawn over one seen from the front, behind one turned away. */
export function onSeat<T>(order: (Drawn | T)[], who: T, seat: string, front: boolean) {
  order.splice(order.indexOf(who), 1);
  const at = order.findIndex(
    (p) => !!p && typeof p === 'object' && 'box' in p && (p as Drawn).id === seat,
  );
  order.splice(front ? at + 1 : at, 0, who);
}
