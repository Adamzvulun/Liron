// Saves that outlast their Decorate (#1387): a climb or a Back mounts another room, so what is on its
// way is kept here, and a save that fails once you have left is told when the room next shows, at
// once if it is on screen. Kept in the page alone, so a reload forgets it.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Layout, RoomId } from '../layout.ts';
import { SAVE_WAIT_MS } from '../savesFirst.ts';

/** The newest arrangement on its way for a room; `late` once it has had no answer for too long. */
const sent = new Map<RoomId, { room: Layout; late: boolean }>();
const arriving = new Set<(where: RoomId, room: Layout) => void>();
export const pendingSave = (where: RoomId) => sent.get(where);
const changed = new Set<() => void>();
const onChange = (look: () => void) => {
  changed.add(look);
  return () => void changed.delete(look);
};
const tellChanged = () => changed.forEach((look) => look());
/** The arrangement on its way for a room, for whoever shows that room or what is left of it. */
export const usePending = (where: RoomId) =>
  useSyncExternalStore(onChange, () => sent.get(where)?.room);

/** Sends a room. Saves go one after another (savesFirst), so the newest answers last. */
export async function sendRoom(where: RoomId, room: Layout, send: () => Promise<unknown>) {
  const mine = { room, late: false };
  sent.set(where, mine);
  tellChanged();
  const wait = setTimeout(() => (mine.late = true), SAVE_WAIT_MS);
  try {
    await send();
    saveLanded(where);
    arriving.forEach((take) => take(where, room));
  } finally {
    clearTimeout(wait);
    if (sent.get(where) === mine) sent.delete(where);
    tellChanged();
  }
}

/** Hands `take` each arrangement of this room as it lands, whoever sent it. */
export function useLanded(where: RoomId, take: (room: Layout) => void) {
  const latest = useRef(take);
  useEffect(() => {
    latest.current = take;
  });
  useEffect(() => {
    const look = (of: RoomId, room: Layout) => {
      if (of === where) latest.current(room);
    };
    arriving.add(look);
    return () => void arriving.delete(look);
  }, [where]);
}

const waiting = new Set<RoomId>();
const showing = new Set<() => void>();

/** Those of them whose answer was lost on the way: they may have landed (#1700). */
const unsure = new Set<RoomId>();

export function saveLost(where: RoomId, unanswered = false) {
  unsure[unanswered ? 'add' : 'delete'](where);
  waiting.add(where);
  showing.forEach((look) => look());
}
/** A later save landed: what was lost before it is nothing to tell. */
export const saveLanded = (where: RoomId) => void waiting.delete(where);
/** Whether there is one to tell; asked once. */
export const takeLost = (where: RoomId) => waiting.delete(where);

/** Calls `tell` once for a lost save of this room, while it is shown. */
export function useLostSave(where: RoomId, shown: boolean, tell: (unanswered: boolean) => void) {
  const latest = useRef(tell);
  useEffect(() => {
    latest.current = tell;
  });
  useEffect(() => {
    if (!shown) return;
    const look = () => {
      if (takeLost(where)) latest.current(unsure.has(where));
    };
    look();
    showing.add(look);
    return () => void showing.delete(look);
  }, [where, shown]);
}
