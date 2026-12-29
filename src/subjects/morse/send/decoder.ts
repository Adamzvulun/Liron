// Reading a straight key (#36): turns key-down and key-up times into characters, adapting to
// the sender's speed as they key.
//
// This file reads free keying, where nothing is known beforehand; asked.ts reads a line that
// is on the screen.
//
// How it reads (after looking at how software decoders do it, e.g. cwirc's and the morse-codec
// crate): every key-down is a dit or a dah, and every gap an element, letter or word gap, judged
// against the sender's own. Standard timing is 1:3:7 (dit = 1, dah = 3; gaps: 1 inside a
// character, 3 between characters, 7 between words); the gap cut-offs are 2 and 5 dits, and move
// where the sender's own gaps clearly part elsewhere.
//
// Decoders that learn the dit one element at a time can talk themselves into a mistake: a slow
// sender's first dit, read as a dah, teaches them the wrong speed. The whole drill is re-read on
// every key press instead, sorting all key-downs so far into a short and a long group (two-means
// on the log of their lengths). That finds the sender's speed from the first dah, and copes
// with a dah that's only twice a dit. Until both kinds have been keyed, the last known dit
// (or 12 wpm) decides.

import { MORSE_CHARS } from '../code.ts';
import { PROSIGNS, written } from '../words.ts';

/** One key-down, in milliseconds (any clock, e.g. `performance.now()`). */
export interface Mark {
  down: number;
  up: number;
}

export type ElementKind = 'dit' | 'dah';
export type GapKind = 'element' | 'letter' | 'word';

export interface DecodedMark extends Mark {
  kind: ElementKind;
  /** The dit length this mark was judged against. */
  ditMs: number;
}

export interface DecodedGap {
  ms: number;
  kind: GapKind;
  ditMs: number;
}

export interface Decoded {
  /** What was sent, with spaces between words. Unknown codes read as "?". */
  text: string;
  marks: DecodedMark[];
  /** The gap before each mark but the first. */
  gaps: DecodedGap[];
  /** The sender's dit length, as read from this sequence. */
  ditMs: number;
  /** The last character is still being keyed (the key hasn't been up for a letter gap yet). */
  keying: boolean;
}

/** 12 wpm: a fair first guess for someone new to a straight key. */
export const START_DIT_MS = 100;
/** Speeds the estimate may reach: ~4 to ~40 wpm. */
const MIN_DIT_MS = 30;
const MAX_DIT_MS = 300;
/** Key-downs this much apart in length are two kinds (dits and dahs), not one. */
const TWO_KINDS = 1.8;

/** A key-down shorter than this is a bounce or a brush of the key, not a dit (#7 review). */
export const BOUNCE_MS = 15;
/** A key-down this many times the median is a held key (testing the tone), not a dah. */
export const HELD = 8;

/** Gap cut-offs in dits when the sender's own gaps don't say (standard timing is 1:3:7). */
const LETTER_ABOVE = 2;
const WORD_ABOVE = 5;
/** A pause counts for at most this many times the middle one of those over 5 dits. */
const REST_CAP = 3;
/** A step of this many times up from the longest pause of 5 dits or less already parts letters from words. */
const CLEAR_STEP = 1.45;
/** Word pauses are at least this much longer than letter pauses (standard: 7 to 3). */
const WORDS_APART = 1.6;

// Prosigns read as `<AR>`, `<SK>`, `<KN>` (#155), unless a taught character has the same code:
// BT's -...- stays "=", as Koch teaches it.
const CHARS_BY_CODE = new Map([
  ...PROSIGNS.flatMap((p) => (p.code ? [[p.code, written(p)] as const] : [])),
  ...MORSE_CHARS.map((c) => [c.code, c.char] as const),
]);

/** The character for a code of dots and dashes, or "?" if there is none. */
export const charFor = (code: string) => CHARS_BY_CODE.get(code) ?? '?';

const clampDit = (ms: number) => Math.min(MAX_DIT_MS, Math.max(MIN_DIT_MS, ms));
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Sorts key-down lengths into dits and dahs, and finds the dit length. Returns, for each length,
 * whether it's a dah.
 */
export function sortElements(
  lengths: readonly number[],
  guessDitMs = START_DIT_MS,
): { dah: boolean[]; ditMs: number } {
  const guess = clampDit(guessDitMs);
  if (!lengths.length) return { dah: [] as boolean[], ditMs: guess };
  // A held key says nothing about your speed: it's a dah, but the split ignores it.
  const sorted = [...lengths].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const counted = lengths.filter((ms) => ms <= HELD * median);
  if (counted.length < lengths.length) {
    const { dah, ditMs } = sortElements(counted, guessDitMs);
    let k = 0;
    return { dah: lengths.map((ms) => (ms <= HELD * median ? (dah[k++] ?? false) : true)), ditMs };
  }
  const logs = lengths.map((ms) => Math.log(Math.max(1, ms)));
  const lo = Math.min(...logs);
  const hi = Math.max(...logs);
  if (hi - lo < Math.log(TWO_KINDS)) {
    // One kind only: all dits or all dahs, by the guess.
    const isDah = Math.exp(mean(logs)) > 2 * guess;
    return {
      dah: lengths.map(() => isDah),
      ditMs: ditFrom(isDah ? [] : lengths, isDah ? lengths : []),
    };
  }
  let a = lo;
  let b = hi;
  let dah: boolean[] = [];
  for (let i = 0; i < 12; i++) {
    const cut = (a + b) / 2;
    dah = logs.map((l) => l > cut);
    const shorts = logs.filter((_, j) => !dah[j]);
    const longs = logs.filter((_, j) => dah[j]);
    a = mean(shorts);
    b = mean(longs);
  }
  const dits = lengths.filter((_, j) => !dah[j]);
  const dahs = lengths.filter((_, j) => dah[j]);
  return { dah, ditMs: ditFrom(dits, dahs) };
}

