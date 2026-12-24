import { describe, expect, it } from 'vitest';
import { ROOM } from '../layout.ts';
import { floorPoint } from './grid.ts';
import { WALL_PLACES, wallPoint } from './walls.ts';

describe('the six wall places on two walls (#1015)', () => {
  it('keeps each one’s number, wall and square', () => {
    expect(
      Object.entries(WALL_PLACES).map(([slot, p]) => [Number(slot), p.wall, p.square]),
    ).toEqual([
      [0, 'left', 2],
      [1, 'left', 1],
      [2, 'left', 0],
      [3, 'right', 9],
      [4, 'right', 10],
      [5, 'right', 11],
    ]);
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
