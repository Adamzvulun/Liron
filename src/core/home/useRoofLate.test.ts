// A purchase with no answer (#1417): said after the wait, the offer can be pressed again, and an
// older press that fails late says nothing over the newer one.
import { afterEach, expect, it, vi } from 'vitest';
import { STARTER } from './layout.ts';
import { SAVE_WAIT_MS } from './savesFirst.ts';
import { useRoof } from './useRoof.ts';

const set = vi.hoisted(() => vi.fn());
vi.mock('react', () => ({
  useState: (first: unknown) => [first, set],
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  set.mockClear();
});

it('is late after the wait, and an older failure is dropped', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', new EventTarget());
  const answers: ((why: string | null) => void)[] = [];
  const read = vi.fn(() => Promise.resolve(STARTER));
  const roofs = useRoof(read, () => new Promise((done) => answers.push(done)));
  const first = roofs.open();
  await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS - 1);
  set.mockClear();
  await vi.advanceTimersByTimeAsync(1);
  // Busy no longer, and late.
  expect(set.mock.calls).toEqual([[false], [true]]);
  void roofs.open();
  answers[0]?.('Not enough gems yet.');
  await first;
  expect(read).not.toHaveBeenCalled();
  expect(set).not.toHaveBeenCalledWith('Not enough gems yet.');
});
