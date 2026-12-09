// Scoring for the songs eval (scripts/song-eval.ts, #525): word error and line timing against LRCLIB.

/** Alef/hamza forms, taa marbuta, ya/alef maqsura and marks folded, so spelling alone isn't an error. */
export const normalize = (s: string) =>
  s
    .replace(/[ً-ْٰـ]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/[ؤئ]/gu, 'ء')
    .replace(/ة/gu, 'ه')
    .replace(/[ىي]/gu, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Word edits (insert, delete, change) between two word lists. */
export function edits(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(
        Math.min(
          (prev[j] ?? 0) + 1,
          (row[j - 1] ?? 0) + 1,
          (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    prev = row;
  }
  return prev[b.length] ?? 0;
}

export type Timed = { start: number; ar: string };

/** LRCLIB's synced lyrics as timed lines; empty lines are dropped. */
export const parseSynced = (synced: string): Timed[] =>
  synced.split('\n').flatMap((r) => {
    const m = /^\[(\d+):([\d.]+)\]\s*(.+)$/.exec(r.trim());
    return m ? [{ start: Number(m[1]) * 60 + Number(m[2]), ar: m[3] ?? '' }] : [];
  });

/**
 * For each reference line, the index of the heard line it was sung in, keeping both in order
 * (several reference lines may share one heard line that merged them). Matching each line on its
 * own would pair a chorus line with a repeat sung a minute away.
 */
export function alignLines(ref: Timed[], heard: Timed[]): number[] {
  if (!ref.length || !heard.length) return [];
  const words = heard.map((h) => normalize(h.ar));
  const cost = ref.map((r) => {
    const rw = normalize(r.ar);
    // Word distance first; a tiny time term breaks ties between identical repeats.
    return words.map(
      (hw, j) =>
        edits(rw, hw) / Math.max(1, rw.length, hw.length) +
        Math.abs((heard[j]?.start ?? 0) - r.start) * 1e-4,
    );
  });
  let total = [...(cost[0] ?? [])];
  const back: number[][] = [];
  for (let i = 1; i < ref.length; i++) {
    let best = Infinity;
    let arg = 0;
    const from: number[] = [];
    total = total.map((_, j) => {
      if ((total[j] ?? Infinity) < best) [best, arg] = [total[j] ?? Infinity, j];
      from.push(arg);
      return (cost[i]?.[j] ?? 0) + best;
    });
    back.push(from);
  }
  let j = total.indexOf(Math.min(...total));
  const path = [j];
  for (let i = back.length - 1; i >= 0; i--) path.push((j = back[i]?.[j] ?? 0));
  return path.reverse();
}
