// Reading a straight key where the line to key is on the screen (#1556): the drill, the Lamp
// Signal, the contacts and the finale. A person's hand is not a machine's, so a press or a gap
// that could honestly be read two ways is read as the letter asked for. Outside that doubtful
// zone it stands as keyed: H for S, N for A and a missing dah stay wrong.
//
// Read from the first press on, and a letter once read stays; but whether a press over 950 ms
// was a held key, and how long a first dit may be, is judged by all the presses so far, so a
// letter hanging on such a press can still change. Both zones are mostly the sender's own:
// typical lengths of their last dits, dahs, gaps inside letters and gaps between them.
//
// Words are never told apart by pauses (Adam, 2026-12-26): while keying, a space goes in where
// the line's next word is reached; the final reading shares the letters out over the line's words.

import { codeFor, units } from '../code.ts';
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
 * Only a press over this can be a held key (trying the tone, a thumb left there), which joins no
 * letter and says nothing about the speed. A slow hand’s dahs are longer too, so such a press is
 * judged by the hand: it is held if over nine times its short presses, or, where the line asks
 * for no dit to compare with, if no other press is even half as long. By all the presses so far,
 * so a lone long press counts as a dah until another comes.
 */
const LONG_MS = 950;

const median = (xs: readonly number[]) =>
  [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] ?? 0;

/** What one wrong word costs when sharing out: more than any number of letter edits. */
const LOST_WORD = 1000;

/**
 * Shares the letters read over the line’s words, in order: as many words as possible exactly
 * right, then the fewest letter edits. An extra letter that repeats its neighbor stays with it
 * (CATT DOG, CAT DDOG).
 */
function shareOut(words: readonly string[][], letters: readonly string[]): string[][] {
  /** `best[j]`: the least cost of the words so far taking the first j letters. */
  let best = [0, ...letters.map(() => Infinity)];
  /** For each word, where its share starts, for each place it can end. */
  const starts = words.map((word) => {
    const next = best.map(() => Infinity);
    const start = best.map(() => 0);
    best.forEach((cost, from) => {
      if (cost === Infinity) return;
      // `row[i]`: the edits between the word’s first i letters and the letters from..to.
      let row = [0, ...word.map((_, i) => i + 1)];
      for (let to = from; to <= letters.length; to++) {
        if (to > from) {
          const letter = letters[to - 1];
          const up = [to - from];
          word.forEach((c, i) => {
            const paired = (row[i] ?? 0) + (c === letter ? 0 : 1);
            // A shade cheaper beside its twin than anywhere else.
            const extra = (row[i + 1] ?? 0) + (c === letter ? 0.9 : 1);
            up.push(Math.min(paired, extra, (up[i] ?? 0) + 1));
          });
          row = up;
        }
        const edits = row[word.length] ?? 0;
        const total = cost + (edits ? LOST_WORD + edits : 0);
        if (total < (next[to] ?? 0)) {
          next[to] = total;
          start[to] = from;
        }
      }
    });
    best = next;
    return start;
  });
  let end = letters.length;
  return starts.reduceRight<string[][]>((shares, start) => {
    const from = start[end] ?? 0;
    shares.unshift(letters.slice(from, end));
    end = from;
    return shares;
  }, []);
}

