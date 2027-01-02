import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LoginScreen, SetPasswordScreen } from './AuthScreens.tsx';
import { isPageAccount } from './pageAccount.ts';

// No DOM here: a screen is called as the function it is, and its form and buttons are pressed.
const page = vi.hoisted(() => ({
  busy: false,
  signInWithPassword: vi.fn(async () => ({ data: { user: { id: 'A' } }, error: null })),
  signOut: vi.fn(async () => ({ error: null })),
  forgetKept: vi.fn(),
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useId: () => 'id',
  // The only true-or-false state on these screens is “busy”.
  useState: (start: unknown) => {
    const value = typeof start === 'function' ? (start as () => unknown)() : start;
    return [value === false ? page.busy : value, () => {}];
  },
}));
vi.mock('../progress/unsavedStore.ts', async (original) => ({
  ...(await original<typeof import('../progress/unsavedStore.ts')>()),
  forgetKept: page.forgetKept,
}));
vi.mock('./supabase.ts', () => ({
  settings: { ok: false },
  waitingBehind: '',
  supabase: {
    auth: {
      signInWithPassword: page.signInWithPassword,
      signOut: page.signOut,
      admin: { signOut: page.signOut },
    },
  },
}));

type Props = { children?: ReactNode; onClick?: () => void; busy?: boolean } & {
  onSubmit?: (e: { preventDefault: () => void }) => unknown;
};
function find(node: unknown, is: (e: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, is));
  const e = node as ReactElement<Props> | null;
  if (!e || typeof e !== 'object' || !e.props) return [];
  return [...(is(e) ? [e] : []), ...find(e.props.children, is)];
}

const WISH = 'waymark-wants-password:A';
let device: Map<string, string>;
beforeEach(() => {
  device = new Map([
    [WISH, 'wanted'],
    ['sb-x-auth-token', JSON.stringify({ access_token: 'a', user: { id: 'A' } })],
  ]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => device.get(k) ?? null,
    setItem: (k: string, v: string) => void device.set(k, v),
    removeItem: (k: string) => void device.delete(k),
    key: (n: number) => [...device.keys()][n] ?? null,
    get length() {
      return device.size;
    },
  });
});
afterEach(() => {
  page.busy = false;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('signing in with a typed password ends an old ask (#1797)', async () => {
  const [form] = find(LoginScreen(), (e) => e.type === 'form');
  await form?.props.onSubmit?.({ preventDefault: () => {} });
  expect(page.signInWithPassword).toHaveBeenCalled();
  expect(device.get(WISH)).not.toBe('wanted');
});

const signOutButton = () =>
  find(SetPasswordScreen({ onDone: () => {} }), (e) => e.props.children === 'Sign out')[0];

it('“Set your password” has a way out, which keeps the rounds waiting on the device (#1797)', async () => {
  isPageAccount('A');
  const button = signOutButton();
  expect(button).toBeDefined();
  button?.props.onClick?.();
  await vi.waitFor(() => expect(page.signOut).toHaveBeenCalledWith({ scope: 'local' }));
  expect([...device]).toEqual([['waymark-signed-out', '']]);
  expect(page.forgetKept).not.toHaveBeenCalled();
});

it('a press after another tab put someone else on the device starts the page afresh', () => {
  const assign = vi.fn();
  vi.stubGlobal('window', { location: { assign } });
  isPageAccount('A');
  device.set('sb-x-auth-token', JSON.stringify({ access_token: 'b', user: { id: 'B' } }));
  signOutButton()?.props.onClick?.();
  expect(assign).toHaveBeenCalledWith('/');
  expect(device.get(WISH)).toBe('wanted');
  expect(page.signOut).not.toHaveBeenCalled();
});

it('it takes no press while a save is under way', () => {
  page.busy = true;
  expect(signOutButton()?.props.busy).toBe(true);
});
