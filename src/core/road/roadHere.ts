// What a station's result screen needs to know to offer the road's next step
// (docs/game/the-road.md §6): given by the hall around it, read by <NextStep>.
import { createContext, useCallback, useContext } from 'react';
import type { ReactNode } from 'react';
import type { SubjectApi } from '../subject.ts';
import type { RoadAnswer, RoadStep } from './road.ts';

export interface RoadReading {
  answer: RoadAnswer;
  /** The steps of this player's road that are done, in road order. */
  done: readonly RoadStep[];
}

export interface RoadHere {
  /** The door this screen is behind. */
  view: string;
  /** The ids of the steps that were done when the door was opened; null until read. */
  before: ReadonlySet<string> | null;
  /** The subject's saved state now, a save still on its way included. */
  loadState(): Promise<unknown>;
  read(state: unknown): RoadReading;
  /** Opens a door of the hall, afresh even if it is this one; 'hall' goes back to the hall. */
  go(door: string): void;
  /** The screen starts its next round itself: the focus goes to its title again. */
  again(): void;
  /**
   * Tells the hall which steps a result screen has now shown as done, so the next round behind
   * the same door doesn't announce them again.
   */
  seen?(ids: ReadonlySet<string>): void;
  /** The hall's saves, for a result to say which of them still wait (#1887). */
  saves?: Pick<SubjectApi, 'watchSaves' | 'saveNow'>;
  /** Whether the screen holds older progress than the database (#1698). */
  stale?: () => boolean;
  /** Shows a beat; a subject with its own script marks it up here. */
  text?: (words: string) => ReactNode;
}

export const RoadHereContext = createContext<RoadHere | null>(null);

/**
 * Ask before a screen starts its next round by itself: behind another device (#1698) its door
 * opens afresh instead, with the newest progress, and this answers true.
 */
export function useAfresh() {
  const here = useContext(RoadHereContext);
  return useCallback(() => {
    if (!here?.stale?.()) return false;
    here.go(here.view);
    return true;
  }, [here]);
}
