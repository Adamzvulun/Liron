import { describe, expect, it } from 'vitest';
import { DOOR_NAMES as INN } from '../src/subjects/arabic/hall/rooms.ts';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS } from '../src/subjects/arabic/road.ts';
import { DOOR_NAMES as TOWER } from '../src/subjects/morse/hall/rooms.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS } from '../src/subjects/morse/road.ts';

// Where a message says it was sent from (#1555).
describe('where a message says it is from', () => {
  it.each([
    ['Signal Tower', MORSE_ROAD, MORSE_ROAD_CHAPTERS, TOWER],
    ['Caravanserai', ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, INN],
  ])('every %s step, chapter and door fits the database’s 60', (place, steps, chapters, doors) => {
    expect(Object.values(doors ?? {}), 'the doors have names').not.toEqual([]);
    const last = Math.max(...steps.map((s) => s.chapter));
    const all = [
      ...steps.map((s) => `${place}, chapter ${s.chapter}, ${s.title}`),
      ...chapters.map((c) => `${place}, chapter ${c.number}, ${c.title}`),
      ...Object.values(doors).map((name) => `${place}, chapter ${last}, ${name}`),
    ];
    expect(all.filter((words) => words.length > 60)).toEqual([]);
  });
});
