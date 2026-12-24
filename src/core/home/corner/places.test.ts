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
const { cols, rows } = GRIDS.roof;
const far: [number, number] = [cols - 1, rows - 1];
const chair = { id: 'home-chair', at: far, facing: 'right' as const };
const layout: Layout = { ...ROOF_STARTER, pieces: [chair] };

describe('the roof’s squares (#1027)', () => {
  it('are the house’s, larger than content’s, and the way in is its hatch', () => {
    expect(grid).toEqual(GRIDS.home);
    expect(cols > ROOF.cols && rows > ROOF.rows).toBe(true);
    expect(PLACES?.roof.door).toEqual(ROOF.door);
  });

  it('end at its own edges, for a tap and for a walk', () => {
    expect(cellAt(...floorPoint(cols - 0.5, rows - 0.5), grid)).toEqual(far);
    expect(cellAt(...floorPoint(cols + 0.5, 2.5), grid)).toBeNull();
    expect(cellAt(...floorPoint(2.5, rows + 0.5), grid)).toBeNull();
    const open = walkable(ROOF_STARTER, grid);
    expect([open(...far), open(cols, rows - 1), open(cols - 1, rows)]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('give a piece at the far corner only squares on the roof to use it from', () => {
    const def = DEFS.get(chair.id);
    if (!def) throw new Error('no chair');
    const stands = standsFor(chair, def, blockedCells(layout, DEFS), grid).map((s) => s.cell);
    expect(stands.sort()).toEqual([
      [cols - 2, rows - 1],
      [cols - 1, rows - 2],
    ]);
    expect(besideIn(layout, [cols - 2, rows - 1], [1, 0], grid)).toBe(chair.id);
  });

  it('say a sitter is on the roof, on their own square', () => {
    expect(cornerStanding([11, 3], null, 'roof')).toEqual({
      room: 'roof',
      at: [11, 3],
      seat: null,
    });
  });
});
