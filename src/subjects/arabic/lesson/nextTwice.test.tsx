// A double press in the letter lessons, and what a placed player is told at the Sign (#1412).
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseProgress } from '../progress.ts';
import { Practice, ScriptLesson } from './ScriptLesson.tsx';
import { Trial } from './Trial.tsx';

// No DOM here: a screen is called as the function it is, its states given in their order.
const page = vi.hoisted(() => ({ states: [] as unknown[], guardTap: vi.fn(), guardPage: vi.fn() }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => [page.states.length ? page.states.shift() : first, () => {}],
  useContext: (c: { _currentValue: unknown }) => c._currentValue,
  useEffect: () => {},
  useLayoutEffect: () => {},
  useMemo: (make: () => unknown) => make(),
  useCallback: (f: unknown) => f,
  useRef: (current: unknown) => ({ current }),
}));
vi.mock('../../../core/player/useDialogFocus.ts', () => ({
  guardTap: page.guardTap,
  guardPage: page.guardPage,
}));
vi.mock('./useAudio.ts', () => ({ useAudio: () => () => Promise.resolve() }));
vi.mock('./useSound.ts', () => ({
  useSound: () => ({ play() {}, deaf: () => false, heard: () => true }),
}));
vi.mock('./questions.ts', async (original) => ({
  ...(await original<typeof import('./questions.ts')>()),
  listenQuestions: () => [],
  readQuestions: () => [],
}));

type Props = { children?: ReactNode; onNext?: () => void; autoFocus?: boolean; role?: string };
function find(node: unknown, is: (p: Props) => boolean): Props[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, is));
  const e = node as ReactElement<Props> | null;
  if (!e || typeof e !== 'object' || !e.props) return [];
  return [...(is(e.props) ? [e.props] : []), ...find(e.props.children, is)];
}
const api = {} as never;
const word = {} as never;

beforeEach(() => {
  page.states = [];
  vi.clearAllMocks();
});

describe('the last Meet card', () => {
  it('guards its “Start practice” against the second press, by tap and by key', () => {
    const progress = parseProgress({ lesson: 1 });
    page.states = [progress, [word], false, false, { kind: 'meet', index: 7 }];
    const [card] = find(ScriptLesson({ api }), (p) => !!p.onNext);
    card?.onNext?.();
    expect(page.guardTap).toHaveBeenCalled();
    expect(page.guardPage).toHaveBeenCalledWith();
  });
});

describe('the card “Next” turns to (the focus stays on “Next”)', () => {
  const told = (index: number) => {
    page.states = [parseProgress({ lesson: 1 }), [word], false, false, { kind: 'meet', index }];
    const [status] = find(ScriptLesson({ api }), (p) => p.role === 'status');
    return status;
  };

  it('is told to a screen reader', () => {
    const status = told(1);
    expect(renderToStaticMarkup(<>{status?.children}</>)).toContain('New card, 2 of 8');
  });

  it('has its place there, empty, from the first card', () => {
    const status = told(0);
    expect(status).toBeDefined();
    expect(status?.children).toBeFalsy();
  });
});

describe('a “read it aloud” question, once heard', () => {
  it('puts the focus on “Hear it again”', () => {
    page.states = [null, null, true];
    const screen = Practice({
      question: {
        kind: 'read',
        script: 'say',
        shown: 'x',
        answer: '',
        choices: [],
        marks: [],
        word: { arabic: 'x', hebrew: 'x', sound: 'x', letters: [], audio: 'a' },
      } as never,
      index: 0,
      count: 1,
      play: (() => Promise.resolve()) as never,
      before: [],
      onAnswered: () => {},
    });
    const [again] = find(screen, (p) => [p.children].flat().includes('▶ Hear it again'));
    expect(again?.autoFocus).toBe(true);
  });
});

describe('the Painted Sign by its address, too early', () => {
  const sign = (state: object) => {
    page.states = [parseProgress(state), [word], false, false, { kind: 'start' }];
    return renderToStaticMarkup(<>{Trial({ api })}</>);
  };

  it('asks a player placed part way for the rest of the lessons', () => {
    const html = sign({ lesson: 4, placed: 3 });
    expect(html).toContain('pass the rest of the lessons');
    expect(html).not.toContain('milestones');
  });

  it('asks anyone else to light all the milestones', () => {
    expect(sign({ lesson: 4 })).toContain('light all 8 milestones on the road');
  });
});
