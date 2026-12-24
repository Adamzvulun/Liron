import { isValidElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdReloadWhile } from '../staleTab.ts';
import { Reload } from './Reload.tsx';

// There is no DOM here, and only the first drawing is needed: the hooks just hand back values.
const set = vi.hoisted(() => vi.fn());
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useState: (first: unknown) => [first, set],
  useRef: (first: unknown) => ({ current: first }),
  useCallback: (f: unknown) => f,
  useEffect: () => {},
  useLayoutEffect: () => {},
}));

let busy = false;
holdReloadWhile(() => busy, 'Signal Tower');

type Press = (e: object) => void;

/** The press of the link to the square, found in what is drawn. */
function linkPress(node: ReactNode): Press | undefined {
  if (Array.isArray(node)) return node.map(linkPress).find(Boolean);
  if (!isValidElement<{ children?: ReactNode; onClick?: Press }>(node)) return undefined;
  return node.type === 'a' ? node.props.onClick : linkPress(node.props.children);
}

beforeEach(() => vi.stubGlobal('window', { location: { reload: () => {} } }));
afterEach(() => vi.unstubAllGlobals());

// The screen around the whole app: its link loads the page, and a browser test has nothing
// unsaved there to lose.
describe('the way to the square that loads the page afresh', () => {
  it.each([
    ['is stopped while something is unsaved', true, 1],
    ['goes when nothing is', false, 0],
  ])('%s', (_, unsaved, stops) => {
    busy = unsaved;
    set.mockClear();
    const preventDefault = vi.fn();
    linkPress(Reload({ home: true }))?.({ preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(stops);
    // What the warning will ask for.
    expect(set.mock.calls).toEqual(unsaved ? [['a lesson in the Signal Tower']] : []);
  });
});
