import { describe, expect, it } from 'vitest';
import { FURNITURE_PIECES, STARTER_PIECES, type Facing } from '../layout.ts';
import { inRoom } from '../live.ts';
import { onSeat, seatAll, sitAt, type Places } from './friends.ts';
import { floorPoint, GRIDS, HALF_W, type Pt } from './grid.ts';
import { withFigure } from './pictures.ts';
import { seatOn } from './use.ts';
import { UNIT } from './walk.ts';

describe('a friend in the corner room (#1026)', () => {
  it('is kept anywhere on its room’s floor, and never off it', () => {
    const at = (col: number, row: number, room: 'home' | 'roof' = 'home') => ({
      id: 'a',
      room,
      at: [col, row] as const,
      seat: null,
    });
    for (const room of ['home', 'roof'] as const) {
      const { cols, rows } = GRIDS[room];
      expect(inRoom(at(cols - 1, rows - 1, room)), room).toBe(true);
      expect(inRoom(at(cols, 0, room)), room).toBe(false);
      expect(inRoom(at(0, rows, room)), room).toBe(false);
    }
  });

  it('is drawn over a seat seen from the front, and behind one turned away', () => {
    const piece = { id: 'home-chair', box: [0, 0, 1, 1], at: [3, 4], size: [1, 1] };
    const order: (typeof piece | number)[] = [0, piece];
    onSeat(order as never, 0, 'home-chair', true);
    expect(order).toEqual([piece, 0]);
    onSeat(order as never, 0, 'home-chair', false);
    expect(order).toEqual([0, piece]);
  });

  it('keeps the nearer on top with sitters facing both ways', () => {
    const piece = (id: string) => ({ id, box: [0, 0, 1, 1], at: [3, 4], size: [1, 1] });
    const [bed, chair] = [piece('home:bed'), piece('home-chair')];
    const order = [0, 1, 2, bed, chair];
    seatAll(
      order as never,
      [
        { who: 0, id: 'home:bed', front: true, y: 2 },
        { who: 1, id: 'home-chair', front: false, y: 9 },
        { who: 2, id: 'home:bed', front: true, y: 5 },
      ] as never,
    );
    expect(order).toEqual([bed, 0, 2, 1, chair]);
  });

  it('is drawn behind you on a shared square, and in front from a nearer one', () => {
    expect(withFigure([], [1, 1], undefined, false, [[1, 1]])).toEqual([0, null]);
    expect(withFigure([], [1, 1], undefined, false, [[1, 2]])).toEqual([null, 0]);
  });
});

