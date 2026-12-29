import type { ReactElement, ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { JoinScreen } from './AuthScreens.tsx';

// No DOM here: the screen is called as the function it is, as after a check that failed.
const page = vi.hoisted(() => ({
  focus: vi.fn(),
  set: vi.fn(),
  effects: [] as (() => void)[],
  tries: 0,
}));
vi.mock('./invites.ts', async (original) => ({
  ...(await original<typeof import('./invites.ts')>()),
  checkInvite: async () => ({ state: 'failed', from: null }),
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useId: () => 'id',
  useEffect: (run: () => void) => void page.effects.push(run),
  useRef: (start: unknown) => ({ current: start === null ? { focus: page.focus } : start }),
  useState: (start: unknown) => [
    start === 'checking' ? 'failed' : start === 0 ? page.tries : start,
    page.set,
  ],
}));

type Props = { children?: ReactNode; onClick?: () => void };
function find(node: unknown, words: string): ReactElement<Props> | undefined {
  if (Array.isArray(node)) return node.map((n) => find(n, words)).find(Boolean);
  const e = node as ReactElement<Props> | null;
  if (!e?.props) return undefined;
  return e.props.children === words ? e : find(e.props.children, words);
}

it('“Try again” asks anew and leaves the keyboard on the title (#1414)', () => {
  const button = find(JoinScreen({ code: 'ab'.repeat(32) }), 'Try again');
  button?.props.onClick?.();
  expect(page.focus).toHaveBeenCalled();
  expect(page.set).toHaveBeenCalledWith('checking');
});

it('a second try’s answer waits out a double tap (#1414)', async () => {
  vi.useFakeTimers();
  page.set.mockClear();
  page.effects.length = 0;
  page.tries = 1;
  JoinScreen({ code: 'ab'.repeat(32) });
  page.effects.forEach((run) => run());
  await vi.advanceTimersByTimeAsync(499);
  expect(page.set).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(page.set).toHaveBeenCalledWith('failed');
  vi.useRealTimers();
});
