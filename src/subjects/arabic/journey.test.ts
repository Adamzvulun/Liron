import { journeyRows, rowsHolding } from '../../core/road/journey.ts';
import { describe, expect, it } from 'vitest';
import { arabicAgain } from './journey.tsx';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS } from './road.ts';

describe('which finished steps the journey opens again (#1532)', () => {
  it('rooms that repeat say visit; what only counts has no button yet; a rank never', () => {
    const without = ARABIC_ROAD.filter((s) => arabicAgain(s) === null).map((s) => s.id);
    const visit = ARABIC_ROAD.filter((s) => arabicAgain(s) === 'visit').map((s) => s.id);
    expect(without.length + visit.length).toBe(ARABIC_ROAD.length);
    expect(visit).toEqual(expect.arrayContaining(['the-slate', 'the-fountain', 'the-storyteller']));
    expect(visit).toEqual(expect.arrayContaining(['in-hassans-voice', 'stranger-at-the-gate']));
    expect(visit).toEqual(expect.arrayContaining(['sit-with-salim', 'innkeepers-table']));
    expect(without).toEqual(expect.arrayContaining(['a-few-letters', 'lesson:1', 'trial:1']));
    expect(without).toEqual(expect.arrayContaining(['at-the-door', 'the-echo-well', 'pass:2']));
    expect(without).toContain('rank-guest');
  });
});

describe('a long road on the journey (#1532)', () => {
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

  it('opens the ten and the chapter that hold a step, once they have folded (#1532)', () => {
    const { rows } = journeyRows(ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, () => true, -1);
    const keys = rowsHolding(rows, 140);
    expect(keys).toEqual(['t41', 'c50']);
    expect(rowsHolding(rows, -1)).toEqual([]);
  });
});
