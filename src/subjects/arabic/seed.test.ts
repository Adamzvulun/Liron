import { describe, expect, it } from 'vitest';
import { everyRow } from '../../core/everyRow.fixture.ts';
import { seedTo, walk, type RoadContext } from '../../core/road/road.ts';
import { OWN_SENTENCES } from './core/ownSentences.ts';
import { WORD_CHAPTERS } from './core/wordChapters.ts';
import { guestPage } from './finale/stranger.ts';
import { NEW_PROGRESS, parseProgress } from './progress.ts';
import { ARABIC_ROAD, arabicDone, arabicRoad, arabicRules, arabicSeed } from './road.ts';

// The realistic ctx for a step that waits on the deck or the day: a licensee, the partner ready,
// nothing due. No special cases: a seed has streak 0, so no step waits for "tomorrow".
const ctx: RoadContext = { today: '2026-11-16', partner: 'ready', licensee: true, due: 0 };
const seed = (n: number) => seedTo(ARABIC_ROAD, arabicRules, n, NEW_PROGRESS);
// The same, walked once: each seed is one step on from the one before. From the start every time
// redid the same steps hundreds of times.
const walked = [NEW_PROGRESS];
const seedWalked = (n: number) => {
  for (const step of ARABIC_ROAD.slice(walked.length - 1, n))
    walked.push(seedTo([step], arabicRules, 1, walked.at(-1) ?? NEW_PROGRESS));
  return walked[n] ?? NEW_PROGRESS;
};
// Where arabicSeed (seeded from the start) is held against the walked seed.
const FROM_SCRATCH = [0, ARABIC_ROAD.length >> 1, ARABIC_ROAD.length - 1];

describe('seeding the Arabic road (#856)', () => {
  // The word-count steps are done by the passes before them, as in play (chapter 34 meets 1,020
  // words), so a seed never stands on them and never has them undone: they are skipped, not forced.
  const COUNTED = ['a-thousand-words', 'two-thousand-words'];
  it(
    'each step: you stand there, it is open, nothing from it on is done',
    () =>
      everyRow(
        ARABIC_ROAD.map((s, n) => [n, s.id] as const),
        ([n, id]) => `step ${n} (${id})`,
        ([n, id], row) => {
          const p = seedWalked(n);
          const expected = COUNTED.includes(id) ? n + 1 : n;
          expect.soft(walk(ARABIC_ROAD, p, arabicRules, ctx).position, row).toBe(expected);
          const step = ARABIC_ROAD[expected];
          if (!step) throw new Error('no step');
          expect.soft(arabicRules.open(step, p), row).toBe(true);
          expect.soft(arabicRules.waiting(step, p, ctx), row).toBeNull();
          for (const later of ARABIC_ROAD.slice(n))
            expect
              .soft(arabicDone(later, p) && !COUNTED.includes(later.id), `${row}: ${later.id}`)
              .toBe(false);
          // The seed survives the stored shape and the subject's own loader.
          const stored: unknown = JSON.parse(JSON.stringify(p));
          if (FROM_SCRATCH.includes(n)) expect.soft(arabicSeed(n), row).toEqual(stored);
          expect.soft(parseProgress(stored), row).toEqual(p);
          expect.soft(arabicRoad(stored, ctx).position?.index, row).toBe(expected);
        },
      ),
    20_000,
  );

  it('seedTo(length) finishes the road', () => {
    const p = seed(ARABIC_ROAD.length);
    expect(walk(ARABIC_ROAD, p, arabicRules, ctx).position).toBe(-1);
    expect(parseProgress(arabicSeed(ARABIC_ROAD.length))).toEqual(p);
    expect(arabicRoad(arabicSeed(ARABIC_ROAD.length), ctx).position).toBeNull();
  });

  it('a seeded word pass has met every word of its chapter and those before', () => {
    // One step at a time from the state before: seeding every pass from the start redid the
    // same steps hundreds of times (2.9 s of the 5 s limit; now well under it).
    let p = NEW_PROGRESS;
    let wc = 0;
    for (const step of ARABIC_ROAD) {
      p = seedTo([step], arabicRules, 1, p);
      if (!step.id.startsWith('pass:')) continue;
      wc++;
      const met = new Set(p.words.met);
      for (const c of WORD_CHAPTERS.slice(0, wc))
        for (const w of c.words) expect(met.has(w.deck), `${step.id} ${w.deck}`).toBe(true);
    }
    expect(p).toEqual(seed(ARABIC_ROAD.length));
  });

  it('the finished road has met words for the finale’s page', () => {
    const met = seed(ARABIC_ROAD.length).words.met;
    expect(guestPage(met, OWN_SENTENCES)).not.toBeNull();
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
