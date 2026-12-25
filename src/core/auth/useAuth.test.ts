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
const page = vi.hoisted(() => ({
  behind: false,
  waiting: '',
  getSession: (): Promise<unknown> => Promise.reject(new Error('storage is gone')),
}));
vi.mock('./pageAccount.ts', () => ({
  isPageAccount: () => true,
  leftBehind: () => page.behind,
}));
vi.mock('./supabase.ts', () => ({
  get waitingLink() {
    return page.waiting;
  },
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getSession: () => page.getSession(),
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

// The device can be back on the page's account by then, and its saves would still never answer.
it('a page left behind starts afresh when Back brings it out of memory (#1146)', () => {
  const reload = vi.fn();
  let show: (e: { persisted: boolean }) => void = () => {};
  vi.stubGlobal('window', {
    location: { hash: '', reload },
    addEventListener: (...[, f]: [string, typeof show]) => (show = f),
    removeEventListener: () => {},
  });
  vi.stubGlobal('localStorage', { length: 0, key: () => null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  useAuth();
  show({ persisted: true });
  expect(reload).not.toHaveBeenCalled();
  page.behind = true;
  show({ persisted: true });
  expect(reload).toHaveBeenCalledOnce();
});

// Taken in before this mounts, the link's fragment is already cleared (#1431).
it('a link that waited still leads to “Set your password”', async () => {
  vi.stubGlobal('window', {
    location: { hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('localStorage', { getItem: () => null });
  const session = { user: { id: 'B' } };
  page.waiting = 'B';
  page.getSession = async () => ({ data: { session } });
  useAuth();
  await vi.waitFor(() => expect(set).toHaveBeenCalledWith({ status: 'setPassword', session }));
});
