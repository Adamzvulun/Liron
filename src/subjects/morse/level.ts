import {
  adminFor,
  doorApi as coreDoorApi,
  withLevel as coreWithLevel,
} from '../../core/admin/level.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { MORSE_CHARS } from './code.ts';
import { CHAPTERS } from './questline.ts';
import { parseProgress, type MorseProgress } from './lesson/progress.ts';

/** ?level=<n> (admin test player, #857): a lesson number for koch and recognition, a chapter for trial and words. */
const LESSONS: Record<string, number> = {
  koch: MORSE_CHARS.length - 1,
  recognition: MORSE_CHARS.length - 1,
};
/** Door id to its highest level (the Test tab's launcher reads it too). */
export const LEVEL_MAX: Record<string, number> = {
  ...LESSONS,
  trial: CHAPTERS.length,
  words: CHAPTERS.length,
};

/** The level asked for, or undefined when absent, not a whole number, out of range or for another door. */
export function parseLevel(search: string, door: string | null): number | undefined {
  const raw = new URLSearchParams(search).get('level');
  if (raw === null || !/^\d+$/.test(raw) || door === null) return undefined;
  const n = Number(raw);
  const max = LEVEL_MAX[door] ?? 0;
  return n >= 1 && n <= max ? n : undefined;
}

/** A saved state moved to that level. A finished run saves the shown level, fine on the admin's test account. */
export function atLevel(state: unknown, door: string, level: number): MorseProgress {
  const p = parseProgress(state);
  if (door in LESSONS) return { ...p, unlocked: level + 1 };
  const end = CHAPTERS.slice(0, level).reduce((sum, c) => sum + c.letters.length, 0);
  // The trial door faces this chapter's trial even if it was passed before.
  const trials = door === 'trial' ? p.trials.filter((n) => n !== level) : p.trials;
  return { ...p, unlocked: end, trials };
}

export { adminFor };

/** The generic helpers (src/core/admin/level.ts) with Morse's atLevel. */
export const withLevel = (api: SubjectApi, door: string, level: number, admin: Promise<boolean>) =>
  coreWithLevel(api, atLevel, door, level, admin);
export const doorApi = (
  api: SubjectApi,
  door: string | null,
  view: string,
  level: number | undefined,
  admin: Promise<boolean>,
) => coreDoorApi(api, atLevel, door, view, level, admin);
