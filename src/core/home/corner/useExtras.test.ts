// A thing that came by trade makes no room cozier (#1947): the browser counts as the database does.
import { describe, expect, it, vi } from 'vitest';
import { STARTER, type Layout } from '../layout.ts';
import { useExtras } from './useExtras.ts';

const state = vi.hoisted(() => ({ set: vi.fn(), value: false }));
// The hook is run by hand, with nothing held yet: there is no DOM to render it in.
vi.mock('react', () => ({
  // Each state reads as it starts; a `false` one can be turned on by the test.
  useState: (first: unknown) => [first === false ? state.value : [], state.set],
  useEffect: () => undefined,
}));

const withKilim: Layout = {
  ...STARTER,
  pieces: [...STARTER.pieces, { id: 'home-kilim', at: [1, 1], facing: 'right' }],
};
// Not named as a hook: the lint would hold the test to a component’s rules.
const extrasOf = useExtras;

describe('coziness after a save', () => {
  it('leaves out what came by trade, and counts what didn’t', () => {
    const traded = extrasOf(undefined, undefined, undefined, ['home-kilim']);
    expect(traded.saved(withKilim, [])).toBe('');
    expect(state.set).toHaveBeenLastCalledWith([]);
    expect(extrasOf().saved(withKilim, [])).not.toBe('');
    expect(state.set).toHaveBeenLastCalledWith(['home-kilim']);
  });
});

describe('an offer of a trade at the letterbox (#1948)', () => {
  it('puts mail there, with no note in it', () => {
    // The mocked state is what was read: a list of nothing for the rest, true for the offer.
    state.value = true;
    const got = extrasOf(undefined, undefined, undefined, [], async () => true);
    expect(got.offer).toBe(true);
    expect(got.mail).toBe(true);
  });
});
