import { isAdmin } from '../../core/admin/gate.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { MORSE_CHARS } from './code.ts';
import { CHAPTERS } from './questline.ts';
import { parseProgress, type MorseProgress } from './lesson/progress.ts';

/** ?level=<n> (admin test player, #857): a lesson number for koch and recognition, a chapter for trial and words. */
const LESSONS: Record<string, number> = {
  koch: MORSE_CHARS.length - 1,
  recognition: MORSE_CHARS.length - 1,
};
const CHAPTER_DOORS = ['trial', 'words'];

/** The level asked for, or undefined when absent, not a whole number, out of range or for another door. */
export function parseLevel(search: string, door: string | null): number | undefined {
  const raw = new URLSearchParams(search).get('level');
  if (raw === null || !/^\d+$/.test(raw) || door === null) return undefined;
  const n = Number(raw);
  const max = LESSONS[door] ?? (CHAPTER_DOORS.includes(door) ? CHAPTERS.length : 0);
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

/** Whether to show the level: the admin check, once and only if a level was asked for; no, an error or 3 s without an answer is false. */
export function adminFor(
  client: Parameters<typeof isAdmin>[0] | null,
  level: number | undefined,
  ms = 3000,
): Promise<boolean> {
  if (level === undefined || !client) return Promise.resolve(false);
  const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms));
  return Promise.race([isAdmin(client).catch(() => false), timeout]);
}

/** The api whose loadState shows that level, but only once `admin` says yes (an error or no leaves it as saved). */
export function withLevel(
  api: SubjectApi,
  door: string,
  level: number,
  admin: Promise<boolean>,
): SubjectApi {
  return {
    ...api,
    loadState: async () => {
      const state = await api.loadState();
      return (await admin.catch(() => false)) ? { ...atLevel(state, door, level) } : state;
    },
  };
}

/** The api a door gets: the plain one unless a level was asked for and the open view is that door. */
export function doorApi(
  api: SubjectApi,
  door: string | null,
  view: string,
  level: number | undefined,
  admin: Promise<boolean>,
): SubjectApi {
  return level === undefined || door === null || door !== view
    ? api
    : withLevel(api, door, level, admin);
}
