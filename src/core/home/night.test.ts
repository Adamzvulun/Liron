import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isNight, tonight, watchMinutes } from './night.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('after sunset', () => {
  const at = (h: number, m = 0) => new Date(2027, 0, 2, h, m);
  it.each([
    [18, 59, false],
    [19, 0, true],
    [23, 59, true],
    [0, 0, true],
    [5, 59, true],
    [6, 0, false],
    [12, 0, false],
  ])('at %i:%i is %s', (h, m, night) => {
    expect(isNight(at(h, m))).toBe(night);
  });

  // The night of each change of clocks in New York, 2027: by the clock, however long the night is.
  it.each([
    ['2027-03-13T18:59:00-05:00', false],
    ['2027-03-13T19:00:00-05:00', true],
    ['2027-03-14T05:59:00-04:00', true],
    ['2027-03-14T06:00:00-04:00', false],
    ['2027-11-06T19:00:00-04:00', true],
    ['2027-11-07T01:30:00-04:00', true],
    ['2027-11-07T01:30:00-05:00', true],
    ['2027-11-07T05:59:00-05:00', true],
    ['2027-11-07T06:00:00-05:00', false],
  ])('in a zone that changes its clocks, %s is %s', (when, night) => {
    vi.stubEnv('TZ', 'America/New_York');
    expect(isNight(new Date(when))).toBe(night);
  });

  it('calls tonight the night that is on, then the one to come', () => {
    expect(tonight(new Date(2027, 0, 2, 5, 59))).toEqual(new Date(2027, 0, 2));
    expect(tonight(new Date(2027, 0, 2, 6, 0))).toEqual(new Date(2027, 0, 3));
    expect(tonight(new Date(2027, 0, 2, 23, 59))).toEqual(new Date(2027, 0, 3));
    expect(tonight(new Date(2027, 0, 3, 0, 0))).toEqual(new Date(2027, 0, 3));
  });
});

describe('the minutes', () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const hide = (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
  };
  beforeEach(() => {
    page.hidden = false;
    vi.stubGlobal('document', page);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 2, 18, 59, 30));
  });
  const told = () => {
    const nights: boolean[] = [];
    const stop = watchMinutes(() => nights.push(isNight(new Date())));
    return { nights, stop };
  };

  it('tells now, then on the minute, so sunset comes by itself', () => {
    const { nights, stop } = told();
    vi.advanceTimersByTime(29_999);
    expect(nights).toEqual([false]);
    vi.advanceTimersByTime(1);
    expect(nights).toEqual([false, true]);
    vi.advanceTimersByTime(60_000);
    expect(nights).toHaveLength(3);
    stop();
    vi.advanceTimersByTime(600_000);
    hide(false);
    expect(nights).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rests while the tab is hidden, and looks again as it comes back', () => {
    const { nights, stop } = told();
    hide(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(new Date(2027, 0, 2, 22, 0));
    hide(false);
    expect(nights).toEqual([false, true]);
    expect(vi.getTimerCount()).toBe(1);
    stop();
  });

  it('is right within a minute after the device has slept', () => {
    const { nights, stop } = told();
    vi.setSystemTime(new Date(2027, 0, 3, 8, 0));
    vi.advanceTimersByTime(30_000);
    expect(nights.at(-1)).toBe(false);
    expect(nights).toHaveLength(2);
    stop();
  });

  it('starts in a hidden tab without a timer', () => {
    page.hidden = true;
    const { nights, stop } = told();
    expect(nights).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });
});
