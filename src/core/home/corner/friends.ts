// Friends in the room seen from the corner (#1026): what of a seat and a square goes over the
// line, and where a sitter is drawn among the furniture. Pure.
import { isFloor, ROOM, ROOMS, type PieceDef, type Placed, type RoomId } from '../layout.ts';
import type { Seat, Standing } from '../liveLink.ts';
import type { Cell } from '../path.ts';
import { floorPoint } from '../projection.ts';
import type { Drawn } from './pictures.ts';
import { seatOn } from './use.ts';

const within = (n: number, most: number) => Math.min(Math.max(n, 0), most);

/**
 * A seat as it is said, from either view: today's point and row, which today's view and older
 * tabs draw, kept on today's floor; and the seat's own square and the way faced there.
 */
export function todaySeat(p: Placed, def: PieceDef): Seat {
  const [w = 1, d = 1] = isFloor(p) ? def.size : [];
  const [col, row] = isFloor(p) ? p.at : ROOM.door;
  const facing = seatOn(p, def)?.dir;
  return {
    point: floorPoint(within(col + w / 2, ROOM.cols), within(row + d - 0.3, ROOM.rows - 0.3)),
    row: within(row + d - 1, ROOM.rows - 1),
    ...(facing && { square: [col, row] as Cell, facing }),
  };
}

/**
 * Where you say you are from the corner view. A sitter's cell is kept on today's floor, or an
 * older tab would not draw them at all; they are drawn by the seat. The roof is one grid in both.
 */
export const cornerStanding = (
  [col, row]: Cell,
  seat: Seat | null,
  room: RoomId = 'home',
): Standing => ({
  room,
  at: seat ? [within(col, ROOMS[room].cols - 1), within(row, ROOMS[room].rows - 1)] : [col, row],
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
