/** A purse number where there is no room: from 10,000 up "12K" or "1.2M", rounded down, never
 * more than the player has. */
export function shortNumber(n: number): string {
  if (n >= 1_000_000) return `${Math.floor(n / 100_000) / 10}M`;
  if (n >= 10_000) return `${Math.floor(n / 1000)}K`;
  return n.toLocaleString('en-US');
}
