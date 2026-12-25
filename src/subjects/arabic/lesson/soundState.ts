// What a card knows about its recordings (#1373).
export interface SoundState {
  /** The latest play that didn't work. */
  last: { path: string; problem: 'failed' | 'blocked' } | null;
  /** Recordings that couldn't play and have never been heard here. */
  lost: readonly string[];
  /** Recordings that have played here. */
  heard: readonly string[];
  /** Plays that didn't work so far. */
  tries: number;
  busy: boolean;
}

export const QUIET: SoundState = { last: null, lost: [], heard: [], tries: 0, busy: false };

export function noteOf(
  s: SoundState,
  path: string,
  result: 'played' | 'failed' | 'blocked',
): SoundState {
  const heard = s.heard.includes(path);
  if (result === 'played') {
    if (heard && !s.busy && s.last?.path !== path) return s;
    return {
      ...s,
      heard: heard ? s.heard : [...s.heard, path],
      busy: false,
      last: s.last?.path === path ? null : s.last,
      lost: s.lost.filter((p) => p !== path),
    };
  }
  return {
    ...s,
    busy: false,
    tries: s.tries + 1,
    last: { path, problem: result },
    lost: heard || s.lost.includes(path) ? s.lost : [...s.lost, path],
  };
}

export const heardNothing = (s: SoundState, paths: readonly string[]) =>
  paths.some((p) => s.lost.includes(p));
