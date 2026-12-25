import { describe, expect, it } from 'vitest';
import listing from '../../../assets/corner/roof.json';
import { isFloor, ROOF } from '../layout.ts';
import { ROOF_GOOD } from '../layouts.fixture.ts';
import { floorPoint, GRIDS } from './grid.ts';
import { roomScene } from './pictures.ts';
import { ROOF_BOX, ROOF_FLOOR_OUTLINE, ROOF_PICTURE } from './roof.ts';
import { wallPoint } from './walls.ts';

/** The picture is rounded to a tenth of a stage unit. */
const near = (seen: readonly number[] | undefined, want: readonly number[] | null) => {
  expect(want).not.toBeNull();
  expect(seen).toHaveLength(2);
  want?.forEach((n, i) => expect(seen?.[i]).toBeCloseTo(n, 0));
};

describe('the roof from the corner (#1027)', () => {
  it('draws its floor, hatch and wall places where the grid has them', () => {
    expect(GRIDS.roof).toEqual({ cols: 18, rows: 13 });
    const corners = [
      floorPoint(0, 0),
      floorPoint(GRIDS.roof.cols, 0),
      floorPoint(GRIDS.roof.cols, GRIDS.roof.rows),
      floorPoint(0, GRIDS.roof.rows),
    ];
    expect(listing.floor).toHaveLength(corners.length);
    corners.forEach((want, i) => near(listing.floor[i], want));
    expect(ROOF_FLOOR_OUTLINE).toBe(listing.floor.map((p) => p.join(',')).join(' '));
    expect(listing.hatch.at).toEqual(ROOF.door);
    near(listing.hatch.middle, floorPoint(ROOF.door[0] + 0.5, ROOF.door[1] + 0.5));
    expect(Object.keys(listing.slots)).toEqual(ROOF.slots.map((s) => String(s.slot)));
    for (const [slot, seen] of Object.entries(listing.slots)) near(seen, wallPoint(Number(slot)));
    expect(ROOF_PICTURE).toContain('roof');
    const [x, y, width, height] = ROOF_BOX;
    for (const [cx, cy] of corners) {
      expect(cx > x && cx < x + width && cy > y && cy < y + height).toBe(true);
    }
  });

  it.each(ROOF_GOOD)('$name: each piece stands on its own square of the floor', ({ layout }) => {
    const { hung, standing } = roomScene(layout);
    expect([...hung, ...standing].map((p) => p.id).sort()).toEqual(
      layout.pieces.map((p) => p.id).sort(),
    );
    for (const p of layout.pieces) {
      const drawn = [...hung, ...standing].find((d) => d.id === p.id);
      const [x = NaN, y = NaN, w = NaN, h = NaN] = drawn?.box ?? [];
      const [width = 0, depth = 0] = drawn?.size ?? [];
      if (isFloor(p)) {
        expect(drawn?.at).toEqual(p.at);
        expect(p.at[0] >= 0 && p.at[0] + width <= ROOF.cols).toBe(true);
        expect(p.at[1] >= 0 && p.at[1] + depth <= ROOF.rows).toBe(true);
      }
      const middle = isFloor(p)
        ? floorPoint(p.at[0] + width / 2, p.at[1] + depth / 2)
        : wallPoint(p.slot);
      // Its picture is over the middle of its squares, or of its wall place.
      const [mx, my] = middle ?? [NaN, NaN];
      expect(mx > x && mx < x + w && my > y - 1 && my < y + h + 1, p.id).toBe(true);
    }
  });
});
