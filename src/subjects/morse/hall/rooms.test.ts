import { describe, expect, it } from 'vitest';
import places from '../../../assets/places/places.json';
import { pictureSources } from '../../../core/places/pictures.ts';
import { HALL_DOOR } from '../../../core/road/road.ts';
import { MORSE_DOORS, MORSE_ROAD, morseRoad, morseSeed } from '../road.ts';
import { HOME, pictureOf, roomOf } from './rooms.ts';

describe('the tower’s two rooms (#1005)', () => {
  it('has a room for every door the road can point to', () => {
    for (const door of MORSE_DOORS)
      expect(roomOf(door), door).toEqual(door === HALL_DOOR ? undefined : expect.any(String));
    expect(roomOf('trial')).toBe('ground');
    expect(roomOf('lamp')).toBe('lamp');
  });

  it('keeps every next-step line to what the bar at the bottom holds', () => {
    const lines = MORSE_ROAD.map((s) => s.invite);
    // Past the end, the line is the night's practice: a month of them.
    for (let day = 1; day <= 30; day++) {
      const { now } = morseRoad(morseSeed(MORSE_ROAD.length), {
        today: `2027-01-${String(day).padStart(2, '0')}`,
        partner: 'ready',
        licensee: true,
        due: 0,
      });
      lines.push(now.kind === 'step' ? now.step.invite : now.line);
    }
    expect(lines.filter((line) => line.length > 80)).toEqual([]);
  });
});

describe('the picture behind each station (#1043)', () => {
  it('names a picture that exists, for a computer and a phone', () => {
    for (const door of Object.keys(HOME)) {
      // Asserted first: reading a place that isn't there throws, which says nothing.
      expect(Object.keys(places), door).toContain(pictureOf(door));
      const { src, tall } = pictureSources(pictureOf(door));
      expect(src, door).toMatch(/\.avif$/);
      expect(tall, door).toMatch(/\.avif$/);
    }
    expect(Object.fromEntries(Object.keys(HOME).map((d) => [d, pictureOf(d)]))).toEqual({
      koch: 'desk',
      recognition: 'desk',
      trial: 'ground',
      sending: 'desk',
      lamp: 'desk',
      wire: 'desk',
      words: 'desk',
      watch: 'desk',
      far: 'radio',
      radio: 'radio',
      beacon: 'radio',
    });
  });
});
