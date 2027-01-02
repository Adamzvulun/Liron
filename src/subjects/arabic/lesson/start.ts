// Where the entrance test (#1551) puts a player: its words, and the one save.

import { waiting, within } from '../../../core/admin/noAnswer.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { WORD_CHAPTERS } from '../core/wordChapters.ts';
import { LESSON_COUNT, LESSONS } from '../letters.ts';
import { notBegun, parseProgress, place, type ArabicProgress } from '../progress.ts';
import { hallChapter } from '../questline.ts';

/** A word chapter as the hall numbers it (#1672), with the title of its words. */
const chapterName = (chapter: number) =>
  `chapter ${hallChapter(chapter)}: ${WORD_CHAPTERS[chapter - 1]?.title ?? ''}`;

/** The result’s title, for a player placed with `known`. */
export const startTitle = (known: number) =>
  `You start at ${
    known < LESSON_COUNT ? `lesson ${known + 1}` : chapterName(known - LESSON_COUNT + 1)
  }`;

/** Where a player with `known` starts, as a way to choose it. */
export const startName = (known: number) =>
  known < LESSON_COUNT
    ? `Lesson ${known + 1}: ${LESSONS[known]?.title ?? ''}`
    : `C${chapterName(known - LESSON_COUNT + 1).slice(1)}`;

/** The word chapters a player with `known` was put past, or '' for none. */
export function knownChapters(known: number): string {
  const past = known - LESSON_COUNT;
  if (past < 1) return '';
  const first = hallChapter(1);
  if (past === 1) return `chapter ${first}`;
  return `chapters ${first} ${past === 2 ? 'and' : 'to'} ${hallChapter(past)}`;
}

/**
 * Saves the start of a player placed with `known`, and answers null. Arabic may have been begun
 * since, in another tab or on another device: then nothing is saved and what is there is answered.
 * Fails at once offline, and on a call that stays unanswered. A save that lands after that isn’t
 * made again: the next try reads it first.
 */
export async function saveStart(api: SubjectApi, known: number): Promise<ArabicProgress | null> {
  if (navigator.onLine === false) throw new Error('offline');
  const now = parseProgress(await within(api.loadState(), waiting()));
  if (!notBegun(now)) return now;
  await within(api.saveState(place(now, known), { keep: false }), waiting());
  return null;
}
