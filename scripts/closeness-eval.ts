// Can plain signal math tell how close a recording of a word is to a speaker's (#1849)? MFCC with
// dynamic time warping, no model: a measurement, not something the app runs. Run by hand, never in
// CI. The recordings are the University of Kansas Corpus of Arabic Recordings (12 native speakers of
// Urban Jordanian Arabic): download f1.zip to f6.zip and m1.zip to m6.zip from
// https://kuppl.ku.edu/corpus-arabic-recordings into a folder. No clip goes into the repo. Needs unzip.
//
//   node scripts/closeness-eval.ts <folder>         (cuts out the words, prints the tables)
//   node scripts/closeness-eval.ts <folder> --time  (one comparison in Chromium, CPU slowed 4x)
//
// The rule (set in the issue before any number): build only if the limit that passes 95% of right
// attempts catches at least half of those with one wrong sound, and nearly all other words, much
// alike for every kind of voice. Results: docs/research/closeness-2027-01-02.md.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { seededRandom } from '../src/subjects/morse/lesson/build.ts';

// ---------------------------------------------------------------- the signal math
const RATE = 16000;
const FRAME = 400; // 25 ms
const HOP = 160; // 10 ms
const NFFT = 512;
const FILTERS = 26;
const CEPS = 12;
export const DIMS = CEPS * 2;

/** In place, radix 2, on NFFT points. */
const COS = Float64Array.from({ length: NFFT / 2 }, (_, k) => Math.cos((-2 * Math.PI * k) / NFFT));
const SIN = Float64Array.from({ length: NFFT / 2 }, (_, k) => Math.sin((-2 * Math.PI * k) / NFFT));
function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < NFFT; i++) {
    let bit = NFFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= NFFT; len <<= 1)
    for (let i = 0; i < NFFT; i += len)
      for (let k = 0; k < len / 2; k++) {
        const c = COS[(k * NFFT) / len];
        const s = SIN[(k * NFFT) / len];
        const x = i + k;
        const y = x + len / 2;
        const tr = re[y] * c - im[y] * s;
        const ti = re[y] * s + im[y] * c;
        re[y] = re[x] - tr;
        im[y] = im[x] - ti;
        re[x] += tr;
        im[x] += ti;
      }
}

const mel = (f: number) => 2595 * Math.log10(1 + f / 700);
const hz = (m: number) => 700 * (10 ** (m / 2595) - 1);

/** Triangular mel filters, each as its first bin and weights. `warp` stretches the frequencies. */
function filterBank(warp: number) {
  const lo = mel(100);
  const hi = mel(7000);
  const edges = Array.from(
    { length: FILTERS + 2 },
    (_, i) => (hz(lo + ((hi - lo) * i) / (FILTERS + 1)) * warp * NFFT) / RATE,
  );
  return Array.from({ length: FILTERS }, (_, m) => {
    const [a, b, c] = [edges[m], edges[m + 1], edges[m + 2]];
    const from = Math.ceil(a);
    const weights = Float64Array.from({ length: Math.floor(c) - from + 1 }, (_, i) =>
      Math.max(0, Math.min((from + i - a) / (b - a), (c - from - i) / (c - b))),
    );
    return { from, weights };
  });
}

const cosines = new Map<number, number[][]>();

/** Cepstral coefficients 1..12 of log filter energies (0, the loudness, is left out). */
export function cepstrum(logE: ArrayLike<number>): number[] {
  const n = logE.length;
  let table = cosines.get(n);
  if (!table)
    cosines.set(
      n,
      (table = Array.from({ length: CEPS }, (_, i) =>
        Array.from({ length: n }, (_, j) => Math.cos((Math.PI * (i + 1) * (j + 0.5)) / n)),
      )),
    );
  return table.map((row) => {
    let sum = 0;
    for (let j = 0; j < n; j++) sum += logE[j] * row[j];
    return sum * Math.sqrt(2 / n);
  });
}

/** The loudness of each frame, in dB. */
function energies(x: Float32Array): number[] {
  const out: number[] = [];
  for (let s = 0; s + FRAME <= x.length; s += HOP) {
    let sum = 0;
    for (let i = 0; i < FRAME; i++) sum += x[s + i] ** 2;
    out.push(10 * Math.log10(sum / FRAME + 1e-12));
  }
  return out;
}

const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

/**
 * Cuts the silence before and after: under 35 dB below the peak, or close to the noise floor. Both
 * are read from `whole`: a word cut out of a sentence has no silence of its own to read them from,
 * and on its own it lost its quiet first sound (s, h, th).
 */
export function trim(x: Float32Array, whole = x): Float32Array {
  const e = energies(x);
  if (!e.length) return x;
  const heard = whole === x ? e : energies(whole);
  const peak = quantile(heard, 0.98);
  const limit = Math.max(peak - 35, Math.min(quantile(heard, 0.05) + 6, peak - 10));
  const first = e.findIndex((v) => v > limit);
  if (first < 0) return x;
  let last = e.length - 1;
  while (e[last] <= limit) last--;
  return x.subarray(Math.max(0, first - 3) * HOP, Math.min(x.length, (last + 3) * HOP + FRAME));
}

const banks = new Map<number, ReturnType<typeof filterBank>>();

export interface Stats {
  mean: number[];
  sd: number[];
}

