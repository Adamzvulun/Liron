import { useEffect, useState } from 'react';
import { unsentPlaces } from '../staleTab.ts';

/** Said where the app still runs: the player can play on, which sends the save again. */
export const reloadWarning = (lesson: string, lead = 'Go back to the square and finish') =>
  `Your progress isn’t all saved yet, and reloading now would lose it. ${lead} ${lesson} to save it.`;

/** What would save it, “a lesson in the A and one in the B”; empty with nothing unsaved. */
const toSave = () =>
  unsentPlaces()
    .map((place, i) => `${i ? 'one' : 'a lesson'} in the ${place}`)
    .join(', ')
    .replace(/, (?=[^,]*$)/, ' and ');

/** A warning may come below the fold of a phone: what it adds is brought into sight. */
export const intoSight = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/**
 * Look before leaving the page: progress that didn't reach the database is kept only while the
 * page is open (#1224). In the startup script, as what uses it shows when other files don't come.
 */
export function useSaveFirst() {
  const [unsaved, setUnsaved] = useState('');
  // Nothing tells us when a save gets through, so while the sentence shows, look.
  useEffect(() => {
    if (!unsaved) return;
    const look = setInterval(() => {
      setUnsaved(toSave());
    }, 1000);
    return () => clearInterval(look);
  }, [unsaved]);
  /** Whether nothing would be lost by leaving now; if something would, `unsaved` turns on. */
  const mayLeave = () => {
    const lesson = toSave();
    if (lesson) setUnsaved(lesson);
    return !lesson;
  };
  return { unsaved, mayLeave };
}
