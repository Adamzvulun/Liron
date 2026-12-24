// What a card knows about its recordings (#1373).
export interface SoundState {
  /** The latest play that didn't work. */
  last: { path: string; problem: 'failed' | 'blocked' } | null;
  /** Recordings that couldn't play and have never been heard here. */
  lost: readonly string[];
  /** Plays that didn't work so far. */
  tries: number;
  busy: boolean;
}

export const QUIET: SoundState = { last: null, lost: [], tries: 0, busy: false };

export function noteOf(
  s: SoundState,
  path: string,
  result: 'played' | 'failed' | 'blocked',
  heardBefore: boolean,
): SoundState {
  if (result === 'played') {
    if (!s.busy && s.last?.path !== path && !s.lost.includes(path)) return s;
    return {
      ...s,
      busy: false,
      last: s.last?.path === path ? null : s.last,
      lost: s.lost.filter((p) => p !== path),
    };
  }
  return {
    busy: false,
    tries: s.tries + 1,
    last: { path, problem: result },
    lost: heardBefore || s.lost.includes(path) ? s.lost : [...s.lost, path],
  };
}

export const heardNothing = (s: SoundState, paths: readonly string[]) =>
  paths.some((p) => s.lost.includes(p));
