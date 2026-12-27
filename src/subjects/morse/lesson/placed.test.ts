// Placing a player at a lesson, the trials skipped that way and the way back (#1548).
import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { MORSE_CHARS } from '../code.ts';
import { CHAPTERS } from '../questline.ts';
import {
  applyTrial,
  NEW_PROGRESS,
  parseProgress,
  pendingTrial,
  place,
  reportRun,
  skippedTrials,
  startOver,
} from './progress.ts';
import { scoreCopy } from './score.ts';

const ALL = MORSE_CHARS.length;
const at = new Date('2026-12-26T20:00:00Z');
const passing = scoreCopy('K'.repeat(50).split(''), 'K'.repeat(50).split(''));
const chapter = (n: number) => CHAPTERS[n - 1] as (typeof CHAPTERS)[number];
const numbers = (p: Parameters<typeof skippedTrials>[0]) => skippedTrials(p).map((c) => c.number);
const events = async (next: typeof NEW_PROGRESS, bonusXp = 0) => {
  const saveSession = vi.fn(async () => undefined);
  await reportRun({ saveSession } as unknown as SubjectApi, next, passing, false, 60, at, bonusXp);
  const [sent] = saveSession.mock.calls[0] as unknown as [
    { xp: number; events: { kind: string }[] },
  ];
  return { xp: sent.xp, kinds: sent.events.map((e) => e.kind) };
};

describe('placing a player', () => {
  it('a save without `placed`, or with a broken one, was never placed', () => {
    expect(parseProgress({ unlocked: 8 }).placed).toBe(0);
    expect(parseProgress({ placed: -1 }).placed).toBe(0);
    expect(parseProgress({ placed: 'eight' }).placed).toBe(0);
  });

  it('a chapter behind the open letters with no trial passed was skipped, mark or not (#1660)', async () => {
    const p = parseProgress({ unlocked: 20, runs: 4 });
    expect(numbers(p)).toEqual([1, 2]);
    // The way back to the beginning is offered to a placed player only.
    expect(p.placed).toBe(19);
    const { next, passed } = applyTrial(p, chapter(1), passing, at);
    expect(passed).toBe(true);
    expect([next.unlocked, next.trials, numbers(next)]).toEqual([20, [1], [2]]);
    expect((await events(next)).kinds.filter((k) => k === 'trial-1')).toEqual(['trial-1']);
    // Saved with the trial, so it is offered once, and the mark stays.
    expect(parseProgress(next)).toEqual(next);
    expect(numbers(parseProgress(startOver(p)))).toEqual([]);
  });

  it('a player who passed each gate on the way, or waits at one, was never placed (#1660)', () => {
    for (const saved of [
      { unlocked: 8 },
      { unlocked: 9, trials: [1] },
      { unlocked: 20, trials: [1, 2] },
      { unlocked: ALL, trials: [1, 2, 3, 4] },
    ]) {
      const p = parseProgress(saved);
      expect([p.placed, numbers(p)], JSON.stringify(saved)).toEqual([0, []]);
    }
  });

  it('changes the lesson and `placed`, nothing else', () => {
    const before = parseProgress({ met: ['K'], effWpm: 9, runs: 1, words: { rounds: 1 } });
    for (const [known, unlocked, placed] of [
      [0, 2, 0],
      [1, 2, 0],
      [2, 3, 2],
      [8, 9, 8],
      [9, 10, 9],
      [16, 17, 16],
      [ALL - 1, ALL, ALL - 1],
      [ALL, ALL, ALL],
    ] as const) {
      const now = place(before, known);
      expect(now, String(known)).toEqual({ ...before, unlocked, placed });
    }
  });

  it('skips the trials of the chapters known to the end, never the last one', () => {
    expect(numbers(place(NEW_PROGRESS, 0))).toEqual([]);
    expect(numbers(place(NEW_PROGRESS, 7))).toEqual([]);
    expect(numbers(place(NEW_PROGRESS, 8))).toEqual([1]);
    expect(numbers(place(NEW_PROGRESS, 16))).toEqual([1, 2]);
    expect(numbers(place(NEW_PROGRESS, ALL))).toEqual([1, 2, 3, 4]);
    expect(pendingTrial(place(NEW_PROGRESS, ALL))?.number).toBe(5);
  });

  it('the first save after being placed sends no trial and no XP of its own', async () => {
    const sent = await events(place(NEW_PROGRESS, ALL));
    expect(sent.kinds).toEqual(['run', 'run-90']);
    expect(sent.xp).toBe(10);
  });

  it('a skipped trial passed is paid and leaves the lesson; the next one is then first', async () => {
    const p = { ...place(NEW_PROGRESS, 16), recent: [0.95] };
    const { next, passed } = applyTrial(p, chapter(1), passing, at);
    expect(passed).toBe(true);
    expect([next.unlocked, next.placed, next.trials, next.recent]).toEqual([17, 16, [1], [0.95]]);
    expect(numbers(next)).toEqual([2]);
    const sent = await events(next, chapter(1).trial.xp);
    expect(sent.kinds.filter((k) => k === 'trial-1')).toEqual(['trial-1']);
    expect(sent.xp).toBe(10 + chapter(1).trial.xp);
  });

  it('a skipped trial failed stays skipped', () => {
    const p = place(NEW_PROGRESS, 16);
    const { next, passed } = applyTrial(p, chapter(1), scoreCopy(['K', 'M'], ['M', 'K']), at);
    expect(passed).toBe(false);
    expect([next.unlocked, numbers(next)]).toEqual([17, [1, 2]]);
  });

  it('the trial at the gate still opens it for a placed player', () => {
    const p = place(NEW_PROGRESS, 15);
    const { next } = applyTrial(p, chapter(2), passing, at);
    expect([next.unlocked, next.trials]).toEqual([17, [2]]);
  });

  it('starting over lowers the lesson only', () => {
    const p = parseProgress({
      unlocked: 20,
      placed: 16,
      recent: [1],
      trials: [1],
      ranks: ['initiate'],
      rush: { runs: 1, best: 9, topWpm: 22 },
      override: 18,
      effWpm: 11,
    });
    expect(startOver(p)).toEqual({ ...p, unlocked: 2, placed: 0, recent: [] });
  });
});
