import { describe, expect, it } from 'vitest';
import { everyRow } from '../../core/everyRow.fixture.ts';
import { seedTo, walk, type RoadContext } from '../../core/road/road.ts';
import { NEW_PROGRESS, parseProgress } from './lesson/progress.ts';
import { MORSE_ROAD, morseDone, morseRoad, morseSeed, morseRules } from './road.ts';

const ctx: RoadContext = { today: '2026-11-16', partner: 'ready', licensee: true, due: 0 };
const seed = (n: number) => seedTo(MORSE_ROAD, morseRules, n, NEW_PROGRESS);
// The same, walked once: each seed is one step on from the one before.
const walked = [NEW_PROGRESS];
const seedWalked = (n: number) => {
  for (const step of MORSE_ROAD.slice(walked.length - 1, n))
    walked.push(seedTo([step], morseRules, 1, walked.at(-1) ?? NEW_PROGRESS));
  return walked[n] ?? NEW_PROGRESS;
};
// Where morseSeed (seeded from the start) is held against the walked seed.
const FROM_SCRATCH = [0, MORSE_ROAD.length >> 1, MORSE_ROAD.length - 1];

describe('seeding the Morse road (#855)', () => {
  it(
    'each step: you stand there, it is open, nothing from it on is done',
    () =>
      everyRow(
        MORSE_ROAD.map((s, n) => [n, s.id] as const),
        ([n, id]) => `step ${n} (${id})`,
        ([n], row) => {
          const p = seedWalked(n);
          expect.soft(walk(MORSE_ROAD, p, morseRules, ctx).position, row).toBe(n);
          const step = MORSE_ROAD[n];
          if (!step) throw new Error('no step');
          // Morse has no day-bound steps (waiting is always null), so every step must be open.
          expect.soft(morseRules.open(step, p), row).toBe(true);
          for (const later of MORSE_ROAD.slice(n))
            expect.soft(morseDone(later, p), `${row}: ${later.id}`).toBe(false);
          // The seed survives the stored shape and the subject's own loader.
          const stored: unknown = JSON.parse(JSON.stringify(p));
          if (FROM_SCRATCH.includes(n)) expect.soft(morseSeed(n), row).toEqual(stored);
          expect.soft(parseProgress(stored), row).toEqual(p);
          expect.soft(morseRoad(stored, ctx).position?.index, row).toBe(n);
        },
      ),
    20_000,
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
