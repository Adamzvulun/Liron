import type { Item } from '../../../core/content/schema.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { parseProgress, type ArabicProgress } from '../progress.ts';
import { DECK } from '../words.ts';
import { dealGame, type Game } from './deal.ts';

// What the Pairs screen reads before its start card.

export interface Loaded {
  progress: ArabicProgress;
  items: Item[];
  /** The first deal: which game this is, or what is missing for one. */
  first: Game;
}

export async function loadPairs(
  api: Pick<SubjectApi, 'loadState' | 'privateContent'>,
): Promise<Loaded> {
  const [state, { items }] = await Promise.all([api.loadState(), api.privateContent(DECK)]);
  const progress = parseProgress(state);
  return { progress, items, first: dealGame(progress, items, Math.random) };
}

/**
 * The cards of the next deal. The picking takes what fits as it comes, so a knot of look-alikes
 * can leave a later shuffle short of four: then the first deal’s cards again.
 */
export function dealAgain({ progress, items, first }: Loaded, rand: () => number): Game {
  const game = dealGame(progress, items, rand);
  return 'kind' in game ? game : first;
}
