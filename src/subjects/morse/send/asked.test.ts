import { describe, expect, it } from 'vitest';
import { codeFor, MORSE_CHARS, sendable, units } from '../code.ts';
import { seededRandom } from '../lesson/build.ts';
import { scoreCopy, SKIP } from '../lesson/score.ts';
import { keyedRight } from '../qso/farStation.ts';
import { readAsked } from './asked.ts';
import { decode, type Mark } from './decoder.ts';
import { drillText } from './drill.ts';
import { lampText, wordsRight } from './lampSignal.ts';

// Ways of keying by hand (#1556), seeded. The old rule (gaps cut at 2 and 5 dits, no line to
// read against) beside this one, over 400 drills each:
//   beginner, gaps inside letters to 0.3 s:  79.5% of letters, 8.5% of whole drills -> 100%, 100%
//   slow beginner:                           99.9%, 99.3%                           -> 100%, 100%
//   every other hand here:                   100%                                   -> 100%
// Free text is in the last test.

type Range = readonly [number, number];
interface Hand {
  dit: Range;
  dah: Range;
  /** Gaps inside a letter, between letters and between words, in ms. */
  inside: Range;
  letter: Range;
  word: Range;
}

/** A trained hand: `dit` ms, everything in proportion, `off` either way. */
const trained = (dit: number, off = 0.15, dah = 3, letter = 3): Hand => {
  const near = (n: number): Range => [n * dit * (1 - off), n * dit * (1 + off)];
  return { dit: near(1), dah: near(dah), inside: near(1), letter: near(letter), word: near(7) };
};
const beginner = (inside: number, letter: Range): Hand => ({
  dit: [80, inside > 200 ? 190 : 180],
  dah: [270, 560],
  inside: [60, inside],
  letter,
  word: [1400, 2500],
});

const CLEAN = {
  'clean 30 wpm': trained(40, 0.1),
  'clean 20 wpm': trained(60, 0.1),
  'clean 12 wpm': trained(100, 0.1),
  'clean 5 wpm': trained(240, 0.1),
};
const HANDS: Record<string, Hand> = {
  ...CLEAN,
  'uneven 15 wpm': trained(80, 0.25),
  'short dahs': trained(90, 0.2, 2.2, 2.6),
  thinker: { ...trained(100), letter: [300, 1500], word: [600, 1500] },
  'beginner 0.2': beginner(200, [600, 1200]),
  'beginner 0.3': beginner(300, [600, 1500]),
  'beginner, close letters': beginner(300, [450, 1000]),
  'slow beginner': {
    dit: [180, 300],
    dah: [500, 900],
    inside: [150, 450],
    letter: [900, 1800],
    word: [2000, 3500],
  },
  'fast and rough': {
    dit: [45, 80],
    dah: [130, 240],
    inside: [40, 100],
    letter: [150, 400],
    word: [600, 900],
  },
};

const ALL = MORSE_CHARS.map((c) => c.char);
const POOLS = [ALL.slice(0, 2), ALL.slice(0, 8), ALL.slice(0, 20), ALL];
const drill = (seed: number) => drillText(POOLS[seed % 4] ?? ALL, seededRandom(seed));

/** Keys `text`; `slip` changes one letter's code. `ends` counts the presses up to each letter. */
function key(text: string, hand: Hand, seed: number, slip?: (code: string, i: number) => string) {
  const random = seededRandom(seed * 7919 + 1);
  const some = ([a, b]: Range) => a + random() * (b - a);
  const marks: Mark[] = [];
  const ends: number[] = [];
  let t = 0;
  text.split(' ').forEach((word, w) => {
    sendable(word).forEach((c, l) => {
      const code = codeFor(c) ?? '';
      const keyed = slip?.(code, ends.length) ?? code;
      [...keyed].forEach((e, i) => {
        if (marks.length) t += some(i ? hand.inside : l ? hand.letter : w ? hand.word : [0, 0]);
        const up = t + some(e === '-' ? hand.dah : hand.dit);
        marks.push({ down: t, up });
        t = up;
      });
      ends.push(marks.length);
    });
  });
  return { marks, ends };
}

const lettersRight = (text: string, read: string) => scoreCopy(units(text), units(read)).right;
const marksOf = (...times: number[]): Mark[] => {
  let t = 0;
  return times.flatMap((ms, i) => {
    const down = t;
    t += ms;
    return i % 2 ? [] : [{ down, up: t }];
  });
};

