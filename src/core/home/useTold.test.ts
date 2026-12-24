import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useTold } from './useRoof.ts';

// No DOM here: the hook's state and effect are kept by hand, and run again as React would.
const hooks = vi.hoisted(() => ({
  told: '',
  ref: { current: undefined as unknown },
  deps: undefined as unknown[] | undefined,
  cleanup: undefined as (() => void) | undefined,
}));
vi.mock('react', () => ({
  useState: () => [hooks.told, (next: string) => (hooks.told = next)],
  useRef: () => hooks.ref,
  useEffect: (run: () => () => void, deps: unknown[]) => {
    if (hooks.deps?.every((d, i) => d === deps[i])) return;
    hooks.cleanup?.();
    hooks.deps = deps;
    hooks.cleanup = run();
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it('a line cleared while the same words are on their way again stays cleared', () => {
  const useDraw = (line: string) => useTold(line, false);
  useDraw('Not enough gems yet.');
  vi.advanceTimersByTime(100);
  useDraw('');
  const [told, clear] = useDraw('Not enough gems yet.');
  expect(told).toBe('Not enough gems yet.');

  clear();
  vi.advanceTimersByTime(100);

  expect(useDraw('Not enough gems yet.')[0]).toBe('');
});
