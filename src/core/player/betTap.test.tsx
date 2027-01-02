import type { ReactElement, MouseEvent } from 'react';
import { expect, it, vi } from 'vitest';
import { BetCard } from './BetCard.tsx';

// No browser here: the hooks are stubbed, so the card’s layout effects run as it is called.
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => [first, () => {}],
  useEffect: () => {},
  useLayoutEffect: (effect: () => void) => effect(),
  useCallback: (f: unknown) => f,
  useRef: (current: unknown) => ({ current }),
}));

// The page opened at the board (no press led here), and the card arrives under a finger (#1912).
it('holds a tap for a moment as the card appears; keys work at once', () => {
  const card = BetCard({
    data: { price: 50, pays: 75, starts: 'today', goal: 15, bet: null },
    gold: 100,
    pending: false,
    busy: false,
    waiting: false,
    onPlace: async () => null,
    // Optional: on the old code there is no card, and the test fails on what it expects.
  }) as ReactElement<{ onClickCapture: (e: MouseEvent) => void }> | undefined;
  /** Whether a tap or click this long after the card appeared is stopped. */
  const held = (after: number, detail = 1) => {
    const stopPropagation = vi.fn();
    card?.props.onClickCapture({
      detail,
      timeStamp: performance.now() + after,
      target: { closest: () => null },
      preventDefault: () => {},
      stopPropagation,
    } as unknown as MouseEvent);
    return stopPropagation.mock.calls.length > 0;
  };
  expect(held(100, 0)).toBe(false);
  expect(held(100)).toBe(true);
  expect(held(1000)).toBe(false);
});
