// The little railway (#1959): one round of the train. Where the track lies belongs to its drawing.
import { useMoving } from '../city/movement.ts';
import { useSaid } from './corner/useNews.ts';
import { useRound } from './round.ts';

export const ROUND_MS = 4000;
export const WENT_ROUND = 'The train went round.';

/**
 * `progress` is the train’s place on its round, 0 to 1, and 0 at the station. Where things don’t
 * move there is no round: `said` gets a line for each press, for a live region.
 */
export function useRailway() {
  const moving = useMoving();
  const { running, progress, start, stop } = useRound(ROUND_MS, { frames: true });
  const [said, say] = useSaid();
  return {
    running,
    progress: moving ? progress : 0,
    said,
    start: moving ? start : () => say(WENT_ROUND),
    stop,
  };
}
