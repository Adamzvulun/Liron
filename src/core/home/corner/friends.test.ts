import { describe, expect, it } from 'vitest';
import { inRoom } from '../live.ts';
import { onSeat, seatAll, sitAt, type Places } from './friends.ts';
import { GRIDS } from './grid.ts';
import { withFigure } from './pictures.ts';
import { FURNITURE_PIECES } from '../layout.ts';
import { HALF_W } from './grid.ts';
import { seatOn } from './use.ts';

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

describe('the long divan (#1908)', () => {
  it('seats three friends in three places along its long run', () => {
    const def = FURNITURE_PIECES.find((d) => d.id === 'home-divan');
    const on = def && seatOn({ id: def.id, at: [2, 2], facing: 'right' }, def);
    expect(on).toBeTruthy();
    if (!on) return;
    const places: Places = new Map();
    const xs = ['a', 'b', 'c'].map((who) => sitAt(places, who, on)[0]);
    expect(new Set(xs).size).toBe(3);
    // Each between the run's two ends, right of the short leg.
    const across = (x: number) => (x - on.feet[0]) / HALF_W;
    for (const x of xs) expect(Math.abs(across(x))).toBeLessThanOrEqual(0.6 + 1e-9);
  });
});

describe('sitting together (#1387)', () => {
  const seat = { id: 'home:bed', feet: [100, 100] as const, step: [-10, 5] as const };

  it('gives each their own place, and nobody moves as another sits or gets up', () => {
    const places: Places = new Map();
    expect(() => sitAt(places, 'a', seat)).not.toThrow();
    expect(sitAt(places, 'a', seat)).toEqual([100, 100]);
    expect(sitAt(places, '', seat)).toEqual([90, 105]);
    expect(sitAt(places, 'b', seat)).toEqual([110, 95]);
    places.delete('a');
    expect(sitAt(places, '', seat)).toEqual([90, 105]);
    expect(sitAt(places, 'b', seat)).toEqual([110, 95]);
    expect(sitAt(places, 'c', seat)).toEqual([100, 100]);
    // Another seat starts in its middle.
    expect(sitAt(places, 'b', { ...seat, id: 'home-chair' })).toEqual([100, 100]);
  });
});
