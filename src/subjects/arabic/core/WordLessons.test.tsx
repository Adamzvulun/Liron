import { afterEach, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { reloadIfStale } from '../../../core/staleTab.ts';
import { WordLessons } from './WordLessons.tsx';

// There is no DOM here: state is kept by hand, and only the effect that loads is run.
const kept = vi.hoisted(() => ({ at: 0, state: [] as unknown[], effects: [] as (() => void)[] }));
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useState: (first: unknown) => {
    const at = kept.at++;
    if (!(at in kept.state)) kept.state[at] = typeof first === 'function' ? first() : first;
    return [kept.state[at], (next: unknown) => (kept.state[at] = next)];
  },
  useRef: (current: unknown) => ({ current }),
  useMemo: (make: () => unknown) => make(),
  useCallback: (f: unknown) => f,
  useContext: () => ({}),
  useSyncExternalStore: (_: unknown, read: () => unknown) => read(),
  useEffect: (f: () => void) => void kept.effects.push(f),
  useLayoutEffect: () => {},
}));
vi.mock('../../../core/staleTab.ts', async (real) => ({
  ...(await real<typeof import('../../../core/staleTab.ts')>()),
  reloadIfStale: vi.fn(),
}));

afterEach(() => vi.restoreAllMocks());

const lost = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
const api = { loadState: lost, privateContent: lost, dueItems: lost } as unknown as SubjectApi;
const draw = () => {
  kept.at = 0;
  kept.effects = [];
  return WordLessons({ api }) as { type: unknown; props: { children?: unknown } };
};

// A tab left open across a release (#1686).
it.each([
  [true, 'Setting the table…'],
  [false, 'The innkeeper’s table couldn’t load.'],
])('with a reload on its way: %s, shows “%s”', async (reloading, words) => {
  kept.state = [];
  vi.mocked(reloadIfStale).mockReturnValue(reloading);
  draw();
  for (const effect of kept.effects) if (String(effect).includes('loadState')) effect();
  await vi.waitFor(() => expect(reloadIfStale).toHaveBeenCalled());
  expect(draw().props.children).toBe(words);
});
