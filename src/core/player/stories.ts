// Which subjects' stories the player follows (#1487). One stable list, made in App.tsx: what asks
// for the player reads it, what was earned reads the full list.
import { useMemo } from 'react';
import type { SubjectInfo } from '../subject.ts';

export const storiesOn = <S extends Pick<SubjectInfo, 'id'>>(
  subjects: readonly S[],
  off: readonly string[],
): S[] => subjects.filter((s) => !off.includes(s.id));

/** Null until the profile is read, so nothing of an off story flashes up. The same list until the
 * choice changes: the roads are read again when it does. */
export function useStoriesOn(
  subjects: readonly SubjectInfo[],
  off: readonly string[] | undefined,
): readonly SubjectInfo[] | null {
  const key = off?.join();
  return useMemo(
    () => (key === undefined ? null : storiesOn(subjects, key.split(','))),
    [subjects, key],
  );
}
