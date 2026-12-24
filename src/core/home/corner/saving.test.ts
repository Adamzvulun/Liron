// The rules of saving from the corner (#1029): what counts as cozier, and what the tray keeps out.
import { describe, expect, it } from 'vitest';
import { cozierAfter, heldOf } from '../cozy.ts';
import { STARTER, type Layout } from '../layout.ts';
import { maybeUpThere } from './decorate.ts';

const withRug: Layout = {
  ...STARTER,
  pieces: [...STARTER.pieces, { id: 'home-kilim', at: [1, 1], facing: 'se' } as never],
};

describe('what a save says of the room', () => {
  it('says it is cozier once, and counts it without another read', () => {
    const first = cozierAfter([], withRug, []);
    expect(first.held).toEqual(heldOf(withRug));
    expect(first.line).toMatch(/^Your room is (a little )?cozier/);
    expect(cozierAfter(first.held, withRug, []).line).toBe('');
  });

  it('does not count the keeper’s sample', () => {
    expect(cozierAfter([], withRug, ['home-kilim'])).toEqual({ held: [], line: '' });
  });
});

describe('a roof that couldn’t be read', () => {
  it('keeps out of the tray what may stand up there, but not what is downstairs', () => {
    const owned = ['home-chair', 'home-plant'];
    const all = maybeUpThere(owned, STARTER);
    expect(all.length).toBeGreaterThan(0);
    const first = all[0] as string;
    const down = { ...STARTER, pieces: [{ id: first, at: [1, 1], facing: 'se' } as never] };
    expect(maybeUpThere(owned, down)).not.toContain(first);
  });
});
