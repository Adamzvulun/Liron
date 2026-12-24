import { describe, expect, it } from 'vitest';
import { blockedCells, ROOF, ROOF_STARTER, type Layout } from '../layout.ts';
import { DEFS } from '../uses.ts';
import { cornerStanding } from './friends.ts';
import { cellAt, floorPoint, GRIDS } from './grid.ts';
import { walkable } from './pictures.ts';
import { PLACES } from './places.ts';
import { besideIn, standsFor } from './use.ts';

// `?.`: on dev’s code there is no PLACES, and CI needs an assertion to fail there, not a crash.
const grid = PLACES?.roof.grid;
const chair = { id: 'home-chair', at: [11, 4] as [number, number], facing: 'right' as const };
const layout: Layout = { ...ROOF_STARTER, pieces: [chair] };

describe('the roof’s squares (#1027)', () => {
  it('are content’s 12 × 5, and the way in is its hatch', () => {
    expect(grid).toEqual({ cols: ROOF.cols, rows: ROOF.rows });
    expect(PLACES?.roof.door).toEqual(ROOF.door);
  });

  it('end at its own edges, for a tap and for a walk', () => {
    expect(cellAt(...floorPoint(11.5, 4.5), grid)).toEqual([11, 4]);
    expect(cellAt(...floorPoint(12.5, 2.5), grid)).toBeNull();
    expect(cellAt(...floorPoint(2.5, 5.5), grid)).toBeNull();
    const open = walkable(ROOF_STARTER, grid);
    expect([open(11, 4), open(12, 4), open(11, 5)]).toEqual([true, false, false]);
    // The house's own stay as they were.
    expect(cellAt(...floorPoint(12.5, 2.5))).toEqual([12, 2]);
    expect(GRIDS.home).toEqual({ cols: 14, rows: 10 });
  });

  it('give a piece at the far corner only squares on the roof to use it from', () => {
    const def = DEFS.get(chair.id);
    if (!def) throw new Error('no chair');
    const stands = standsFor(chair, def, blockedCells(layout, DEFS), grid).map((s) => s.cell);
    expect(stands.sort()).toEqual([
      [10, 4],
      [11, 3],
    ]);
    expect(besideIn(layout, [10, 4], [1, 0], grid)).toBe(chair.id);
  });

  it('say a sitter is on the roof, on their own square', () => {
    expect(cornerStanding([11, 3], null, 'roof')).toEqual({
      room: 'roof',
      at: [11, 3],
      seat: null,
    });
  });
});
