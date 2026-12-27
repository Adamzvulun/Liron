import { useEffect, useRef, useState } from 'react';
import { pageOwner } from '../auth/pageAccount.ts';
import { readKept } from '../progress/unsavedStore.ts';
import { atRiskPlaces, unsentElsewhere, unsentPlaces } from '../staleTab.ts';

/** Said where the app still runs: the player can play on, which sends the save again. */
export const reloadWarning = (lesson: string) =>
  `Your progress isn’t all saved yet, and reloading now would lose it. Go back to the square and finish ${lesson} to save it.`;

/** What would save it, “a lesson in the A and one in the B”; empty with nothing unsaved. */
export const toSave = (places = unsentPlaces()) =>
  places
    .map((place, i) => `${i ? 'one' : 'a lesson'} in the ${place}`)
    .join(', ')
    .replace(/, (?=[^,]*$)/, ' and ');

/** A warning may come below the fold of a phone: what it adds is brought into sight. */
export const intoSight = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/**
 * Look before leaving the page: progress that didn't reach the database and isn't kept on the
 * device is held only by the page (#1224, #1698). In the startup script, as what uses it shows when other files don't come.
 */
export function useSaveFirst() {
  const [unsaved, setUnsaved] = useState('');
  // Nothing tells us when a save gets through, so while the sentence shows, look.
  useEffect(() => {
    if (!unsaved) return;
    const look = setInterval(() => {
      setUnsaved(toSave(atRiskPlaces()));
    }, 1000);
    return () => clearInterval(look);
  }, [unsaved]);
  /** Whether nothing would be lost by leaving now; if something would, `unsaved` turns on. */
  const mayLeave = () => {
    const lesson = toSave(atRiskPlaces());
    if (lesson) setUnsaved(lesson);
    return !lesson;
  };
  return { unsaved, mayLeave };
}

/** `here`: empty unless this tab, or only the device, holds something unsaved. `tabs`: how many others do. */
export type Unsaved = { here: string; tabs: number };

const inEveryTab = async (atRiskOnly: boolean): Promise<Unsaved | null> => {
  const tabs = new Set<string>();
  const places = await unsentElsewhere(tabs, atRiskOnly);
  const here = toSave(atRiskOnly ? atRiskPlaces() : unsentPlaces());
  if (here || places.length) return { here, tabs: tabs.size };
  // Signing out also loses what a closed tab left on the device (#1698). Read after the wait.
  return !atRiskOnly && readKept(pageOwner())?.length ? { here: 'this device', tabs: 0 } : null;
};

/**
 * `useSaveFirst` for the ways out of an account, which lose what every open tab holds (#1376).
 * Signing out loses what the device keeps too; switching accounts leaves it for its owner (#1698).
 */
export function useSaveFirstInEveryTab() {
  const [unsaved, setUnsaved] = useState<Unsaved | null>(null);
  const warned = unsaved !== null;
  const atRiskOnly = useRef(false);
  useEffect(() => {
    if (!warned) return;
    let live = true;
    const look = setInterval(() => {
      void inEveryTab(atRiskOnly.current).then((now) => live && setUnsaved(now));
    }, 1000);
    return () => {
      live = false;
      clearInterval(look);
    };
  }, [warned]);
  const mayLeave = async (signingOut: boolean) => {
    atRiskOnly.current = !signingOut;
    const now = await inEveryTab(!signingOut);
    setUnsaved(now);
    return !now;
  };
  return { unsaved, mayLeave };
}
