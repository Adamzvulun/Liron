// What arrives after a result has stood a while goes below its buttons (#1412).
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { NextStep } from './NextStep.tsx';
import { leaveResult, tellPaid } from '../player/paidContracts.ts';

const page = vi.hoisted(() => ({
  states: [] as unknown[],
  below: null as object | null,
  holdTaps: vi.fn(),
  guardTap: vi.fn(),
  saves: undefined as object | undefined,
  leave: [] as (() => void)[],
}));
vi.mock('../player/useDialogFocus.ts', () => ({
  DOUBLE_PRESS_MS: 400,
  guardPage() {},
  guardTap: page.guardTap,
  holdTaps: page.holdTaps,
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => [page.states.length ? page.states.shift() : first, () => {}],
  useContext: () => ({ view: 'lesson', go() {}, again() {}, before: null, saves: page.saves }),
  useEffect: () => {},
  useLayoutEffect: (run: () => unknown) => {
    const leave = run();
    if (typeof leave === 'function') page.leave.push(leave as () => void);
  },
  useMemo: (make: () => unknown) => make(),
  useRef: (current: unknown) => ({ current }),
}));
vi.mock('react-dom', () => ({
  createPortal: (node: ReactNode) => <div data-below>{node}</div>,
}));
vi.mock('./useBelow.ts', async (original) => ({
  ...(await original<typeof import('./useBelow.ts')>()),
  useBelow: () => page.below,
  endOf: () => null,
}));
vi.mock('./replay.ts', () => ({ usePlayingAgain: () => null }));
vi.mock('./roadHere.ts', () => ({ useAfresh: () => () => false, RoadHereContext: {} }));
vi.mock('../player/ContractPaid.tsx', () => ({ ContractPaid: () => <p>paid</p> }));

const answer = { now: { kind: 'step', step: { door: 'fountain', invite: 'Drink.' } } };
const result = (below: boolean, is = '.lesson__card') => {
  page.below = below ? { querySelector: () => ({}), matches: (s: string) => s === is } : null;
  page.states = [{ answer, done: [] }, [{ id: 'a', title: 'First steps' }]];
  return renderToStaticMarkup(<>{NextStep({ again: 'Next run' })}</>);
};
const order = (html: string) =>
  ['First steps', 'Next: Drink', 'Next run'].sort((a, b) => html.indexOf(a) - html.indexOf(b));

beforeEach(() => {
  page.states = [];
  vi.restoreAllMocks();
  page.holdTaps.mockClear();
});

/** The answer comes this long after the result, in its place or below. */
const after = (ms: number, below = false) => {
  vi.spyOn(performance, 'now')
    .mockReturnValueOnce(1000)
    .mockReturnValue(1000 + ms);
  result(below);
};

it('in time: the finished step and “Next:” stand above the screen’s own button', () => {
  expect(order(result(false))).toEqual(['First steps', 'Next: Drink', 'Next run']);
});

it('late: they come below it, and “Next:” is wood beside a gold button', () => {
  const html = result(true);
  expect(order(html)).toEqual(['Next run', 'First steps', 'Next: Drink']);
  expect(html).toContain('btn--plain road-next__go');
});

/** Is the contract’s line with what came late, at the end of the card? */
const paidBelow = (html: string) => html.includes('<p>paid</p></div></div>');

it.each([
  ['a card: the contract’s line goes under “Next:”, so it pushes nothing', '.lesson__card', true],
  [
    'the whole Koch result (useBelow.test.ts): the line keeps its place in the score card',
    '.lesson__result',
    false,
  ],
])('late in %s', (_, is, moves) => {
  const html = result(true, is);
  expect(html).toContain('<p>paid</p>');
  expect(paidBelow(html)).toBe(moves);
});

it('a contract said before the road was late stays where it is', () => {
  tellPaid([10]);
  const html = result(true);
  leaveResult();
  expect(html).toContain('<p>paid</p>');
  expect(paidBelow(html)).toBe(false);
});

it('in its place after 400 ms, it moves the buttons: taps are held back', () => {
  after(600);
  expect(page.holdTaps).toHaveBeenCalled();
});

it.each([
  ['with the result', 100, false],
  ['below the buttons', 1500, true],
])('%s, nothing is held back', (_, ms, below) => {
  after(ms, below);
  expect(page.holdTaps).not.toHaveBeenCalled();
});

// The next round may have a box where this result had none (#1887): a double tap on “Practice
// again” pressed “Play the word again” under it.
it('left, a result guards the second of a double tap', () => {
  page.saves = {};
  result(false);
  page.guardTap.mockClear();
  page.leave.splice(0).forEach((leave) => leave());
  expect(page.guardTap).toHaveBeenCalled();
  page.saves = undefined;
});
