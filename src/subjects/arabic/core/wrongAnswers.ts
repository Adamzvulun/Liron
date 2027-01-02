// Which wrong answers stand beside the right one (#1853): the nearest ones, not any others.

export function shuffle<T>(list: readonly T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/** The `n` of `pool` that score highest, ties in random order. Take second right answers out first. */
export function nearest<T>(
  pool: readonly T[],
  score: (x: T) => number,
  n: number,
  rand: () => number,
): T[] {
  return shuffle(pool, rand)
    .map((x) => [score(x), x] as const)
    .sort((a, b) => b[0] - a[0])
    .slice(0, n)
    .map(([, x]) => x);
}
