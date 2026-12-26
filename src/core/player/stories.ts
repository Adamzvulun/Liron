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

/** The roads that may ask for the player: they give the Next line, the gold sign, the lit windows
 * and Nour's introductions. */
export const roadsOn = <R extends { subject: string }>(
  roads: readonly R[],
  on: readonly Pick<SubjectInfo, 'id'>[] | null,
): R[] => roads.filter((r) => on?.some((s) => s.id === r.subject));

/** Whether this story is known to be off: nothing is said before the profile is read. */
export const isOff = (on: readonly Pick<SubjectInfo, 'id'>[] | null, id: string) =>
  !!on && !on.some((s) => s.id === id);

/** The hall the challenge rounds are played in, when no story with rounds is on. */
export function roundsOff(
  subjects: readonly SubjectInfo[],
  on: readonly SubjectInfo[] | null,
): string | undefined {
  const rounds = subjects.filter((s) => s.challenges);
  return on && !rounds.some((s) => on.includes(s)) ? rounds[0]?.place : undefined;
}
