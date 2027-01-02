// What the two screens hand wordQuestions (#1855): how far you’ve reached, and the check’s choosing.
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { MilestoneProbe } from '../MilestoneProbe.tsx';
import { parseProgress } from '../progress.ts';
import { sameChapter, type CoreWord } from './coreWords.ts';
import { WordLessons } from './WordLessons.tsx';

// No DOM here: a screen is called as the function it is, its states given in their order.
const page = vi.hoisted(() => ({
  states: [] as unknown[],
  effects: false,
  asked: vi.fn(() => []),
  chapters: [] as unknown[][],
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (first: unknown) => [page.states.length ? page.states.shift() : first, () => {}],
  useContext: (c: { _currentValue: unknown }) => c._currentValue,
  useEffect: (run: () => void) => {
    if (page.effects) run();
  },
  useMemo: (make: () => unknown) => make(),
  useCallback: (f: unknown) => f,
  useRef: (current: unknown) => ({ current }),
}));
vi.mock('./coreWords.ts', async (original) => ({
  ...(await original<typeof import('./coreWords.ts')>()),
  wordQuestions: page.asked,
  coreWordsFrom: () => page.chapters,
}));
vi.mock('../lesson/useAudio.ts', () => ({ useAudio: () => () => Promise.resolve() }));
vi.mock('../lesson/useSound.ts', () => ({
  useSound: () => ({ play() {}, deaf: () => false, heard: () => true }),
}));

const word = (chapter: number): CoreWord => ({
  deck: `pcav:${chapter}`,
  itemId: `word:pcav:${chapter}`,
  chapter,
  arabic: `ا${chapter}`,
  latin: '',
  hebrew: '',
  meaning: `m${chapter}`,
  audio: '',
});
page.chapters = [[word(1)], [word(2)], [word(3)]];

type Props = { children?: ReactNode; onNext?: (now: number) => void };
function find(node: unknown): Props[] {
  if (Array.isArray(node)) return node.flatMap(find);
  const e = node as ReactElement<Props> | null;
  if (!e || typeof e !== 'object' || !e.props) return [];
  return [...(e.props.onNext ? [e.props] : []), ...find(e.props.children)];
}

beforeEach(() => {
  page.states = [];
  page.effects = false;
  page.asked.mockClear();
});

describe('what the screens ask wordQuestions', () => {
  it('a lesson draws from no chapter past yours', () => {
    const progress = parseProgress({ lesson: 8, guest: true, words: { chapter: 2 } });
    const words = page.chapters[0];
    const meet = { kind: 'meet', index: 0, fresh: words, words };
    page.states = [progress, page.chapters, [], new Set(), false, false, meet];
    const [card] = find(WordLessons({ api: {} as SubjectApi }));
    card?.onNext?.(0);
    expect(page.asked).toHaveBeenCalledWith(words, [word(1), word(2)], expect.anything());
  });

  it('the monthly check chooses by chapter alone', async () => {
    page.effects = true;
    const api = {
      peek: () => Promise.resolve({ words: { chapter: 2 } }),
      privateContent: () => Promise.resolve({ items: [] }),
    } as unknown as SubjectApi;
    MilestoneProbe({ api, busy: false, onDone() {}, onSkip() {}, onFail() {} });
    await vi.waitFor(() => expect(page.asked).toHaveBeenCalled());
    const call = page.asked.mock.calls[0] as unknown[];
    expect(call[4]).toBe(sameChapter);
  });
});
