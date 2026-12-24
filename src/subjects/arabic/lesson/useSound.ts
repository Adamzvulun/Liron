import { useCallback, useRef, useState } from 'react';
import { heardNothing, noteOf, QUIET, type SoundState } from './soundState.ts';
import type { PlayResult } from './useAudio.ts';

export type Play = (path: string) => Promise<PlayResult>;

/** One card's recordings. `key` starts afresh where a screen keeps one component per round. */
export function useSound(play: Play, key = '') {
  const [kept, setKept] = useState<{ key: string; s: SoundState }>({ key, s: QUIET });
  const s = kept.key === key ? kept.s : QUIET;
  const heard = useRef(new Set<string>());
  const hear = useCallback(
    async (path: string) => {
      const update = (next: (s: SoundState) => SoundState) =>
        setKept((k) => {
          const was = k.key === key ? k.s : QUIET;
          const now = next(was);
          return now === was && k.key === key ? k : { key, s: now };
        });
      update((was) => (was.last?.path === path ? { ...was, busy: true } : was));
      const result = await play(path);
      if (result === 'overtaken') return result;
      if (result === 'played') heard.current.add(path);
      update((was) => noteOf(was, path, result, heard.current.has(path)));
      return result;
    },
    [play, key],
  );
  const again = s.last?.path ?? s.lost[0];
  return {
    play: hear,
    /** True while one of these, needed to answer, couldn't play and hasn't since. */
    deaf: (paths: readonly string[]) => heardNothing(s, paths),
    problem: again === undefined ? null : (s.last?.problem ?? 'failed'),
    tries: s.tries,
    busy: s.busy,
    retry: () => (again === undefined ? undefined : hear(again)),
  };
}