/** Mean and spread of each number over some frames. */
export function statsOf(frames: Float32Array[]): Stats {
  const mean = Array.from({ length: DIMS }, () => 0);
  const sd = Array.from({ length: DIMS }, () => 0);
  for (const f of frames) for (let d = 0; d < DIMS; d++) mean[d] += f[d] / frames.length;
  for (const f of frames)
    for (let d = 0; d < DIMS; d++) sd[d] += (f[d] - mean[d]) ** 2 / frames.length;
  return { mean, sd: sd.map((v) => Math.sqrt(v) || 1) };
}

/**
 * MFCC and their deltas, each frame DIMS numbers. `by` is what they are measured against: the
 * take's own mean and variance, its own mean only, those of other takes (`Stats`), or nothing.
 */
export function mfcc(
  x: Float32Array,
  warp = 1,
  by: Stats | 'take' | 'mean' | 'none' = 'take',
): Float32Array[] {
  let bank = banks.get(warp);
  if (!bank) banks.set(warp, (bank = filterBank(warp)));
  const base: number[][] = [];
  const re = new Float64Array(NFFT);
  const im = new Float64Array(NFFT);
  for (let s = 0; s + FRAME <= x.length; s += HOP) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < FRAME; i++)
      re[i] =
        (x[s + i] - 0.97 * (s + i > 0 ? x[s + i - 1] : 0)) *
        (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
    fft(re, im);
    const logE = bank.map(({ from, weights }) => {
      let sum = 0;
      for (let i = 0, k = from; i < weights.length; i++, k++)
        sum += weights[i] * (re[k] * re[k] + im[k] * im[k]);
      return Math.log(sum + 1e-10);
    });
    base.push(cepstrum(logE));
  }
  const n = base.length;
  const at = (i: number) => base[Math.max(0, Math.min(n - 1, i))];
  const out = base.map((row, t) => {
    const f = new Float32Array(DIMS);
    f.set(row);
    for (let d = 0; d < CEPS; d++)
      f[CEPS + d] = (at(t + 1)[d] - at(t - 1)[d] + 2 * (at(t + 2)[d] - at(t - 2)[d])) / 10;
    return f;
  });
  if (by === 'none' || !n) return out;
  const { mean, sd } = typeof by === 'string' ? statsOf(out) : by;
  for (const f of out)
    for (let d = 0; d < DIMS; d++) f[d] = (f[d] - mean[d]) / (by === 'mean' ? 1 : sd[d]);
  return out;
}

/** The part of a path the worst stretch is taken over: about 150 ms. */
const STRETCH = 15;

/**
 * Dynamic time warping inside a band around the diagonal. `mean` is the distance per step of the
 * best path, `worst` the worst 150 ms along it (a wrong consonant is short, an average hides it).
 */
export function dtw(a: ArrayLike<number>[], b: ArrayLike<number>[]) {
  const n = a.length;
  const m = b.length;
  if (!n || !m) return { mean: Infinity, worst: Infinity };
  const band = Math.ceil(Math.max(n, m) * 0.2) + 2;
  const total = new Float64Array(n * m).fill(Infinity);
  const cost = new Float64Array(n * m);
  const from = new Int8Array(n * m);
  for (let i = 0; i < n; i++) {
    const mid = n > 1 ? (i * (m - 1)) / (n - 1) : 0;
    const lo = n > 1 ? Math.max(0, Math.floor(mid - band)) : 0;
    const hi = n > 1 ? Math.min(m - 1, Math.ceil(mid + band)) : m - 1;
    for (let j = lo; j <= hi; j++) {
      const k = i * m + j;
      let sum = 0;
      for (let d = 0; d < a[i].length; d++) sum += (a[i][d] - b[j][d]) ** 2;
      cost[k] = Math.sqrt(sum);
      let best = i === 0 && j === 0 ? 0 : Infinity;
      if (i && j && total[k - m - 1] < best) [best, from[k]] = [total[k - m - 1], 0];
      if (i && total[k - m] < best) [best, from[k]] = [total[k - m], 1];
      if (j && total[k - 1] < best) [best, from[k]] = [total[k - 1], 2];
      total[k] = best + cost[k];
    }
  }
  const path: number[] = [];
  for (let i = n - 1, j = m - 1; ;) {
    const k = i * m + j;
    path.push(cost[k]);
    if (!i && !j) break;
    const step = from[k];
    if (step !== 2) i--;
    if (step !== 1) j--;
  }
  const w = Math.min(STRETCH, path.length);
  let run = 0;
  let worst = 0;
  for (let i = 0; i < path.length; i++) {
    run += path[i] - (i >= w ? path[i - w] : 0);
    if (i >= w - 1) worst = Math.max(worst, run / w);
  }
  return { mean: total[n * m - 1] / path.length, worst };
}

// ---------------------------------------------------------------- the words
/**
 * The sounds of a file's name: `3` marks the emphatic consonant before it, 7 is ح, long vowels are
 * doubled; a doubled consonant is one long sound.
 */
export function sounds(name: string): string[] {
  const found = name.match(/aa|ii|uu|(th|sh|ch|gh|[b-df-hj-np-tv-z7])3?|[aiu]/g) ?? [];
  return found.reduce<string[]>((out, s) => {
    if (!/^[aiu]/.test(s) && out.at(-1) === s) out[out.length - 1] = `${s}:`;
    else out.push(s);
    return out;
  }, []);
}

/** The word a file holds: repeats end in 1, 2 or _a; a capital X marks a take not to use. */
export function wordOf(file: string): string | null {
  const name = file.replace(/\.wav$/, '').replace(/\s/g, '');
  if (name.includes('X')) return null;
  return name.replace(/_[a-d]\d?$/, '').replace(/[12]$/, '');
}

