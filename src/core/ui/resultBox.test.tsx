// The box for a save that waits (#1698, #1887): what it says, when it offers to send, and that a
// result's own box is the only one.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { memoryStore } from '../progress/store.ts';
import { subjectApi } from '../progress/subjectApi.ts';
import type { SaveStatus } from '../subject.ts';
import { NotSaved } from './NotSaved.tsx';
import { claimSaves } from './savesClaim.ts';

const page = vi.hoisted(() => ({
  status: null as string | null,
  wasUp: false,
  holdTaps: vi.fn(),
  guardTap: vi.fn(),
  // What the effects would run as the box goes away.
  leaving: [] as (() => void)[],
  // Set by the one case that draws the same box again: its states are kept between draws.
  kept: null as unknown[] | null,
  next: 0,
}));
vi.mock('../player/useDialogFocus.ts', () => ({
  holdTaps: page.holdTaps,
  guardTap: page.guardTap,
}));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  // The first state is the status.
  useState: (first: unknown) => {
    const { kept } = page;
    if (!kept) return [first === null ? page.status : first, () => {}];
    const i = page.next++;
    if (i === kept.length) kept.push(first);
    return [kept[i], (v: unknown) => (kept[i] = v)];
  },
  useSyncExternalStore: (_: unknown, now: () => unknown) => now(),
  useEffect: (run: () => unknown) => {
    const off = run();
    if (typeof off === 'function') page.leaving.push(off as () => void);
  },
  // Refs that start false: whether the box was already up is the one that is read.
  useRef: (first: unknown) => ({ current: first === false ? page.wasUp : first }),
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

  it('one that failed has its button, which a result names apart from “Try again”', () => {
    expect(box('kept')).toContain('Try again');
    expect(box('kept', true)).toContain('Save now');
    expect(box('kept', true)).not.toContain('Try again');
  });

  // A screen with no NextStep puts the result’s box itself, so the box guards its own leaving.
  it.each([
    ['a result’s', true, 1],
    ['a screen’s own', false, 0],
  ])('%s box left: the second of a double tap is held', (_, result, guarded) => {
    page.leaving.length = 0;
    page.guardTap.mockClear();
    box('kept', result);
    page.leaving.forEach((off) => off());
    expect(page.guardTap).toHaveBeenCalledTimes(guarded);
  });

  // A finger on its way to what the box now covers must not send (#1887).
  it.each([
    ['a result’s box comes with its button: presses on it are held', 'kept', true, false, 1],
    ['the button comes on a box that was up: nothing is held', 'kept', true, true, 0],
    ['no button: nothing is held', 'sending', true, false, 0],
    ['a screen’s own box covers nothing: nothing is held', 'kept', false, false, 0],
  ] as const)('%s', (_, status, result, wasUp, held) => {
    page.holdTaps.mockClear();
    page.wasUp = wasUp;
    box(status, result);
    expect(page.holdTaps).toHaveBeenCalledTimes(held);
    page.wasUp = false;
  });

  it('a result’s box is the only one: a screen’s says nothing beside it', () => {
    const release = claimSaves();
    expect(box('kept')).toBe('');
    expect(box('kept', true)).toContain('not-saved--late');
    release();
    expect(box('kept')).toContain('Not saved yet');
  });

  // The rooms’ own box is there all along, hidden under a result’s (#1887).
  it('a save a result has said is saved is not said again at the next desk', () => {
    page.kept = [];
    let told: (status: SaveStatus) => void = () => {};
    const saves = { ...api, watchSaves: (tell: typeof told) => ((told = tell), () => {}) };
    const draw = () => {
      page.next = 0;
      return renderToStaticMarkup(<NotSaved api={saves} />);
    };
    draw();
    told('kept');
    draw();
    const release = claimSaves();
    told('saved');
    draw();
    release();
    const after = draw();
    page.kept = null;
    expect(after).not.toContain('It’s saved now.');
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
