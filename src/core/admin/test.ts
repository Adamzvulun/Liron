import type { Db } from '../auth/db.ts';
import { numberSteps } from '../road/number.ts';
import type { TestRoad } from '../subject.ts';
import { send } from './messageApi.ts';
import { SIGNED_OUT, trouble, waiting } from './noAnswer.ts';

/** One subject's road for the Test tab, with its hall's address (null: no hall in the city yet). */
export interface TestSubject {
  id: string;
  place: string;
  hall: string | null;
  road: TestRoad;
}

/**
 * Saves a seeded state as the signed-in admin's own: the rpc takes no player (it acts for the
 * session's user), so there is nothing here to point at anyone else (ADR 0066).
 */
export async function saveSeed(
  client: Pick<Db, 'rpc'>,
  subject: string,
  state: unknown,
  place = subject,
): Promise<void> {
  const args = { p_subject: subject, p_state: state };
  try {
    await send(client, 'save_subject_state', args, waiting());
  } catch (e) {
    const message = e instanceof Error ? e.message : '';
    const why = trouble(message);
    throw new Error(
      why === 'signedOut'
        ? `${SIGNED_OUT}, so ${place} wasn’t saved.`
        : why === 'noAnswer'
          ? `No answer. ${place} may have been saved.`
          : `Couldn’t save ${subject}: ${message}`,
      { cause: e },
    );
  }
}

/** Stands the admin at step `n` of a road (0: the start; steps.length: the road finished). */
export const putAt = (client: Pick<Db, 'rpc'>, s: TestSubject, n: number) =>
  saveSeed(client, s.id, s.road.seed(n), s.place);

/** Every road finished, one after the other; a failure says which were saved (a retry is safe). */
export async function unlockAll(client: Pick<Db, 'rpc'>, all: readonly TestSubject[]) {
  const done: string[] = [];
  for (const s of all) {
    try {
      await putAt(client, s, s.road.steps.length);
    } catch (e) {
      const why = e instanceof Error ? e.message : 'Couldn’t save.';
      throw new Error(done.length ? `Saved ${done.join(', ')}; ${why}` : why, { cause: e });
    }
    done.push(s.id);
  }
}

/** The address of a door at a level, or null when that door takes no such level. */
export function practiceHref(s: TestSubject, door: string, level: number): string | null {
  const max = Object.hasOwn(s.road.levels, door) ? s.road.levels[door] : undefined;
  if (!s.hall || max === undefined || !Number.isInteger(level) || level < 1 || level > max)
    return null;
  return `${s.hall}?open=${encodeURIComponent(door)}&level=${level}`;
}

/** A step among all the stories' (#1554): its story, its place on the road and its number. */
export interface Found {
  story: TestSubject;
  i: number;
  number: string;
  step: TestSubject['road']['steps'][number];
}

export const stepsOf = (story: TestSubject): Found[] =>
  numberSteps(story.id, story.road.steps).map((s, i) => ({ story, i, ...s }));

const plain = (text: string) => text.toLowerCase().replaceAll('’', "'").trim();

/**
 * A step's number typed whole (any case) is that step alone, so M3.1 never brings M3.10.
 * Anything else: the numbers it begins, and the titles that have all its words.
 */
export function findSteps(stories: readonly TestSubject[], text: string): Found[] {
  const q = plain(text);
  const all = stories.flatMap(stepsOf);
  const exact = all.filter((f) => plain(f.number) === q);
  if (exact.length) return exact;
  const words = q.split(/\s+/);
  return all.filter(
    (f) => plain(f.number).startsWith(q) || words.every((w) => plain(f.step.title).includes(w)),
  );
}

/** What the room's history entry keeps of the Test tab, so Back from an opened step finds it. */
export interface Kept {
  q: string;
  subject: string;
  /** `<story>-<step>`: the Open that takes the focus. */
  open: string;
}

export const testKept = (): Kept | undefined =>
  typeof window === 'undefined'
    ? undefined
    : (window.history.state as { keeper?: { test?: Kept } } | null)?.keeper?.test;

export function keepTest(test: Kept) {
  const state = (window.history.state ?? {}) as { keeper?: object };
  window.history.replaceState({ ...state, keeper: { ...state.keeper, test } }, '');
}
