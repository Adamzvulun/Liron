// A save that fails after you have left the Wardrobe (#1398): your house says it. Kept in the page
// alone, so a reload forgets it.
import { useSyncExternalStore } from 'react';

let line = '';
const showing = new Set<() => void>();

export function setLookLost(lost: boolean) {
  line = lost ? 'Your new look couldn’t be saved.' : '';
  showing.forEach((look) => look());
}

let saves = 0;

/** Counts a save as it is sent: only the newest one’s outcome is told, however they answer. */
export function lookSave() {
  const mine = ++saves;
  return (lost: boolean) => {
    if (mine === saves) setLookLost(lost);
  };
}

export const useLookLost = () =>
  useSyncExternalStore(
    (look) => {
      showing.add(look);
      return () => void showing.delete(look);
    },
    () => line,
  );
