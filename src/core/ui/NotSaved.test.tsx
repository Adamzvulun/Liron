import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../subject.ts';

// NotSaved is called as a function: its state kept here, its layout effect run by hand.
const kept = vi.hoisted(() => ({
  slots: [] as unknown[],
  next: 0,
  effects: [] as (() => void)[],
}));
vi.mock('react', async (real) => ({
  ...(await real<object>()),
  useState: (first: unknown) => {
    const i = kept.next++;
    if (i === kept.slots.length) kept.slots.push(first);
    return [kept.slots[i], (v: unknown) => (kept.slots[i] = v)];
  },
  useRef: (current: unknown) => ({ current }),
  useCallback: (f: unknown) => f,
  useEffect: () => {},
  useLayoutEffect: (f: () => void) => void kept.effects.push(f),
  useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
}));
const portal = vi.hoisted(() => vi.fn((_: ReactNode, into: unknown) => ({ into })));
vi.mock('react-dom', () => ({ createPortal: portal }));
const { NotSaved } = await import('./NotSaved.tsx');
const { noticeSpot } = await import('./noticeSpot.ts');

/** Drawn into a spot whose desk is `over` px past the height it holds, then drawn once more. */
function drawn(over: number) {
  kept.slots = [];
  const spot = { parentElement: { scrollHeight: 600 + over, clientHeight: 600 } };
  noticeSpot(spot as unknown as HTMLElement);
  const draw = () => {
    kept.next = 0;
    kept.effects = [];
    portal.mockClear();
    return NotSaved({ api: {} as SubjectApi });
  };
  draw();
  const first = portal.mock.calls[0]?.[1];
  kept.effects.forEach((effect) => effect());
  draw();
  const then = portal.mock.calls[0]?.[1];
  noticeSpot(null);
  return { spot, first, then };
}

describe('a screen’s own spot for “Not saved yet” (#1413)', () => {
  it('the message is said there where the desk makes room', () => {
    const { spot, first, then } = drawn(0);
    expect(first).toBe(spot);
    expect(then).toBe(spot);
  });

  it('a desk with no room left hands it back, so it pushes no key', () => {
    const { spot, first, then } = drawn(40);
    expect(first).toBe(spot);
    expect(then).toBeUndefined();
  });
});
