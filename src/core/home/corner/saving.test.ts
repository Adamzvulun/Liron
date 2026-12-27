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
    // The first new thing reaches a tier, which is named; the next one doesn't.
    expect(first.line).toBe('Your room is cozier: Settling in.');
    expect(cozierAfter(['home-chair'], withRug, []).line).toBe('Your room is a little cozier.');
    expect(cozierAfter(first.held, withRug, []).line).toBe('');
  });

  it('does not count the keeper’s sample', () => {
    expect(cozierAfter([], withRug, ['home-kilim'])).toEqual({ held: [], line: '' });
    // A style's sample is an item named with a dash, held under a colon.
    const papered = { ...STARTER, wallpaper: 'zellige' };
    expect(cozierAfter([], papered, ['wallpaper-zellige'])).toEqual({ held: [], line: '' });
    // What the database holds already stays, sample or not.
    expect(cozierAfter(['home-kilim'], withRug, ['home-kilim']).held).toEqual(['home-kilim']);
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
    // A save on its way: downstairs before it or after it.
    expect(maybeUpThere(owned, STARTER, down)).not.toContain(first);
    expect(maybeUpThere(owned, down, STARTER)).not.toContain(first);
  });
});
