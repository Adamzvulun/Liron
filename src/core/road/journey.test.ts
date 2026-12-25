import { describe, expect, it } from 'vitest';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS } from '../../subjects/arabic/road.ts';
import { journeyRows } from './journey.ts';
import type { RoadStep } from './road.ts';

const steps: RoadStep[] = [1, 1, 2, 2, 3, 3, 4].map((chapter, i) => ({
  id: `s${i}`,
  chapter,
  kind: 'visit',
  title: `Step ${i + 1}`,
  invite: '',
  door: 'room',
}));
const chapters = [1, 2, 3, 4].map((number) => ({ number, title: `C${number}` }));
const rows = (done: string[], here: number) =>
  journeyRows(steps, chapters, (s) => done.includes(s.id), here);

describe('what the journey lists (#1532)', () => {
  it('chapters reached, with their steps done and yours; the next three not done', () => {
    const got = rows(['s0', 's1', 's2', 's5'], 3);
    expect(got.rows.map((r) => ('list' in r ? [r.number, r.done, r.of, r.list] : r))).toEqual([
      [1, 2, 2, [0, 1]],
      [2, 1, 2, [2, 3]],
      [3, 1, 2, [5]],
    ]);
    expect([got.next, got.more, got.chapter, got.chapters]).toEqual([[4, 6], 0, 2, 4]);
  });

  it('nothing done, and all done', () => {
    expect(rows([], 0).next).toEqual([1, 2, 3]);
    expect(rows([], 0).more).toBe(3);
    const all = rows(
      steps.map((s) => s.id),
      -1,
    );
    expect([all.rows.length, all.next, all.more, all.chapter]).toEqual([4, [], 0, 0]);
  });

  it('folds each full ten before yours on a long road, never more than 21 rows', () => {
    const at = (here: number) =>
      journeyRows(
        ARABIC_ROAD,
        ARABIC_ROAD_CHAPTERS,
        (s) => here < 0 || ARABIC_ROAD.indexOf(s) < here,
        here,
      ).rows;
    const names = (here: number) =>
      at(here).map((r) => ('chapters' in r ? r.chapters.length : r.number));
    expect(names(140)).toEqual([10, 10, 10, 10, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50]);
    expect(names(-1)).toEqual([...Array<number>(12).fill(10), 121, 122, 123, 124, 125, 126]);
    for (let here = -1; here < ARABIC_ROAD.length; here++)
      expect(at(here).length).toBeLessThanOrEqual(21);
  });
});
