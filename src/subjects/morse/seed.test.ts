import { describe, expect, it } from 'vitest';
import { seedTo, walk, type RoadContext } from '../../core/road/road.ts';
import { NEW_PROGRESS, parseProgress, type MorseProgress } from './lesson/progress.ts';
import { MORSE_ROAD, morseDone, morseRoad, morseSeed, morseRules } from './road.ts';

const ctx: RoadContext = { today: '2026-11-16', partner: 'ready', licensee: true, due: 0 };
const seed = (n: number) => seedTo(MORSE_ROAD, morseRules, n, NEW_PROGRESS);

describe('seeding the Morse road (#855)', () => {
  it.each(MORSE_ROAD.map((s, n) => [n, s.id] as const))(
    'step %i (%s): you stand there, it is open, nothing from it on is done',
    (n) => {
      const p = seed(n);
      expect(walk(MORSE_ROAD, p, morseRules, ctx).position).toBe(n);
      const step = MORSE_ROAD[n];
      if (!step) throw new Error('no step');
      // Morse has no day-bound steps (waiting is always null), so every step must be open.
      expect(morseRules.open(step, p)).toBe(true);
      for (const later of MORSE_ROAD.slice(n)) expect(morseDone(later, p), later.id).toBe(false);
      // The seed survives the stored shape and the subject's own loader.
      const back: MorseProgress = parseProgress(morseSeed(n));
      expect(back).toEqual(p);
      expect(morseRoad(morseSeed(n), ctx).position?.index).toBe(n);
    },
  );

  it('seedTo(length) finishes the road', () => {
    const p = seed(MORSE_ROAD.length);
    expect(walk(MORSE_ROAD, p, morseRules, ctx).position).toBe(-1);
    expect(morseRoad(morseSeed(MORSE_ROAD.length), ctx).position).toBeNull();
  });

  it('seeding twice, or from a seeded state, changes nothing more', () => {
    const p = seed(30);
    expect(seedTo(MORSE_ROAD, morseRules, 30, p)).toEqual(p);
  });

  it('does not change the progress it starts from', () => {
    const before = JSON.stringify(NEW_PROGRESS);
    seed(MORSE_ROAD.length);
    expect(JSON.stringify(NEW_PROGRESS)).toBe(before);
  });

  it('throws for a step without a complete rule', () => {
    const bare = { ...morseRules, complete: undefined };
    expect(() => seedTo(MORSE_ROAD, bare, 1, NEW_PROGRESS)).toThrow(/no complete rule/);
    // Steps before n only: n = 0 needs none.
    expect(seedTo(MORSE_ROAD, bare, 0, NEW_PROGRESS)).toBe(NEW_PROGRESS);
  });
});
