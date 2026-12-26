// The road, the journey and the way a placed player is carried along them (#1550).
import { describe, expect, it } from 'vitest';
import type { RoadStep } from '../../core/road/road.ts';
import { arabicJourney } from './journey.tsx';
import { LESSON_COUNT } from './letters.ts';
import { NEW_PROGRESS, place } from './progress.ts';
import { ARABIC_ROAD, arabicDone, arabicRoad } from './road.ts';

const CTX = { today: '2026-12-26', partner: 'ready', licensee: true, due: 0 } as const;
const journey = arabicJourney({ partner: 'ready', licensee: true });
const step = (id: string) => ARABIC_ROAD.find((s) => s.id === id) as RoadStep;
const nextId = (known: number) => {
  const now = arabicRoad(place(NEW_PROGRESS, known), CTX).now;
  return now.kind === 'step' ? now.step.id : undefined;
};

describe('a placed player’s road', () => {
  it('goes on from their part', () => {
    expect(nextId(0)).toBe(arabicRoad(NEW_PROGRESS, CTX).position?.step.id);
    expect(nextId(3)).toBe('lesson:4');
    expect(nextId(LESSON_COUNT)).toBe('pass:2');
    expect(nextId(LESSON_COUNT + 3)).toBe('pass:5');
  });

  it('claims nothing that wasn’t done, and gives no button that counts it again', () => {
    const data = journey(place(NEW_PROGRESS, LESSON_COUNT + 1));
    for (const id of ['lesson:1', 'trial:1', 'pass:2', 'trial:2']) {
      expect(data.skipped?.(step(id))).toBe(true);
      expect(arabicDone(step(id), place(NEW_PROGRESS, LESSON_COUNT + 1))).toBe(true);
    }
    expect(data.skipped?.(step('pass:3'))).toBe(false);
    expect(data.again(step('trial:1'))).toBeNull();
    expect(data.again(step('trial:2'))).toBeNull();
    expect(data.face?.(step('trial:1'))).toBe('skipped');
    expect(data.face?.(step('trial:2'))).toBeUndefined();
  });

  it('a passed skipped trial is no longer skipped, and the next has the button', () => {
    const p = { ...place(NEW_PROGRESS, LESSON_COUNT + 1), guest: true };
    const data = journey(p);
    expect(data.skipped?.(step('trial:1'))).toBe(false);
    expect(data.face?.(step('trial:2'))).toBe('skipped');
  });

  it('never placed: nothing is skipped', () => {
    const data = journey(NEW_PROGRESS);
    expect(ARABIC_ROAD.some((s) => data.skipped?.(s))).toBe(false);
  });
});