export const KINDS = [
  'ت/ط',
  'د/ض',
  'س/ص',
  'ذ/ظ',
  'ح/خ/ق',
  'other consonant',
  'vowel length',
  'i/a/u',
  'ح/ه',
  'ع/ء',
  'ق/ك',
] as const;
export type Kind = (typeof KINDS)[number];
const EMPHATICS: Record<string, Kind> = { t: 'ت/ط', d: 'د/ض', s: 'س/ص', th: 'ذ/ظ' };
const VOWEL = /^(a|i|u)\1?$/;

/** The one sound by which two words differ, with its kind and its place; else null. */
export function wrongSound(a: string[], b: string[]) {
  if (a.length !== b.length) return null;
  const at = a.flatMap((s, i) => (s === b[i] ? [] : [i]));
  if (at.length !== 1) return null;
  const i = at[0];
  const [x, y] = [a[i], b[i]].map((s) => s.replace(':', '')).sort();
  if (x === y || VOWEL.test(x) !== VOWEL.test(y)) return null;
  const pair = `${x} ${y}`;
  const kind: Kind = VOWEL.test(x)
    ? x[0] === y[0]
      ? 'vowel length'
      : 'i/a/u'
    : y === `${x}3` && EMPHATICS[x]
      ? EMPHATICS[x]
      : ['7 q', '7 x', 'q x'].includes(pair)
        ? 'ح/خ/ق'
        : pair === '7 h'
          ? 'ح/ه'
          : pair === 'k q'
            ? 'ق/ك'
            : 'other consonant';
  return { kind, place: i === 0 ? 'initial' : i === a.length - 1 ? 'final' : 'medial' };
}

// ---------------------------------------------------------------- cutting the word out
/** A 16-bit mono WAV, brought from its rate to RATE by a windowed sinc. */
function samples(file: string): Float32Array {
  const b = readFileSync(file);
  let at = 12;
  while (b.toString('latin1', at, at + 4) !== 'data') at += 8 + b.readUInt32LE(at + 4);
  const n = Math.min(b.readUInt32LE(at + 4), b.length - at - 8) >> 1;
  const from = b.readUInt32LE(24);
  const x = Float32Array.from({ length: n }, (_, i) => b.readInt16LE(at + 8 + 2 * i) / 32768);
  const step = from / RATE;
  const cut = Math.min(1, 1 / step) * 0.95;
  const taps = new Map<number, Float64Array>();
  return Float32Array.from({ length: Math.floor(n / step) }, (_, i) => {
    const t = i * step;
    const first = Math.floor(t) - 11;
    const phase = Math.round((t % 1) * 1000);
    let h = taps.get(phase);
    if (!h)
      taps.set(
        phase,
        (h = Float64Array.from({ length: 24 }, (_, k) => {
          const d = k - 11 - phase / 1000;
          const sinc = d ? Math.sin(Math.PI * cut * d) / (Math.PI * d) : cut;
          return sinc * (0.5 + 0.5 * Math.cos((Math.PI * d) / 12));
        })),
      );
    let sum = 0;
    for (let k = 0; k < 24; k++) sum += h[k] * (x[first + k] ?? 0);
    return sum;
  });
}

/**
 * Where in `hay` the stretch `needle` ends: the best warped match that may start anywhere, by
 * distance per step and ends between `lo` and `hi`. Gives the frame of `hay`.
 */
export function endOf(
  needle: ArrayLike<number>[],
  hay: ArrayLike<number>[],
  lo = 0,
  hi = hay.length - 1,
): number {
  const m = hay.length;
  let cost = new Float64Array(m);
  let steps = new Float64Array(m).fill(1);
  const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    let sum = 0;
    for (let d = 0; d < a.length; d++) sum += (a[d] - b[d]) ** 2;
    return Math.sqrt(sum);
  };
  for (let j = 0; j < m; j++) cost[j] = dist(needle[0], hay[j]);
  for (let i = 1; i < needle.length; i++) {
    const next = new Float64Array(m);
    const count = new Float64Array(m);
    for (let j = 0; j < m; j++) {
      let [c, n] = [cost[j], steps[j]];
      if (j && cost[j - 1] / steps[j - 1] < c / n) [c, n] = [cost[j - 1], steps[j - 1]];
      if (j && next[j - 1] / count[j - 1] < c / n) [c, n] = [next[j - 1], count[j - 1]];
      next[j] = c + dist(needle[i], hay[j]);
      count[j] = n + 1;
    }
    [cost, steps] = [next, count];
  }
  let best = Math.max(0, Math.min(lo, m - 1));
  for (let j = best + 1; j <= Math.min(hi, m - 1); j++)
    if (cost[j] / steps[j] < cost[best] / steps[best]) best = j;
  return best;
}

/**
 * Where the word starts and ends (seconds) in each speaker's `saax.wav`, read by eye from its
 * spectrogram. Before it is "ehki", after it "keman merah": the same in all of that speaker's files,
 * so each file is cut where those two match, looked for near where they are in `saax.wav` (counted
 * from the start of the speech, and from its end).
 */
const CARRIER: Record<string, [number, number]> = {
  f1: [0.285, 0.555],
  f2: [0.45, 0.83],
  f3: [0.255, 0.57],
  f4: [0.42, 0.85],
  f5: [0.25, 0.53],
  f6: [0.37, 0.71],
  m1: [0.39, 0.86],
  m2: [0.44, 0.87],
  m3: [0.31, 0.635],
  m4: [0.235, 0.51],
  m5: [0.35, 0.68],
  m6: [0.365, 0.73],
};

