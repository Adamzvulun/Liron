// Friends in the room seen from the corner (#1026): where a sitter is drawn among the
// furniture. Pure.
import type { Pt } from './grid.ts';
import type { Drawn } from './pictures.ts';

/** Moves a sitter to their seat: drawn over one seen from the front, behind one turned away. */
export function onSeat<T>(order: (Drawn | T)[], who: T, seat: string, front: boolean) {
  order.splice(order.indexOf(who), 1);
  const at = order.findIndex(
    (p) => !!p && typeof p === 'object' && 'box' in p && (p as Drawn).id === seat,
  );
  order.splice(front ? at + 1 : at, 0, who);
}

/** Seats them all. Of two on one seat, the nearer is drawn over the other. */
export function seatAll<T>(
  order: (Drawn | T)[],
  sitters: { who: T; id: string; front: boolean; y: number }[],
) {
  // Seen from the front the last moved lies under, so the nearest goes first; turned away, last.
  [...sitters]
    .sort((a, b) => (a.front ? -a.y : a.y) - (b.front ? -b.y : b.y))
    .forEach((s) => onSeat(order, s.who, s.id, s.front));
}

/** Who has which place on which seat, you as ''. */
export type Places = Map<string, { seat: string; place: number }>;

/** Every place on the seat is somebody else’s. */
export const isFull = (places: Places, who: string, on: { id: string; holds: number }) =>
  places.get(who)?.seat !== on.id &&
  [...places.values()].filter((v) => v.seat === on.id).length >= on.holds;

/**
 * Where `who` sits on a seat others may share (#1387): the first place free, kept while they sit,
 * so nobody jumps as another sits down or gets up. The first is the seat's middle. null: the seat
 * already has all it holds (#1694).
 */
export function sitAt(
  places: Places,
  who: string,
  on: { id: string; feet: Pt; step: Pt; holds: number },
): Pt | null {
  let mine = places.get(who);
  if (mine?.seat !== on.id) {
    const taken = new Set(
      [...places].flatMap(([k, v]) => (k !== who && v.seat === on.id ? [v.place] : [])),
    );
    let place = 0;
    while (taken.has(place)) place++;
    if (place >= on.holds) {
      places.delete(who);
      return null;
    }
    places.set(who, (mine = { seat: on.id, place }));
  }
  // 0, 1, -1: in the middle, then on either side of it.
  const n = mine.place % 2 ? (mine.place + 1) / 2 : -mine.place / 2;
  return [on.feet[0] + n * on.step[0], on.feet[1] + n * on.step[1]];
}
