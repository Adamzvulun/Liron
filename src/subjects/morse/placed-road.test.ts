// The road, the journey and the Codebook of a placed player (#1548).
import { describe, expect, it } from 'vitest';
import { standingLine, type RoadContext } from '../../core/road/road.ts';
import { MORSE_CHARS } from './code.ts';
import { morseJourney } from './journey.tsx';
import { NEW_PROGRESS, parseProgress, place, startOver } from './lesson/progress.ts';
import { MORSE_ROAD, morseDone, morseRoad, morseSeed } from './road.ts';
import { wordsOpen } from './words/drill.ts';

const ctx: RoadContext = { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 };
const KOCH = MORSE_CHARS.map((c) => c.char);
const step = (id: string) => MORSE_ROAD.find((s) => s.id === id) as (typeof MORSE_ROAD)[number];
const stands = (known: number) => morseRoad(place(NEW_PROGRESS, known), ctx).position?.step.id;

describe('the road of a placed player', () => {
  it('goes on from the lesson they were put at, not from chapter 1', () => {
    expect(stands(0)).toBe('first-sounds');
    // The lamp of the next letter is lit already, as at any lesson: the step after it is next.
    for (const known of [2, 8, 9, 16]) {
      const lit = MORSE_ROAD.findIndex((s) => s.id === `lamp:${KOCH[known]}`);
      expect(stands(known), String(known)).toBe(MORSE_ROAD[lit + 1]?.id);
    }
    expect(stands(KOCH.length)).toBe('trial:5');
  });

  it('counts every step before the start as done, and none for a player never placed', () => {
    for (let known = 3; known < KOCH.length; known++) {
      const p = place(NEW_PROGRESS, known);
      const start = MORSE_ROAD.findIndex((s) => s.id === `lamp:${KOCH[known]}`);
      expect(start, KOCH[known]).toBeGreaterThan(0);
      expect(MORSE_ROAD.slice(0, start).every((s) => morseDone(s, p))).toBe(true);
    }
    const walked = parseProgress({ unlocked: 17 });
    expect(morseDone(step('trial:1'), walked)).toBe(false);
  });

  it('claims nothing that wasn’t done, and offers the first skipped trial only', () => {
    const data = morseJourney(place(NEW_PROGRESS, 16));
    for (const id of ['first-sounds', 'lamp:U', 'warm-key', 'trial:1', 'trial:2'])
      expect(data.skipped?.(step(id)), id).toBe(true);
    expect(data.skipped?.(step(`lamp:${KOCH[16]}`))).toBe(false);
    expect([data.face?.(step('trial:1')), data.face?.(step('trial:2'))]).toEqual([
      'skipped',
      undefined,
    ]);
    // Neither is played as practice: that would save nothing.
    expect([data.again(step('trial:1')), data.again(step('trial:2'))]).toEqual([null, null]);
  });

  it('the lamp they were put at isn’t “again” until the next one is lit', () => {
    const lamp = step(`lamp:${KOCH[16]}`);
    const unplayed = (unlocked: number) => morseJourney({ unlocked, placed: 16 }).unplayed?.(lamp);
    expect([unplayed(17), unplayed(18)]).toEqual([true, false]);
  });

  it('a skipped step since done is no longer skipped, and the next trial is faced', () => {
    const p = { ...place(NEW_PROGRESS, 16), trials: [1], sending: { drills: 1, ditMs: null } };
    const data = morseJourney(p);
    expect(data.skipped?.(step('trial:1'))).toBe(false);
    expect(data.skipped?.(step('warm-key'))).toBe(false);
    expect(data.again(step('trial:1'))).toHaveProperty('render');
    expect(data.face?.(step('trial:2'))).toBe('skipped');
  });

  it('opens the Codebook past chapter 1, and starting over takes it away from nobody who used it', () => {
    expect(wordsOpen(place(NEW_PROGRESS, 7))).toBe(false);
    const p = place(NEW_PROGRESS, 8);
    expect(wordsOpen(p)).toBe(true);
    expect(wordsOpen(startOver(p))).toBe(false);
    expect(wordsOpen(startOver({ ...p, words: { rounds: 1, best: 3 } }))).toBe(true);
  });
});

describe('a placed player at the road’s end (#1549)', () => {
  const done = parseProgress(morseSeed(MORSE_ROAD.length));
  it('isn’t told every step was walked; a player never placed still is', () => {
    expect(standingLine(morseRoad(done, ctx))).toBe(`All ${MORSE_ROAD.length} steps walked`);
    expect(standingLine(morseRoad({ ...done, placed: 16 }, ctx))).toBe('The end of the road');
  });
});
