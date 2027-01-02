// The real moon (#1958), worked out in the browser. The phase angle is from Jean Meeus,
// Astronomical Algorithms, 2nd ed., chapter 48, formula 48.4, with the mean elements of chapter 47
// (linear terms). Good to a few hours for this century.

const MONTH_MS = 29.530588853 * 86_400_000;
const HALF_DAY_MS = 43_200_000;

/** 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
export function moonPhase(at: Date): number {
  // Julian centuries from J2000.0.
  const t = (at.getTime() / 86_400_000 + 2440587.5 - 2451545) / 36525;
  const rad = (deg: number) => ((deg % 360) * Math.PI) / 180;
  const elongation = 297.8501921 + 445267.1114034 * t;
  const d = rad(elongation);
  const sun = rad(357.5291092 + 35999.0502909 * t);
  const moon = rad(134.9633964 + 477198.8675055 * t);
  // 180° minus Meeus’s phase angle: how far the moon has gone round from new.
  const angle =
    elongation +
    6.289 * Math.sin(moon) -
    2.1 * Math.sin(sun) +
    1.274 * Math.sin(2 * d - moon) +
    0.658 * Math.sin(2 * d) +
    0.214 * Math.sin(2 * moon) +
    0.11 * Math.sin(d);
  return (((angle % 360) + 360) % 360) / 360;
}

/** How much of the disc is lit, in percent. */
export const litPercent = (phase: number) => Math.round((1 - Math.cos(2 * Math.PI * phase)) * 50);

/** How far round from `target`, from -0.5 to 0.5. */
const past = (at: Date, target: number) => ((moonPhase(at) - target + 1.5) % 1) - 0.5;

const QUARTERS = ['New moon', 'First quarter', 'Full moon', 'Last quarter'];
const BETWEEN = ['Waxing crescent', 'Waxing gibbous', 'Waning gibbous', 'Waning crescent'];

/**
 * The phase in words for the day around `at`. A new, full or quarter moon is named only when it
 * falls within 12 hours, so each is named on one night.
 */
export function moonName(at: Date): string {
  const before = new Date(at.getTime() - HALF_DAY_MS);
  const after = new Date(at.getTime() + HALF_DAY_MS);
  const quarter = QUARTERS.findIndex((_, i) => past(before, i / 4) < 0 && past(after, i / 4) >= 0);
  return QUARTERS[quarter] ?? (BETWEEN[Math.floor(moonPhase(at) * 4)] as string);
}

/** The first full moon after `from`. */
export function nextFullMoon(from: Date): Date {
  let t = from.getTime() + ((1.5 - moonPhase(from)) % 1) * MONTH_MS;
  for (let i = 0; i < 6; i++) t -= past(new Date(t), 0.5) * MONTH_MS;
  return new Date(t);
}
