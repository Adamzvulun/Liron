import { adminFor, doorApi as coreDoorApi } from '../../core/admin/level.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { WORD_CHAPTERS } from './core/coreWords.ts';
import { PAIRS } from './echo/pairs.ts';
import { LESSON_COUNT } from './letters.ts';
import { parseProgress, type ArabicProgress } from './progress.ts';
import { REGULARS } from './questline.ts';

export { adminFor };

/** ?level=<n> (admin test player, #858): a script lesson, a word chapter, a regular (by word chapter) or an echo pair. The Painted Sign has one trial, so no level. */
export const LEVEL_MAX: Record<string, number> = {
  lesson: LESSON_COUNT,
  words: WORD_CHAPTERS.length,
  regular: REGULARS.length,
  echo: PAIRS.length,
};

/** The level asked for, or undefined when absent, not a whole number, out of range or for another door. */
export function parseLevel(search: string, door: string | null): number | undefined {
  const raw = new URLSearchParams(search).get('level');
  if (raw === null || !/^\d+$/.test(raw) || door === null) return undefined;
  const n = Number(raw);
  return n >= 1 && n <= (LEVEL_MAX[door] ?? 0) ? n : undefined;
}

/** A saved state moved to that level, as each door reads it. A finished run saves the shown level, fine on the admin's test account. */
export function atLevel(state: unknown, door: string, level: number): ArabicProgress {
  const p = parseProgress(state);
  const fresh = { streak: 0, passDay: null, done: false };
  if (door === 'lesson') return { ...p, ...fresh, lesson: level };
  if (door === 'echo')
    return {
      ...p,
      echo: { ...p.echo, heard: PAIRS.slice(0, level - 1).map((x) => x.id), streak: 0 },
    };
  // The innkeeper's table opens for guests only.
  if (door === 'words')
    return { ...p, guest: true, words: { ...p.words, ...fresh, chapter: level } };
  // A regular's trial is ready once its chapter is passed, and the regular is the first one
  // not passed: so the earlier trials count as passed and this one, even if passed, does not.
  const regular = REGULARS.find((r) => r.wordChapter === level);
  if (door !== 'regular' || !regular) return p;
  const trials = [
    ...new Set([
      ...p.words.trials.filter((n) => n !== regular.number),
      ...REGULARS.filter((r) => r.number < regular.number).map((r) => r.number),
    ]),
  ];
  return {
    ...p,
    guest: true,
    words: {
      ...p.words,
      ...fresh,
      chapter: Math.min(level + 1, WORD_CHAPTERS.length),
      done: level >= WORD_CHAPTERS.length,
      trials,
    },
  };
}

/** The api a door gets: the plain one unless a level was asked for and the open view is that door. */
export const doorApi = (
  api: SubjectApi,
  door: string | null,
  view: string,
  level: number | undefined,
  admin: Promise<boolean>,
) => coreDoorApi(api, atLevel, door, view, level, admin);
