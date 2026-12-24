// A save that fails after you have left Decorate (#1387): the room says it when it next shows, at
// once if it is on screen. Kept in the page alone, so a reload forgets it.
import { useEffect, useRef } from 'react';
import type { RoomId } from '../layout.ts';

const waiting = new Set<RoomId>();
const showing = new Set<() => void>();

export function saveLost(where: RoomId) {
  waiting.add(where);
  showing.forEach((look) => look());
}
/** A later save landed: what was lost before it is nothing to tell. */
export const saveLanded = (where: RoomId) => void waiting.delete(where);
/** Whether there is one to tell; asked once. */
export const takeLost = (where: RoomId) => waiting.delete(where);

/** Calls `tell` once for a lost save of this room, while it is shown. */
export function useLostSave(where: RoomId, shown: boolean, tell: () => void) {
  const latest = useRef(tell);
  useEffect(() => {
    latest.current = tell;
  });
  useEffect(() => {
    if (!shown) return;
    const look = () => {
      if (takeLost(where)) latest.current();
    };
    look();
    showing.add(look);
    return () => void showing.delete(look);
  }, [where, shown]);
}
