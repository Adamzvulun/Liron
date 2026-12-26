import { describe, expect, it } from 'vitest';
import { schedule } from '../timing.ts';
import { MORSE_CHARS } from '../code.ts';
import { buildRun, GROUP_SIZE, RUN_SECONDS, seededRandom } from './build.ts';
import { nextEffectiveWpm, passesGate, replayResult, scoreCopy, SKIP } from './score.ts';

const split = (s: string) => s.split('');

describe('scoreCopy', () => {
  it('scores a perfect copy', () => {
    const s = scoreCopy(split('KMKMM'), split('KMKMM'));
    expect(s.accuracy).toBe(1);
    expect(s.byChar.get('M')).toEqual({ right: 3, played: 3 });
  });

  it('counts a missed character once, without shifting the rest', () => {
    const s = scoreCopy(split('KMUKM'), split('KMKM'));
    expect(s.results.map((r) => r.right)).toEqual([true, true, false, true, true]);
    expect(s.accuracy).toBeCloseTo(0.8);
  });

  it('ignores an extra character', () => {
    const s = scoreCopy(split('KMK'), split('KMMK'));
    expect(s.right).toBe(3);
    expect(s.extra).toBe(1);
    expect(s.accuracy).toBeCloseTo(3 / 4);
  });

  it("can't be passed by mashing keys (extra characters count as errors)", () => {
    const played = Array.from({ length: 100 }, (_, i) => ((i * 7) % 3 === 0 ? 'K' : 'M'));
    const mashed = Array.from({ length: 200 }, (_, i) => (i % 2 ? 'M' : 'K'));
    const s = scoreCopy(played, mashed);
    expect(s.right).toBe(100);
    expect(s.accuracy).toBeLessThanOrEqual(0.5);
  });

  it('counts extra characters at the start too', () => {
    const s = scoreCopy(split('KM'), split('MMKM'));
    expect(s.extra).toBe(2);
    expect(s.accuracy).toBeCloseTo(0.5);
  });

  it('marks a skip and a wrong letter as misses', () => {
    const s = scoreCopy(split('KMK'), ['K', SKIP, 'M']);
    expect(s.results).toEqual([
      { char: 'K', copied: 'K', right: true },
      { char: 'M', copied: SKIP, right: false },
      { char: 'K', copied: 'M', right: false },
    ]);
  });

  it('a skip on a played "?" is a miss, and a copied "?" is right (review, 2026-11-15)', () => {
    expect(scoreCopy(['K', '?'], ['K', SKIP]).results[1]).toMatchObject({ right: false });
    expect(scoreCopy(['K', '?'], ['K', '?']).results[1]).toMatchObject({ right: true });
  });

  it('handles nothing copied', () => {
    expect(scoreCopy(split('KM'), []).accuracy).toBe(0);
    expect(scoreCopy([], []).accuracy).toBe(0);
  });
});

describe('the end of a replayed run (#1534)', () => {
  it('says no letter was missed when only extras cost the score', () => {
    const sent = split('KMKMK');
    expect(replayResult(scoreCopy(sent, [...sent, 'M']))).toMatchObject({
      score: '83%',
      detail: '5 of 5 right · 1 extra',
      line: 'Good practice. You typed more letters than were sent.',
    });
    // A letter missed as well: the usual line is true.
    expect(replayResult(scoreCopy(sent, split('KMKMMM')))?.line).toBeUndefined();
    expect(replayResult(scoreCopy(sent, sent))).toMatchObject({ share: 1, detail: undefined });
  });

  it('turns the line on the percent it prints: 103 of 115 reads 90%', () => {
    const sent = Array<string>(115).fill('K');
    const score = scoreCopy(sent, sent.slice(0, 103));
    expect(score.accuracy).toBeLessThan(0.9);
    expect(replayResult(score)).toMatchObject({ score: '90%', share: 0.9 });
  });
});

