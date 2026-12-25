import { describe, expect, it } from 'vitest';
import { seedTo, type RoadContext } from '../src/core/road/road.ts';
import { ARABIC_ROAD, arabicRoad, arabicRules, arabicSeed } from '../src/subjects/arabic/road.ts';
import { parseProgress as parseArabic } from '../src/subjects/arabic/progress.ts';

const ctx = (licensee: boolean): RoadContext => ({
  today: '2027-03-10',
  partner: 'ready',
  licensee,
  due: 0,
});

// "Unlock everything" and back to the start (#859) are checked in each subject's seed.test.ts.

describe('putting a content licensee at a deck step', () => {
  const at = ARABIC_ROAD.findIndex((s) => s.needs === 'deck');
  it('has a deck step to test with', () => expect(at).toBeGreaterThan(0));
  it('opens that step, not the “no deck” wait', () => {
    const w = arabicRoad(arabicSeed(at), ctx(true));
    expect(w.position?.index).toBe(at);
    expect(w.now).toMatchObject({ kind: 'step', index: at });
    expect(w.waiting).toBeUndefined();
  });
  it('the same seed waits for an account without the deck', () => {
    expect(arabicRoad(arabicSeed(at), ctx(false)).waiting?.reason).toBe('deck');
  });
  it('seedTo agrees with the saved seed', () => {
    expect(parseArabic(arabicSeed(at))).toEqual(
      seedTo(ARABIC_ROAD, arabicRules, at, parseArabic(arabicSeed(0))),
    );
  });
});
