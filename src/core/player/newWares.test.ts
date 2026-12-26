import { afterEach, describe, expect, it, vi } from 'vitest';
import { askAgain, newWaresIn as told, nextMidnight } from './newWares.ts';

/** The words with plain spaces; how they are joined has its own test. */
const newWaresIn = (now: Date) => told(now).replaceAll('\u00a0', ' ');

/** A moment on the player's own clock, whatever time zone the tests run in. */
const at = (h: number, min = 0, s = 0, ms = 0) => new Date(2026, 11, 20, h, min, s, ms);

describe('the time until new wares (#1545)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([
    [at(18, 48), '5 h 12 min'],
    [at(18, 48, 59), '5 h 12 min'],
    [at(23, 48), '12 min'],
    [at(23, 0), '1 h'],
    [at(22, 59, 59), '1 h 1 min'],
    [at(23, 59), '1 min'],
    [at(23, 59, 30), 'less than a minute'],
    [at(23, 59, 59, 999), 'less than a minute'],
    [at(0), '24 h'],
  ])('at %s says %s', (now, words) => {
    expect(newWaresIn(now)).toBe(`New wares in ${words}`);
  });

  it('keeps each number with its unit on one line', () => {
    expect(told(at(14, 37))).toBe('New wares in 9\u00a0h 23\u00a0min');
  });

  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])('counts to local midnight in %s', (tz) => {
    vi.stubEnv('TZ', tz);
    expect(newWaresIn(new Date(2026, 11, 20, 18, 48))).toBe('New wares in 5 h 12 min');
    expect(new Date(nextMidnight(new Date(2026, 11, 31, 12))).getFullYear()).toBe(2027);
  });

  it.each([
    [new Date('2027-03-14T00:30:00-05:00'), '22 h 30 min'],
    [new Date('2027-11-07T00:30:00-04:00'), '24 h 30 min'],
    [new Date('2027-11-07T00:00:00-04:00'), '25 h'],
  ])('counts the real time on a day the clock changes (%s)', (now, words) => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(newWaresIn(now)).toBe(`New wares in ${words}`);
  });

  it('asks a few times over a few minutes, then stops', () => {
    vi.useFakeTimers();
    const read = vi.fn();
    askAgain(read);
    vi.advanceTimersByTime(0);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(read).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(3_600_000);
    expect(read).toHaveBeenCalledTimes(7);
  });

  it('asks no more once called off', () => {
    vi.useFakeTimers();
    const read = vi.fn();
    askAgain(read)();
    vi.advanceTimersByTime(3_600_000);
    expect(read).not.toHaveBeenCalled();
  });
});
