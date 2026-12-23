import { describe, expect, it } from 'vitest';
import { ROOM } from '../layout.ts';
import { floorPoint } from './grid.ts';
import { WALL_PLACES, wallPoint } from './walls.ts';

describe('the six wall places on two walls (#1015)', () => {
  it('keeps each one’s number and side', () => {
    expect(Object.keys(WALL_PLACES).map(Number)).toEqual(ROOM.slots.map((s) => s.slot));
    for (const { slot, zone } of ROOM.slots) expect(WALL_PLACES[slot]?.wall).toBe(zone);
  });

  it('keeps the order along the screen, and neighbors stay neighbors', () => {
    const xs = ROOM.slots.map((s) => wallPoint(s.slot)?.[0] ?? NaN);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    for (const side of ['left', 'right'] as const) {
      const squares = Object.values(WALL_PLACES)
        .filter((p) => p.wall === side)
        .map((p) => p.square);
      expect(Math.max(...squares) - Math.min(...squares)).toBe(2);
    }
  });

  it('leaves the door’s row and the window’s columns clear', () => {
    for (const p of Object.values(WALL_PLACES))
      expect(p.wall === 'left' ? [3, 4, 5] : [4, 5, 6, 7, 8]).not.toContain(p.square);
  });

  it('hangs above its square of the wall', () => {
    const [x = 0, y = 0] = wallPoint(4) ?? [];
    expect(x).toBe(floorPoint(10.5, 0)[0]);
    expect(y).toBeLessThan(floorPoint(10.5, 0)[1]);
    expect(wallPoint(9)).toBeNull();
  });
});
