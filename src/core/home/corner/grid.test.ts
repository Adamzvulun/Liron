import { describe, expect, it } from 'vitest';
import { FURNITURE_PIECES, isFloor, ROOM, STARTER_PIECES, type PieceDef } from '../layout.ts';
import { BAD, EXTRA, GOOD, ROOF_BAD, ROOF_GOOD } from '../layouts.fixture.ts';
import {
  behind,
  cellAt,
  COLS,
  drawOrder,
  floorPoint,
  HALF_H,
  HALF_W,
  ROWS,
  type Footprint,
} from './grid.ts';
import { ROOM_BOX } from './pictures.ts';

const squares = Array.from({ length: COLS * ROWS }, (_, i) => [i % COLS, Math.floor(i / COLS)]);

describe('the corner grid', () => {
  it('turns each of the 234 squares into a point and back', () => {
    // 18 × 13, the plan’s own numbers (#1294).
    expect([COLS, ROWS]).toEqual([18, 13]);
    expect(squares).toHaveLength(234);
    for (const [c = 0, r = 0] of squares) {
      expect(cellAt(...floorPoint(c + 0.5, r + 0.5))).toEqual([c, r]);
      // Just inside each of the diamond's four corners.
      for (const [u, v] of [
        [0.01, 0.01],
        [0.99, 0.01],
        [0.99, 0.99],
        [0.01, 0.99],
      ] as const)
        expect(cellAt(...floorPoint(c + u, r + v))).toEqual([c, r]);
    }
  });

  it('finds no square off the floor', () => {
    for (const [c, r] of [
      [-0.1, 5],
      [COLS + 0.1, 5],
      [5, -0.1],
      [5, ROWS + 0.1],
    ] as const)
      expect(cellAt(...floorPoint(c, r))).toBeNull();
  });

  it('keeps every square of today’s 12 × 5 at its number', () => {
    expect([ROOM.cols, ROOM.rows]).toEqual([12, 5]);
    for (let c = 0; c < ROOM.cols; c++)
      for (let r = 0; r < ROOM.rows; r++)
        expect(cellAt(...floorPoint(c + 0.5, r + 0.5))).toEqual([c, r]);
  });

  it('is seen from the corner: diamonds twice as wide as high, the floor on the picture', () => {
    expect(HALF_W).toBeCloseTo(55.19, 2);
    const [x, y] = floorPoint(0, 0);
    // The back corner stays where the smaller floors had it, so nothing saved moves.
    expect(x).toBeCloseTo(805.6, 0);
    expect(y).toBeCloseTo(293.8, 0);
    expect(floorPoint(1, 0)).toEqual([x + HALF_W, y + HALF_H]);
    expect(floorPoint(0, 1)).toEqual([x - HALF_W, y + HALF_H]);
    for (const [px, py] of [
      floorPoint(0, 0),
      floorPoint(COLS, 0),
      floorPoint(0, ROWS),
      floorPoint(COLS, ROWS),
    ]) {
      const [left, top, width, height] = ROOM_BOX;
      expect(px).toBeGreaterThan(left);
      expect(px).toBeLessThan(left + width);
      expect(py).toBeGreaterThan(top);
      expect(py).toBeLessThan(top + height);
    }
  });
});

type Named = Footprint & { id: string };
const piece = (id: string, c: number, r: number, w = 1, d = 1, flat = false): Named => ({
  id,
  at: [c, r],
  size: [w, d],
  flat,
});
/** The order, whichever way round the pieces are given. */
const order = (...pieces: Named[]) => {
  const ids = drawOrder(pieces).map((p) => p.id);
  expect(drawOrder([...pieces].reverse()).map((p) => p.id)).toEqual(ids);
  return ids;
};
/** Every "a before b" is kept, so there was no ring. */
const expectKept = (pieces: readonly Footprint[]) => {
  const out = drawOrder(pieces);
  expect(out).toHaveLength(pieces.length);
  out.forEach((a, i) => {
    for (const b of out.slice(i + 1)) if (!!a.flat === !!b.flat) expect(behind(b, a)).toBe(false);
  });
};

describe('the order of drawing', () => {
  it('draws a long bench before what stands in front of its far end, and after what is behind', () => {
    // By their middles alone the bench is the nearer of each pair.
    expect(order(piece('bench', 0, 2, 6, 1), piece('front', 0, 3))).toEqual(['bench', 'front']);
    expect(order(piece('bench', 2, 0, 1, 6), piece('front', 3, 0))).toEqual(['bench', 'front']);
    expect(order(piece('bench', 0, 3, 6, 1), piece('back', 5, 2))).toEqual(['back', 'bench']);
  });

  it('draws a rug under everything, even what stands behind it', () => {
    expect(
      order(piece('chair', 1, 1), piece('rug', 3, 3, 3, 2, true), piece('on it', 4, 3)),
    ).toEqual(['rug', 'chair', 'on it']);
  });

  it('draws two pieces side by side from the wall outward', () => {
    expect(order(piece('b', 3, 2), piece('a', 2, 2))).toEqual(['a', 'b']);
    expect(order(piece('b', 2, 3), piece('a', 2, 2))).toEqual(['a', 'b']);
  });

  it('draws pieces of one depth, neither behind the other, the same way round', () => {
    expect(order(piece('b', 3, 2), piece('a', 2, 3))).toEqual(['a', 'b']);
  });

  it('has nothing to order in an empty room, and keeps a piece someone stands on', () => {
    expect(drawOrder([])).toEqual([]);
    expect(drawOrder([piece('chair', 2, 2), piece('sitter', 2, 2)])).toHaveLength(2);
  });

  it('has no ring in any layout of the fixtures', () => {
    const defs = new Map<string, PieceDef>(
      [...STARTER_PIECES, ...FURNITURE_PIECES, ...EXTRA].map((d) => [d.id, d]),
    );
    for (const { layout } of [...GOOD, ...BAD, ...ROOF_GOOD, ...ROOF_BAD])
      expectKept(
        layout.pieces.flatMap((p) => {
          const def = defs.get(p.id);
          return def && isFloor(p) ? [{ ...p, size: def.size, flat: def.place === 'rug' }] : [];
        }),
      );
  });

  it('has no ring in full rooms of long pieces', () => {
    let seed = 1;
    const roll = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let room = 0; room < 300; room++) {
      const taken = new Set<string>();
      const pieces: Footprint[] = [];
      for (let i = 0; i < 60; i++) {
        const w = 1 + roll(6);
        const d = w > 1 ? 1 : 1 + roll(6);
        const c = roll(COLS - w + 1);
        const r = roll(ROWS - d + 1);
        const cells = Array.from(
          { length: w * d },
          (_, k) => `${c + (k % w)},${r + ((k / w) | 0)}`,
        );
        if (cells.some((k) => taken.has(k))) continue;
        cells.forEach((k) => taken.add(k));
        pieces.push({ at: [c, r], size: [w, d] });
      }
      expectKept(pieces);
    }
  });
});
