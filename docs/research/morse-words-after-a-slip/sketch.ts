// A sketch, not product code (#1556): how many words one slip costs, by three ways of counting.
// Run: node --experimental-strip-types docs/research/morse-words-after-a-slip/sketch.ts
// "dev" is the free reading (decoder.ts of this branch); "#1561" is readAsked with spaces guessed by pauses.
import { codeFor, sendable } from '../../../src/subjects/morse/code.ts';
import { readAsked as neu } from '../../../src/subjects/morse/send/asked.ts';
import { decode } from '../../../src/subjects/morse/send/decoder.ts';
// The other way: pauses never decide a word. The letters read are shared out over the line's words,
// in order, so that as many words as possible are right; a word is right if its share is exactly it.
const share = (line: string, letters: string[]) => { const w = line.split(' ').map(sendable); let best = [0, ...letters.map(() => 0)];
  for (const q of w) { const nx: number[] = []; let mx = -1; for (let j = 0; j <= letters.length; j++) { mx = Math.max(mx, best[j]); const f = j - q.length; nx[j] = Math.max(mx, f >= 0 && q.every((c, i) => c === letters[f + i]) ? best[f] + 1 : 0); } best = nx; }
  return w.length - best[letters.length]; };
let s = 11; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
const codes = (L: string) => L.split(' ').map((w) => sendable(w).map((c) => codeFor(c)!));
const mk = (words: string[][], lg: number, wg: number, d: number, jit: number, think: number) => { const m: any[] = []; let t = 0; const j = () => 1 + (rnd() * 2 - 1) * jit;
  words.filter((w) => w.length).forEach((w) => w.forEach((c, l) => [...c].forEach((e, i) => { if (m.length) t += (!i && rnd() < think ? 300 + 1200 * rnd() : (i ? 1 : l ? lg : wg) * d) * j(); const up = t + (e === '-' ? 3 : 1) * d * j(); m.push({ down: t, up }); t = up; }))); return m; };
const lost = (a: string[], b: string[]) => { const d = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0)); for (let i = 1; i <= a.length; i++) for (let k = 1; k <= b.length; k++) d[i][k] = a[i-1] === b[k-1] ? d[i-1][k-1] + 1 : Math.max(d[i-1][k], d[i][k-1]); return a.length - d[a.length][b.length]; };
const W = 'THE SUN IS UP CAT DOG TREE HOUSE WATER BOAT STAR NIGHT LAMP SEA HOME FRIEND TOWER RAIN BREAD COFFEE EEL LLAMA A I SEE'.split(' ');
const pc = (x: number, n: number) => (100 * x / n).toFixed(1).padStart(5);
for (const [l, w] of [[3, 7], [3, 4.5], [4, 6], [5, 7], [8, 14]]) for (const [jit, think] of [[0, 0], [0.15, 0.2]]) for (const kind of ['none', 'missing', 'wrong', 'doubled']) {
  const N = 1500, r = { dev: [0,0,0], now: [0,0,0], share: [0,0,0] } as Record<string, number[]>;
  for (let i = 0; i < N; i++) { const L = Array.from({ length: 5 }, () => W[Math.floor(rnd() * W.length)]).join(' '); const ws = codes(L);
    const flat = ws.flatMap((x, a) => x.map((_, b) => [a, b])); const [a, b] = flat[2 + Math.floor(rnd() * (flat.length - 2))]; const c = ws[a][b]; let x = c; while (x === c) x = codeFor('ETAOINSHRDLU'[Math.floor(rnd() * 12)])!;
    const sl = kind === 'none' ? ws : ws.map((q, j) => j === a ? q.toSpliced(b, 1, ...(kind === 'missing' ? [] : kind === 'wrong' ? [x] : [c, c])) : q);
    const m = mk(sl, l, w, [60, 100, 150][i % 3], jit, think); const want = L.split(' '); const t = neu(m, L).text;
    r.dev[Math.min(2, lost(want, decode(m).text.split(' ')))]++; r.now[Math.min(2, lost(want, t.split(' ')))]++; r.share[Math.min(2, share(L, sendable(t.replaceAll(' ', ''))))]++; }
  console.log(`l${l} w${w} ${think ? 'human' : 'even '} ${kind.padEnd(8)} words lost 1 / 2+ %:  dev ${pc(r.dev[1], N)} ${pc(r.dev[2], N)} | #1561 ${pc(r.now[1], N)} ${pc(r.now[2], N)} | shared out ${pc(r.share[1], N)} ${pc(r.share[2], N)}`); }