const centre = (frame: number) => frame * HOP + FRAME / 2;
const frameAt = (seconds: number) => Math.round((seconds * RATE) / HOP);
/** How far from there a match may be, in frames of 10 ms: before the word, and after it. */
const LEEWAY = [8, 12];

/** The first and last frame of speech. */
function speech(x: Float32Array): [number, number] {
  const t = trim(x);
  const first = (t.byteOffset - x.byteOffset) / t.BYTES_PER_ELEMENT;
  return [Math.round(first / HOP) + 3, Math.round((first + t.length) / HOP) - 3];
}

/** Every speaker's words, cut out of the sentence. One take of each word. */
function cutAll(dir: string) {
  const takes = new Map<string, Map<string, Float32Array>>();
  let bad = 0;
  for (const [speaker, [from, to]] of Object.entries(CARRIER)) {
    const folder = join(dir, speaker);
    if (!existsSync(folder))
      execFileSync('unzip', ['-q', join(dir, `${speaker}.zip`), '*.wav', '-x', '*/._*', '-d', dir]);
    const template = samples(join(folder, 'saax.wav'));
    const all = mfcc(template);
    const [on, off] = speech(template);
    const before = all.slice(on, frameAt(from));
    const after = all.slice(frameAt(to)).reverse();
    /** Frames of speech from "keman" to the end. */
    const tail = off - frameAt(to);
    const mine = new Map<string, Float32Array>();
    for (const file of readdirSync(folder).sort()) {
      const word = file.endsWith('.wav') && !file.startsWith('._') ? wordOf(file) : null;
      if (!word || mine.has(word)) continue;
      const x = samples(join(folder, file));
      const f = x.length > FRAME ? mfcc(x) : [];
      if (f.length < 40) continue;
      const [start, end] = speech(x);
      const near = Math.max(0, start) + before.length;
      const a = centre(endOf(before, f, near - LEEWAY[0], near + LEEWAY[0]));
      const skip = Math.max(0, f.length - 1 - end) + tail;
      const back = [...f].reverse();
      const b = centre(f.length - 1 - endOf(after, back, skip - LEEWAY[1], skip + LEEWAY[1]));
      const cut = trim(x.subarray(a, Math.max(a, b)), x);
      // A word under 0.12 s or over 1.4 s is no word: the match went astray.
      if (cut.length < 0.12 * RATE || cut.length > 1.4 * RATE) bad++;
      else mine.set(word, Float32Array.from(cut));
    }
    takes.set(speaker, mine);
  }
  const suspect = astray(takes);
  for (const key of suspect) {
    const [speaker, word] = key.split(' ');
    takes.get(speaker)?.delete(word);
  }
  return { takes, bad, suspect };
}

const median = (xs: number[]) => quantile(xs, 0.5);

/**
 * Cuts that cannot be the word, by length alone: over 1.5 times or under 0.6 of what the other
 * speakers took for it, allowing for how fast this one talks. Never by what the word sounds like:
 * that would be choosing the answer. Gives "speaker word".
 */
export function astray(takes: Map<string, Map<string, { length: number }>>): string[] {
  const all = new Map<string, Map<string, number>>();
  for (const [speaker, words] of takes)
    for (const [word, x] of words) {
      if (!all.has(word)) all.set(word, new Map());
      all.get(word)?.set(speaker, x.length);
    }
  return [...takes].flatMap(([speaker, words]) => {
    const ratios = [...words].flatMap(([word, x]) => {
      const others = [...(all.get(word) ?? [])].filter(([s]) => s !== speaker).map(([, n]) => n);
      return others.length < 3 ? [] : [{ word, ratio: x.length / median(others) }];
    });
    const pace = median(ratios.map((r) => r.ratio));
    return ratios
      .filter((r) => r.ratio / pace > 1.5 || r.ratio / pace < 0.6)
      .map((r) => `${speaker} ${r.word}`);
  });
}

/**
 * The equal error rate: the share wrong at the limit where as many of `near` (should pass) are over
 * it as of `far` (should not) are under it. 0 tells them apart, 0.5 is a coin.
 */
export function equalError(near: number[], far: number[]): number {
  const a = [...near].sort((x, y) => x - y);
  const b = [...far].sort((x, y) => x - y);
  let [i, j, best, gap] = [0, 0, 0.5, Infinity];
  for (const limit of [...a, ...b].sort((x, y) => x - y)) {
    while (i < a.length && a[i] <= limit) i++;
    while (j < b.length && b[j] <= limit) j++;
    const [over, under] = [1 - i / a.length, j / b.length];
    if (Math.abs(over - under) < gap) [gap, best] = [Math.abs(over - under), (over + under) / 2];
  }
  return best;
}

// ---------------------------------------------------------------- the takes made worse
/** A number from a text, the same on every run. */
const hash = (s: string) => createHash('sha1').update(s).digest().readUInt32BE(0);

/** White noise under the take, `snr` dB below it. */
function noisy(x: Float32Array, snr: number, seed: number): Float32Array {
  let power = 0;
  for (const v of x) power += v ** 2 / x.length;
  const sd = Math.sqrt(power / 10 ** (snr / 10));
  const r = seededRandom(seed);
  return x.map((v) => v + sd * Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()));
}

