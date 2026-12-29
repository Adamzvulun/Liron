// What arrives after a result has stood a while goes below its buttons (#1412).
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { NextStep } from './NextStep.tsx';

const page = vi.hoisted(() => ({ states: [] as unknown[], below: null as object | null }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => [page.states.length ? page.states.shift() : first, () => {}],
  useContext: () => ({ view: 'lesson', go() {}, again() {}, before: null }),
  useEffect: () => {},
  useMemo: (make: () => unknown) => make(),
  useRef: (current: unknown) => ({ current }),
}));
vi.mock('react-dom', () => ({
  createPortal: (node: ReactNode) => <div data-below>{node}</div>,
}));
vi.mock('./useBelow.ts', () => ({ useBelow: () => page.below }));
vi.mock('./replay.ts', () => ({ usePlayingAgain: () => null }));
vi.mock('./roadHere.ts', () => ({ useAfresh: () => () => false, RoadHereContext: {} }));
vi.mock('../player/ContractPaid.tsx', () => ({ ContractPaid: () => <p>paid</p> }));

const answer = { now: { kind: 'step', step: { door: 'fountain', invite: 'Drink.' } } };
const result = (below: boolean) => {
  page.below = below ? { querySelector: () => ({}) } : null;
  page.states = [{ answer, done: [] }, [{ id: 'a', title: 'First steps' }]];
  return renderToStaticMarkup(<>{NextStep({ again: 'Next run' })}</>);
};
const order = (html: string) =>
  ['First steps', 'Next: Drink', 'Next run'].sort((a, b) => html.indexOf(a) - html.indexOf(b));

beforeEach(() => (page.states = []));

it('in time: the finished step and “Next:” stand above the screen’s own button', () => {
  expect(order(result(false))).toEqual(['First steps', 'Next: Drink', 'Next run']);
});

it('late: they come below it, and “Next:” is wood beside a gold button', () => {
  const html = result(true);
  expect(order(html)).toEqual(['Next run', 'First steps', 'Next: Drink']);
  expect(html).toContain('btn--plain road-next__go');
});
