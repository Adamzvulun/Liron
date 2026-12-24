import { describe, expect, it } from 'vitest';
import places from '../../../assets/places/places.json';
import { pictureSources } from '../../../core/places/pictures.ts';
import { shapes } from '../../../core/hall/layout.ts';
import { HOME, pictureOf, roomOf } from './rooms.ts';

describe('which room each door of the inn is in (#1008)', () => {
  it('has a point for every station in the room it names', () => {
    for (const [door, point] of Object.entries(HOME)) {
      const room = roomOf(door);
      expect(room, door).toBeDefined();
      for (const picture of Object.values(shapes(room ?? 'court')))
        expect(Object.keys(picture.stations), `${door} in ${room}`).toContain(point);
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
    for (const door of Object.keys(HOME)) {
      // Asserted first: reading a place that isn't there throws, which says nothing.
      expect(Object.keys(places), door).toContain(pictureOf(door));
      const { src, tall } = pictureSources(pictureOf(door));
      expect(src, door).toMatch(/\.avif$/);
      expect(tall, door).toMatch(/\.avif$/);
    }
    expect(Object.fromEntries(Object.keys(HOME).map((d) => [d, pictureOf(d)]))).toEqual({
      lesson: 'court',
      write: 'court',
      listen: 'court',
      echo: 'court',
      trial: 'court',
      gate: 'inn-table',
      phrases: 'common',
      read: 'common',
      words: 'inn-table',
      chat: 'inn-table',
      regular: 'inn-table',
      song: 'inn-table',
    });
  });
});
