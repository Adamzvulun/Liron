import type { ReactElement, ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { SettingsPage } from './Settings.tsx';

// There is no DOM here: the page is called as a function, with its hooks kept by hand.
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useState: (first: unknown) => [first, () => {}],
  useRef: (first: unknown) => ({ current: first }),
  useEffect: () => {},
  useLayoutEffect: () => {},
  useSyncExternalStore: (_: unknown, get: () => unknown) => get(),
}));

type Props = { title?: string; onClick?: () => void; children?: ReactNode };

/** The row of the page with this title. */
function row(node: ReactNode, title: string): Props | undefined {
  if (Array.isArray(node)) return node.map((n) => row(n, title)).find(Boolean);
  const props = (node as ReactElement<Props> | null)?.props;
  if (!props) return undefined;
  return props.title === title && props.onClick ? props : row(props.children, title);
}

it('signs out once when pressed again while the other tabs are being asked', async () => {
  let answer = () => {};
  const query = vi.fn(() => new Promise((done) => (answer = () => done({ held: [] }))));
  vi.stubGlobal('navigator', { locks: { query } });
  const onSignOut = vi.fn();
  const page = SettingsPage({
    state: { profile: null } as Parameters<typeof SettingsPage>[0]['state'],
    onNameChange: async () => true,
    onSignOut,
  });
  const signOut = row(page, 'Sign out')?.onClick;
  signOut?.();
  signOut?.();
  answer();
  await new Promise((done) => setTimeout(done));
  expect(onSignOut.mock.calls).toHaveLength(1);
  expect(query).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});
