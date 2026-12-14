export type Day = { day: string; value: number };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2027-03-07' to 'Mar 7' (no Date, so no time zone can shift it). */
export function shortDay(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${MONTHS[Number(m) - 1] ?? '?'} ${Number(d)}`;
}

/** Indices of the days that get a date: first, middle, last (fewer for short series). */
export function dateTicks(n: number): number[] {
  if (n <= 0) return [];
  return [...new Set([0, Math.round((n - 1) / 2), n - 1])];
}

/** The day under a tap at x pixels into a plot width pixels wide; always a real index. */
export function dayAt(x: number, width: number, n: number): number {
  if (n <= 0 || width <= 0) return 0;
  return Math.min(n - 1, Math.max(0, Math.floor((x / width) * n)));
}

export function readOut(d: Day, fmt: (n: number) => string): string {
  return `${shortDay(d.day)}: ${fmt(d.value)}`;
}

/** The day a key moves the read-out to, or null for a key it ignores. */
export function stepDay(key: string, sel: number, n: number): number | null {
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  if (key === 'ArrowLeft') return Math.min(n - 1, Math.max(0, sel - 1));
  if (key === 'ArrowRight') return Math.min(n - 1, Math.max(0, sel + 1));
  return null;
}
