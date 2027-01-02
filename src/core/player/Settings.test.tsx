import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { SettingsPage } from './Settings.tsx';

// There is no DOM here: the page is called as a function, with its hooks kept by hand.
const set = vi.hoisted(() => vi.fn());
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useState: (first: unknown) => [first, set],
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

/** What a part of the page draws: the element of that name, called as the page is. */
function part(node: ReactNode, name: string): ReactNode {
  if (Array.isArray(node)) return node.map((n) => part(n, name)).find(Boolean);
  const el = node as ReactElement<Props> | null;
  if (!el?.props) return undefined;
  if (typeof el.type === 'function' && el.type.name === name)
    return (el.type as (props: Props) => ReactNode)(el.props);
  return part(el.props.children, name);
}

it('forgets and deletes nothing while a way out is being looked into (#1425)', async () => {
  let answer = () => {};
  const query = vi.fn(() => new Promise((done) => (answer = () => done({ held: [] }))));
  vi.stubGlobal('navigator', { locks: { query } });
  const switching = {
    other: () => ({ name: 'Keeper' }),
    watch: () => () => {},
    held: () => false,
    said: () => '',
    forget: vi.fn(),
    switchTo: vi.fn(async () => null),
    addAnother: vi.fn(async () => null),
  };
  const page = SettingsPage({
    state: { profile: null } as Parameters<typeof SettingsPage>[0]['state'],
    onNameChange: async () => true,
    onSignOut: () => {},
    switching,
    account: {} as Parameters<typeof SettingsPage>[0]['account'],
  });
  const accounts = part(page, 'SwitchRows');
  row(accounts, 'Switch to Keeper')?.onClick?.();
  expect(query).toHaveBeenCalledOnce();
  set.mockClear();
  row(accounts, 'Forget Keeper')?.onClick?.();
  row(part(page, 'DeleteRow'), 'Delete my account')?.onClick?.();
  expect(switching.forget).not.toHaveBeenCalled();
  expect(set).not.toHaveBeenCalled();
  answer();
  await new Promise((done) => setTimeout(done));
  expect(switching.switchTo).toHaveBeenCalledOnce();
  // Once the answer is in, the row below takes a press again.
  row(accounts, 'Forget Keeper')?.onClick?.();
  expect(switching.forget).toHaveBeenCalledOnce();
  vi.unstubAllGlobals();
});

it('asks before signing out while the device keeps a round no open tab holds (#1698)', async () => {
  const round = { id: 'round-1', subject: 'morse', refused: 0, state: {} };
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([round]) });
  const onSignOut = vi.fn();
  const page = SettingsPage({
    state: { profile: null } as Parameters<typeof SettingsPage>[0]['state'],
    onNameChange: async () => true,
    onSignOut,
  });
  set.mockClear();
  row(page, 'Sign out')?.onClick?.();
  await new Promise((done) => setTimeout(done));
  expect(onSignOut.mock.calls).toEqual([]);
  expect(set).toHaveBeenCalledWith({ here: '', tabs: 0 });
  vi.unstubAllGlobals();
});

it('says nothing of an old name save that fails after a newer one worked', async () => {
  const answers: ((ok: boolean) => void)[] = [];
  const page = SettingsPage({
    state: { profile: null } as Parameters<typeof SettingsPage>[0]['state'],
    onNameChange: () => new Promise<boolean>((done) => answers.push(done)),
    onSignOut: () => {},
  });
  type Field = ReactElement<{ onNameChange: (draft: string) => Promise<boolean> }>;
  const save = (part(page, 'NameRow') as ReactElement<{ children: Field }>).props.children.props
    .onNameChange;
  set.mockClear();
  const old = save('Zed');
  const newer = save('Zee');
  answers[1]?.(true);
  await newer;
  answers[0]?.(false);
  await old;
  expect(set.mock.calls).toEqual([[''], [''], ['']]);
  // The newest try does speak.
  set.mockClear();
  const last = save('Zia');
  answers[2]?.(false);
  await last;
  expect(set).toHaveBeenLastCalledWith('Couldn’t save your name. Try again.');
});

it('keeps the switch’s room while the recordings answer is read, so no row below moves (#1394)', () => {
  const choice = { read: () => new Promise<boolean>(() => {}), save: async () => {} };
  const page = SettingsPage({
    state: { profile: null } as Parameters<typeof SettingsPage>[0]['state'],
    onNameChange: async () => true,
    onSignOut: () => {},
    recordings: choice,
  });
  // The page's recordings row, drawn as it is before its answer.
  const find = (node: ReactNode): ReactElement | undefined => {
    if (Array.isArray(node)) return node.map(find).find(Boolean);
    const el = node as ReactElement<{ choice?: unknown; children?: ReactNode }> | null;
    if (!el?.props) return undefined;
    return el.props.choice === choice ? el : find(el.props.children);
  };
  const row = find(page) as ReactElement<object, (p: object) => ReactElement>;
  // The hooks here hand back their first value: 'reading'.
  const html = renderToStaticMarkup(row.type(row.props));
  expect(html).toContain('class="settings__switch" aria-hidden="true"');
  // Room only: an answer not read is never shown as a switch that is off.
  expect(html).not.toContain('<input');
});
