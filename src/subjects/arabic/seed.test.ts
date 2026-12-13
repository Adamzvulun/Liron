import { describe, expect, it } from 'vitest';
import { seedTo, walk, type RoadContext } from '../../core/road/road.ts';
import { NEW_PROGRESS, parseProgress } from './progress.ts';
import { ARABIC_ROAD, arabicDone, arabicRoad, arabicRules, arabicSeed } from './road.ts';

// The realistic ctx for a step that waits on the deck or the day: a licensee, the partner ready,
// nothing due. No special cases: a seed has streak 0, so no step waits for "tomorrow".
const ctx: RoadContext = { today: '2026-11-16', partner: 'ready', licensee: true, due: 0 };
const seed = (n: number) => seedTo(ARABIC_ROAD, arabicRules, n, NEW_PROGRESS);

describe('seeding the Arabic road (#856)', () => {
  it.each(ARABIC_ROAD.map((s, n) => [n, s.id] as const))(
    'step %i (%s): you stand there, it is open, nothing from it on is done',
    (n) => {
      const p = seed(n);
      expect(walk(ARABIC_ROAD, p, arabicRules, ctx).position).toBe(n);
      const step = ARABIC_ROAD[n];
      if (!step) throw new Error('no step');
      expect(arabicRules.open(step, p)).toBe(true);
      expect(arabicRules.waiting(step, p, ctx)).toBeNull();
      for (const later of ARABIC_ROAD.slice(n)) expect(arabicDone(later, p), later.id).toBe(false);
      // The seed survives the stored shape and the subject's own loader.
      expect(parseProgress(arabicSeed(n))).toEqual(p);
      expect(arabicRoad(arabicSeed(n), ctx).position?.index).toBe(n);
    },
  );

  it('seedTo(length) finishes the road', () => {
    const p = seed(ARABIC_ROAD.length);
    expect(walk(ARABIC_ROAD, p, arabicRules, ctx).position).toBe(-1);
    expect(parseProgress(arabicSeed(ARABIC_ROAD.length))).toEqual(p);
    expect(arabicRoad(arabicSeed(ARABIC_ROAD.length), ctx).position).toBeNull();
  });

  it('seeding from a seeded state changes nothing more', () => {
    const p = seed(60);
    expect(seedTo(ARABIC_ROAD, arabicRules, 60, p)).toEqual(p);
  });

  it('does not change the progress it starts from', () => {
    const before = JSON.stringify(NEW_PROGRESS);
    seed(ARABIC_ROAD.length);
    expect(JSON.stringify(NEW_PROGRESS)).toBe(before);
  });
});
