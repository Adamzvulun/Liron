// Which `trial-<road chapter>` events an Arabic save carries (#1550). The database counts trial N
// only once trial N - 1 is counted, and drops it otherwise. A placed player may pass a later trial
// first, so what was dropped has to be sent again. An event alone pays no XP, and a repeat pays
// nothing more: one chest and one gear a trial, ever.
import type { SubjectApi } from '../../core/subject.ts';
import type { ArabicProgress } from './progress.ts';

/** The database takes 50 events a save; a session has a few of its own. */
const WITH_SESSION = 45;
const ALONE = 50;

/** The passed trials with no gap from the Painted Sign on: all the database can count. */
export function trialsInOrder(p: ArabicProgress): number[] {
  if (!p.guest) return [];
  const passed = new Set(p.words.trials);
  const all = [1];
  while (passed.has(all.length + 1)) all.push(all.length + 1);
  return all;
}

/** How many trials before this one aren't passed: its chest waits for them. */
export const waitingBefore = (p: ArabicProgress, trial: number) =>
  Array.from({ length: trial - 1 }, (_, i) => i + 1).filter((n) =>
    n === 1 ? !p.guest : !p.words.trials.includes(n),
  ).length;

const kinds = (trials: readonly number[]) => trials.map((n) => `trial-${n}`);
const parts = <T>(list: readonly T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

/**
 * Only a player who could have passed one out of order is sent them again: one placed, or with
 * trials not in rising order (they are kept in the order passed). Anyone else gets `usual`, what
 * the save always carried.
 *
 * `now` goes with the session's own save, `after` in saves of their own. A pass that fills a gap
 * sends them all at once. Every other save carries one part of them, the next part each time: so
 * a save that failed, or a player who left halfway, is made up over the next few sessions.
 */
export function trialEvents(p: ArabicProgress, usual: readonly number[], passed?: number) {
  const inOrder = p.words.trials.every((n, i, list) => i === 0 || n > (list[i - 1] as number));
  if (p.placed === 0 && inOrder) return { now: kinds(usual), after: [] as string[][] };
  const all = trialsInOrder(p);
  // Trials after the one just passed were waiting for it.
  if (passed !== undefined && passed < all.length) {
    const rest = all.slice(WITH_SESSION);
    return { now: kinds(all.slice(0, WITH_SESSION)), after: parts(kinds(rest), ALONE) };
  }
  const windows = parts(all, WITH_SESSION);
  const window = windows[p.sessions % (windows.length || 1)] ?? [];
  // The one just passed always goes, counted or not yet.
  const now = passed !== undefined && !window.includes(passed) ? [...window, passed] : window;
  return { now: kinds(now), after: [] as string[][] };
}

/** Sends the rest, in order. It stops at a failure: what follows would not count without it. */
export async function sendRest(api: SubjectApi, after: readonly (readonly string[])[]) {
  try {
    for (const part of after) await api.saveSession({ events: part.map((kind) => ({ kind })) });
  } catch (e) {
    // The session itself was saved; later sessions send these again.
    console.error(e);
  }
}
