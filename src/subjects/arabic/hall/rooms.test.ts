import { describe, expect, it } from 'vitest';
import { pictureSources } from '../../../core/places/pictures.ts';
import { onScreen } from '../../../core/hall/layout.ts';
import { HOME, pictureOf, roomOf } from './rooms.ts';

describe('which room each door of the inn is in (#1008)', () => {
  it('has a point for every station in the room it names', () => {
    for (const [door, point] of Object.entries(HOME)) {
      const room = roomOf(door);
      expect(room, door).toBeDefined();
      // A computer’s screen and a phone’s: each picture, with the points set by hand (#1914).
      for (const [width, height] of [
        [1280, 720],
        [390, 844],
      ] as const)
        expect(
          () => onScreen(room ?? 'court', point ?? '', width, height),
          `${door} in ${room}`,
        ).not.toThrow();
    }
  });

  it('puts the chapter’s trial at the gate and a regular’s at the table', () => {
    expect(roomOf('trial')).toBe('court');
    expect(roomOf('regular')).toBe('common');
    expect(roomOf('gate')).toBe('court');
    expect(roomOf('hall')).toBeUndefined();
  });
});

describe('the picture behind each station (#1043)', () => {
  it('names a picture that exists, for a computer and a phone', () => {
    expect(Object.fromEntries(Object.keys(HOME).map((d) => [d, pictureOf(d)]))).toEqual({
      lesson: 'court',
      entrance: 'court',
      write: 'court',
      listen: 'court',
      pairs: 'court',
      echo: 'court',
      skipped: 'court',
      trial: 'court',
      gate: 'inn-table',
      phrases: 'common',
      read: 'common',
      words: 'inn-table',
      chat: 'inn-table',
      regular: 'inn-table',
      song: 'inn-table',
    });
    for (const door of Object.keys(HOME)) {
      const { src, tall } = pictureSources(pictureOf(door));
      expect(src, door).toMatch(/\.avif$/);
      expect(tall, door).toMatch(/\.avif$/);
    }
  });
});
