import { describe, expect, it } from 'vitest';
import { ALL, floorAt, ownedPieces, pieceAt, placeFor, turn, wallAt, without } from './decorate.ts';
import { cellName, CORNER_ROOM, cornerStands, placeAt } from './corner/decorate.ts';
import { PLACES } from './corner/places.ts';
import {
  checkLayout,
  ROOF_STARTER,
  ROOM,
  STARTER,
  type Layout,
  type PieceDef,
  type Placed,
  ownedStyles,
  ROOF,
} from './layout.ts';

// Where a held piece goes, and what a press picks up (task 7.7, the-home.md §6).
const def = (id: string) => ALL.get(id) as PieceDef;

describe('placing a piece', () => {
  it('centers a floor piece on the cell, its front row there, kept on the floor', () => {
    expect(floorAt(def('home:chest'), [6, 4])).toEqual({
      id: 'home:chest',
      at: [6, 3],
      facing: 'left',
    });
    // The bed (3 by 4) at the left edge stays on the floor, and faces the middle.
    expect(floorAt(def('home:bed'), [0, 0])).toEqual({
      id: 'home:bed',
      at: [0, 0],
      facing: 'right',
    });
    expect(floorAt(def('home-bench'), [11, 4])).toEqual({
      id: 'home-bench',
      at: [9, 4],
      facing: 'left',
    });
  });

  it('keeps a wide wall piece on its side of the window', () => {
    // The shelf is three slots wide: on the right, it can only hang from slot 3.
    expect(wallAt(def('home:shelf'), 5)).toEqual({ id: 'home:shelf', slot: 3 });
    expect(wallAt(def('home:shelf'), 1)).toEqual({ id: 'home:shelf', slot: 0 });
    expect(wallAt(def('home:lantern'), 4)).toEqual({ id: 'home:lantern', slot: 4 });
  });

  it('hangs a wall piece from the slot above a tapped cell, and a floor piece never on the wall', () => {
    expect(placeFor(def('home:lantern'), { cell: [10, 2] })).toEqual({
      id: 'home:lantern',
      slot: 4,
    });
    expect(placeFor(def('home:lantern'), { cell: [6, 2] })).toBeNull();
    expect(placeFor(def('home:chest'), { slot: 2 })).toBeNull();
  });
});

describe('picking a piece up', () => {
  it('takes the piece standing on a rug before the rug, and what hangs in a slot', () => {
    expect(pieceAt(STARTER, { cell: [5, 3] })?.id).toBe('home:rug');
    const chair = { id: 'home-chair', at: [5, 3] as [number, number], facing: 'left' as const };
    expect(pieceAt({ ...STARTER, pieces: [...STARTER.pieces, chair] }, { cell: [5, 3] })?.id).toBe(
      'home-chair',
    );
    expect(pieceAt(STARTER, { slot: 4 })?.id).toBe('home:shelf');
    expect(pieceAt(STARTER, { cell: [6, 0] })).toBeNull();
  });

  it('lets a player place the starter pieces and only the furniture they own', () => {
    const mine = ownedPieces(['home-chair', 'gear-hat']);
    expect(mine.has('home:bed')).toBe(true);
    expect(mine.has('home-chair')).toBe(true);
    expect(mine.has('home-plant')).toBe(false);
    expect(mine.has('gear-hat')).toBe(false);
  });
});

describe('turning a piece (task 8.3)', () => {
  const chair = ALL.get('home-chair');
  it('takes a chair from facing the room through its three turns, and back', () => {
    if (!chair) throw new Error('no chair');
    let p = floorAt(chair, [2, 2]);
    expect(p.facing).toBe('right');
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const next = turn(chair, p);
      if (!next) throw new Error('did not turn');
      p = next;
      seen.push(p.facing);
    }
    expect(seen).toEqual(['to-right', 'away', 'to-left', 'right']);
  });

  it('keeps a turn as the piece moves, and faces the room again otherwise', () => {
    if (!chair) throw new Error('no chair');
    expect(floorAt(chair, [9, 2], 'away').facing).toBe('away');
    expect(floorAt(chair, [9, 2], 'right').facing).toBe('left');
    expect(placeFor(chair, { cell: [9, 2] }, 'to-left')).toMatchObject({ facing: 'to-left' });
  });

  it('turns only what can: the window seat two ways, the bench and the bed not at all', () => {
    const seat = ALL.get('home-window-seat');
    if (!seat) throw new Error('no seat');
    const p = floorAt(seat, [2, 2]);
    expect(turn(seat, p)?.facing).toBe('away');
    expect(turn(seat, { ...p, facing: 'away' })?.facing).toBe('right');
    expect(turn(def('home-bench'), floorAt(def('home-bench'), [2, 2]))).toBeNull();
    expect(turn(def('home:bed'), floorAt(def('home:bed'), [0, 0]))).toBeNull();
  });
});

