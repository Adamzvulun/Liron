import { expect, it } from 'vitest';
import { STARTER, type Layout, type Placed } from '../layout.ts';
import { roomKey } from './decorate.ts';

const changed = (room: Layout) => roomKey(room) !== roomKey(STARTER);
const [first, ...rest] = STARTER.pieces as [Placed, ...Placed[]];

it('counts a room as changed by what is where, not by the order it is kept in', () => {
  // Stored and set out again, or moved and back: the piece is last in the list now.
  expect(changed({ ...STARTER, pieces: [...rest, { ...first }] })).toBe(false);
  expect(changed({ ...STARTER, pieces: rest })).toBe(true);
  const moved =
    'at' in first ? { ...first, at: [7, 7] as [number, number] } : { ...first, slot: 5 };
  expect(changed({ ...STARTER, pieces: [moved, ...rest] })).toBe(true);
  expect(changed({ ...STARTER, wallpaper: 'other' })).toBe(true);
  expect(changed({ ...STARTER, floor: 'other' })).toBe(true);
});