/** The dit length that dits and dahs of these lengths say, within the speeds we allow. */
export function ditFrom(
  dits: readonly number[],
  dahs: readonly number[],
  guessDitMs = START_DIT_MS,
): number {
  if (!dits.length) return clampDit(dahs.length ? mean(dahs) / 3 : guessDitMs);
  if (!dahs.length) return clampDit(mean(dits));
  // Both groups say how long a unit is; dits count most (dahs are the ones learners stretch).
  return clampDit((2 * mean(dits) + mean(dahs) / 3) / 3);
}

/** Sorts logs of gap lengths into a short and a long group, starting from the middles `a` and `b`. */
function twoGroups(logs: readonly number[], a: number, b: number) {
  let cut = (a + b) / 2;
  for (let i = 0; i < 12; i++) {
    const lo = logs.filter((l) => l <= cut);
    const hi = logs.filter((l) => l > cut);
    if (!lo.length || !hi.length) return undefined;
    a = mean(lo);
    b = mean(hi);
    cut = (a + b) / 2;
  }
  return { cut, apart: Math.exp(b - a) };
}

/**
 * Where free keying, with no line to read it against, splits letters and words: from the
 * sender's own gaps.
 */
function cutsFor(gaps: readonly number[], dit: number): { letter: number; word: number } {
  const usual = { letter: LETTER_ABOVE * dit, word: WORD_ABOVE * dit };
  // Long rests say nothing about the space between letters.
  const logs = gaps.filter((g) => g < 12 * dit).map((g) => Math.log(Math.max(1, g)));
  const inside = twoGroups(logs, Math.log(dit), Math.log(3 * dit));
  if (!inside || inside.apart < TWO_KINDS) return usual;
  const letter = Math.min(4.5 * dit, Math.max(1.6 * dit, Math.exp(inside.cut)));
  // Words part at 5 dits unless the pauses over it are of two sizes, and the shorter then are
  // between letters. It takes both of these even to look: they outnumber the ordinary pauses
  // between letters, and no clear step already parts them from the longest ordinary one.
  const plain = { letter, word: usual.word };
  const close = gaps.filter((g) => g > letter && g <= usual.word);
  const wide = gaps.filter((g) => g > usual.word).sort((x, y) => x - y);
  if (wide.length <= close.length) return plain;
  if (close.length && (wide[0] ?? 0) >= CLEAR_STEP * Math.max(...close)) return plain;
  // A rest counts as one long word pause: uncapped, it would be a size of its own.
  const cap = REST_CAP * (wide[Math.floor((wide.length - 1) / 2)] ?? 0);
  const capped = wide.map((g) => Math.log(Math.min(g, cap)));
  const sizes = twoGroups(capped, Math.min(...capped), Math.max(...capped));
  if (!sizes || sizes.apart < WORDS_APART) return plain;
  return { letter, word: Math.exp(sizes.cut) };
}

export interface DecodeOptions {
  /** The sender's dit from earlier drills, for when only one kind has been keyed yet. */
  startDitMs?: number;
  /**
   * The time of reading: the last character only counts as finished once the key has been up
   * for a letter gap. Without it, everything is finished.
   */
  now?: number;
}

/** Decodes a sequence of key-downs into text. */
export function decode(marks: readonly Mark[], options: DecodeOptions = {}): Decoded {
  // Bounces aren't keying: they're left out, and the gaps around them join up.
  marks = marks.filter((m) => m.up - m.down >= BOUNCE_MS);
  const { dah, ditMs } = sortElements(
    marks.map((m) => m.up - m.down),
    options.startDitMs,
  );
  const cuts = cutsFor(
    marks.slice(1).map((m, i) => m.down - (marks[i]?.up ?? 0)),
    ditMs,
  );
  const out: DecodedMark[] = [];
  const gaps: DecodedGap[] = [];
  let text = '';
  let code = '';

  marks.forEach((m, i) => {
    const prev = marks[i - 1];
    if (prev) {
      const ms = m.down - prev.up;
      const kind: GapKind = ms > cuts.word ? 'word' : ms > cuts.letter ? 'letter' : 'element';
      gaps.push({ ms, kind, ditMs });
      if (kind !== 'element') {
        text += charFor(code);
        code = '';
        if (kind === 'word') text += ' ';
      }
    }
    const kind: ElementKind = dah[i] ? 'dah' : 'dit';
    out.push({ ...m, kind, ditMs });
    code += kind === 'dit' ? '.' : '-';
  });

  const last = marks[marks.length - 1];
  let keying = false;
  if (code && last) {
    const silence = options.now === undefined ? Infinity : options.now - last.up;
    if (silence > cuts.letter) text += charFor(code);
    else keying = true;
  }
  return { text, marks: out, gaps, ditMs, keying };
}

/** Words per minute for a dit length (PARIS: a dit is 1.2 s / wpm). */
export const wpmFor = (ditMs: number) => 1200 / ditMs;

/** The speed as the screens show it. */
export const shownWpm = (ditMs: number) => Math.round(wpmFor(ditMs));

/** A dot against a limit, both as shown: what reads “15 wpm” counts as 15 (#1623, #1703). */
export const fastEnough = (ditMs: number, limitDitMs: number) =>
  shownWpm(ditMs) >= shownWpm(limitDitMs);
