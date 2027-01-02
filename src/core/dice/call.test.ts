import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NumberCard, NumberTeller } from '../numbers.ts';
import { callDice, createTellers, GAP_MS, STALL_MS } from './call.ts';

const card = (n: number, play: NumberCard['play']): NumberCard => ({
  n,
  written: String(n),
  lang: 'en',
  dir: 'ltr',
  play,
});
const teller = (id: string, play: NumberCard['play'], fails = false): NumberTeller => ({
  id,
  name: id,
  load: async () => ({
    met: async () => [],
    cards: async (ns) => {
      if (fails) throw new Error('no deck');
      return ns.map((n) => card(n, () => play(new AbortController().signal)));
    },
  }),
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function call(list: readonly NumberTeller[], order: readonly string[]) {
  const told = vi.fn();
  const stop = new AbortController();
  const heard = callDice(createTellers(list), order, [5, 3], stop, told);
  return { told, stop, heard };
}

describe('Abu Sami’s call (#1964)', () => {
  it('says the two numbers one after the other', async () => {
    const play = vi.fn(async () => {});
    const { heard, told } = call([teller('arabic', play)], ['arabic']);
    await vi.advanceTimersByTimeAsync(GAP_MS - 1);
    expect(play).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await heard).toBe(true);
    expect(play).toHaveBeenCalledTimes(2);
    expect(told.mock.calls[0]?.[0]).toBe('arabic');
  });

  it('is told in the next language when the first has no numbers to give', async () => {
    const { heard, told } = call(
      [teller('arabic', async () => {}, true), teller('morse', async () => {})],
      ['arabic', 'morse'],
    );
    await vi.advanceTimersByTimeAsync(GAP_MS);
    expect(await heard).toBe(true);
    expect(told.mock.calls[0]?.[0]).toBe('morse');
  });

  it('is unheard, with its writing told, when a sound fails or never ends', async () => {
    for (const play of [
      async () => Promise.reject(new Error('no recording')),
      () => new Promise<void>(() => {}),
    ]) {
      const { heard, told } = call([teller('arabic', play)], ['arabic']);
      await vi.advanceTimersByTimeAsync(STALL_MS);
      expect(await heard).toBe(false);
      expect(told).toHaveBeenCalledTimes(1);
    }
  });

  it('asks for a subject’s numbers once, and again after a failure', async () => {
    const load = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ met: async () => [], cards: async () => [] });
    const tellers = createTellers([{ id: 'a', name: 'A', load }]);
    await expect(tellers.load('a')).rejects.toThrow('offline');
    await tellers.load('a');
    await tellers.load('a');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