/** A phone line: 300 to 3400 Hz, by two second-order filters each way. */
function phone(x: Float32Array): Float32Array {
  let out = Float32Array.from(x);
  for (const [f, high] of [
    [300, true],
    [300, true],
    [3400, false],
    [3400, false],
  ] as const) {
    const w = (2 * Math.PI * f) / RATE;
    const alpha = Math.sin(w) / Math.SQRT2;
    const c = Math.cos(w);
    const b0 = (high ? 1 + c : 1 - c) / 2;
    const b1 = high ? -(1 + c) : 1 - c;
    const y = new Float32Array(out.length);
    for (let i = 0; i < out.length; i++)
      y[i] =
        (b0 * out[i] +
          b1 * (out[i - 1] ?? 0) +
          b0 * (out[i - 2] ?? 0) +
          2 * c * (y[i - 1] ?? 0) -
          (1 - alpha) * (y[i - 2] ?? 0)) /
        (1 + alpha);
    out = y;
  }
  return out;
}

// ---------------------------------------------------------------- the measurement
/** Vocal tract length warps tried; the middle one is none. */
const WARPS = [0.9, 1, 1.1];
/** What the numbers are measured against: the word itself, its mean only, or 20 of the speaker's. */
const NORMS = ['word', 'word mean', 'speaker'] as const;
type Norm = (typeof NORMS)[number];
const OWN_WORDS = 20;
/** How much unlike lengths add: the distance times 1 + this x |ln(ratio of lengths)|. */
const LENGTH_COST = [0, 0.5];
const METRICS = ['mean', 'worst', 'both'];
const VARIANTS = NORMS.flatMap((norm) =>
  LENGTH_COST.flatMap((cost) =>
    [false, true].flatMap((warp) =>
      METRICS.map((metric, m) => ({
        norm,
        cost,
        warp,
        m,
        name: `${norm}/${metric}${warp ? '+warp' : ''}${cost ? '+length' : ''}`,
      })),
    ),
  ),
);
/** The first way measured: kept beside the chosen one. */
const FIRST = VARIANTS.findIndex((v) => v.name === 'word/mean+warp');
/** Words each speaker is asked to be recognized by, and what they are picked out of. */
const CONTROL = { words: 25, among: 20 };
const NOISY = ['noise 20 dB', 'noise 10 dB', 'phone band'];
/** Comparisons drawn for each speaker as the player. */
const PER_PLAYER = { right: 200, other: 200, like: 100, wrong: 40 };

type Class = 'right' | 'wrong' | 'other' | 'like';
export interface Comparison {
  class: Class;
  player: string;
  /** What the player said, and the word asked for. */
  said: string;
  target: string;
  refs: string[];
  kind?: Kind;
  place?: string;
  /** Distances by variant: to each of the three references, and from the noisy takes to the first. */
  d: number[][];
  noisy: number[][];
}

const pick = <T>(xs: T[], r: () => number) => xs[Math.floor(r() * xs.length)];
export const half = (word: string) => hash(sounds(word).join(' ')) % 2;

export function draw(takes: Map<string, Map<string, Float32Array>>) {
  const speakers = [...takes.keys()];
  const count = new Map<string, number>();
  for (const words of takes.values())
    for (const w of words.keys()) count.set(w, (count.get(w) ?? 0) + 1);
  // Half the speakers or more: leaves out slips in the file names.
  const words = [...count.keys()].filter((w) => (count.get(w) ?? 0) >= 6).sort();
  const parts = new Map(words.map((w) => [w, sounds(w)]));
  const length = (p: string, w: string) => takes.get(p)?.get(w)?.length ?? 0;
  const near = words.flatMap((said) =>
    words.flatMap((target) => {
      const wrong = wrongSound(parts.get(said) ?? [], parts.get(target) ?? []);
      return wrong && half(said) === half(target) ? [{ said, target, ...wrong }] : [];
    }),
  );
  const out: Comparison[] = [];
  const r = seededRandom(11);
  for (const player of speakers) {
    const has = words.filter((w) => takes.get(player)?.has(w));
    /** Three other speakers who said the word, in any order; fewer where there are not three. */
    const refsOf = (target: string) => {
      const refs = speakers.filter((s) => s !== player && takes.get(s)?.has(target));
      while (refs.length > 3) refs.splice(Math.floor(r() * refs.length), 1);
      return refs.sort(() => r() - 0.5);
    };
    const add = (
      cls: Class,
      said: string,
      target: string,
      extra?: { kind: Kind; place: string },
      refs = refsOf(target),
    ) => {
      if (refs.length === 3)
        out.push({ class: cls, player, said, target, refs, ...extra, d: [], noisy: [] });
    };
    for (let i = 0; i < PER_PLAYER.right; i++) {
      const w = pick(has, r);
      add('right', w, w);
    }
    for (const kind of KINDS) {
      const pool = near.filter((n) => n.kind === kind && takes.get(player)?.has(n.said));
      for (let i = 0; i < PER_PLAYER.wrong && pool.length; i++) {
        const n = pick(pool, r);
        add('wrong', n.said, n.target, n);
      }
    }
    for (const cls of ['other', 'like'] as const)
      for (let i = 0; i < PER_PLAYER[cls]; i++) {
        const target = pick(words, r);
        // Drawn first: "like length" means like the reference it is compared with.
        const refs = refsOf(target);
        if (refs.length < 3) continue;
        const pool = has.filter((said) => {
          const a = parts.get(said) ?? [];
          const b = parts.get(target) ?? [];
          const apart = a.length !== b.length || a.filter((s, k) => s !== b[k]).length > 1;
          const ratio = cls === 'like' ? length(player, said) / length(refs[0], target) : 1;
          return apart && half(said) === half(target) && ratio > 0.87 && ratio < 1.15;
        });
        if (pool.length) add(cls, pick(pool, r), target, undefined, refs);
      }
  }
  return { out, words };
}

