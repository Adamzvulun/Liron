// Where `useFriends` draws those who want one seat (#1694), run without a DOM.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { STARTER, type Layout } from '../layout.ts';
import type { Places } from './friends.ts';
import { GRIDS } from './grid.ts';
// Renamed: it is called outside a component here, with React stood in for below.
import { useFriends as friendsHook, type Friend } from './useFriends.ts';

const CHAIR: Layout = {
  ...STARTER,
  pieces: [...STARTER.pieces, { id: 'home-chair', at: [3, 4], facing: 'away' }],
};

// The hook's own state, kept from one call to the next; a layout effect runs at once.
const react = vi.hoisted(() => ({ kept: [] as unknown[], next: 0 }));
vi.mock('react', () => {
  const keep = (first: () => unknown) => {
    const i = react.next++;
    if (!(i in react.kept)) react.kept[i] = first();
    return i;
  };
  return {
    useRef: (v: unknown) => react.kept[keep(() => ({ current: v }))],
    useState: (v: unknown) => {
      const i = keep(() => v);
      return [react.kept[i], (next: unknown) => (react.kept[i] = next)];
    },
    useLayoutEffect: (run: () => void) => run(),
    useEffect: () => {},
  };
});

// With reduced motion a walk is there at once.
vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) });
afterAll(() => vi.unstubAllGlobals());

describe('friends who pick one chair (#1694)', () => {
  const friend = (id: string): Friend => ({
    id,
    name: id,
    look: {} as Friend['look'],
    at: [2, 4],
    seat: { square: [3, 4], facing: [0, -1] },
  });
  const places: Places = new Map();
  /** What is drawn once the hook has run with these friends. */
  const draw = (ids: string[]) => {
    const friends = ids.map(friend);
    const drawOnce = () => {
      react.next = 0;
      return friendsHook(CHAIR, friends, null, 1, GRIDS.home, places).drawn;
    };
    drawOnce();
    return drawOnce();
  };

  it('one sits, the others stand on squares beside it, and one takes it once it is free', () => {
    const [a, b, c] = draw(['a', 'b', 'c']);
    expect([!!a?.sat, !!b?.sat, !!c?.sat]).toEqual([true, false, false]);
    // A sitter is on no square, so the first to wait keeps the one they walked to.
    expect(b?.on).toEqual([2, 4]);
    expect([
      [4, 4],
      [3, 3],
      [3, 5],
    ]).toContainEqual(c?.on);
    expect(draw(['b', 'c']).map((p) => !!p.sat)).toEqual([true, false]);
    expect([...places.keys()]).toEqual(['b']);
  });
});

describe('where one too many waits (#1694)', () => {
  const at = (id: string, square: [number, number], c: [number, number]): Friend => ({
    id,
    name: id,
    look: {} as Friend['look'],
    at: c,
    seat: { square, facing: [0, 1] },
  });
  const places: Places = new Map();
  const draw = (layout: Layout, friends: Friend[], mine: [number, number] | null = null) => {
    const call = () => {
      react.next = 0;
      return friendsHook(layout, friends, mine, 1, GRIDS.home, places).drawn;
    };
    call();
    call();
    return call();
  };
  const fresh = () => {
    react.kept = [];
    places.clear();
  };

  it('walks from behind a full bench to one of its ends', () => {
    fresh();
    const bench: Layout = {
      ...STARTER,
      pieces: [...STARTER.pieces, { id: 'home-bench', at: [2, 6], facing: 'right' }],
    };
    const drawn = draw(
      bench,
      ['a', 'b', 'c', 'd'].map((id) => at(id, [2, 6], [2, 5])),
    );
    expect([
      [1, 6],
      [5, 6],
    ]).toContainEqual(drawn[3]?.on);
  });

  it('goes to the side, not across the chair, when you take their square, and stays', () => {
    fresh();
    const friends = [at('a', [3, 4], [2, 4]), at('b', [3, 4], [3, 3])];
    expect(draw(CHAIR, friends)[1]?.on).toEqual([3, 3]);
    const aside = draw(CHAIR, friends, [3, 3])[1]?.on;
    expect([
      [2, 4],
      [4, 4],
    ]).toContainEqual(aside);
    expect(draw(CHAIR, friends)[1]?.on).toEqual(aside);
  });

  it('waits at the other end when the nearer one can’t be reached', () => {
    fresh();
    // Boxed in: the bench’s left end, [1, 6].
    const boxed: Layout = {
      ...STARTER,
      pieces: [
        ...STARTER.pieces,
        { id: 'home-bench', at: [2, 6], facing: 'right' },
        { id: 'home-chair', at: [0, 6], facing: 'right' },
        { id: 'home-cushion', at: [1, 5], facing: 'right' },
        { id: 'home-plant', at: [1, 7], facing: 'right' },
      ],
    };
    const drawn = draw(
      boxed,
      ['a', 'b', 'c', 'd'].map((id) => at(id, [2, 6], [2, 5])),
    );
    expect(drawn[3]?.on).toEqual([5, 6]);
  });
});