describe('the Koch gate and speed steps', () => {
  it('needs two runs in a row at 90% or better', () => {
    expect(passesGate([0.95])).toBe(false);
    expect(passesGate([0.92, 0.9])).toBe(true);
    expect(passesGate([0.95, 0.89])).toBe(false);
    expect(passesGate([0.5, 0.91, 0.93])).toBe(true);
  });

  it('moves the effective speed by 1 wpm within 5 and the character speed', () => {
    expect(nextEffectiveWpm(10, 0.96, 20)).toBe(11);
    expect(nextEffectiveWpm(10, 0.9, 20)).toBe(10);
    expect(nextEffectiveWpm(10, 0.8, 20)).toBe(9);
    expect(nextEffectiveWpm(6, 0.5, 20)).toBe(5);
    expect(nextEffectiveWpm(5, 0.5, 20)).toBe(5);
    expect(nextEffectiveWpm(20, 1, 20)).toBe(20);
  });
});

describe('buildRun', () => {
  const speed = { charWpm: 20, effWpm: 10 };

  it('fills about one minute with groups of 5 from the unlocked characters', () => {
    const run = buildRun(['K', 'M'], speed, { random: seededRandom(1) });
    expect(run.groups.every((g) => g.length === GROUP_SIZE && /^[KM]+$/.test(g))).toBe(true);
    const seconds = schedule(run.groups.join(' '), speed).duration;
    expect(RUN_SECONDS).toBe(60);
    expect(seconds).toBeGreaterThanOrEqual(RUN_SECONDS);
    expect(seconds).toBeLessThan(RUN_SECONDS + 10);
    expect(run.chars).toHaveLength(run.groups.length * GROUP_SIZE);
  });

  it('gives the new character about a quarter of the run', () => {
    const run = buildRun(['K', 'M', 'U', 'R', 'E'], speed, {
      random: seededRandom(7),
      newChar: 'E',
      seconds: 1200,
    });
    const share = run.chars.filter((c) => c === 'E').length / run.chars.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.3);
  });

  it('plays every unlocked character at least once, even in a short run', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const run = buildRun(['K', 'M', 'U'], speed, { random: seededRandom(seed), seconds: 4 });
      expect(new Set(run.chars)).toEqual(new Set(['K', 'M', 'U']));
      expect(run.groups.join('')).toBe(run.chars.join(''));
    }
  });

  // A one-minute run at 6 wpm has about 30 places: fewer than the letters late in the game.
  const slow = { charWpm: 20, effWpm: 6 };
  const letters = (n: number) => MORSE_CHARS.slice(0, n).map((c) => c.char);
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);

  it('keeps the new character its share when not every letter fits (#1547)', () => {
    const open = letters(35);
    const newChar = open[34] ?? '';
    const shares = seeds.map((seed) => {
      const run = buildRun(open, slow, { random: seededRandom(seed), newChar });
      return run.chars.filter((c) => c === newChar).length / run.chars.length;
    });
    // On average: in a single run the random picks alone can fall short of a quarter.
    expect(shares.reduce((a, b) => a + b, 0) / shares.length).toBeGreaterThan(0.2);
  });

  it('puts the heaviest missing letters in first, and leaves none out for good', () => {
    const open = letters(40);
    const weak = open[38] ?? '';
    const heard = new Set<string>();
    for (const seed of seeds) {
      const run = buildRun(open, slow, {
        random: seededRandom(seed),
        newChar: open[39],
        weights: new Map([[weak, 3]]),
      });
      expect(run.chars).toContain(weak);
      run.chars.forEach((c) => heard.add(c));
    }
    expect(heard).toEqual(new Set(open));
  });

  it('plays all 41 characters in a trial’s 50', () => {
    for (const seed of seeds) {
      const run = buildRun(letters(41), slow, { random: seededRandom(seed), count: 50 });
      expect(new Set(run.chars).size).toBe(41);
    }
  });

  it('repeats exactly with the same seed', () => {
    const a = buildRun(['K', 'M'], speed, { random: seededRandom(3) });
    const b = buildRun(['K', 'M'], speed, { random: seededRandom(3) });
    expect(a).toEqual(b);
  });
});
