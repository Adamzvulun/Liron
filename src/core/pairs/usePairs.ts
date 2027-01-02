import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRound } from '../ui/leaveRound.ts';
import { finished } from './rules.ts';
import { createTable } from './table.ts';

/** One table for as long as the component is up; `pick` and `finish` are read once. */
export function usePairs(...args: Parameters<typeof createTable>) {
  const [table] = useState(() => createTable(...args));
  const state = useSyncExternalStore(table.subscribe, table.get, table.get);
  useEffect(() => () => table.leave(), [table]);
  const { game } = state;
  // Leaving asks first once a card has been turned, until every pair is found.
  useRound((game.open.length > 0 || game.turns > 0) && !finished(game));
  return { ...state, press: table.press, askAgain: table.askAgain, again: () => table.again() };
}