describe('on the larger floor of the corner view (#1025, #1294)', () => {
  it('keeps a floor piece on the bigger floor, and faces it to that floor’s middle', () => {
    expect(floorAt(def('home:chest'), [17, 12], undefined, CORNER_ROOM).at).toEqual([16, 11]);
    const chair = floorAt(def('home-chair'), [6, 7], undefined, CORNER_ROOM);
    expect(chair).toMatchObject({ at: [6, 7], facing: 'right' });
    expect(turn(def('home-chair'), chair, CORNER_ROOM)?.facing).toBe('to-right');
    expect(turn(def('home-chair'), { ...chair, facing: 'to-left' }, CORNER_ROOM)?.facing).toBe(
      'right',
    );
  });

  it('hangs a wall piece from the diamond at a wall place’s foot, and nowhere else', () => {
    expect(placeAt(def('home:lantern'), [0, 2])).toEqual({ id: 'home:lantern', slot: 0 });
    expect(placeAt(def('home:lantern'), [10, 0])).toEqual({ id: 'home:lantern', slot: 4 });
    expect(placeAt(def('home:shelf'), [11, 0])).toEqual({ id: 'home:shelf', slot: 3 });
    expect(placeAt(def('home:lantern'), [6, 7])).toBeNull();
    expect(placeAt(def('home:chest'), [17, 12])).toMatchObject({ at: [16, 11] });
  });

  it('uses what hangs on the left wall from the first free square out from it', () => {
    const blocked = new Map([['0,0', 'home:bed']]);
    const letterbox = { id: 'home:letterbox', slot: 2 };
    expect(cornerStands(letterbox, def('home:letterbox'), CORNER_ROOM, blocked)).toEqual([[1, 0]]);
  });

  it('refuses as today’s room does, past 12 × 5 too', () => {
    const mine = ownedPieces(['home-chair', 'home-clock']);
    const why = (...pieces: Placed[]) => {
      const layout: Layout = { ...STARTER, pieces: [...STARTER.pieces, ...pieces] };
      return checkLayout(layout, mine, CORNER_ROOM, ROOM, new Set(), cornerStands)?.why ?? null;
    };
    const chair = (at: [number, number]): Placed => ({ id: 'home-chair', at, facing: 'right' });
    expect(why(chair([17, 12]))).toBeNull();
    expect(why(chair([18, 12]))).toBe('off-floor');
    expect(why(chair([17, 13]))).toBe('off-floor');
    expect(why({ id: 'home-chair', slot: 4 })).toBe('wrong-place');
    expect(why({ id: 'home-clock', at: [6, 6], facing: 'right' })).toBe('wrong-place');
    expect(why({ id: 'home-clock', slot: 9 })).toBe('slot');
    const full = { ...CORNER_ROOM, caps: { floor: 1, wall: 6 } };
    expect(checkLayout(STARTER, mine, full)).toEqual({ why: 'too-many', place: 'floor' });
    const noDesk = STARTER.pieces.filter((p) => p.id !== 'home:desk');
    expect(checkLayout({ ...STARTER, pieces: noDesk }, mine, CORNER_ROOM)).toEqual({
      why: 'panel-missing',
      does: 'ledger',
    });
  });

  it('names every diamond by its place, and by what is on it', () => {
    expect(cellName(STARTER, [17, 12])).toBe('Column 18, row 13');
    expect(cellName(STARTER, [9, 3])).toBe('Column 10, row 4: travel chest');
    expect(cellName(STARTER, [0, 4])).toBe('Column 1, row 5: the door');
  });
});

describe('what was taken away while decorating (#1249)', () => {
  it('drops its pieces and blanks its style, keeping the rest', () => {
    const chest = { id: 'home:chest', at: [1, 1] as [number, number], facing: 'left' as const };
    const room = {
      v: 1 as const,
      wallpaper: 'zellige',
      floor: 'planks',
      pieces: [chest, { id: 'home-clock', slot: 0 }],
    };

    expect(without(room, new Set(['home-clock', 'wallpaper-zellige']))).toEqual({
      ...room,
      wallpaper: '',
      pieces: [chest],
    });
  });
});

describe('on the roof of the corner view (#1027, #1294)', () => {
  const { room } = PLACES.roof;

  it('takes a piece in the far corner, and asks for none of the house’s panels', () => {
    const table = placeAt(def('home-table'), [17, 12], undefined, room);
    expect(table).toMatchObject({ at: [16, 11] });
    const layout = { ...ROOF_STARTER, pieces: [table as Placed] };
    const mine = new Map([['home-table', def('home-table')]]);
    expect(checkLayout(layout, mine, room, ownedStyles([], ROOF))).toBeNull();
  });

  it('keeps a piece on the roof, and hangs one at the same wall feet', () => {
    expect(placeAt(def('home-table'), [17, 0], undefined, room)).toMatchObject({ at: [16, 0] });
    expect(placeAt(def('home:lantern'), [11, 0], undefined, room)).toEqual({
      id: 'home:lantern',
      slot: 5,
    });
  });

  it('names the way in by the room’s own door', () => {
    expect(cellName(ROOF_STARTER, [0, 4], room.door)).toBe('Column 1, row 5: the door');
    expect(cellName(ROOF_STARTER, [2, 2], [2, 2])).toBe('Column 3, row 3: the door');
  });
});