export function readAsked(
  marks: readonly Mark[],
  line: string,
  options: DecodeOptions = {},
): Reading {
  marks = marks.filter((m) => m.up - m.down >= BOUNCE_MS);
  const guess = options.startDitMs ?? START_DIT_MS;
  const words = line.split(' ').map(units);
  const asked = words.flat();
  const wordStarts: number[] = [];
  words.reduce((at, word) => (wordStarts.push(at), at + word.length), 0);
  /** The letters read, in order. */
  const reads: string[] = [];

  const dits: number[] = [];
  const dahs: number[] = [];
  const inside: number[] = [];
  const between: number[] = [];
  // By all the presses, not those read so far: a slow hand’s dits may come after its first dah.
  const pressed = marks.map((m) => m.up - m.down).sort((a, b) => a - b);
  // The second shortest, so one brush of the key doesn’t make every long dah a held one.
  const short = pressed[pressed.length > 2 ? 1 : 0] ?? 0;
  const noDits = !asked.some((c) => codeFor(c)?.includes('.'));
  const heldKey = (ms: number) =>
    ms > LONG_MS &&
    (ms > 9 * short ||
      (noDits && pressed.length > 1 && pressed.filter((other) => other >= ms / 2).length < 2));
  /** The longest honest press: a hand’s dahs say how long its first dit may be. */
  const longest = Math.max(0, ...pressed.filter((ms) => !heldKey(ms)));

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
  /** The furthest character of the line a letter has been taken for. */
  let last = -1;
  /**
   * Whether the last letter read is wrong for its place but is the one after it: a skip, or a slip
   * that happens to look like one. Nothing read tells them apart, so only the gaps allow for both.
   */
  let mayHaveSkipped = false;
  /** Edits from what has been read to each length of the line. */
  let row = Array.from({ length: asked.length + 1 }, (_, i) => i);

  const wanted = () => codeFor(asked[out.next] ?? '') ?? '';
  const afterWanted = () => codeFor(asked[out.next + 1] ?? '') ?? '';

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
        short.every((ms) => ms <= Math.max(350, longest / 1.8, 3.5 * guess)) &&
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

  /**
   * The longest gap that still belongs to a letter being keyed as `code` (`most`), and the longest
   * that would if the presses were not its start (`sure`).
   */
  const gapFor = (code: string) => {
    const presses = group.map((m) => m.up - m.down);
    const honest = code !== '' && fits(presses, code);
    // Nothing read yet: the presses themselves say how long a dit is, read as what was asked.
    const dit =
      usual()?.dit ??
      (honest
        ? median(presses.map((ms, i) => (code[i] === '-' ? ms / 3 : ms)))
        : Math.min(guess * 1.5, ...presses));
    // Capped: letters taken for one at a line’s start would teach that letter gaps are inside one.
    const within = inside.length >= 2 ? Math.min(median(inside.slice(-RECENT)), 1.5 * dit) : dit;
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
    const sure = Math.min(Math.sqrt(within * apart), 4 * dit);
    if (!honest) return { most: sure, sure };
    if (presses.length === code.length) {
      return { most: Math.min(Math.max(within * ratio ** 0.35, 1.3 * within), 3 * dit), sure };
    }
    const late = within * ratio ** 0.75;
    return { most: Math.min(spaces.length ? late : Math.max(late, 4.5 * dit), 6 * dit), sure };
  };

  /**
   * `gapFor` the letter asked; `own` is its `most`. If that letter may have been skipped a moment
   * ago, `most` is also long enough for the one after it, where the presses could be that.
   */
  const letterGap = () => {
    const { most, sure } = gapFor(wanted());
    const after = afterWanted();
    const presses = group.map((m) => m.up - m.down);
    const either = mayHaveSkipped && after !== '' && fits(presses, after);
    return { most: either ? Math.max(most, gapFor(after).most) : most, sure, own: most };
  };

  /** Which character of the line `read` is (counted from 1), and where the sender now is. */
  const place = (read: string): { paired: number; next: number } => {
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
    // The line ends on a right last letter; after a wrong one it is still asked for.
    const unfinished = found === asked.length && asked[found - 1] !== read && at < asked.length;
    return { paired: found, next: unfinished ? found - 1 : found };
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

    const { paired, next } = place(read);
    const at = paired - 1;
    mayHaveSkipped = asked[at] !== read && asked[at + 1] === read;
    for (let i = out.next; i < at; i++) out.slots[i] ??= 'wrong';
    if (out.slots[at] !== 'right') out.slots[at] = asked[at] === read ? 'right' : 'wrong';
    // Never asked again what is already right.
    out.next = next;
    while (out.slots[out.next] === 'right') out.next++;

    const word = out.text !== '' && wordStarts.some((w) => w > last && w <= at);
    last = Math.max(last, at);
    const before = between.at(-1);
    if (before !== undefined) {
      const kind: GapKind = word ? 'word' : 'letter';
      out.gaps.push({ ms: before, kind, ditMs: 0 });
    }
    out.text += (word ? ' ' : '') + read;
    reads.push(read);
    group.forEach((m, i) => {
      if (i) out.gaps.push({ ms: groupGaps[i - 1] ?? 0, kind: 'element', ditMs: 0 });
      out.marks.push({ ...m, kind: dah[i] ? 'dah' : 'dit', ditMs: 0 });
      (dah[i] ? dahs : dits).push(presses[i] ?? 0);
    });
    // Only "dahs" heard, but of two clear lengths: the short ones were dits. Else a slow hand that
    // drops the line's first dah has nothing to tell its dits by.
    const shortest = Math.min(...dahs);
    if (!dits.length && Math.max(...dahs) > 2.5 * shortest) {
      const long = dahs.filter((ms) => ms >= 1.6 * shortest);
      dits.push(...dahs.filter((ms) => ms < 1.6 * shortest));
      dahs.splice(0, dahs.length, ...long);
    }
    // A wrong letter may be two run together, whose space would pass for a gap inside one.
    if (asked[at] === read) inside.push(...groupGaps);
    // No letter at all while hardly anything is learned: what was learned was wrong. Forget it,
    // or every later letter runs together.
    if (read === SKIP && groupGaps.length && inside.length < 3) {
      between.length = 0;
      inside.length = 0;
    }
    group = [];
    groupGaps = [];
  };

  const keyed = marks.filter((m) => !heldKey(m.up - m.down));
  // Two gaps may have been forgiven on the strength of what was still to come. Each says how many
  // presses of the group came before the first such gap; 0 if there is none.
  /** A gap over `sure`: forgiven for the letter being keyed to be the one asked. */
  let doubt = 0;
  /** A gap over `own`: forgiven for it to be the one after that. */
  let beyond = 0;
  const is = (code: string, presses: number[]) =>
    code !== '' && presses.length === code.length && fits(presses, code);
  /**
   * How many presses the letter really had, once it has ended: a gap forgiven for a letter that
   * was never finished is where it ended.
   */
  const ended = () => {
    let presses = group.map((m) => m.up - m.down);
    if (beyond && !is(afterWanted(), presses)) presses = presses.slice(0, beyond);
    // For the letter asked, only on strong evidence: the two parts are exactly the two letters
    // after it, and three gaps between letters have been heard (before that they are guesses).
    const then = codeFor(asked[out.next + 2] ?? '') ?? '';
    const two =
      doubt > 0 &&
      doubt < presses.length &&
      between.length > 2 &&
      !is(wanted(), presses) &&
      is(afterWanted(), presses.slice(0, doubt)) &&
      is(then, presses.slice(doubt));
    return two ? doubt : presses.length;
  };
  for (let i = 0; ;) {
    const m = keyed[i];
    const prev = group.at(-1);
    if (prev) {
      const gap = (m?.down ?? options.now ?? Infinity) - prev.up;
      const { most, sure, own } = letterGap();
      if (gap > most) {
        const count = ended();
        // Back to that gap: the presses after it are read again.
        i -= group.length - count;
        group.length = count;
        groupGaps.length = count - 1;
        doubt = beyond = 0;
        const next = keyed[i];
        const space = next && next.down - (group.at(-1)?.up ?? 0);
        commit();
        if (space !== undefined) between.push(space);
        continue;
      }
      if (!m) {
        out.keying = true;
        break;
      }
      if (!doubt && gap > sure) doubt = group.length;
      if (!beyond && gap > own) beyond = group.length;
      groupGaps.push(gap);
    } else if (!m) break;
    group.push(m);
    i++;
  }

  if (options.now === undefined) {
    const shares = shareOut(words, reads).filter((share) => share.length);
    out.text = shares.map((share) => share.join('')).join(' ');
    // The gaps agree with the spaces, so Your fist judges the same words.
    const starts = new Set<number>();
    shares.reduce((at, share) => (starts.add(at), at + share.length), 0);
    out.gaps
      .filter((g) => g.kind !== 'element')
      .forEach((g, i) => (g.kind = starts.has(i + 1) ? 'word' : 'letter'));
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
