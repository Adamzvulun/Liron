// Reading a straight key where the line to key is on the screen (#1556): the drill, the Lamp
// Signal, the contacts and the finale. A person's hand is not a machine's, so a press or a gap
// that could honestly be read two ways is read as the letter asked for. Outside that doubtful
// zone it stands as keyed: H for S, N for A and a missing dah stay wrong.
//
// Read from the first press on, never looking ahead, so a letter once read never changes and
// the live reading and the final one agree. Both zones are the sender's own: typical lengths of
// their last dits, dahs, gaps inside letters and gaps between them.

import { codeFor, sendable } from '../code.ts';
import { SKIP } from '../lesson/score.ts';
import {
  BOUNCE_MS,
  charFor,
  ditFrom,
  HELD,
  sortElements,
  START_DIT_MS,
  type Decoded,
  type DecodeOptions,
  type GapKind,
  type Mark,
} from './decoder.ts';

export interface Reading extends Decoded {
  /**
   * One for each character asked: "right" for good once it has been read, "wrong" while it
   * hasn't and keying has reached it, undefined before that.
   */
  slots: ('right' | 'wrong' | undefined)[];
  /** The character asked next; `slots.length` once the line has been keyed to its end. */
  next: number;
}

/** How many of the latest presses and gaps say what is usual for this sender. */
const RECENT = 12;
const RECENT_BETWEEN = 8;

const median = (xs: readonly number[]) =>
  [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] ?? 0;

