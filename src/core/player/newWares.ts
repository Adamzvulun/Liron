// The Market's wares change at midnight where the player is (#1545).

/** From the calendar, not 24 hours on: a day the clock changes is longer or shorter. */
export function nextMidnight(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
}

/** How long until then, minutes rounded up, as a phone's own clock reads. */
export function newWaresIn(now: Date): string {
  const left = nextMidnight(now) - now.getTime();
  if (left < 60_000) return 'New wares in less than a minute';
  const minutes = Math.ceil(left / 60_000);
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  // A no-break space: a number never parts from its unit.
  return `New wares in ${[h && `${h}\u00a0h`, min && `${min}\u00a0min`].filter(Boolean).join(' ')}`;
}

/** When to read the stall after midnight, while it is still the old day's: a phone a little ahead. */
const ASK_AFTER_S = [0, 5, 15, 30, 60, 120, 180];

/** Reads at those times and then no more; returns the way to call it off. */
export function askAgain(read: () => void): () => void {
  const timers = ASK_AFTER_S.map((s) => setTimeout(read, s * 1000));
  return () => timers.forEach(clearTimeout);
}
