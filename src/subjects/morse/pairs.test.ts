import { describe, expect, it, vi } from 'vitest';
import { NEW_PROGRESS, unlockedChars } from './lesson/progress.ts';
import { fewLine, missingChars, morsePair, morsePairs } from './pairs.tsx';

const known = (unlocked: number) => ({ ...NEW_PROGRESS, unlocked });
const playback = (done = Promise.resolve()) => ({ stop: vi.fn(), done, startsAt: 0, chars: [] });

describe('Morse’s cards for Pairs (#1913)', () => {
  it('says how many more characters it needs under four', () => {
    expect([2, 3, 4, 9].map((n) => missingChars(known(n)))).toEqual([2, 1, 0, 0]);
    expect([1, 2].map(fewLine)).toEqual([
      'Pairs needs 4 letters. Learn 1 more in Lessons.',
      'Pairs needs 4 letters. Learn 2 more in Lessons.',
    ]);
  });

  it('picks six at random from the characters learned, or all when there are fewer', () => {
    const player = { play: vi.fn() };
    for (const n of [4, 5])
      expect(
        morsePairs(known(n), player)
          .map((p) => p.id)
          .sort(),
      ).toEqual([...unlockedChars(known(n))].sort());
    const six = morsePairs(known(12), player, () => 0).map((p) => p.id);
    expect(new Set(six).size).toBe(6);
    for (const c of six) expect(unlockedChars(known(12))).toContain(c);
    expect(morsePairs(known(12), player, () => 0.999999).map((p) => p.id)).not.toEqual(six);
    expect(player.play).not.toHaveBeenCalled();
  });

  it('writes and names the taps', () => {
    const k = morsePairs(known(4), { play: vi.fn() }).find((p) => p.id === 'K');
    expect([k?.sign, k?.signName, k?.written, k?.writtenName]).toEqual([
      'K',
      'K',
      expect.objectContaining({ props: { of: '-.-' } }),
      'dash dot dash',
    ]);
  });

  it('names a punctuation mark, so that it is never silent', () => {
    const period = morsePair('.', { play: vi.fn() }, 20);
    expect([period.sign, period.signName, period.under]).toEqual([
      '.',
      'the period (.)',
      'the period',
    ]);
  });

  it('plays at the player’s own speed, and stops when told, also while still starting', async () => {
    const progress = { ...known(4), charWpm: 15 };
    const first = playback(new Promise<void>(() => {}));
    const late = playback();
    const player = { play: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(late) };
    const [pair] = morsePairs(progress, player);
    const stop = new AbortController();
    void pair?.play(stop.signal);
    await Promise.resolve();
    expect(player.play).toHaveBeenCalledWith(pair?.id, { charWpm: 15 });
    stop.abort();
    expect(first.stop).toHaveBeenCalled();
    await pair?.play(stop.signal);
    expect(late.stop).toHaveBeenCalled();
  });
});
