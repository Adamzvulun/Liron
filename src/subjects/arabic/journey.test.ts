import { describe, expect, it } from 'vitest';
import { arabicAgain } from './journey.tsx';
import { ARABIC_ROAD } from './road.ts';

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
