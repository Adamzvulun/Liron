import { useEffect, useState } from 'react';
import { subjects } from '../../subjects/index.ts';
import { supabase } from '../auth/supabase.ts';
import { countRoads, type ProgressRow, type RoadCount } from './progress.ts';

/**
 * The road numbers, read again each time `round` moves; a failed ask then leaves those shown. The
 * second value asks again after a failure.
 */
export function useRoads(round: number) {
  const [roads, setRoads] = useState<RoadCount[] | null | 'error'>(supabase ? null : 'error');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const failed = () => live && setRoads((old) => (old === null ? 'error' : old));
    supabase
      .rpc('admin_progress')
      .then(async ({ data, error }) => {
        const roads =
          error || !data
            ? 'error'
            : await countRoads(
                data as ProgressRow[],
                new Date().toISOString().slice(0, 10),
                subjects,
              );
        if (roads === 'error') failed();
        else if (live) setRoads(roads);
      })
      .then(undefined, failed);
    return () => {
      live = false;
    };
  }, [round, tries]);
  const again = () => {
    setRoads(null);
    setTries((n) => n + 1);
  };
  return [roads, again] as const;
}