export function readAsked(
  marks: readonly Mark[],
  line: string,
  options: DecodeOptions = {},
): Reading {
  marks = marks.filter((m) => m.up - m.down >= BOUNCE_MS);
  const guess = options.startDitMs ?? START_DIT_MS;
  const asked: string[] = [];
  const wordStarts = new Set<number>();
  for (const word of line.split(' ')) {
    wordStarts.add(asked.length);
    // BT shares its code with "=", which is how it is read (#155).
    asked.push(...sendable(word).map((c) => (c === '<BT>' ? '=' : c)));
  }

  const dits: number[] = [];
  const dahs: number[] = [];
  const inside: number[] = [];
  const between: number[] = [];
  const out: Reading = {
    text: '',
    marks: [],
    gaps: [],
    ditMs: 0,
    keying: false,
    slots: asked.map(() => undefined),
    next: 0,
  };
  /** The letter being keyed: its presses and the gaps inside it. */
  let group: Mark[] = [];
  let groupGaps: number[] = [];
  /** The gap that came before it. */
  let before: number | undefined;
  /** Edits from what has been read to each length of the line. */
  let row = Array.from({ length: asked.length + 1 }, (_, i) => i);

  const wanted = () => codeFor(asked[out.next] ?? '') ?? '';

  /** The sender's dit and dah, once anything has been read. */
  const usual = () => {
    if (!dits.length && !dahs.length) return null;
    const dit = dits.length ? median(dits.slice(-RECENT)) : median(dahs.slice(-RECENT)) / 3;
    const dah = dahs.length ? median(dahs.slice(-RECENT)) : dit * 3;
    return { dit, dah: Math.max(dah, dit * 1.6), both: dits.length > 0 && dahs.length > 0 };
  };

  /** Could these presses honestly be the start of `code`? */
  const fits = (presses: readonly number[], code: string) => {
    if (presses.length > code.length) return false;
    const short = presses.filter((_, i) => code[i] === '.');
    const long = presses.filter((_, i) => code[i] === '-');
    if (short.length && long.length && Math.min(...long) < 1.25 * Math.max(...short)) return false;
    for (const kind of [short, long]) {
      if (Math.max(...kind) > 2.5 * Math.min(...kind)) return false;
    }
    const u = usual();
    // Nothing read yet: wide bounds, which the saved speed only widens.
    if (!u) {
      return (
        short.every((ms) => ms <= Math.max(350, 3.5 * guess)) &&
        long.every((ms) => ms >= Math.min(105, 1.05 * guess))
      );
    }
    // Where a press sits between the usual dit (0) and dah (1), on a log scale. With only one
    // kind heard the other is a supposition, so more is left in doubt.
    const span = Math.log(u.dah / u.dit);
    const doubt = u.both ? 0.72 : 0.85;
    return (
      short.every((ms) => Math.log(ms / u.dit) <= doubt * span) &&
      long.every((ms) => Math.log(ms / u.dit) >= (1 - doubt) * span)
    );
  };

  /** The longest gap that still belongs to the letter being keyed. */
  const letterGap = () => {
    const code = wanted();
    const presses = group.map((m) => m.up - m.down);
    const honest = code !== '' && fits(presses, code);
    // Nothing read yet: the presses themselves say how long a dit is, read as what was asked.
    const dit =
      usual()?.dit ??
      (honest
        ? median(presses.map((ms, i) => (code[i] === '-' ? ms / 3 : ms)))
        : Math.min(guess * 1.5, ...presses));
    const within = inside.length >= 2 ? median(inside.slice(-RECENT)) : dit;
    const apart = between.length
      ? Math.max(median(between.slice(-RECENT_BETWEEN)), 1.8 * within)
      : Math.max(3 * dit, 2.4 * within);
    const ratio = apart / within;
    // The zone's two ends and its middle, never far past what a gap inside a letter can be.
    if (!honest) return Math.min(Math.sqrt(within * apart), 4 * dit);
    if (presses.length === code.length) {
      return Math.min(Math.max(within * ratio ** 0.35, 1.3 * within), 3 * dit);
    }
    const late = within * ratio ** 0.75;
    return Math.min(between.length ? late : Math.max(late, 4.5 * dit), 6 * dit);
  };

  /** Which characters of the line `read` can be paired with, and where the sender now is. */
  const place = (read: string) => {
    const next = [(row[0] ?? 0) + 1];
    const paired: number[] = [];
    for (let j = 1; j <= asked.length; j++) {
      const pair = (row[j - 1] ?? 0) + (asked[j - 1] === read ? 0 : 1);
      const v = Math.min(pair, (row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1);
      next.push(v);
      if (pair === v) paired.push(j);
    }
    row = next;
    const least = Math.min(...paired.map((j) => next[j] ?? 0));
    const ties = paired.filter((j) => next[j] === least);
    // What the screen is asking for is taken as that, even right after a slip on the same letter.
    if (asked[out.next] === read && ties.includes(out.next + 1)) return out.next + 1;
    // Otherwise the nearest place, so a letter cut in two or keyed again doesn't push the rest along.
    const nearest = ties[0] ?? asked.length;
    if (nearest > out.next || asked[nearest - 1] === read) return nearest;
    // A second wrong letter is the next one's try, but never taken for the line's last.
    return ties.find((j) => j > out.next && j < asked.length) ?? nearest;
  };

  const commit = () => {
    const code = wanted();
    const presses = group.map((m) => m.up - m.down);
    let dah: boolean[];
    if (presses.length === code.length && fits(presses, code)) {
      dah = [...code].map((e) => e === '-');
    } else {
      // As keyed, sorted against everything heard from this sender.
      const all = [...dits.slice(-RECENT), ...dahs.slice(-RECENT), ...presses];
      dah = sortElements(all, usual()?.dit ?? guess).dah.slice(-presses.length);
    }
    const keyed = dah.map((d) => (d ? '-' : '.')).join('');
    // A code that is no letter must not read as "?", a character the line may ask for.
    const read = charFor(keyed) === '?' && keyed !== codeFor('?') ? SKIP : charFor(keyed);

    const next = place(read);
    const at = next - 1;
    for (let i = out.next; i < at; i++) out.slots[i] ??= 'wrong';
    if (out.slots[at] !== 'right') out.slots[at] = asked[at] === read ? 'right' : 'wrong';
    out.next = next;

    // Spaces are the line's: a pause, however long, never makes one.
    const word = out.text !== '' && wordStarts.has(at);
    if (before !== undefined) {
      const kind: GapKind = word ? 'word' : 'letter';
      out.gaps.push({ ms: before, kind, ditMs: 0 });
    }
    out.text += (word ? ' ' : '') + read;
    group.forEach((m, i) => {
      if (i) out.gaps.push({ ms: groupGaps[i - 1] ?? 0, kind: 'element', ditMs: 0 });
      out.marks.push({ ...m, kind: dah[i] ? 'dah' : 'dit', ditMs: 0 });
      (dah[i] ? dahs : dits).push(presses[i] ?? 0);
    });
    inside.push(...groupGaps);
    group = [];
    groupGaps = [];
  };

  marks.forEach((m, i) => {
    const prev = marks[i - 1];
    if (prev) {
      const gap = m.down - prev.up;
      if (gap > letterGap()) {
        commit();
        between.push(gap);
        before = gap;
      } else groupGaps.push(gap);
    }
    group.push(m);
  });
  const last = marks[marks.length - 1];
  if (group.length && last) {
    const silence = options.now === undefined ? Infinity : options.now - last.up;
    if (silence > letterGap()) commit();
    else out.keying = true;
  }

  // The speed, from the presses as read (a held key says nothing about it).
  const lengths = out.marks.map((m) => m.up - m.down);
  const held = HELD * median(lengths);
  const of = (kind: 'dit' | 'dah') =>
    out.marks.filter((m) => m.kind === kind && m.up - m.down <= held).map((m) => m.up - m.down);
  out.ditMs = ditFrom(of('dit'), of('dah'), guess);
  for (const x of [...out.marks, ...out.gaps]) x.ditMs = out.ditMs;
  return out;
}
