import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { litPercent, moonName, moonPhase, nextFullMoon } from './moon.ts';
import { MoonPanel, MoonPicture } from './MoonPanel.tsx';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

// From the US Naval Observatory’s “Phases of the Moon” service, times UTC, read 2027-01-02:
// https://aa.usno.navy.mil/api/moon/phases/year?year=2026 (and 2027 to 2030).
const NEW = [
  '2026-02-17T12:01Z',
  '2026-08-12T17:37Z',
  '2027-02-06T15:56Z',
  '2027-08-02T10:05Z',
  '2028-02-25T10:37Z',
  '2028-08-20T10:44Z',
  '2029-02-13T10:31Z',
  '2029-08-10T01:56Z',
  '2030-02-02T16:07Z',
  '2030-07-30T11:11Z',
];
const FULL = [
  '2026-02-01T22:09Z',
  '2026-07-29T14:36Z',
  '2027-02-20T23:23Z',
  '2027-08-17T07:29Z',
  '2028-02-10T15:04Z',
  '2028-08-05T08:10Z',
  '2029-02-28T17:10Z',
  '2029-08-24T01:51Z',
  '2030-02-18T06:20Z',
  '2030-08-13T10:44Z',
];
const HOUR = 3_600_000;
/** Hours between the formula’s moment and the published one. */
const off = (when: string, target: number) =>
  Math.abs(((moonPhase(new Date(when)) - target + 1.5) % 1) - 0.5) * 29.53 * 24;

describe('the moon', () => {
  it.each(NEW)('is new within an hour of %s', (when) => {
    expect(off(when, 0)).toBeLessThan(1);
    expect(litPercent(moonPhase(new Date(when)))).toBe(0);
  });

  it.each(FULL)('is full within an hour of %s', (when) => {
    expect(off(when, 0.5)).toBeLessThan(1);
    expect(litPercent(moonPhase(new Date(when)))).toBe(100);
  });

  it('finds the next full moon, from just before one and just after', () => {
    for (const when of FULL) {
      const full = new Date(when).getTime();
      const found = nextFullMoon(new Date(full - 6 * HOUR)).getTime();
      expect(Math.abs(found - full)).toBeLessThan(HOUR);
      const next = nextFullMoon(new Date(found + 60_000)).getTime();
      expect((next - found) / 86_400_000).toBeGreaterThan(29);
      expect((next - found) / 86_400_000).toBeLessThan(30);
    }
  });

  it('names a month’s eight phases in order, each quarter on one night only', () => {
    const names = Array.from({ length: 31 }, (_, day) =>
      moonName(new Date(Date.UTC(2027, 0, 7 + day, 21))),
    );
    expect(names.filter((name, i) => name !== names[i - 1])).toEqual([
      'New moon',
      'Waxing crescent',
      'First quarter',
      'Waxing gibbous',
      'Full moon',
      'Waning gibbous',
      'Last quarter',
      'Waning crescent',
      'New moon',
    ]);
    for (const quarter of ['First quarter', 'Full moon', 'Last quarter'])
      expect(names.filter((n) => n === quarter)).toHaveLength(1);
  });
});

describe('the telescope’s panel', () => {
  const seen = (now: string) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    return renderToStaticMarkup(createElement(MoonPanel))
      .replace(/<!-- -->/g, '')
      .replace(/<[^>]*>/g, '\n')
      .split('\n')
      .filter(Boolean);
  };

  it('says tonight’s moon, how much is lit and the next full moon', () => {
    vi.stubEnv('TZ', 'UTC');
    expect(seen('2027-01-12T20:00Z')).toEqual([
      'Tonight’s moon',
      'Waxing crescent',
      expect.stringMatching(/^\d+% lit$/),
      'Next full moon: Friday, January 22',
    ]);
  });

  it('means the date it gives: that evening the moon is called full, and not before', () => {
    vi.stubEnv('TZ', 'UTC');
    // Full at 12:17 UTC on January 22.
    expect(seen('2027-01-21T20:00Z')).toContain('Waxing gibbous');
    expect(seen('2027-01-22T20:00Z')).toContain('Full moon');
    expect(seen('2027-01-22T20:00Z')).toContain('Next full moon: Saturday, February 20');
    // Before 6 am it is still the evening before’s night.
    expect(seen('2027-01-23T05:59Z')).toContain('Full moon');
    expect(seen('2027-01-23T06:00Z')).toContain('Waning gibbous');
  });

  it('gives the evening’s date for a moon full in the morning', () => {
    vi.stubEnv('TZ', 'UTC');
    // Full at 07:29 UTC on Tuesday, August 17: the night of Monday the 16th.
    expect(seen('2027-08-01T20:00Z')).toContain('Next full moon: Monday, August 16');
    expect(seen('2027-08-16T20:00Z')).toContain('Full moon');
  });

  it('draws a waxing moon lit on the right and a waning one mirrored', () => {
    const draw = (phase: number) => renderToStaticMarkup(createElement(MoonPicture, { phase }));
    // Out along the right limb, back along the shadow’s edge.
    expect(draw(0.125)).toContain('A50 50 0 0 1 0 50A35.36 50 0 0 0 0-50Z');
    expect(draw(0.375)).toContain('A35.36 50 0 0 1 0-50Z');
    expect(draw(0.375)).not.toContain('scale(-1 1)');
    expect(draw(0.875)).toContain('A35.36 50 0 0 0 0-50Z" transform="scale(-1 1)"');
  });
});
