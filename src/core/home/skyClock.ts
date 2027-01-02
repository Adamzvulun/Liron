// The brass sky clock (#1958): where its planets stand, from the time alone.
import { useMinutely } from './night.ts';

const DAY = 24 * 60;

/**
 * Minutes for one turn, innermost planet first (the sample’s radii: .42, .66, .94, 1.22). The
 * second shows the hour of the day.
 */
export const TURNS = [60, DAY, 7 * DAY, 30 * DAY] as const;
const HOUR_OF_DAY = 1;

/**
 * Each planet’s angle in degrees, clockwise from the top, innermost first. It goes by UTC, so two
 * devices agree at the same moment, except the hour-of-day planet: that goes by the device’s clock,
 * and stands at the top at noon.
 */
export function skyAngles(at: Date): number[] {
  const utc = Math.floor(at.getTime() / 60_000);
  const sinceNoon = at.getHours() * 60 + at.getMinutes() + DAY / 2;
  return TURNS.map((turn, i) => (((i === HOUR_OF_DAY ? sinceNoon : utc) % turn) / turn) * 360);
}

export const useSkyClock = (): number[] => useMinutely(skyAngles);
