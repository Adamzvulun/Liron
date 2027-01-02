import type { ReactElement, MouseEvent } from 'react';
import { expect, it, vi } from 'vitest';
import { BetCard } from './BetCard.tsx';

// No browser here: the hooks are stubbed. Refs and callbacks stay from one call of the card to
// the next, and a layout effect runs when what it depends on changed.
const hooks = vi.hoisted(() => {
  const kept: unknown[] = [];
  let at = 0;
  return {
    render: () => void (at = 0),
    slot: <T,>(make: () => T) => (kept[at++] ??= make()) as T,
  };
});
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => [first, () => {}],
  useEffect: () => {},
  useRef: (current: unknown) => hooks.slot(() => ({ current })),
  useCallback: (f: unknown) => hooks.slot(() => f),
  useLayoutEffect: (effect: () => void, deps: unknown[]) => {
    const last = hooks.slot(() => ({ deps: null as unknown[] | null }));
    if (last.deps?.every((d, i) => Object.is(d, deps[i]))) return;
    last.deps = deps;
    effect();
  },
}));

// The page opened at the board (no press led here), and the card arrives under a finger (#1912).
it('holds a tap as the card appears, and as a newer read changes the bet; keys work at once', () => {
  const show = (state?: 'on' | 'won') => {
    hooks.render();
    const bet = state && { state, goal: 15, firstDay: 'd', today: 'd', days: [false] };
    return BetCard({
      data: { price: 50, pays: 75, starts: 'today', goal: 15, bet: bet ?? null },
      gold: 100,
      pending: false,
      busy: false,
      waiting: false,
      onPlace: async () => null,
      // Optional: on the old code there is no card, and the test fails on what it expects.
    }) as ReactElement<{ onClickCapture: (e: MouseEvent) => void }> | undefined;
  };
  let clock = performance.now();
  /** Whether a tap or click this long after the card was last drawn is stopped. */
  const held = (state: 'on' | 'won' | undefined, after: number, detail = 1) => {
    const stopPropagation = vi.fn();
    show(state)?.props.onClickCapture({
      detail,
      timeStamp: clock + after,
      target: { closest: () => null },
      preventDefault: () => {},
      stopPropagation,
    } as unknown as MouseEvent);
    return stopPropagation.mock.calls.length > 0;
  };
  expect(held('on', 100, 0)).toBe(false);
  expect(held('on', 100)).toBe(true);
  expect(held('on', 1000)).toBe(false);
  // Later, the bet turns out to be over, and the button comes.
  const now = vi.spyOn(performance, 'now').mockReturnValue((clock += 5000));
  expect(held('won', 100)).toBe(true);
  expect(held('won', 1000)).toBe(false);
  now.mockRestore();
});
