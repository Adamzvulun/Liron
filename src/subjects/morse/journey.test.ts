import { describe, expect, it } from 'vitest';
import { morseAgain } from './journey.tsx';
import { MORSE_ROAD } from './road.ts';

describe('which finished steps the journey opens again (#1532)', () => {
  it('rooms that repeat say visit; what only counts has no button yet; a rank never', () => {
    const without = MORSE_ROAD.filter((s) => morseAgain(s) === null).map((s) => s.id);
    const visit = MORSE_ROAD.filter((s) => morseAgain(s) === 'visit').map((s) => s.id);
    expect(without.length + visit.length).toBe(MORSE_ROAD.length);
    expect(visit).toEqual(expect.arrayContaining(['warm-key', 'lamp-fades', 'logbook-words']));
    expect(visit).toEqual(expect.arrayContaining(['first-on-air', 'forty-winters']));
    expect(without).toEqual(expect.arrayContaining(['first-sounds', 'lamp:U', 'trial:1']));
    expect(without).toEqual(expect.arrayContaining(['lamp-signal', 'rank-listener']));
  });
});
