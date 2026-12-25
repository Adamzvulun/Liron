// The history entries behind open windows (#1407), on a history kept by hand.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let entries: { state: unknown; path: string }[];
let at: number;
let heard: (e: { timeStamp: number }) => void;
/** Steps asked for and not yet landed: the browser answers later. */
let asked: number[];
let steps: typeof import('./backStep.ts');
// The router's way in, ahead of the page's own listeners (the friend's house journey plays it).
vi.mock('../router.ts', () => ({ hearFirst: (hear: typeof heard) => (heard = hear) }));

const goBy = (n: number, timeStamp = 0) => {
  at += n;
  heard({ timeStamp });
};
const land = () => asked.splice(0).forEach((n) => goBy(n));
const settle = () => new Promise((done) => setTimeout(done));

// A test that fails mustn't leave its fake timers to the next.
afterEach(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  vi.resetModules();
  entries = [
    { state: null, path: '/' },
    { state: null, path: '/house' },
  ];
  at = 1;
  asked = [];
  vi.stubGlobal('window', {
    location: {
      get pathname() {
        return entries[at]?.path;
      },
      search: '',
    },
    history: {
      get state() {
        return entries[at]?.state;
      },
      pushState: (state: unknown) => {
        entries.splice(++at, Infinity, { state, path: entries[at - 1]?.path ?? '' });
      },
      go: (n: number) => asked.push(n),
    },
  });
  steps = await import('./backStep.ts');
});

it('Back closes the window on top, one at a time', async () => {
  const first = vi.fn(() => false);
  const second = vi.fn(() => false);
  steps.openStep(first);
  const closeSecond = steps.openStep(second);
  await settle();
  expect(at).toBe(3);

  goBy(-1, 700);
  expect(second).toHaveBeenCalledWith(700);
  expect(first).not.toHaveBeenCalled();
  closeSecond();
  await settle();
  expect([at, asked]).toEqual([2, []]);
});

it('a refused Back steps forward again and adds no entry', async () => {
  const stays = vi.fn(() => true);
  steps.openStep(stays);
  await settle();
  goBy(-1);
  // No push: one with no tap behind it has Chrome’s own Back skip the page’s entries.
  expect([asked, entries.length, at]).toEqual([[1], 3, 1]);
  land();
  expect([at, asked, stays.mock.calls.length]).toEqual([2, [], 1]);
});

it('a second Back that lands instead of the step forward keeps the window', async () => {
  const stays = vi.fn(() => true);
  steps.openStep(stays);
  await settle();
  goBy(-1);
  asked.length = 0;
  heard({ timeStamp: 0 });
  expect(asked).toEqual([1]);
  land();
  expect([at, asked]).toEqual([2, []]);
});

/** A step asked for and given up on: the browser still has it to land. */
const giveUp = async () => {
  await vi.advanceTimersByTimeAsync(1000);
  expect(asked).toHaveLength(1);
};

it('a late step back is not asked for twice, and a window opened meanwhile keeps its entry', async () => {
  vi.useFakeTimers();
  const close = steps.openStep(() => false);
  await vi.advanceTimersByTimeAsync(0);
  close();
  await vi.advanceTimersByTimeAsync(0);
  await giveUp();
  // Another change on the page doesn't ask for it again.
  steps.openStep(() => false)();
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toEqual([-1]);
  const stays = vi.fn(() => false);
  steps.openStep(stays);
  await vi.advanceTimersByTimeAsync(0);
  land();
  await vi.advanceTimersByTimeAsync(0);
  expect([at, asked, stays.mock.calls.length]).toEqual([2, [], 0]);
});

it('a late step back that leaves a window open is known for ours', async () => {
  vi.useFakeTimers();
  steps.openStep(() => false);
  const close = steps.openStep(() => false);
  await vi.advanceTimersByTimeAsync(0);
  close();
  await vi.advanceTimersByTimeAsync(0);
  await giveUp();
  const stays = vi.fn(() => false);
  steps.openStep(stays);
  await vi.advanceTimersByTimeAsync(0);
  land();
  // Not the player’s Back: the new window isn’t asked, and gets its entry.
  expect([at, asked, stays.mock.calls.length]).toEqual([3, [], 0]);
});

it('a late step forward does no harm, though the window closed meanwhile', async () => {
  vi.useFakeTimers();
  const close = steps.openStep(() => true);
  await vi.advanceTimersByTimeAsync(0);
  goBy(-1);
  await giveUp();
  // No push in its place, and nothing to step back over yet.
  expect([at, entries.length]).toEqual([1, 3]);
  close();
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toEqual([1]);
  land();
  expect(asked).toEqual([-1]);
  land();
  expect([at, asked]).toEqual([1, []]);
});

it('leaving on a slow step gets there once, when it lands', async () => {
  vi.useFakeTimers();
  steps.openStep(() => false);
  await vi.advanceTimersByTimeAsync(0);
  const after = vi.fn();
  steps.dropBackStep(after);
  await giveUp();
  steps.dropBackStep(after);
  expect([asked, after.mock.calls.length]).toEqual([[-1], 0]);
  land();
  await vi.advanceTimersByTimeAsync(0);
  // Both presses are told; going to the same address twice is once.
  expect([at, asked, after.mock.calls.length]).toEqual([1, [], 2]);
});

it('the player’s own Back, before a late step, drops the way out that waited', async () => {
  vi.useFakeTimers();
  const closers = [steps.openStep(() => false), steps.openStep(() => false)];
  await vi.advanceTimersByTimeAsync(0);
  const after = vi.fn();
  steps.dropBackStep(after);
  await giveUp();
  goBy(-1);
  asked.length = 0;
  // Nothing is late any more: windows closing step back again.
  closers.forEach((close) => close());
  await vi.advanceTimersByTimeAsync(0);
  expect(asked).toEqual([-1]);
  land();
  await vi.advanceTimersByTimeAsync(0);
  expect(after).not.toHaveBeenCalled();
});

it('closed some other way, its entry goes, and only once', async () => {
  const close = steps.openStep(() => false);
  await settle();
  close();
  await settle();
  await settle();
  expect(asked).toEqual([-1]);
  land();
  expect(at).toBe(1);
});

it('a window opened while a step back is under way still gets its entry', async () => {
  const close = steps.openStep(() => false);
  await settle();
  close();
  await settle();
  steps.openStep(() => false);
  await settle();
  land();
  expect(at).toBe(2);
});

it('one window for another leaves the history alone', async () => {
  const close = steps.openStep(() => false);
  await settle();
  close();
  steps.openStep(() => false);
  await settle();
  expect([at, asked]).toEqual([2, []]);
});

it('a left entry with nothing open is stepped off: Forward, a reload, a link out', async () => {
  const close = steps.openStep(() => false);
  await settle();
  goBy(-1);
  close();
  await settle();
  goBy(1);
  expect(asked).toEqual([-1]);
});

it('leaving twice steps back once, and both are told after', async () => {
  steps.openStep(() => false);
  await settle();
  const first = vi.fn();
  const second = vi.fn();
  steps.dropBackStep(first);
  steps.dropBackStep(second);
  expect(asked).toEqual([-1]);
  expect(first).not.toHaveBeenCalled();
  land();
  await settle();
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
  // The window is still counted until the page it was on goes: nothing is stepped for it.
  expect([at, asked]).toEqual([1, []]);
});

it('with no entry, leaving is at once', () => {
  const after = vi.fn();
  steps.dropBackStep(after);
  expect(after).toHaveBeenCalledOnce();
});
