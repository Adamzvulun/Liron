import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { heardNothing, noteOf, QUIET, type SoundState } from './soundState.ts';
import type { PlayResult } from './useAudio.ts';

export type Play = ((path: string, onStall?: () => void, card?: unknown) => Promise<PlayResult>) & {
  drop?: (card: unknown) => void;
};

/** One card's recordings. `key` starts afresh where a screen keeps one component per round. */
export function useSound(play: Play, key = '') {
  const [kept, setKept] = useState<{ key: string; s: SoundState }>({ key, s: QUIET });
  const s = kept.key === key ? kept.s : QUIET;
  const card = useMemo(() => ({ key }), [key]);
  const shown = useRef<unknown>(null);
  useEffect(() => {
    shown.current = card;
    return () => {
      shown.current = null;
      // A moment later: React’s development double run puts the same card straight back.
      queueMicrotask(() => {
        if (shown.current !== card) play.drop?.(card);
      });
    };
  }, [card, play]);
  const hear = useCallback(
    async (path: string) => {
      const update = (next: (s: SoundState) => SoundState) =>
        setKept((k) => {
          const was = k.key === key ? k.s : QUIET;
          const now = next(was);
          return now === was && k.key === key ? k : { key, s: now };
        });
      update((was) => (was.last?.path === path ? { ...was, busy: true } : was));
      // A recording still not there after a while is said to have failed; if it then plays, unsaid.
      const stalled = () => update((was) => noteOf(was, path, 'failed'));
      const result = await play(path, stalled, card);
      if (result === 'overtaken') return result;
      update((was) => noteOf(was, path, result === 'unsaved' ? 'played' : result));
      return result;
    },
    [play, key, card],
  );
  const again = s.last?.path ?? s.lost[0];
  return {
    play: hear,
    /** True once this one has played here: until then an answer to it would be a guess. */
    heard: (path: string) => s.heard.includes(path),
    /** True while one of these, needed to answer, couldn't play and hasn't since. */
    deaf: (paths: readonly string[]) => heardNothing(s, paths),
    problem: again === undefined ? null : (s.last?.problem ?? 'failed'),
    tries: s.tries,
    busy: s.busy,
    retry: () => (again === undefined ? undefined : hear(again)),
  };
}