function measurer(takes: Map<string, Map<string, Float32Array>>) {
  const cache = new Map<string, Float32Array[]>();
  const stats = new Map<string, Stats>();
  const heard = (speaker: string, word: string, worse: number) => {
    const x = takes.get(speaker)?.get(word) ?? new Float32Array();
    const seed = hash(`${speaker} ${word}`);
    if (worse === 0) return noisy(x, 20, seed);
    if (worse === 1) return noisy(x, 10, seed);
    return worse === 2 ? phone(x) : x;
  };
  const cached = <T>(map: Map<string, T>, key: string, make: () => T) => {
    let v = map.get(key);
    if (v === undefined) map.set(key, (v = make()));
    return v;
  };
  const features = (speaker: string, word: string, norm: Norm, warp = 1, worse = -1) =>
    cached(cache, `${speaker} ${word} ${norm} ${warp} ${worse}`, () => {
      let by: Stats | 'take' | 'mean' = norm === 'word mean' ? 'mean' : 'take';
      if (norm === 'speaker') {
        // Other words of this speaker, the same ones each time: what an app would have kept.
        const own = [...(takes.get(speaker)?.keys() ?? [])]
          .sort((a, b) => hash(a) - hash(b))
          .filter((w) => w !== word)
          .slice(0, OWN_WORDS);
        by = cached(stats, `${speaker} ${warp} ${worse} ${own.join()}`, () =>
          statsOf(own.flatMap((w) => mfcc(heard(speaker, w, worse), warp, 'none'))),
        );
      }
      return mfcc(heard(speaker, word, worse), warp, by);
    });
  /** The distance from the player's take to one reference, for each variant of the norms asked. */
  return (
    player: string,
    said: string,
    ref: string,
    target: string,
    norms: Set<Norm>,
    worse = -1,
  ): number[] => {
    const by = new Map(
      [...norms].map((norm) => {
        const to = features(ref, target, norm);
        const tried = WARPS.map((w) => dtw(features(player, said, norm, w, worse), to));
        const apart = Math.abs(Math.log(features(player, said, norm, 1, worse).length / to.length));
        return [
          norm,
          { plain: tried[1], warped: tried.reduce((a, b) => (b.mean < a.mean ? b : a)), apart },
        ];
      }),
    );
    return VARIANTS.map((v) => {
      const got = by.get(v.norm);
      if (!got) return NaN;
      const t = v.warp ? got.warped : got.plain;
      return [t.mean, t.worst, (t.mean + t.worst) / 2][v.m] * (1 + v.cost * got.apart);
    });
  };
}

/** One answer: was the comparison over the limit ("not close")? */
interface Answer {
  c: Comparison;
  far: boolean;
}

/** How one way of comparing reads a comparison's distances, and which references it hears. */
interface Way {
  name: string;
  value: (c: Comparison, v: number) => number;
  refs: number;
  /** The limit is set on this one: the noisy takes are judged by the clean limit. */
  limit?: Way;
}
export const ONE: Way = { name: 'one', value: (c, v) => c.d[0][v], refs: 1 };

/** Each speaker and half of the words held out in turn; the limit and the variant from the rest. */
export function judge(
  all: Comparison[],
  speakers: string[],
  way: Way,
  quantileOf: 'right' | 'other',
  /** The variant of each fold, where it was chosen before. */
  fixed?: number[],
) {
  const answers: Answer[] = [];
  const chosen: number[] = [];
  const set = way.limit ?? way;
  for (const s of speakers)
    for (const h of [0, 1]) {
      const tune = all.filter(
        (c) => c.player !== s && !c.refs.slice(0, set.refs).includes(s) && half(c.target) !== h,
      );
      const of = (cls: Class, v: number) =>
        tune.filter((c) => c.class === cls).map((c) => set.value(c, v));
      const limitOf = (v: number) =>
        quantileOf === 'right' ? quantile(of('right', v), 0.95) : quantile(of('other', v), 0.05);
      let v = fixed?.[chosen.length];
      if (v === undefined) {
        const score = VARIANTS.map((_, i) => {
          const limit = limitOf(i);
          const caught = (cls: Class) => {
            const ds = of(cls, i);
            return ds.filter((d) => d > limit).length / (ds.length || 1);
          };
          return quantileOf === 'right' ? caught('wrong') + caught('other') / 10 : -caught('right');
        });
        v = score.indexOf(Math.max(...score));
      }
      chosen.push(v);
      const limit = limitOf(v);
      for (const c of all)
        if (c.player === s && half(c.target) === h)
          answers.push({ c, far: way.value(c, v) > limit });
    }
  return { answers, chosen };
}

