import { afterEach, expect, it, vi } from 'vitest';
import { useAuth } from './useAuth.ts';

// No DOM here: the hook's effect runs at once, and what it sets is recorded.
const set = vi.fn();
vi.mock('react', () => ({
  useState: (start: unknown) => [start, set],
  useRef: (current: unknown) => ({ current }),
  useEffect: (effect: () => () => void) => void (page.unmount = effect()),
  useCallback: (f: unknown) => f,
}));
const page = vi.hoisted(() => ({
  behind: false,
  waiting: '',
  linked: false,
  switching: false,
  hear: (() => {}) as (event: string, session: unknown) => void,
  unmount: () => {},
  getSession: (): Promise<unknown> => Promise.reject(new Error('storage is gone')),
}));
vi.mock('./pageAccount.ts', () => ({
  isPageAccount: () => true,
  leftBehind: () => page.behind,
}));
vi.mock('./accounts.ts', async (original) => ({
  ...(await original<typeof import('./accounts.ts')>()),
  isSwitching: () => page.switching,
}));
vi.mock('./supabase.ts', () => ({
  get waitingLink() {
    return page.waiting;
  },
  get openedByLink() {
    return page.linked;
  },
  supabase: {
    auth: {
      onAuthStateChange: (hear: typeof page.hear) => {
        page.hear = hear;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      getSession: () => page.getSession(),
    },
  },
}));

afterEach(() => {
  page.switching = false;
  page.waiting = '';
  page.linked = false;
  set.mockClear();
  vi.useRealTimers();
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

// auth-js has cleared the address by then when the service answered fast (#1780).
it('a reset link still leads to “Set your password” once the address is clean', async () => {
  vi.stubGlobal('window', {
    location: { hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  page.linked = true;
  const session = { user: { id: 'A' } };
  page.getSession = () => Promise.resolve({ data: { session } });
  useAuth();
  await vi.waitFor(() => expect(set).toHaveBeenCalledWith({ status: 'setPassword', session }));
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

it('a tab left on “Set your password” ends the kept copy only as its link opens (#1111)', async () => {
  vi.stubGlobal('window', {
    location: { hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const device = new Map([[KEPT, entry('B')]]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => device.get(k) ?? null,
    setItem: (k: string, v: string) => void device.set(k, v),
    removeItem: (k: string) => void device.delete(k),
  });
  const session = { user: { id: 'B' } };
  page.linked = true;
  page.getSession = async () => ({ data: { session } });
  useAuth();
  await vi.waitFor(() => expect(set).toHaveBeenCalledWith({ status: 'setPassword', session }));
  expect(device.size).toBe(0);
  // Another tab keeps that account again; this one only hears of its session.
  device.set(KEPT, entry('B', 'later'));
  page.hear('TOKEN_REFRESHED', session);
  expect(device.size).toBe(1);
});

// auth-js tells every tab of a reset link opened in one of them (#1440).
it('a reset link opened in another tab doesn’t ask this one for a password', async () => {
  vi.stubGlobal('window', {
    location: { hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const session = { user: { id: 'A' } };
  page.getSession = async () => ({ data: { session } });
  useAuth();
  await vi.waitFor(() => expect(set).toHaveBeenCalledWith({ status: 'signedIn', session }));
  set.mockClear();
  page.hear('PASSWORD_RECOVERY', session);
  expect(set.mock.calls).toEqual([[{ status: 'signedIn', session }]]);
});

// Signed out after “Forgot password?”: if the link’s tab closes early, this one still asks (#1440).
it('a reset link opened in another tab still asks a signed-out tab for the password', async () => {
  vi.stubGlobal('window', {
    location: { hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal('localStorage', { getItem: () => null });
  page.getSession = async () => ({ data: { session: null } });
  useAuth();
  await vi.waitFor(() => expect(set).toHaveBeenCalledWith({ status: 'signedOut' }));
  set.mockClear();
  const session = { user: { id: 'A' } };
  page.hear('PASSWORD_RECOVERY', session);
  expect(set.mock.calls).toEqual([[{ status: 'setPassword', session }]]);
});

const KEPT = 'waymark-other-account';
const entry = (userId: string, token = 'r', from = '') =>
  JSON.stringify({ userId, name: '', access_token: 'a', refresh_token: token, from });
const signedOut = { status: 'signedOut' };

// Under another name: this is no component, so the hook rules don’t apply.
const mount = useAuth;

/** A tab signed in as A, which then hears of a sign-out while its storage still shows the login. */
async function heard(kept?: string, answered = Promise.resolve()) {
  vi.useFakeTimers();
  vi.stubGlobal('window', {
    location: { hash: '' },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const device = new Map(kept ? [[KEPT, kept]] : []);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => device.get(k) ?? null,
    setItem: (k: string, v: string) => void device.set(k, v),
    removeItem: (k: string) => void device.delete(k),
  });
  // The lock a switching tab holds: asking for it waits until that tab lets go.
  let held = Promise.resolve();
  vi.stubGlobal('navigator', {
    locks: { request: (_: string, run: () => Promise<void>) => held.then(run) },
  });
  const tab = {
    device,
    in: 'A' as string | null,
    looks: 0,
    lock() {
      let let_go = () => {};
      held = new Promise<void>((done) => (let_go = done));
      return let_go;
    },
    wait: (ms = 2000) => vi.advanceTimersByTimeAsync(ms),
  };
  page.getSession = async () => {
    tab.looks++;
    await answered;
    return { data: { session: tab.in && { user: { id: tab.in } } } };
  };
  mount();
  await tab.wait(0);
  set.mockClear();
  tab.looks = 0;
  page.hear('SIGNED_OUT', null);
  await tab.wait(0);
  return tab;
}

it('a sign-out the storage shows late still ends this tab (#1453)', async () => {
  const tab = await heard(entry('A'));
  expect(set).not.toHaveBeenCalled();
  await tab.wait(500);
  tab.in = null;
  await tab.wait();
  expect(set.mock.calls).toEqual([[signedOut]]);
  expect(tab.device.has(KEPT)).toBe(false);
});

it('a login that stays is no sign-out, and the looking ends after about a second', async () => {
  const tab = await heard();
  await tab.wait(900);
  const soFar = tab.looks;
  await tab.wait(300);
  expect(tab.looks).toBeGreaterThan(soFar);
  const all = tab.looks;
  await tab.wait();
  expect(tab.looks).toBe(all);
  expect(set).not.toHaveBeenCalled();
});

it('another tab’s refused switch during the looking is waited out, every time', async () => {
  const tab = await heard(entry('B'));
  const letGo = tab.lock();
  await tab.wait(10);
  tab.in = null; // the switch ends the session for a moment
  await tab.wait();
  expect(set).not.toHaveBeenCalled();
  tab.in = 'A'; // and puts it back
  letGo();
  await tab.wait();
  expect(set).not.toHaveBeenCalled();
  expect(tab.device.get(KEPT)).toBe(entry('B'));
});

it('this account, kept after the sign-out was heard, is not forgotten', async () => {
  const tab = await heard();
  tab.device.set(KEPT, entry('A')); // “Sign in to another account” in a third tab
  tab.in = null;
  await tab.wait();
  expect(set.mock.calls).toEqual([[signedOut]]);
  expect(tab.device.get(KEPT)).toBe(entry('A'));
});

it('a sign-out heard before the tab knows who is in still ends it', async () => {
  let answer = () => {};
  const tab = await heard(undefined, new Promise<void>((done) => (answer = done)));
  answer(); // the login still shows, to the opening and to the first look
  await tab.wait(100);
  tab.in = null;
  await tab.wait();
  expect(set).toHaveBeenLastCalledWith(signedOut);
});

it.each([
  ['another account is found', (tab: { in: string | null }) => (tab.in = 'B')],
  ['the page lets go of the hook', () => page.unmount()],
  ['this page starts a switch', () => (page.switching = true)],
])('the looking stops when %s', async (_, change) => {
  const tab = await heard();
  change(tab);
  await tab.wait(60);
  const all = tab.looks;
  tab.in = null;
  await tab.wait();
  expect(tab.looks).toBe(all);
  expect(set).not.toHaveBeenCalled();
});
