import { describe, expect, it } from 'vitest';
import { codeFor, MORSE_CHARS, sendable, units } from '../code.ts';
import { seededRandom } from '../lesson/build.ts';
import { scoreCopy, SKIP } from '../lesson/score.ts';
import { keyedRight, makeQso, qsoSteps } from '../qso/farStation.ts';
import { readAsked } from './asked.ts';
import { charFor, decode, type Mark } from './decoder.ts';
import { drillText } from './drill.ts';
import { lampResult, lampText, wordsRight } from './lampSignal.ts';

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

  it('is not thrown by a press too long to be a dah, at the start, middle or end', () => {
    const line = 'KMR KMR';
    const clean = key(line, trained(100, 0), 1);
    const places = [0, clean.ends[2] ?? 0, clean.marks.length];
    for (const held of [1000, 3000]) {
      for (const wait of [500, 2000, 5000]) {
        for (const at of places) {
          const from = at ? (clean.marks[at - 1]?.up ?? 0) + wait : 0;
          const after = (m: Mark) => ({
            down: m.down + held + 2 * wait,
            up: m.up + held + 2 * wait,
          });
          const marks = [
            ...clean.marks.slice(0, at),
            { down: from, up: from + held },
            ...clean.marks.slice(at).map(after),
          ];
          const read = readAsked(marks, line);
          const where = `${held} ms, ${wait} ms away, before press ${at}`;
          expect(read.slots, where).toEqual(Array(6).fill('right'));
          expect(read.ditMs, where).toBeCloseTo(100);
        }
      }
    }
  });

  it('recovers from a first press that taught a slow speed', () => {
    const rest = key('KMR KMR', trained(100, 0), 1).marks;
    const marks = [
      { down: 0, up: 900 },
      ...rest.map((m) => ({ down: m.down + 2900, up: m.up + 2900 })),
    ];
    const read = readAsked(marks, 'KMR KMR');
    expect(read.slots.slice(2)).toEqual(Array(4).fill('right'));
  });

  it('never moves back for a letter that matches nothing, and waits at a wrong last one', () => {
    const after = (keyed: string) => readAsked(key(keyed, trained(100, 0), 1).marks, 'MKA');
    for (const keyed of ['M N N', 'N N N', 'M K N', 'M N N N']) {
      expect(after(keyed).slots[2], keyed).toBe('wrong');
      expect(after(keyed).next, keyed).toBe(2);
    }
    expect(after('M N N A')).toMatchObject({ next: 3 });
    expect(after('M N N A').slots[2]).toBe('right');
    // A letter that matches an earlier wrong slot goes back to it.
    expect(after('M N K').slots).toEqual(['right', 'right', undefined]);
    expect(after('M N K').next).toBe(2);
    // The highlight gives way to the verdict at the last letter only.
    expect(after('M N N').current).toBeUndefined();
    expect(after('M N').current).toBe(2);
  });

  it('does not tell a new player who keys I for M that it was right', () => {
    const read = readAsked(marksOf(150, 150, 150), 'M');
    expect(read.text).toBe('I');
    expect(read.slots).toEqual(['wrong']);
    // The very fast first letters still read, and a single first press can't be told.
    expect(readAsked(marksOf(170, 60, 170), 'M').text).toBe('M');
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
    const slips = {
      'first element dropped': (c: string) => c.slice(1) || `${c}.`,
      // N for K: what is keyed is the beginning of what was asked, so the reader waits longest.
      'last element dropped': (c: string) => c.slice(0, -1) || `${c}.`,
      'element added': (c: string) => `${c}.`,
      'first element flipped': (c: string) => (c[0] === '.' ? '-' : '.') + c.slice(1),
    };
    for (const [name, limit] of [
      ['clean 30 wpm', 0],
      ['clean 20 wpm', 0],
      ['clean 12 wpm', 0],
      ['beginner 0.3', 0.05],
    ] as const) {
      // Let through: counted over all the slips. For the beginner they run from 1% (dropped)
      // to 6% (added: a 300 ms gap splits it off as a letter of its own).
      let tried = 0;
      let passed = 0;
      for (const [kind, slip] of Object.entries(slips)) {
        let spoiled = 0;
        let others = 0;
        // The beginner's figures are near their limits: a small sample swings by half.
        const drills = name.startsWith('beginner') ? 600 : 120;
        for (let seed = 1; seed <= drills; seed++) {
          const text = drill(seed);
          const line = units(text);
          const at = seed % line.length;
          let meant = true;
          const { marks } = key(text, HANDS[name] as Hand, seed, (code, i) => {
            if (i !== at) return code;
            const made = slip(code);
            meant = made === code;
            return made;
          });
          if (meant) continue;
          tried++;
          const read = readAsked(marks, text);
          const early = at < 2 && kind.endsWith('dropped');
          // The one slip that can't be told that early: N, a letter gap, then T is K.
          if (read.slots[at] === 'right' && !(early && kind === 'last element dropped')) passed++;
          // Limit: until two letters have been read there is no gap between letters to go by,
          // and a beginner's 300 ms gap inside a letter looks like a clean one between two. A
          // missing press that early may take the next letter with it.
          const excused = (i: number) => i === at || (early && i === at + 1);
          spoiled += read.slots.filter((s, i) => !excused(i) && s !== 'right').length;
          others += line.length - 1;
        }
        expect(spoiled / others, `${name}, ${kind}`).toBeLessThan(0.01);
      }
      expect(passed / tried, name).toBeLessThanOrEqual(limit);
    }
  });
});