/** A share with its 95% interval, resampling speakers (as players) and words asked for. */
function share(answers: Answer[], far: boolean): string {
  if (!answers.length) return 'not shown';
  const r = seededRandom(7);
  const players = [...new Set(answers.map((a) => a.c.player))];
  const words = [...new Set(answers.map((a) => a.c.target))];
  const times = (xs: string[]) => {
    const out = new Map<string, number>();
    for (let i = 0; i < xs.length; i++) {
      const x = pick(xs, r);
      out.set(x, (out.get(x) ?? 0) + 1);
    }
    return out;
  };
  const draws = Array.from({ length: 500 }, () => {
    const [p, w] = [times(players), times(words)];
    let hit = 0;
    let n = 0;
    for (const a of answers) {
      const weight = (p.get(a.c.player) ?? 0) * (w.get(a.c.target) ?? 0);
      n += weight;
      if (a.far === far) hit += weight;
    }
    return hit / (n || 1);
  });
  const pct = (x: number) => Math.round(100 * x);
  const mean = answers.filter((a) => a.far === far).length / answers.length;
  return `${pct(mean)}% [${pct(quantile(draws, 0.025))}–${pct(quantile(draws, 0.975))}] (${answers.length})`;
}

/**
 * The same distance used to recognize: is the word said the nearest of 20, all from one other
 * speaker? This does not lean on any limit. A coin of 20 sides is right 5% of the time.
 */
function control(
  takes: Map<string, Map<string, Float32Array>>,
  distance: ReturnType<typeof measurer>,
  words: string[],
  chosen: number[],
) {
  const speakers = [...takes.keys()];
  const r = seededRandom(23);
  const hits = { first: [] as number[], chosen: [] as number[] };
  speakers.forEach((player, s) => {
    const has = words.filter((w) => takes.get(player)?.has(w));
    let [first, now] = [0, 0];
    for (let n = 0; n < CONTROL.words; n++) {
      const ref = pick(
        speakers.filter((x) => x !== player),
        r,
      );
      const theirs = words.filter((w) => takes.get(ref)?.has(w));
      const said = pick(
        has.filter((w) => theirs.includes(w)),
        r,
      );
      const among = new Set([said]);
      while (among.size < CONTROL.among) among.add(pick(theirs, r));
      const v = chosen[2 * s + half(said)];
      const norms = new Set([VARIANTS[v].norm, VARIANTS[FIRST].norm]);
      const d = [...among].map((w) => distance(player, said, ref, w, norms));
      const nearest = (i: number) => d.every((row) => d[0][i] <= row[i]);
      if (nearest(FIRST)) first++;
      if (nearest(v)) now++;
    }
    hits.first.push(first / CONTROL.words);
    hits.chosen.push(now / CONTROL.words);
  });
  const pct = (x: number) => Math.round(100 * x);
  for (const [name, h] of Object.entries(hits))
    console.log(
      `the word said is the nearest of ${CONTROL.among} (${name} way): ${pct(h.reduce((a, b) => a + b, 0) / h.length)}%, by speaker ${pct(Math.min(...h))}% to ${pct(Math.max(...h))}%`,
    );
}

