import { describe, expect, it } from 'vitest';
import { shapes } from '../../../core/hall/layout.ts';
import { HOME, roomOf } from './rooms.ts';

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
