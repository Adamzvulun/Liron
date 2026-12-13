import { describe, expect, it } from 'vitest';
import { seedTo, walk, type RoadContext } from '../src/core/road/road.ts';
import { ARABIC_ROAD, arabicRoad, arabicRules, arabicSeed } from '../src/subjects/arabic/road.ts';
import { parseProgress as parseArabic } from '../src/subjects/arabic/progress.ts';
import { MORSE_ROAD, morseRules, morseSeed } from '../src/subjects/morse/road.ts';
import { parseProgress as parseMorse } from '../src/subjects/morse/lesson/progress.ts';

const ctx = (licensee: boolean): RoadContext => ({
  today: '2027-03-10',
  partner: 'ready',
  licensee,
  due: 0,
});

describe('Unlock everything (#859)', () => {
  it('leaves both roads finished, from the serialized seed the tab saves', () => {
    const m = walk(MORSE_ROAD, parseMorse(morseSeed(MORSE_ROAD.length)), morseRules, ctx(true));
    const a = walk(
      ARABIC_ROAD,
      parseArabic(arabicSeed(ARABIC_ROAD.length)),
      arabicRules,
      ctx(true),
    );
    expect(m.position).toBe(-1);
    expect(a.position).toBe(-1);
  });
  it('sends back to the start: nothing done', () => {
    expect(walk(MORSE_ROAD, parseMorse(morseSeed(0)), morseRules, ctx(true)).position).toBe(0);
    expect(walk(ARABIC_ROAD, parseArabic(arabicSeed(0)), arabicRules, ctx(true)).position).toBe(0);
  });
});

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
