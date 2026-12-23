import { afterEach, expect, it, vi } from 'vitest';
import { useAuth } from './useAuth.ts';

// No DOM here: the hook's effect runs at once, and what it sets is recorded.
const set = vi.fn();
vi.mock('react', () => ({
  useState: (start: unknown) => [start, set],
  useRef: (current: unknown) => ({ current }),
  useEffect: (effect: () => void) => void effect(),
  useCallback: (f: unknown) => f,
}));
vi.mock('./supabase.ts', () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getSession: () => Promise.reject(new Error('storage is gone')),
    },
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('a sign-in check that fails leads to signed out, not loading for ever', async () => {
  vi.stubGlobal('window', {
    location: { hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  useAuth();
  await vi.waitFor(() => expect(set).toHaveBeenCalledWith({ status: 'signedOut' }));
  expect(logged).toHaveBeenCalled();
});