const codes = (word: string) => sendable(word).map((c) => codeFor(c) ?? '');

/** Letters and words apart, in dits: the textbook’s 3 and 7, and what hands really do. */
const SPACINGS = [
  [3, 7],
  [3, 4.5],
  [4, 6],
  [5, 7],
  [5, 12],
  [8, 14],
] as const;
const DITS = [60, 100, 150];
type Spacing = readonly [letter: number, word: number];

/** Each letter’s wait: `n` counts the letters before it, `starts` says it opens a word. */
type Gap = (n: number, starts: boolean) => number;
const spaced =
  ([letter, word]: Spacing, dit: number): Gap =>
  (_, starts) =>
    (starts ? word : letter) * dit;

/** An uneven hand: every length 15% off either way, and now and then a stop to think. */
const uneven = (seed: number, gap: Gap, by = 0.15) => {
  const random = seededRandom(seed);
  return {
    gap: (n: number, starts: boolean) =>
      random() < 0.15 ? Math.max(gap(n, starts), random() * 1500) : gap(n, starts),
    off: () => 1 - by + 2 * by * random(),
  };
};

/** Keying of words given as the codes keyed for them; clean, unless `off` stretches it. */
const keyGaps = (
  words: string[][],
  dit: number,
  gap: Gap = spaced([3, 7], dit),
  off: () => number = () => 1,
  dah = 3 * dit,
): Mark[] => {
  const marks: Mark[] = [];
  let t = 0;
  let n = 0;
  words
    .map((w) => w.filter(Boolean))
    .filter((w) => w.length)
    .forEach((word) =>
      word.forEach((code, l) => {
        const before = gap(n, l === 0);
        n++;
        [...code].forEach((e, i) => {
          if (marks.length) t += (i ? dit : before) * off();
          const up = t + (e === '-' ? dah : dit) * off();
          marks.push({ down: t, up });
          t = up;
        });
      }),
    );
  return marks;
};

/** A row of the table below: letters as keyed, "|" and {AB} as said there. */
const keyRow = (keyed: string, dit: number, spacing: Spacing, seed?: number): Mark[] => {
  const think = new Set<number>();
  let n = 0;
  const words = keyed.split(' ').map((word) =>
    (word.match(/\|?(\{\w+\}|\w)/g) ?? []).map((token) => {
      if (token.startsWith('|')) think.add(n);
      n++;
      return codes(token.replace(/[|{}]/g, '')).join('');
    }),
  );
  const usual = spaced(spacing, dit);
  const gap: Gap = (i, starts) =>
    think.has(i) ? Math.max(1500, usual(i, starts)) : usual(i, starts);
  if (seed === undefined) return keyGaps(words, dit, gap);
  const hand = uneven(seed, gap);
  return keyGaps(words, dit, hand.gap, hand.off);
};

const lostWords = (line: string, read: string) => {
  const words = line.split(' ');
  return words.length - wordsRight(words, read.split(' '));
};

/** Every speed at every spacing. */
const EVERY = DITS.flatMap((dit) =>
  SPACINGS.map((spacing) => ({ dit, spacing, name: `${dit} ms, ${spacing.join('/')}` })),
);

const ORDINARY = [
  'CAT DOG',
  'CAT DOG SUN',
  'THE SUN IS UP',
  'NAME ADAM QTH HAIFA',
  'CAT TOG',
  'AT TEA TEN',
  'I AM A MAN',
  'SEE EAT TO ODD',
];

/** One slip in one letter: the line as keyed, what was done, and whether it is that early. */
function* slipped(line: string) {
  const words = line.split(' ').map(codes);
  const firsts = words.map((w) => w[0] ?? '');
  for (const [w, word] of words.entries()) {
    for (const [l, code] of word.entries()) {
      const slips: [string, string[]][] = [
        ['missing', word.toSpliced(l, 1)],
        ['doubled', word.toSpliced(l, 0, code)],
        // Every letter of the line in its place: the neighbors’ are the ones that confuse.
        ...[...new Set([...words.flat(), ...firsts, '.', '-'])]
          .filter((c) => c !== code)
          .map((c): [string, string[]] => [`wrong ${charFor(c)}`, word.toSpliced(l, 1, c)]),
      ];
      const next = word[l + 1];
      if (next) slips.push(['run together', word.toSpliced(l, 2, code + next)]);
      // Limit: in the line’s first two letters no gap between letters has been heard yet.
      const early = words.slice(0, w).flat().length + l < 2;
      for (const [name, put] of slips) {
        yield {
          keyed: words.toSpliced(w, 1, put),
          what: `${line}: ${name} at word ${w + 1} letter ${l + 1}`,
          early,
        };
      }
    }
  }
}