function report(takes: Map<string, Map<string, Float32Array>>, all: Comparison[], words: string[]) {
  const speakers = [...takes.keys()];
  const distance = measurer(takes);
  for (const c of all) c.d = [distance(c.player, c.said, c.refs[0], c.target, new Set(NORMS))];
  console.error(`first reference measured: ${process.uptime().toFixed(0)} s`);
  const columns = ['right', 'wrong', 'other', 'like'] as const;
  const line = (name: string, answers: Answer[], keep: (c: Comparison) => boolean = () => true) =>
    console.log(
      `| ${name} | ${columns
        .map((cls) =>
          share(
            answers.filter((a) => a.c.class === cls && keep(a.c)),
            cls !== 'right',
          ),
        )
        .join(' | ')} |`,
    );
  const clean = judge(all, speakers, ONE, 'right');
  console.log(
    `variants chosen, per fold: ${clean.chosen.map((v) => VARIANTS[v].name).join(', ')}\n`,
  );

  console.log(
    '| measured against, clean, one reference | right passed | wrong caught | other caught | like length | equal error: other word | equal error: one sound wrong |',
  );
  console.log('|---|---|---|---|---|---|---|');
  const errors = (v: number) => {
    const of = (cls: Class) => all.filter((c) => c.class === cls).map((c) => c.d[0][v]);
    return ['other', 'wrong'].map(
      (cls) => `${Math.round(100 * equalError(of('right'), of(cls as Class)))}%`,
    );
  };
  // Each change on its own, from the first way, then the way most folds chose.
  const most = clean.chosen.reduce((a, b) =>
    clean.chosen.filter((v) => v === b).length > clean.chosen.filter((v) => v === a).length ? b : a,
  );
  for (const name of [
    'word/mean+warp',
    'word mean/mean+warp',
    'speaker/mean+warp',
    'word/mean+warp+length',
    VARIANTS[most].name,
  ]) {
    const v = VARIANTS.findIndex((x) => x.name === name);
    const { answers } = judge(all, speakers, ONE, 'right', Array(2 * speakers.length).fill(v));
    console.log(
      `| ${name} | ${(['right', 'wrong', 'other', 'like'] as const)
        .map((cls) =>
          share(
            answers.filter((a) => a.c.class === cls),
            cls !== 'right',
          ),
        )
        .join(' | ')} | ${errors(v).join(' | ')} |`,
    );
  }
  console.log('');
  control(takes, distance, words, clean.chosen);
  const wrongCaught = VARIANTS.map((_, v) => {
    const { answers } = judge(all, speakers, ONE, 'right', Array(2 * speakers.length).fill(v));
    const wrong = answers.filter((a) => a.c.class === 'wrong');
    return wrong.filter((a) => a.far).length / wrong.length;
  });
  console.log(
    `one reference, at the limit passing 95%: no way tried catches more than ${Math.round(100 * Math.max(...wrongCaught))}% of wrong sounds (${VARIANTS.length} ways)`,
  );

  const norms = new Set(clean.chosen.map((v) => VARIANTS[v].norm));
  for (const c of all) {
    for (const ref of c.refs.slice(1)) c.d.push(distance(c.player, c.said, ref, c.target, norms));
    c.noisy = NOISY.map((_, i) => distance(c.player, c.said, c.refs[0], c.target, norms, i));
  }
  console.error(`all measured: ${process.uptime().toFixed(0)} s`);
  console.log('');
  console.log(
    '| | right passed | one sound wrong caught | another word caught | another, like length |',
  );
  console.log('|---|---|---|---|---|');
  line('all', clean.answers);
  const sex = (s: string) => s[0];
  line('women as the player', clean.answers, (c) => sex(c.player) === 'f');
  line('men as the player', clean.answers, (c) => sex(c.player) === 'm');
  line('reference of the same sex', clean.answers, (c) => sex(c.player) === sex(c.refs[0]));
  line('reference of the other sex', clean.answers, (c) => sex(c.player) !== sex(c.refs[0]));
  NOISY.forEach((name, i) =>
    line(
      name,
      judge(
        all,
        speakers,
        { name, value: (c, v) => c.noisy[i][v], refs: 1, limit: ONE },
        'right',
        clean.chosen,
      ).answers,
    ),
  );
  const three: Way[] = [
    {
      name: 'three references, the best',
      value: (c, v) => Math.min(...c.d.map((d) => d[v])),
      refs: 3,
    },
    {
      name: 'three references, the mean',
      value: (c, v) => (c.d[0][v] + c.d[1][v] + c.d[2][v]) / 3,
      refs: 3,
    },
  ];
  for (const way of three) line(way.name, judge(all, speakers, way, 'right', clean.chosen).answers);

  console.log('\n| one sound wrong | caught | first sound | in the middle | last sound |');
  console.log('|---|---|---|---|---|');
  const wrong = clean.answers.filter((a) => a.c.class === 'wrong');
  const row = (name: string, mine: Answer[]) =>
    console.log(
      `| ${name} | ${share(mine, true)} | ${['initial', 'medial', 'final']
        .map((p) =>
          share(
            mine.filter((a) => a.c.place === p),
            true,
          ),
        )
        .join(' | ')} |`,
    );
  for (const kind of KINDS)
    row(
      kind,
      wrong.filter((a) => a.c.kind === kind),
    );
  row(
    'the four emphatics',
    wrong.filter((a) => Object.values(EMPHATICS).includes(a.c.kind as Kind)),
  );

  const two = judge(all, speakers, ONE, 'other', clean.chosen).answers;
  console.log(
    `\ntwo steps only (limit catching 95% of other words): right attempts called another word ${share(
      two.filter((a) => a.c.class === 'right'),
      true,
    )}; other words caught ${share(
      two.filter((a) => a.c.class === 'other'),
      true,
    )}`,
  );
}

function main(dir: string) {
  const { takes, bad, suspect } = cutAll(dir);
  const cut = [...takes.values()].reduce((s, m) => s + m.size, 0);
  console.log(`words cut out: ${cut}; dropped as no word (under 0.12 s or over 1.4 s): ${bad}`);
  console.log(`left out, cut to a length no take of that word has: ${suspect.length}`);
  for (const [s, m] of takes) console.log(`  ${s}: ${m.size}`);
  const { out, words } = draw(takes);
  console.log(
    `words said by 6 speakers or more: ${words.length}; comparisons drawn: ${out.length}`,
  );
  console.error(`cut and drawn: ${process.uptime().toFixed(0)} s`);
  report(takes, out, words);
}

/** One comparison as the app would do it (both takes from samples, three warps), on a slowed CPU. */
async function time() {
  const { stripTypeScriptTypes } = await import('node:module');
  const { chromium } = await import('@playwright/test');
  const source = readFileSync(new URL(import.meta.url), 'utf8');
  const math = source.slice(
    source.indexOf(
      '// ---------------------------------------------------------------- the signal math',
    ),
    source.indexOf('// ---------------------------------------------------------------- the words'),
  );
  const js = stripTypeScriptTypes(math.replace(/^export /gm, ''));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await (
      await page.context().newCDPSession(page)
    ).send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.addScriptTag({ content: js });
    for (const seconds of [1, 3])
      for (const warps of [[1], WARPS]) {
        const ms = await page.evaluate(`(() => {
          const take = () => Float32Array.from({ length: ${seconds} * 16000 }, () => Math.random() - 0.5);
          const times = [];
          for (let i = 0; i < 9; i++) {
            const a = take(), b = take(), t = performance.now();
            const ref = mfcc(trim(b));
            ${JSON.stringify(warps)}.map((w) => dtw(mfcc(trim(a), w), ref));
            times.push(performance.now() - t);
          }
          return times.sort((x, y) => x - y)[4];
        })()`);
        console.log(
          `two ${seconds} s takes, ${warps.length} warp(s): ${Math.round(ms as number)} ms`,
        );
      }
  } finally {
    await browser.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [dir, flag] = process.argv.slice(2);
  if (!dir) throw new Error('Usage: node scripts/closeness-eval.ts <folder> [--time]');
  if (flag === '--time') await time();
  else main(dir);
}