describe('how many a seat holds (#1694)', () => {
  const DEFS = new Map([...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]));
  const AT = [4, 4] as const;
  const seat = (id: string, facing: Facing = 'right') => {
    const def = DEFS.get(id);
    const on = def && seatOn({ id, at: [...AT], facing }, def);
    if (!def || !on) throw new Error(`${id} is no seat`);
    return { ...on, size: def.size };
  };
  /** A seat that is full gives null. */
  const sit = (places: Places, who: string, on: ReturnType<typeof seat>) =>
    sitAt(places, who, on) as Pt;

  it.each([
    ['home-chair', 'right'],
    ['home-chair', 'to-right'],
    ['home-chair', 'away'],
    ['home-chair', 'to-left'],
    ['home-cushion', 'right'],
  ] as const)('%s saved %s holds one, where a lone sitter always was', (id, facing) => {
    const places: Places = new Map();
    const on = seat(id, facing);
    expect(sit(places, 'a', on)).toEqual(on.feet);
    expect(sitAt(places, '', on)).toBeNull();
    // Asked again each frame, the sitter keeps it and the other stays refused.
    expect(sit(places, 'a', on)).toEqual(on.feet);
    expect(sitAt(places, '', on)).toBeNull();
    places.delete('a');
    expect(sit(places, '', on)).toEqual(on.feet);
    expect(sitAt(places, 'a', on)).toBeNull();
  });

  /** The line they sit on, end to end, as x on the stage: the bed is sat on along its side. */
  const ends = (on: ReturnType<typeof seat>) => {
    const [w, d] = on.size;
    const [col, row] = AT;
    const xs = [0, 1].map(
      (t) =>
        (d > w ? floorPoint(col + w - 0.45, row + t * d) : floorPoint(col + t * w, row + d / 2))[0],
    ) as [number, number];
    return { low: Math.min(...xs), high: Math.max(...xs) };
  };
  /** On the seat, along it from the middle one, and far enough for about a third at most covered. */
  const beside = (on: ReturnType<typeof seat>, middle: Pt, other: Pt) => {
    const [w, d] = on.size;
    const { low, high } = ends(on);
    expect(other[0]).toBeGreaterThan(low);
    expect(other[0]).toBeLessThan(high);
    expect(other[1] - middle[1]).toBeCloseTo((other[0] - middle[0]) * (d > w ? -0.5 : 0.5));
    expect(Math.abs(other[0] - middle[0])).toBeGreaterThanOrEqual(0.9 * HALF_W - 1e-6);
  };

  it.each([
    ['home-bench', 'right'],
    ['home-window-seat', 'right'],
    ['home-window-seat', 'away'],
  ] as const)('%s saved %s holds three: the middle, then one to either side', (id, facing) => {
    const places: Places = new Map();
    const on = seat(id, facing);
    const a = sit(places, 'a', on);
    expect(a).toEqual(on.feet);
    const b = sit(places, '', on);
    expect(sitAt(places, 'b', on)).not.toBeNull();
    const c = sit(places, 'b', on);
    beside(on, a, b);
    beside(on, a, c);
    expect((b[0] - a[0]) * (c[0] - a[0])).toBeLessThan(0);
    // A fourth finds it full; nobody moves as one gets up, and the fourth takes that place.
    expect(sitAt(places, 'c', on)).toBeNull();
    places.delete('a');
    expect([sit(places, '', on), sit(places, 'b', on)]).toEqual([b, c]);
    expect(sit(places, 'c', on)).toEqual(a);
    expect(sitAt(places, 'a', on)).toBeNull();
    places.delete('');
    expect(sit(places, 'a', on)).toEqual(b);
  });

  // Of the three places, the one toward the foot puts a sitter's arm over the footboard (measured
  // in the room), so the bed holds two: the middle and the one toward the headboard.
  it('the bed holds two: the middle, and one toward the headboard', () => {
    const places: Places = new Map();
    const on = seat('home:bed');
    const a = sit(places, 'a', on);
    expect(a).toEqual(on.feet);
    const b = sit(places, '', on);
    beside(on, a, b);
    expect(b[0]).toBeGreaterThan(a[0]);
    expect(sitAt(places, 'b', on)).toBeNull();
    places.delete('a');
    expect(sit(places, '', on)).toEqual(b);
    expect(sit(places, 'b', on)).toEqual(a);
    expect(sitAt(places, 'a', on)).toBeNull();
  });

  // In floor squares from the divan’s left end, its art covers to 1.24 with the short leg and from
  // 4.5 with the end bolster (art/corner/pieces/home-divan.py).
  it('the long divan holds three, 0.9 apart, on its long run between the two (#1908)', () => {
    expect(DEFS.get('home-divan')?.does).toBe('sit');
    const on = seat('home-divan');
    expect(on.holds).toBe(3);
    const places: Places = new Map();
    const xs = ['a', 'b', 'c'].map((who) => {
      const [x, y] = sit(places, who, on);
      expect(y - on.feet[1]).toBeCloseTo((x - on.feet[0]) / 2);
      // The art’s feet are 13 of its units to the left of the body.
      return (x + 13 * UNIT - floorPoint(AT[0], AT[1] + 0.85)[0]) / HALF_W;
    });
    expect(sitAt(places, '', on)).toBeNull();
    const [low, middle, high] = [...xs].sort((a, b) => a - b) as [number, number, number];
    expect(low).toBeGreaterThan(1.24);
    expect(high).toBeLessThan(4.5);
    expect(middle - low).toBeCloseTo(0.9);
    expect(high - middle).toBeCloseTo(0.9);
  });

  it('the canopy bed holds two, as the bed does (#1908)', () => {
    expect(DEFS.get('home-canopy-bed')?.does).toBe('sit');
    const on = seat('home-canopy-bed');
    const places: Places = new Map();
    const a = sit(places, 'a', on);
    expect(a).toEqual(on.feet);
    const b = sit(places, '', on);
    expect(Math.abs(b[0] - a[0])).toBeCloseTo(0.9 * HALF_W);
    expect(sitAt(places, 'b', on)).toBeNull();
  });

  it('frees the seat of one who moves to another', () => {
    const places: Places = new Map();
    sit(places, 'a', seat('home-chair'));
    sit(places, 'a', seat('home-cushion'));
    expect(sit(places, '', seat('home-chair'))).toEqual(seat('home-chair').feet);
  });
});
