import { useEffect, useState } from 'react';
import { unsentWork } from '../staleTab.ts';

/** Said where the app still runs: the player can play on, which sends the save again. */
export const UNSAVED =
  'Your progress isn’t all saved yet, and reloading now would lose it. Go back to the square and finish another round where you last played to save it.';

/** A warning may come below the fold of a phone: what it adds is brought into sight. */
export const intoSight = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/**
 * Look before leaving the page: progress that didn't reach the database is kept only while the
 * page is open (#1224). In the startup script, as what uses it shows when other files don't come.
 */
export function useSaveFirst() {
  const [unsaved, setUnsaved] = useState(false);
  // Nothing tells us when a save gets through, so while the sentence shows, look.
  useEffect(() => {
    if (!unsaved) return;
    const look = setInterval(() => {
      if (!unsentWork()) setUnsaved(false);
    }, 1000);
    return () => clearInterval(look);
  }, [unsaved]);
  /** Whether nothing would be lost by leaving now; if something would, `unsaved` turns on. */
  const mayLeave = () => {
    const busy = unsentWork();
    if (busy) setUnsaved(true);
    return !busy;
  };
  return { unsaved, mayLeave };
}
