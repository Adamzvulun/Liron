// Scoring for the songs eval (scripts/song-eval.ts, #525): word error and line timing against LRCLIB.

import { edits, normalize } from '../api/song.ts';

export { edits, normalize };

/** The research's lenient rule: near-identical spellings count as right (one letter off in 4+). */
export const nearWord = (x: string, y: string) =>
  x === y || (Math.min(x.length, y.length) >= 4 && edits([...x], [...y]) <= 1);

export type Timed = { start: number; ar: string };

/** LRCLIB's synced lyrics as timed lines; empty lines are dropped. */
export const parseSynced = (synced: string): Timed[] =>
  synced.split('\n').flatMap((r) => {
    const m = /^\[(\d+):([\d.]+)\]\s*(.+)$/.exec(r.trim());
    return m ? [{ start: Number(m[1]) * 60 + Number(m[2]), ar: m[3] ?? '' }] : [];
  });

/**
 * For each reference line, the index of the heard line it starts in, keeping both in order. A
 * reference line may span up to 3 heard lines (the singer split it) and several reference lines
 * may share one heard line (the listen merged them). Matching each line on its own would pair a
 * chorus line with a repeat sung a minute away.
 */
export function alignLines(ref: Timed[], heard: Timed[]): number[] {
  const n = ref.length;
  const m = heard.length;
  if (!n || !m) return [];
  const words = heard.map((h) => normalize(h.ar));
  // cost of ref line i against heard lines a..a+len-1, joined; a tiny time term breaks ties.
  const cost = (i: number, a: number, len: number) => {
    const rw = normalize(ref[i]?.ar ?? '');
    const hw = words.slice(a, a + len).flat();
    return (
      edits(rw, hw) / Math.max(1, rw.length, hw.length) +
      Math.abs((heard[a]?.start ?? 0) - (ref[i]?.start ?? 0)) * 1e-4
    );
  };
  const SPAN = 3;
  // f[i][a][len-1]: best total with ref line i on heard a..a+len-1; prev: the state before it.
  const f: number[][][] = [];
  const prev: [number, number][][][] = [];
  for (let i = 0; i < n; i++) {
    // best[b]: the cheapest state of line i-1 whose span ends at or before heard line b.
    const best: { v: number; at: [number, number] }[] = [];
    for (let b = 0; b < m; b++) {
      const here = { v: Infinity, at: [0, 0] as [number, number] };
      if (i > 0)
        for (let len = 1; len <= SPAN; len++) {
          const a = b - len + 1;
          const v = a >= 0 ? (f[i - 1]?.[a]?.[len - 1] ?? Infinity) : Infinity;
          if (v < here.v) [here.v, here.at] = [v, [a, len]];
        }
      const before = best[b - 1];
      best.push(before && before.v <= here.v ? before : here);
    }
    const fRow: number[][] = [];
    const prevRow: [number, number][][] = [];
    for (let a = 0; a < m; a++) {
      const fs: number[] = [];
      const ps: [number, number][] = [];
      for (let len = 1; len <= SPAN; len++) {
        // A heard line may be shared with the line before (a merge), so its span may end at a.
        const p = i ? best[a] : { v: 0, at: [0, 0] as [number, number] };
        fs.push(a + len > m ? Infinity : cost(i, a, len) + (p?.v ?? Infinity));
        ps.push(p?.at ?? [0, 0]);
      }
      fRow.push(fs);
      prevRow.push(ps);
    }
    f.push(fRow);
    prev.push(prevRow);
  }
  let at: [number, number] = [0, 1];
  let low = Infinity;
  f[n - 1]?.forEach((row, a) =>
    row.forEach((v, l) => {
      if (v < low) [low, at] = [v, [a, l + 1]];
    }),
  );
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    out.push(at[0]);
    at = prev[i]?.[at[0]]?.[at[1] - 1] ?? [0, 1];
  }
  return out.reverse();
}