describe('reading a line that is on the screen (#1556)', () => {
  it('reads S with a long middle dit, a short-and-long M and a new player’s slow E', () => {
    expect(readAsked(marksOf(90, 100, 185, 100, 100), 'S').text).toBe('S');
    expect(readAsked(marksOf(270, 150, 560), 'M').text).toBe('M');
    expect(readAsked(marksOf(230), 'E').text).toBe('E');
  });

  it('leaves a wrong letter wrong: H for S, N for A, a missing dah', () => {
    const wrong = (keyed: string, asked: string) =>
      readAsked(key(keyed, trained(120, 0), 1).marks, asked).slots[0];
    expect(wrong('H', 'S')).toBe('wrong');
    expect(wrong('N', 'A')).toBe('wrong');
    expect(wrong('N', 'K')).toBe('wrong');
  });

  it('never takes a code that is no letter for "?"', () => {
    const read = readAsked(marksOf(100, 100, 100, 100, 300, 100, 300), '?');
    expect(read.text).toBe(SKIP);
    expect(read.slots[0]).toBe('wrong');
    expect(readAsked(key('?', trained(100), 1).marks, '?').text).toBe('?');
  });

  it('takes its spaces from the line, not from pauses', () => {
    const marks = key('MK M', { ...trained(100, 0), letter: [1500, 1500] }, 1).marks;
    const read = readAsked(marks, 'MK M');
    expect(read.text).toBe('MK M');
    expect(read.gaps.filter((g) => g.kind === 'word')).toHaveLength(1);
    expect(read.ditMs).toBeCloseTo(100);
    expect(readAsked(key('<BT> R', trained(80), 1).marks, '<BT> R').text).toBe('= R');
  });

  it('sees a letter keyed again as the same letter, and a held key leaves the speed alone', () => {
    const marks = key('M N K A', trained(100, 0), 1).marks;
    expect(readAsked(marks, 'MKA').slots).toEqual(['right', 'right', 'right']);
    const held = [...key('MK', trained(100, 0), 1).marks, { down: 9000, up: 12000 }];
    expect(readAsked(held, 'MKE').ditMs).toBeCloseTo(100);
  });

  it('has nothing to say before the first press', () => {
    expect(readAsked([], 'MK', { startDitMs: 80 })).toMatchObject({
      text: '',
      next: 0,
      ditMs: 80,
      slots: [undefined, undefined],
      keying: false,
    });
  });

  it('reads at least 99% of the letters of every hand, all of them from a clean one', () => {
    for (const [name, hand] of Object.entries(HANDS)) {
      for (const startDitMs of [60, 100, 240]) {
        let right = 0;
        let all = 0;
        for (let seed = 1; seed <= 24; seed++) {
          const text = drill(seed);
          const read = readAsked(key(text, hand, seed).marks, text, { startDitMs });
          right += lettersRight(text, read.text);
          all += units(text).length;
        }
        const least = name in CLEAN && name !== 'clean 5 wpm' ? 1 : 0.99;
        expect(right / all, `${name}, saved dit ${startDitMs}`).toBeGreaterThanOrEqual(least);
      }
    }
  });

  it('never ends before the last letter, and never changes a letter it has read', () => {
    for (const [name, hand] of Object.entries(HANDS)) {
      for (let seed = 1; seed <= 8; seed++) {
        const text = drill(seed);
        const { marks, ends } = key(text, hand, seed);
        const lastStart = ends[ends.length - 2] ?? 0;
        let before = readAsked([], text);
        for (let n = 1; n <= marks.length; n++) {
          // As the screen reads it while the next press is down, and once the key has rested.
          const read = readAsked(marks.slice(0, n), text, { now: marks[n]?.down });
          const where = `${name}, drill ${seed}, press ${n}`;
          expect(read.text.startsWith(before.text), where).toBe(true);
          before.slots.forEach((s, i) => s === 'right' && expect(read.slots[i], where).toBe(s));
          if (n <= lastStart) expect(read.next, where).toBeLessThan(read.slots.length);
          before = read;
        }
      }
    }
  });

  it('lets a slipped letter through rarely, and it spoils no other', () => {
    const slips = [
      (c: string) => c.slice(1) || `${c}.`,
      (c: string) => `${c}.`,
      (c: string) => (c[0] === '.' ? '-' : '.') + c.slice(1),
    ];
    for (const [name, limit] of [
      ['clean 30 wpm', 0],
      ['clean 20 wpm', 0],
      ['clean 12 wpm', 0],
      ['beginner 0.3', 0.05],
    ] as const) {
      let passed = 0;
      let spoiled = 0;
      let others = 0;
      for (let seed = 1; seed <= 120; seed++) {
        const text = drill(seed);
        const line = units(text);
        const at = seed % line.length;
        const slip = slips[seed % slips.length];
        let meant = true;
        const { marks } = key(text, HANDS[name] as Hand, seed, (code, i) => {
          if (i !== at) return code;
          const made = slip?.(code) ?? code;
          meant = made === code;
          return made;
        });
        if (meant) continue;
        const read = readAsked(marks, text);
        if (read.slots[at] === 'right') passed++;
        spoiled += read.slots.filter((s, i) => i !== at && s !== 'right').length;
        others += line.length - 1;
      }
      expect(passed / 120, name).toBeLessThanOrEqual(limit);
      expect(spoiled / others, name).toBeLessThan(0.01);
    }
  });
});

describe('free keying, with nothing to read it against (#1556)', () => {
  // Words read right of 6 by the old rule; now, in the comment.
  const OLD: Record<string, number> = {
    'clean 30 wpm': 1, // 1
    'clean 20 wpm': 1, // 1
    'clean 12 wpm': 1, // 1
    'clean 5 wpm': 1, // 1
    'uneven 15 wpm': 1, // 1
    'short dahs': 1, // 1
    'beginner 0.2': 0.04, // 0.96
    'beginner 0.3': 0.04, // 0.65
    'beginner, close letters': 0.16, // 0.82
    'slow beginner': 0.14, // 0.92
    'fast and rough': 0.42, // 0.82
  };

  it('is no worse for any hand with real word gaps, and much better for a beginner', () => {
    for (const [name, old] of Object.entries(OLD)) {
      let right = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const words = lampText(seededRandom(seed)).split(' ').slice(0, 6);
        const { marks } = key(words.join(' '), HANDS[name] as Hand, seed);
        right += wordsRight(words, decode(marks).text.split(' '));
      }
      const least = name.includes('beginner') ? old + 0.5 : old;
      expect(right / 240, name).toBeGreaterThanOrEqual(least);
    }
  });
});

describe('the far station, keyed by a hand that stops to think (#1556)', () => {
  it('reads a line keyed right', () => {
    const line = 'R TU NILS UR RST 599 <BT> NAME ADAM <BT> QTH HAIFA K';
    const read = readAsked(key(line, HANDS.thinker as Hand, 3).marks, line);
    expect(keyedRight(line, read.text)).toBe(true);
  });
});
