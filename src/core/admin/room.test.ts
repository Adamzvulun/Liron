import { describe, expect, it } from 'vitest';
import { levelOf, playerOf } from './room.ts';

describe('the room in history', () => {
  it('reads how deep an entry is: outside, the room, a player', () => {
    expect(levelOf(null, '/')).toBe(0);
    expect(levelOf({ fromContents: true }, '/')).toBe(0);
    expect(levelOf({ keeper: {} }, '/')).toBe(1);
    expect(levelOf({ keeper: { player: 'p1' } }, '/')).toBe(2);
    // At /admin the page's own entry is the room's.
    expect(levelOf(null, '/admin')).toBe(1);
    expect(levelOf({ keeper: { player: 'p1' } }, '/admin')).toBe(2);
    expect(playerOf({ keeper: { player: 'p1' } })).toBe('p1');
    expect(playerOf(null)).toBeUndefined();
  });
});
