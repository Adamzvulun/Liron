// The box for a save that waits (#1698, #1887): what it says, when it offers to send, and that a
// result's own box is the only one.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { memoryStore } from '../progress/store.ts';
import { subjectApi } from '../progress/subjectApi.ts';
import type { SaveStatus } from '../subject.ts';
import { NotSaved } from './NotSaved.tsx';
import { claimSaves } from './savesClaim.ts';

const page = vi.hoisted(() => ({ status: null as string | null }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  // The first state is the status.
  useState: (first: unknown) => [first === null ? page.status : first, () => {}],
  useSyncExternalStore: (_: unknown, now: () => unknown) => now(),
}));

const api = { watchSaves: () => () => {}, saveNow: async () => {} };
const box = (status: SaveStatus, result = false) => {
  page.status = status;
  return renderToStaticMarkup(<NotSaved api={api} result={result} />);
};

describe('the box for a save that waits', () => {
  it.each([
    ['sending', 'It’s kept on this device, and Waymark is still sending it.'],
    ['sending-open', 'Keep this page open: Waymark is still sending it.'],
  ] as const)('%s: says so, with no “Try again” that could do nothing', (status, words) => {
    expect(box(status)).toContain(`Not saved yet. ${words}`);
    expect(box(status)).not.toContain('<button');
  });

  it('one that failed has its button', () => {
    expect(box('kept')).toContain('Try again');
  });

  it('a result’s box is the only one: a screen’s says nothing beside it', () => {
    const release = claimSaves();
    expect(box('kept')).toBe('');
    expect(box('kept', true)).toContain('not-saved--late');
    release();
    expect(box('kept')).toContain('Not saved yet');
  });
});

// The box lives with its result, so the next screen starts with none and asks the saves afresh.
describe('a result left before the 15 s', () => {
  it.each([
    ['answered meanwhile: nothing on the next screen', true, false],
    ['still out: the next screen says so', false, true],
  ])('%s', async (_, answered, shown) => {
    vi.useFakeTimers();
    const store = memoryStore();
    let answer = () => {};
    const real = store.saveSession;
    store.saveSession = async (...a) => {
      await new Promise<void>((go) => (answer = go));
      return real(...a);
    };
    const saves = subjectApi({ id: 'morse' }, store);
    void saves.saveSession({ xp: 7 });
    await vi.advanceTimersByTimeAsync(5_000);
    if (answered) answer();
    await vi.advanceTimersByTimeAsync(20_000);
    let status: SaveStatus = null;
    saves.watchSaves((s) => (status = s));
    expect(box(status).includes('Not saved yet')).toBe(shown);
    expect(box(status)).not.toContain('It’s saved now');
    vi.useRealTimers();
  });
});
