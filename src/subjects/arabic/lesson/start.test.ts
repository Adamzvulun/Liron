import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAIT_MS } from '../../../core/admin/noAnswer.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { WORD_CHAPTERS } from '../core/wordChapters.ts';
import { LESSON_COUNT } from '../letters.ts';
import { NEW_PROGRESS, place } from '../progress.ts';
import { knownChapters, saveStart, startName, startTitle } from './start.ts';

const L = LESSON_COUNT;
const title = (n: number) => WORD_CHAPTERS[n - 1]?.title ?? '';

describe('a start’s words number a chapter as the hall does (#1672)', () => {
  it('in the result’s title and the ways to start earlier', () => {
    expect(startTitle(L + 80)).toBe(`You start at chapter 82: ${title(81)}`);
    expect(startTitle(L)).toBe(`You start at chapter 2: ${title(1)}`);
    expect(startName(L + 10)).toBe(`Chapter 12: ${title(11)}`);
    expect(startTitle(2)).toBe('You start at lesson 3');
    expect(startName(0)).toMatch(/^Lesson 1: /);
  });

  it('in the chapters the player was put past', () => {
    expect(knownChapters(L)).toBe('');
    expect(knownChapters(L + 1)).toBe('chapter 2');
    expect(knownChapters(L + 2)).toBe('chapters 2 and 3');
    expect(knownChapters(L + 80)).toBe('chapters 2 to 81');
  });
});

describe('saveStart (#1672)', () => {
  const never = () => new Promise<never>(() => {});
  const api = (load: () => Promise<unknown>, save = () => Promise.resolve()) => ({
    loadState: vi.fn(load),
    saveState: vi.fn<(state: object, options?: object) => Promise<void>>(save),
  });
  const run = (a: ReturnType<typeof api>) => saveStart(a as unknown as SubjectApi, 3);
  const fresh = () => Promise.resolve(null);
  /** How the call ended, if it has. */
  const watch = (call: Promise<unknown>) => {
    const end: { as?: string } = {};
    void Promise.resolve(call).then(
      () => (end.as = 'done'),
      () => (end.as = 'failed'),
    );
    return end;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('saves the place once, however slow the calls under the limit are', async () => {
    const late = <T>(v: T) => new Promise<T>((done) => setTimeout(() => done(v), WAIT_MS - 1));
    const a = api(
      () => late(null),
      () => late(undefined),
    );
    const end = watch(run(a));
    await vi.advanceTimersByTimeAsync(2 * WAIT_MS);
    expect(a.saveState.mock.calls).toEqual([[place(NEW_PROGRESS, 3), { keep: false }]]);
    expect(end.as).toBe('done');
  });

  it('saves nothing over a start begun since, and answers it', async () => {
    const a = api(() => Promise.resolve({ ...NEW_PROGRESS, sessions: 1 }));
    await expect(run(a)).resolves.toMatchObject({ sessions: 1 });
    expect(a.saveState).not.toHaveBeenCalled();
  });

  it('fails at once offline, with nothing asked', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const a = api(fresh);
    const end = watch(run(a));
    await vi.advanceTimersByTimeAsync(0);
    expect(end.as).toBe('failed');
    expect(a.loadState).not.toHaveBeenCalled();
  });

  it('gives up on a read that never answers in time, and saves nothing when it does', async () => {
    let answer: (v: null) => void = () => {};
    const a = api(() => new Promise((done) => (answer = done)));
    const end = watch(run(a));
    await vi.advanceTimersByTimeAsync(WAIT_MS);
    expect(end.as).toBe('failed');
    answer(null);
    await vi.advanceTimersByTimeAsync(0);
    expect(a.saveState).not.toHaveBeenCalled();
  });

  it('gives up on a save that never answers, sent once', async () => {
    const a = api(fresh, never);
    const end = watch(run(a));
    await vi.advanceTimersByTimeAsync(WAIT_MS);
    expect(end.as).toBe('failed');
    expect(a.saveState).toHaveBeenCalledTimes(1);
  });
});
