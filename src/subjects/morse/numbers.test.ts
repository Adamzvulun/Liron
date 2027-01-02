import { describe, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../core/subject.ts';
import { MORSE_CHARS } from './code.ts';
import { morseNumbers } from './numbers.tsx';
const KOCH = MORSE_CHARS.map((c) => c.char);
import type { MorsePlayer } from './player.ts';

const api = (state: unknown) => ({ peek: async () => state }) as unknown as SubjectApi;
const player = (play = vi.fn()) =>
  ({ play, unlock: vi.fn(), close: vi.fn() }) as unknown as MorsePlayer;

describe('numbers in Morse (#1964)', () => {
  it('has met a number once all its digits are met', async () => {
    expect(await morseNumbers(api(null), player()).met()).toEqual([]);
    const first = KOCH.findIndex((c) => /[1-9]/.test(c));
    const digit = KOCH[first] ?? '';
    expect(await morseNumbers(api({ unlocked: first + 1 }), player()).met()).toEqual(
      [1, 11, 111].map((n) => n * Number(digit)),
    );
    const all = await morseNumbers(api({ unlocked: KOCH.length }), player()).met();
    expect(all).toHaveLength(999);
  });

  it('taps the digits at the player’s speed, and stops when told', async () => {
    const stop = vi.fn();
    const play = vi.fn(async () => ({ done: new Promise<void>(() => {}), stop }));
    const [card] = await morseNumbers(api(null), player(play)).cards([24]);
    expect(card?.name).toBe('dot dot dash dash dash, dot dot dot dot dash');
    const leaving = new AbortController();
    void card?.play(leaving.signal);
    await Promise.resolve();
    expect(play).toHaveBeenCalledWith('24', expect.objectContaining({ charWpm: 20 }));
    await Promise.resolve();
    leaving.abort();
    expect(stop).toHaveBeenCalled();
  });

  it('says the next digit and its lesson, from the tower’s own order (#1962)', async () => {
    const lacks = (state: unknown) => morseNumbers(api(state), player()).lacks?.(5);
    expect(await lacks(null)).toEqual({
      need: 'In Morse, 2 digits.',
      have: 'You know none yet. The 5 comes in Lesson 23, and the 9 in Lesson 26.',
      href: '/signal-tower',
      go: 'To the Signal Tower',
      started: false,
    });
    expect(await lacks({ unlocked: KOCH.indexOf('5') + 1 })).toMatchObject({
      have: 'You know the 5. The 9 comes in Lesson 26.',
      started: true,
    });
  });
});