describe('one slip in a line of words (#1556)', () => {
  const of = (line: string) => line.split(' ').map(codes);

  // Keyed cleanly. In what is keyed, "|" is a 1.5 s stop to think before that letter (else 3
  // dits between letters, 7 between words) and {AB} is two letters run together.
  // prettier-ignore
  const TABLE: [line: string, keyed: string, reads: string, lost: number][] = [
    // Keyed right: the line, whatever the pauses. Inside a word, between words, after the first.
    ['CAT DOG SUN', 'CA|T DOG SUN', 'CAT DOG SUN', 0],
    ['CAT DOG SUN', 'CAT |DOG |SUN', 'CAT DOG SUN', 0],
    ['CAT DOG SUN', 'C|AT DOG SUN', 'CAT DOG SUN', 0],
    ['CAT DOG SUN', 'C|A|T| D|O|G| S|U|N', 'CAT DOG SUN', 0],
    // Words with a doubled letter at the start, middle and end.
    ['EEL IS UP', 'E|EL IS UP', 'EEL IS UP', 0],
    ['EEL IS UP', 'E|E|L| I|S| U|P', 'EEL IS UP', 0],
    ['LLAMA', 'L|LAMA', 'LLAMA', 0],
    ['A LLAMA ATE', 'A |L|LAMA ATE', 'A LLAMA ATE', 0],
    ['SEE EEL', 'SE|E |E|EL', 'SEE EEL', 0],
    ['THE OOZE', 'THE O|OZE', 'THE OOZE', 0],
    ['KK MMU RRK', 'K|K |M|M|U R|RK', 'KK MMU RRK', 0],
    ['E E E', 'E |E |E', 'E E E', 0],
    ['EE EEE EE', 'E|E |E|E|E |E|E', 'EE EEE EE', 0],
    // A letter missed at a word's end, middle and start.
    ['CAT DOG SUN', 'CA DOG SUN', 'CA DOG SUN', 1],
    ['CAT DOG SUN', 'CT DOG SUN', 'CT DOG SUN', 1],
    ['CAT DOG SUN', 'CAT OG SUN', 'CAT OG SUN', 1],
    ['CAT DOG SUN', 'AT DOG SUN', 'AT DOG SUN', 1],
    ['IT DOG', 'I DOG', 'I DOG', 1],
    ['NAME ADAM QTH HAIFA', 'NAME ADAM QT HAIFA', 'NAME ADAM QT HAIFA', 1],
    ['I AM A MAN', 'I AM MAN', 'I AM MAN', 1],
    // Two letters missed.
    ['CAT DOG SUN', 'C DOG SUN', 'C DOG SUN', 1],
    ['CAT DOG SUN', 'CAT G SUN', 'CAT G SUN', 1],
    // A wrong letter at a word's end, middle and start.
    ['CAT DOG SUN', 'CAM DOG SUN', 'CAM DOG SUN', 1],
    ['CAT DOG SUN', 'CAD DOG SUN', 'CAD DOG SUN', 1],
    ['CAT DOG SUN', 'CIT DOG SUN', 'CIT DOG SUN', 1],
    ['CAT DOG SUN', 'CAT TOG SUN', 'CAT TOG SUN', 1],
    ['CAT DOG SUN', 'CAT DOG MUN', 'CAT DOG MUN', 1],
    // A letter doubled by mistake.
    ['CAT DOG SUN', 'CAAT DOG SUN', 'CAAT DOG SUN', 1],
    ['CAT DOG SUN', 'CATT DOG SUN', 'CATT DOG SUN', 1],
    ['CAT DOG SUN', 'CAT DDOG SUN', 'CAT DDOG SUN', 1],
    ['I AM A MAN', 'I AM M MAN', 'I AM M MAN', 1],
    // Two letters run together.
    ['CAT DOG SUN', 'C{AT} DOG SUN', 'CW DOG SUN', 1],
    ['CAT DOG SUN', 'CAT {DO}G SUN', 'CAT –G SUN', 1],
    ['CAT DOG SUN', 'CAT DOG S{UN}', 'CAT DOG S–', 1],
    // A slip and a stop to think.
    ['CAT DOG SUN', 'CA |DOG SUN', 'CA DOG SUN', 1],
    ['CAT DOG SUN', 'C|A DOG SUN', 'CA DOG SUN', 1],
    ['CAT DOG SUN', 'CA DOG |SUN', 'CA DOG SUN', 1],
    ['CAT DOG SUN', 'C|AAT DOG SUN', 'CAAT DOG SUN', 1],
    ['CAT DOG SUN', 'CAT T|OG SUN', 'CAT TOG SUN', 1],
    ['EEL IS UP', 'E|EK IS UP', 'EEK IS UP', 1],
    // A slip, then a word that starts with a doubled letter.
    ['AN A LLAMA', 'AN E L|LAMA', 'AN E LLAMA', 1],
    ['CAT EEL', 'CA E|EL', 'CA EEL', 1],
  ];

  it('reads each row as written, at every speed and spacing', () => {
    const wrong: string[] = [];
    for (const { dit, spacing, name } of EVERY) {
      for (const [line, keyed, reads, most] of TABLE) {
        const got = readAsked(keyRow(keyed, dit, spacing), line).text;
        if (got !== reads || lostWords(line, got) > most)
          wrong.push(`${name}: ${line} | ${keyed} -> ${got}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('loses no more for any row keyed by an uneven hand that stops to think', () => {
    const wrong: string[] = [];
    for (const { dit, spacing, name } of EVERY) {
      for (const [row, [line, keyed, , most]] of TABLE.entries()) {
        const got = readAsked(keyRow(keyed, dit, spacing, row + 1), line).text;
        if (lostWords(line, got) > most) wrong.push(`${name}: ${line} | ${keyed} -> ${got}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it.each(DITS)(
    'reads right keying as the line at %i ms, however long each stop to think',
    (at) => {
      const lines = TABLE.map(([line]) => line).concat(
        [1, 2, 3, 4, 5, 6].map(drill),
        [1, 2, 3].map((seed) => lampText(seededRandom(seed))),
      );
      const wrong: string[] = [];
      for (const { dit, spacing, name } of EVERY.filter((e) => e.dit === at)) {
        const usual = spaced(spacing, dit);
        for (const [row, line] of [...new Set(lines)].entries()) {
          const words = line.split(' ').map(codes);
          const hand = uneven(row + 1, usual);
          const ways = [
            keyGaps(words, dit, hand.gap, hand.off),
            ...units(line).map((_, stop) =>
              keyGaps(words, dit, (n, starts) => (n === stop ? 1500 : usual(n, starts))),
            ),
          ];
          for (const [way, marks] of ways.entries()) {
            // With a speed saved from earlier drills and without, turn about.
            const got = readAsked(marks, line, { startDitMs: way % 2 ? dit : undefined });
            if (got.text !== line || got.slots.some((s) => s !== 'right'))
              wrong.push(`${name}, way ${way}: ${line} -> ${got.text}`);
          }
        }
      }
      expect(wrong.slice(0, 8)).toEqual([]);
    },
  );

  // Letters taken for one at a line’s start must not teach that such a gap is inside a letter.
  it('keeps reading a long run that was never asked for, against any callsign line', () => {
    const keyed = units('ET'.repeat(55));
    const words = [keyed.map((c) => codeFor(c) ?? '')];
    const wrong: string[] = [];
    for (let seed = 1; seed <= 24; seed++) {
      const line = qsoSteps(makeQso(seededRandom(seed)))[1]?.text ?? '';
      for (const { dit, spacing, name } of EVERY) {
        const got = units(readAsked(keyGaps(words, dit, spaced(spacing, dit)), line).text);
        // Before any letter gap has been heard, the first few may still be taken for one.
        if (scoreCopy(keyed, got).right < 107) wrong.push(`${name}, ${line} -> ${got.join('')}`);
      }
    }
    expect(wrong.slice(0, 4)).toEqual([]);
  });

  it('loses few words, for an E keyed where the line begins with S', () => {
    const wrong: string[] = [];
    const played = { dit: 100, spacing: [3.2, 7.2] as const, name: 'as played' };
    for (const [line, most] of [
      ['SEE EAT TO ODD', 1],
      ['SEE EEL', 1],
      ['SEE ARE SEA SAME NAME', 2],
    ] as const) {
      const [first = [], ...rest] = line.split(' ').map(codes);
      for (const { dit, spacing, name } of [played, ...EVERY]) {
        const marks = keyGaps([first.toSpliced(0, 1, '.'), ...rest], dit, spaced(spacing, dit));
        const got = readAsked(marks, line).text;
        if (lostWords(line, got) > most) wrong.push(`${name}: ${line} -> ${got}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('seldom costs a wide-gapped beginner a second word for one skipped letter', () => {
    let tried = 0;
    let worse = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const line = drill(seed);
      const words = line.split(' ').map(codes);
      for (const [w, word] of words.entries()) {
        for (const l of word.keys()) {
          if (w + l === 0) continue;
          const keyed = words.toSpliced(w, 1, word.toSpliced(l, 1));
          // 300 ms inside letters, 900 between them, 1,800 between words.
          let t = 0;
          const marks: Mark[] = [];
          for (const spoken of keyed) {
            spoken.forEach((code, n) => {
              if (marks.length) t += n ? 900 : 1800;
              [...code].forEach((e, i) => {
                if (i) t += 300;
                const down = t;
                t += e === '-' ? 300 : 100;
                marks.push({ down, up: t });
              });
            });
          }
          tried++;
          if (lostWords(line, readAsked(marks, line).text) > 1) worse++;
        }
      }
    }
    // Measured: 13 of 840; 39 before #1627.
    expect(tried).toBe(840);
    expect(worse).toBeLessThanOrEqual(13);
  });

  it('costs one word at most for one slip past the first two letters', () => {
    const worse: string[] = [];
    for (const { dit, spacing, name } of EVERY) {
      for (const line of ORDINARY) {
        for (const { keyed, what, early } of slipped(line)) {
          if (early) continue;
          const marks = keyGaps(keyed, dit, spaced(spacing, dit));
          const got = readAsked(marks, line).text;
          if (lostWords(line, got) > 1) worse.push(`${name}: ${what} -> ${got}`);
        }
      }
    }
    expect(worse.slice(0, 8)).toEqual([]);
  });

  it('rarely costs a second word for one slip by an uneven hand', () => {
    for (const spacing of SPACINGS) {
      let tried = 0;
      let worse = 0;
      for (const dit of DITS) {
        for (const line of ORDINARY) {
          for (const { keyed, early } of slipped(line)) {
            if (early) continue;
            const hand = uneven(++tried, spaced(spacing, dit));
            const got = readAsked(keyGaps(keyed, dit, hand.gap, hand.off), line).text;
            if (lostWords(line, got) > 1) worse++;
          }
        }
      }
      // Measured: 2 of 1,572 at 3/7, 1 at 3/4.5, none at the wider spacings.
      expect(worse / tried, spacing.join('/')).toBeLessThan(0.005);
    }
  });

  it('costs two words at most for a letter missed in each of two words', () => {
    const worse: string[] = [];
    for (const { dit, spacing, name } of EVERY) {
      for (const line of ORDINARY) {
        const words = line.split(' ').map(codes);
        const places = words.flatMap((word, w) => word.map((_, l) => [w, l] as const)).slice(2);
        for (const [w, l] of places) {
          for (const [v, k] of places.filter(([v]) => v > w)) {
            const keyed = words
              .toSpliced(w, 1, (words[w] ?? []).toSpliced(l, 1))
              .toSpliced(v, 1, (words[v] ?? []).toSpliced(k, 1));
            const got = readAsked(keyGaps(keyed, dit, spaced(spacing, dit)), line).text;
            if (lostWords(line, got) > 2) worse.push(`${name}: ${line} -> ${got}`);
          }
        }
      }
    }
    expect(worse.slice(0, 8)).toEqual([]);
  });

  it('shows no more words than the line has, with gaps to match and the live letters', () => {
    for (const line of ORDINARY) {
      for (const { keyed, what } of slipped(line)) {
        const marks = keyGaps(keyed, 100, spaced([5, 7], 100));
        const done = readAsked(marks, line);
        const groups = done.text.split(' ');
        expect(groups.length, what).toBeLessThanOrEqual(line.split(' ').length);
        expect(groups, what).not.toContain('');
        expect(done.gaps.filter((g) => g.kind === 'word').length, what).toBe(groups.length - 1);
        // The same reading, as the screen has it a long rest later.
        const live = readAsked(marks, line, { now: 1e9 });
        expect(units(done.text), what).toEqual(units(live.text));
      }
    }
  });

  // Its dits pass for dahs until a real dah is heard: the words before that are lost, no more.
  it('reads a slow hand’s dits once two lengths are heard, its first T missed', () => {
    const wrong: string[] = [];
    for (const dit of [150, 180, 240]) {
      for (const spacing of SPACINGS) {
        for (const line of ['THE SUN IS UP', 'TEA AT TEN', 'TO SEE A CAT']) {
          const [first = [], ...rest] = line.split(' ').map(codes);
          const marks = keyGaps([first.slice(1), ...rest], dit, spaced(spacing, dit));
          const got = readAsked(marks, line).text;
          if (lostWords(line, got) > 2) wrong.push(`${dit} ms, ${spacing.join('/')}: ${got}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('passes the Lamp Signal with one slip, at every spacing, keyed fast enough', () => {
    const text = lampText(seededRandom(1));
    const words = text.split(' ').map(codes);
    for (const spacing of SPACINGS) {
      for (const [w, word] of words.entries()) {
        // Past the first two letters of the line.
        if (w === 0) continue;
        const keyed = words.toSpliced(w, 1, word.slice(1));
        const read = readAsked(keyGaps(keyed, 60, spaced(spacing, 60)), text);
        expect(lampResult(text, read), `${spacing.join('/')}, word ${w + 1}`).toMatchObject({
          right: words.length - 1,
          passed: true,
        });
      }
    }
  });

  it('moves past letters already right, so something is always highlighted', () => {
    const got = readAsked(keyGaps(of('MNAK'), 100), 'MKAS');
    expect(got.slots).toEqual(['right', 'right', 'right', undefined]);
    expect(got).toMatchObject({ next: 3, current: 3 });
  });
});

// One letter skipped, then the next one keyed (#1627), by the hands the tester played.
describe('a skipped letter (#1627)', () => {
  const fixed = (dit: number, inside: number, letter: number, word: number): Hand => ({
    dit: [dit, dit],
    dah: [3 * dit, 3 * dit],
    inside: [inside, inside],
    letter: [letter, letter],
    word: [word, word],
  });
  const textbook = fixed(100, 100, 300, 700);
  /** Wide gaps: 3 dits inside letters, 9 between them. */
  const wide = fixed(100, 300, 900, 1800);
  const thinker: Hand = {
    dit: [85, 115],
    dah: [255, 345],
    inside: [85, 115],
    letter: [360, 1500],
    word: [700, 1500],
  };
  const beginner = HANDS['beginner 0.3'] as Hand;

  /** The screen as it goes: each thing shown after the last, and when the drill would end. */
  const live = (marks: readonly Mark[], line: string) => {
    let before = readAsked([], line);
    let moved = 0;
    let early = false;
    for (let n = 1; n <= marks.length; n++) {
      const up = marks[n - 1]?.up ?? 0;
      const next = marks[n]?.down ?? up + 20_000;
      for (const now of [up + 1, (up + next) / 2, next - 1]) {
        const read = readAsked(marks.slice(0, n), line, { now });
        if (!read.text.startsWith(before.text)) moved++;
        const over = !read.keying && read.next === read.slots.length;
        if (n < marks.length && over && now - up > 7 * read.ditMs) early = true;
        before = read;
      }
    }
    return { moved, early, shown: before.text };
  };
  const slotsOf = (marks: readonly Mark[], line: string) =>
    readAsked(marks, line)
      .slots.map((s) => (s === 'right' ? 'R' : s ? 'x' : '.'))
      .join('');

  it.each([
    // The T after it is how a Y starts, and its pause was forgiven as a gap inside one.
    ['THE BY TAKE PAGE EARTH', beginner, 10, 4, 'THE B TAKE PAGE EARTH'],
    // The E and A after it were run together for the same reason.
    ['ARE AN MAN AS SEA', beginner, 16, 8, 'ARE AN MAN S SEA'],
    [
      'LIVE YEAR PLACE KNOW WORK ONLY TAKE SOUND NEW OVER',
      thinker,
      11,
      12,
      'LIVE YEAR PLAC KNOW WORK ONLY TAKE SOUND NEW OVER',
    ],
  ] as const)('costs one word of %s', (line, hand, seed, at, reads) => {
    const { marks } = key(line, hand, seed, (code, i) => (i === at ? '' : code));
    expect(readAsked(marks, line).text).toBe(reads);
  });

  // A letter that is the one after the letter asked may be a slip as well as a skip. It was once
  // taken for a skip at once, which did all of this (found in review and play).
  it.each([
    ['MKM', 'KM', 'R..'],
    ['DAD', 'DD', 'Rx.'],
    ['MOM', 'MM', 'Rx.'],
  ])('does not end %s when a wrong second letter is keyed again (%s)', (line, keyed, slots) => {
    expect(slotsOf(key(keyed, textbook, 1).marks, line)).toBe(slots);
  });

  const NAME = 'ME SEE NAME MAKE SEA';
  const LAMP = 'LIVE YEAR PLACE KNOW WORK ONLY TAKE SOUND NEW OVER';
  it.each([
    ['a mistake corrected', NAME, 'ME SEE NMAME MAKE SEA', wide],
    ['another', NAME, 'ME SEE NAME MAEKE SEA', wide],
    ['a mistake left', NAME, 'ME SEE NAME MAEE SEA', wide],
    ['one wrong letter in the Lamp Signal', LAMP, LAMP.replace('PLACE', 'PLACK'), wide],
    ['an A for the E near the end', NAME, 'ME SEE NAME MAKE SAEA', textbook],
    ['an M corrected near the end', 'SEE ARE SEA SAME NAME', 'SEE ARE SEA SAME NMAME', beginner],
  ])('reads what was keyed after %s, and waits for the last letter', (_, line, keyed, hand) => {
    const { marks } = key(keyed, hand, 1);
    const read = readAsked(marks, line);
    expect(read.text).toBe(keyed);
    expect(live(marks, line).early).toBe(false);
  });

  // Each of these went wrong while one of the conditions on a take-back was missing.
  it.each([
    // Nothing was skipped: two letters keyed for one, so no pause is stretched for the next.
    ['IS SHE HIS SIS', 'IS SHEE HIS SIS', 'fast and rough', 3],
    // A wrong letter that is the next one, early: the stretched pause is taken back.
    ['DAD MOM', 'DAM MOM', 'beginner 0.3', 1],
    // At the line’s start, where a letter’s end is still a guess.
    ['OF WERE LOOK MAKE AN', 'OOF WERE LOOK MAKE AN', 'beginner, close letters', 1],
  ])('reads %s keyed as %s as keyed (%s)', (line, keyed, name, seed) => {
    const { marks } = key(keyed, HANDS[name] as Hand, seed);
    expect(readAsked(marks, line).text).toBe(keyed);
  });

  it('waits for the last letter after a stop to think, too', () => {
    const { marks, ends } = key('ME SEE NAME MAKE SAEA', textbook, 1);
    const from = ends[14] ?? 0;
    const paused = marks.map((m, i) => (i < from ? m : { down: m.down + 1200, up: m.up + 1200 }));
    expect(live(paused, NAME).early).toBe(false);
  });

  it('shows each space, while keying, where the line’s words end', () => {
    const { marks } = key('SEE ARE SAEA SAME NAME', textbook, 1);
    const read = live(marks, 'SEE ARE SEA SAME NAME');
    expect(read.shown).toBe('SEE ARE SAEA SAME NAME');
    expect(read.moved).toBe(0);
  });

  const SHORT = [...ORDINARY, NAME, 'ARE AN MAN AS SEA', 'THE BY TAKE PAGE EARTH', 'DAD MOM'];

  it('costs no more for a wrong letter that is the next one, noticed or not', () => {
    let worse = 0;
    let early = 0;
    for (const hand of [textbook, wide, beginner, HANDS['beginner, close letters'] as Hand]) {
      for (const line of SHORT) {
        const letters = units(line.replaceAll(' ', ''));
        for (let at = 0; at + 1 < letters.length; at++) {
          const [asked = '', next = ''] = letters.slice(at, at + 2);
          if (asked === next) continue;
          // Left as it is, then noticed and keyed right.
          for (const put of [next, next + asked]) {
            let n = 0;
            const keyed = line.replace(/[^ ]/g, (c) => (n++ === at ? put : c));
            const { marks } = key(keyed, hand, at + 1);
            if (lostWords(line, readAsked(marks, line).text) > 1) worse++;
            // The longest each rest gets: just before the next press.
            const over = marks.slice(1).some(({ down }, i) => {
              const read = readAsked(marks.slice(0, i + 1), line, { now: down - 1 });
              const rest = down - 1 - (marks[i]?.up ?? 0);
              return !read.keying && read.next === read.slots.length && rest > 7 * read.ditMs;
            });
            if (over) early++;
          }
        }
      }
    }
    // As read before #1627: 27 cost a second word, 6 end early. Now 26 and 6.
    expect(worse).toBeLessThanOrEqual(26);
    expect(early).toBeLessThanOrEqual(6);
  }, 30_000);

  // Gaps inside letters and between them, in dits: the issue’s three hands, at 100 ms a dit.
  const WIDE: [name: string, inside: Range, letter: Range, word: Range, most: number][] = [
    // Measured here: 6, 12 and 27 of 765; 15, 27 and 63 before #1627.
    ['inside to 3, letters 6 to 15', [0.6, 3], [6, 15], [14, 25], 0.01],
    ['inside to 3, letters 4.5 to 10', [0.6, 3], [4.5, 10], [14, 25], 0.02],
    ['even 3 and 9', [3, 3], [9, 9], [18, 18], 0.04],
  ];

  it.each(WIDE)('seldom costs a second word for a skip: %s', (name, inside, letter, word, most) => {
    let tried = 0;
    let worse = 0;
    for (const dit of DITS) {
      const of = ([a, b]: Range): Range => [a * dit, b * dit];
      const off = name.startsWith('even') ? 0 : 0.2;
      const hand: Hand = {
        dit: of([1 - off, 1 + off]),
        dah: of([3 - 3 * off, 3 + 3 * off]),
        inside: of(inside),
        letter: of(letter),
        word: of(word),
      };
      for (const [row, line] of [...ORDINARY, drill(1), drill(2), drill(3)].entries()) {
        const length = units(line).length;
        // Away from the line’s ends: no gap between letters has been heard at its start.
        for (let at = 2; at < length - 1; at++) {
          for (let seed = 1; seed <= 3; seed++) {
            const { marks } = key(line, hand, row * 50 + seed, (code, i) => (i === at ? '' : code));
            // With the speed saved from earlier drills.
            const got = readAsked(marks, line, { startDitMs: dit });
            tried++;
            if (lostWords(line, got.text) > 1) worse++;
          }
        }
      }
    }
    expect(worse / tried).toBeLessThanOrEqual(most);
  });

  // A Y (–·––) is also T then W, so a line that asks for all three is the hard case.
  it('keeps a Y keyed right whole, pause and all, though its parts are the next letters', () => {
    const before = key('THE B', wide, 1).marks;
    let t = (before.at(-1)?.up ?? 0) + 900;
    const y = [...'-.--'].map((e, i) => {
      const mark = { down: t, up: t + (e === '-' ? 300 : 100) };
      t = mark.up + (i ? 300 : 450);
      return mark;
    });
    expect(readAsked([...before, ...y], 'THE BY TW').text).toBe('THE BY');
  });

  // The price: a Y stopped for as long as a gap between letters, then finished as the A of TAKE.
  it('takes a Y stopped after its dah for T and A only when that is what follows', () => {
    const line = 'THE BY TAKE';
    const before = key('THE B', wide, 1).marks;
    /** The Y’s first dah, then `rest`; one long pause, before the press at `stop`. */
    const after = (rest: string, stop = 0) => {
      let t = (before.at(-1)?.up ?? 0) + 900;
      const dah = { down: t, up: t + 300 };
      // Over the gap inside a letter here, not too long to be one inside the Y.
      t = dah.up + (stop ? 300 : 450);
      const tail = [...rest].map((e, i) => {
        if (stop && i + 1 === stop) t += 150;
        const mark = { down: t, up: t + (e === '-' ? 300 : 100) };
        t = mark.up + 300;
        return mark;
      });
      return readAsked([...before, dah, ...tail], line).text;
    };
    expect(after('.')).toBe('THE B N');
    // Only two letters that are exactly the next two are parted: this stays one wrong letter.
    expect(after('..-', 2)).toBe('THE B X');
    expect(after('.-')).toBe('THE B TA');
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
  const line = 'R TU NILS UR RST 599 <BT> NAME ADAM <BT> QTH HAIFA K';

  it('reads a line keyed right', () => {
    const read = readAsked(key(line, HANDS.thinker as Hand, 3).marks, line);
    expect(keyedRight(line, read.text)).toBe(true);
  });

  it('refuses a line with a letter missed', () => {
    const missed = key(line.replace('NILS', 'NIS'), HANDS.thinker as Hand, 3).marks;
    expect(keyedRight(line, readAsked(missed, line).text)).toBe(false);
  });
});

describe('a hand so slow that its dahs pass for a held key (#1556)', () => {
  const SLOW = [
    [200, 1000],
    [250, 1000],
    [300, 1000],
    [350, 1100],
    [400, 1200],
    [500, 1500],
  ] as const;
  const LINES = ['MKM KMK', 'MOM TOT', 'CAT DOG', 'TEA', 'E T', 'T', drill(1), drill(2)];

  it.each(SLOW)('reads right keying at a %i ms dit and a %i ms dah', (dit, dah) => {
    const wrong: string[] = [];
    for (const [row, line] of LINES.entries()) {
      const words = line.split(' ').map(codes);
      for (const spacing of [SPACINGS[0], SPACINGS[4]]) {
        for (const rough of [false, true]) {
          const usual = spaced(spacing, dit);
          const hand = rough ? uneven(row + 1, usual) : { gap: usual, off: () => 1 };
          const marks = keyGaps(words, dit, hand.gap, hand.off, dah);
          for (const startDitMs of [undefined, 100, 200]) {
            const read = (n: number) =>
              readAsked(marks.slice(0, n), line, { startDitMs, now: marks[n]?.down });
            const got = read(marks.length);
            const where = `${spacing.join('/')}${rough ? ' uneven' : ''}, saved ${startDitMs}`;
            if (got.text !== line || got.slots.some((s) => s !== 'right'))
              wrong.push(`${where}: ${line} -> ${got.text}`);
            // As the screen has it, press by press: a letter shown right stays right.
            let before = read(0);
            for (let n = 1; n <= marks.length; n++) {
              const live = read(n);
              if (before.slots.some((s, i) => s === 'right' && live.slots[i] !== 'right'))
                wrong.push(`${where}: ${line}, a right letter lost at press ${n}`);
              before = live;
            }
          }
        }
      }
    }
    expect(wrong.slice(0, 8)).toEqual([]);
  });

  it('does not take a long first press for the line’s dit, unless the dahs say so', () => {
    expect(readAsked(marksOf(450), 'E').slots).toEqual(['wrong']);
  });

  it('sees from the dahs after it that EM was begun with a T', () => {
    expect(readAsked(marksOf(450, 1350, 450, 150, 450), 'EM').slots).toEqual(['wrong', 'right']);
  });

  it('reads most right lines of a slow hand that is 25% uneven', () => {
    let right = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const line = drill(seed);
      const hand = uneven(seed, spaced([3, 7], 200), 0.25);
      const marks = keyGaps(line.split(' ').map(codes), 200, hand.gap, hand.off, 1000);
      const got = readAsked(marks, line);
      if (got.text === line && got.slots.every((s) => s === 'right')) right++;
    }
    // Measured: 182 of 200; 20 where seven times the short press was a held key.
    expect(right).toBeGreaterThanOrEqual(170);
  });

  it('shows a slow newcomer’s very first T', () => {
    expect(readAsked(marksOf(1000), 'T').slots).toEqual(['right']);
    expect(readAsked(marksOf(1200), 'TEA', { now: 2000 }).slots[0]).toBe('right');
  });

  it('leaves out a held key among an ordinary hand’s letters that are all dahs', () => {
    const clean = keyGaps('MOM TOT'.split(' ').map(codes), 100);
    for (const at of [0, 2, clean.length]) {
      const from = at ? (clean[at - 1]?.up ?? 0) + 500 : 0;
      const marks = [
        ...clean.slice(0, at),
        { down: from, up: from + 1000 },
        ...clean.slice(at).map((m) => ({ down: m.down + 2000, up: m.up + 2000 })),
      ];
      const read = readAsked(marks, 'MOM TOT');
      expect(read.text, `before press ${at}`).toBe('MOM TOT');
      expect(read.marks, `before press ${at}`).toHaveLength(clean.length);
    }
  });

  it('is not thrown off a slow hand’s dahs by one brush of the key', () => {
    const marks = keyGaps('CAT DOG'.split(' ').map(codes), 200, undefined, undefined, 1000);
    const from = (marks.at(-1)?.up ?? 0) + 3000;
    const read = readAsked([...marks, { down: from, up: from + 20 }], 'CAT DOG');
    expect(read.slots).toEqual(Array(6).fill('right'));
  });
});
