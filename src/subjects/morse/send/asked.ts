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
  /** The slot to highlight: `next`, unless it has its verdict (right, or a wrong last letter). */
  current?: number;
}

/** How many of the latest presses and gaps say what is usual for this sender. */
const RECENT = 12;
const RECENT_BETWEEN = 8;

/**
 * A press longer than this is a held key (trying the tone, a thumb left there), not a dah: it
 * joins no letter and says nothing about the speed. The slowest honest dah we key in tests is
 * 900 ms. Someone slower than that is judged by their own dits, once both kinds are heard.
 */
const LONGEST_MS = 950;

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
  /** The letter before: the character of the line it was taken for, and where it is in the text. */
  let last = -1;
  let lastFrom = 0;
  let lastPaused = false;
  let lastRead = '';
  /** The gap that came before it. */
  let before: number | undefined;
  /** Edits from what has been read to each length of the line. */
  let row = Array.from({ length: asked.length + 1 }, (_, i) => i);

  const wanted = () => codeFor(asked[out.next] ?? '') ?? '';

  /** The sender's dit and dah, once anything has been read. */
  const usual = () => {
    if (!dits.length && !dahs.length) return null;
    // With only dahs heard the dit is a supposition, which a shorter press now corrects: so a
    // long first press, taken for a dah, doesn't set the speed for good.
    const dit = dits.length
      ? median(dits.slice(-RECENT))
      : Math.min(median(dahs.slice(-RECENT)) / 3, ...group.map((m) => m.up - m.down));
    const dah = dahs.length ? median(dahs.slice(-RECENT)) : dit * 3;
    // And no "dah" is then over five of those dits, or that one press would still skew them.
    const longest = dits.length ? dah : Math.min(dah, 5 * dit);
    return { dit, dah: Math.max(longest, dit * 1.6), both: dits.length > 0 && dahs.length > 0 };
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
    // Nothing read yet: wide bounds, which the saved speed only widens. A short "dah" must also
    // stand out from the gaps beside it, by 1.3 (fast, rough hands key no wider), or I passes
    // for M. (A single first press has none, so
    // T keyed for E can't be told.)
    if (!u) {
      const apart = median(groupGaps);
      return (
        short.every((ms) => ms <= Math.max(350, 3.5 * guess)) &&
        long.every(
          (ms) =>
            ms >= Math.min(105, 1.05 * guess) &&
            (ms >= 2 * Math.min(guess, START_DIT_MS) || ms >= 1.3 * apart),
        )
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
    // A stop to think mustn’t pass for the usual space, even when it is the only one heard.
    const spaces = between
      .filter((g) => dits.length || g <= 12 * dit)
      .slice(-RECENT_BETWEEN)
      .map((g) => Math.min(g, 12 * dit));
    const apart = spaces.length
      ? Math.max(median(spaces), 1.8 * within)
      : Math.max(3 * dit, 2.4 * within);
    const ratio = apart / within;
    // The zone's two ends and its middle, never far past what a gap inside a letter can be.
    if (!honest) return Math.min(Math.sqrt(within * apart), 4 * dit);
    if (presses.length === code.length) {
      return Math.min(Math.max(within * ratio ** 0.35, 1.3 * within), 3 * dit);
    }
    const late = within * ratio ** 0.75;
    return Math.min(spaces.length ? late : Math.max(late, 4.5 * dit), 6 * dit);
  };

  /** The pause before this letter is a word's, by the sender's own shorter spaces. */
  const wordPause = () => {
    const dit = usual()?.dit ?? guess;
    const letters = between.slice(0, -1).filter((g) => g > 2 * dit && g < 5.5 * dit);
    return (before ?? 0) > Math.max(5 * dit, letters.length ? 1.5 * Math.min(...letters) : 0);
  };

  /** Which character of the line `read` is (counted from 1), and where the sender now is. */
  const place = (read: string): { paired: number; next: number; clean: boolean } => {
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
    const at = out.next;
    // What the screen is asking for is taken as that, even right after a slip on the same letter.
    // Otherwise the nearest place, so a letter cut in two or keyed again doesn't push the rest along.
    let found = asked[at] === read && ties.includes(at + 1) ? at + 1 : (ties[0] ?? asked.length);
    // It goes back, or stays, only to put an earlier wrong letter right. Anything else is the
    // next one's try: a letter that matches nothing, or one already right keyed again.
    const putsRight = asked[found - 1] === read && out.slots[found - 1] !== 'right';
    if (found <= at && !putsRight) found = Math.min(at + 1, asked.length);
    // A letter that passes both in this word and as a later word's first (that word's last one
    // missed, say) goes by the pause before it: a word's pause starts a word, a letter's doesn't.
    if (before !== undefined && found > at) {
      const paused = wordPause();
      const starts = (j: number) => wordStarts.has(j - 1);
      if (starts(found) !== paused) {
        found = ties.find((j) => j > at && asked[j - 1] === read && starts(j) === paused) ?? found;
      }
    }
    // The line ends on a right last letter; after a wrong one it is still asked for.
    const unfinished = found === asked.length && asked[found - 1] !== read && at < asked.length;
    // Clean: every letter so far is the line's own, in order.
    return { paired: found, next: unfinished ? found - 1 : found, clean: least === 0 };
  };

  const commit = () => {
    const code = wanted();
    const presses = group.map((m) => m.up - m.down);
    let dah: boolean[];
    if (presses.length === code.length && fits(presses, code)) {
      dah = [...code].map((e) => e === '-');
    } else {
      // As keyed, sorted against everything heard from this sender.
      const u = usual();
      const long = u && !dits.length ? dahs.map((ms) => Math.min(ms, 5 * u.dit)) : dahs;
      const all = [...dits.slice(-RECENT), ...long.slice(-RECENT), ...presses];
      dah = sortElements(all, u?.dit ?? guess).dah.slice(-presses.length);
    }
    const keyed = dah.map((d) => (d ? '-' : '.')).join('');
    // A code that is no letter must not read as "?", a character the line may ask for.
    const read = charFor(keyed) === '?' && keyed !== codeFor('?') ? SKIP : charFor(keyed);

    const { paired, next, clean } = place(read);
    const at = paired - 1;
    for (let i = out.next; i < at; i++) out.slots[i] ??= 'wrong';
    if (out.slots[at] !== 'right') out.slots[at] = asked[at] === read ? 'right' : 'wrong';
    // Never asked again what is already right.
    out.next = next;
    while (out.slots[out.next] === 'right') out.next++;

    // Spaces are the line's: while every letter is right, a pause, however long, never makes
    // one. After a slip, a letter that isn't the line's goes by the pause where it could be a
    // word's first, and one going back to put a letter right starts no word without it.
    const paused = wordPause();
    const starts = wordStarts.has(at);
    const couldStart = starts || [...wordStarts].some((w) => w >= at - 1 && asked[w] === read);
    const word =
      out.text !== '' &&
      (clean
        ? starts
        : asked[at] !== read
          ? paused && couldStart
          : starts && (at > last || paused));
    // A word's last letter missed, and the next word starts with it (QTH HAIFA): that letter was
    // taken as the missed one until this one skips the start. Its space goes in now.
    if (at === last + 2 && wordStarts.has(last + 1) && lastPaused && lastRead === asked[last + 1]) {
      out.text = `${out.text.slice(0, lastFrom)} ${out.text.slice(lastFrom)}`;
    }
    last = at;
    lastPaused = paused;
    lastRead = read;
    if (before !== undefined) {
      const kind: GapKind = word ? 'word' : 'letter';
      out.gaps.push({ ms: before, kind, ditMs: 0 });
    }
    lastFrom = out.text.length;
    out.text += (word ? ' ' : '') + read;
    group.forEach((m, i) => {
      if (i) out.gaps.push({ ms: groupGaps[i - 1] ?? 0, kind: 'element', ditMs: 0 });
      out.marks.push({ ...m, kind: dah[i] ? 'dah' : 'dit', ditMs: 0 });
      (dah[i] ? dahs : dits).push(presses[i] ?? 0);
    });
    // A wrong letter may be two run together, whose space would pass for a gap inside one.
    if (asked[at] === read) inside.push(...groupGaps);
    group = [];
    groupGaps = [];
  };

  let prev: Mark | undefined;
  for (const m of marks) {
    const u = usual();
    if (m.up - m.down > Math.max(LONGEST_MS, u?.both ? 4 * u.dit : 0)) continue;
    if (prev) {
      const gap = m.down - prev.up;
      if (gap > letterGap()) {
        commit();
        between.push(gap);
        before = gap;
      } else groupGaps.push(gap);
    }
    group.push(m);
    prev = m;
  }
  if (group.length && prev) {
    const silence = options.now === undefined ? Infinity : options.now - prev.up;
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
  const slot = out.slots[out.next];
  const settled = slot === 'right' || (slot === 'wrong' && out.next === asked.length - 1);
  if (out.next < asked.length && !settled) out.current = out.next;
  return out;
}
