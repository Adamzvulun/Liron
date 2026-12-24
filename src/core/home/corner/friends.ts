// Friends in the room seen from the corner (#1026): where a sitter is drawn among the
// furniture. Pure.
import type { Drawn } from './pictures.ts';

/** Moves a sitter to their seat: drawn over one seen from the front, behind one turned away. */
export function onSeat<T>(order: (Drawn | T)[], who: T, seat: string, front: boolean) {
  order.splice(order.indexOf(who), 1);
  const at = order.findIndex(
    (p) => !!p && typeof p === 'object' && 'box' in p && (p as Drawn).id === seat,
  );
  order.splice(front ? at + 1 : at, 0, who);
}
