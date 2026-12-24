import { describe, expect, it } from 'vitest';
import { heardSpot, said } from '../liveLink.ts';
import { inRoom } from '../live.ts';
import type { PieceDef } from '../layout.ts';
import { DEFS } from '../uses.ts';
import { cornerStanding, onSeat, todaySeat } from './friends.ts';
import { GRIDS } from './grid.ts';
import { withFigure } from './pictures.ts';

// Asked for in each test: the old code has no list to ask.
const chair = () => DEFS.get('home-chair') as PieceDef;

describe('a friend in the corner room (#1026)', () => {
  it('says today’s point and row, and the seat’s own square and facing', () => {
    const seat = todaySeat({ id: 'home-chair', at: [3, 4], facing: 'away' }, chair());
    expect(seat).toMatchObject({ row: 4, square: [3, 4], facing: [0, -1] });
    expect(heardSpot(said('h', cornerStanding([3, 5], seat)))?.spot.seat?.square).toEqual([3, 4]);
  });

  it('keeps a sitter past today’s floor where an older tab still draws them', () => {
    const seat = todaySeat({ id: 'home-chair', at: [13, 9], facing: 'away' }, chair());
    const spot = cornerStanding([13, 8], seat);
    expect(seat.square).toEqual([13, 9]);
    expect(spot.at).toEqual([11, 4]);
    expect(inRoom({ id: 'a', ...spot })).toBe(true);
  });

  it('is kept past today’s edges in the corner view only, and never off its floor', () => {
    const at = (col: number, row: number, room: 'home' | 'roof' = 'home') => ({
      id: 'a',
      room,
      at: [col, row] as const,
      seat: null,
    });
    for (const room of ['home', 'roof'] as const) {
      const { cols, rows } = GRIDS[room];
      expect(inRoom(at(cols - 1, rows - 1, room), true), room).toBe(true);
      expect(inRoom(at(cols - 1, rows - 1, room)), room).toBe(false);
      expect(inRoom(at(cols, 0, room), true), room).toBe(false);
      expect(inRoom(at(0, rows, room), true), room).toBe(false);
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

  it('is drawn behind you on a shared square, and in front from a nearer one', () => {
    expect(withFigure([], [1, 1], undefined, false, [[1, 1]])).toEqual([0, null]);
    expect(withFigure([], [1, 1], undefined, false, [[1, 2]])).toEqual([null, 0]);
  });
});
