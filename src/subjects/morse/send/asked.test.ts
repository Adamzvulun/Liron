import { describe, expect, it } from 'vitest';
import { codeFor, MORSE_CHARS, sendable, units } from '../code.ts';
import { seededRandom } from '../lesson/build.ts';
import { scoreCopy, SKIP } from '../lesson/score.ts';
import { keyedRight } from '../qso/farStation.ts';
import { readAsked } from './asked.ts';
import { charFor, decode, type Mark } from './decoder.ts';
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

/** Clean keying of words given as the codes keyed for them; `gap` says each letter’s wait. */
const keyGaps = (words: string[][], dit: number, gap?: (n: number) => number): Mark[] => {
  const marks: Mark[] = [];
  let t = 0;
  let n = 0;
  words
    .map((w) => w.filter(Boolean))
    .filter((w) => w.length)
    .forEach((word, w) =>
      word.forEach((code, l) => {
        const before = gap ? gap(n) : (l ? 3 : w ? 7 : 0) * dit;
        n++;
        [...code].forEach((e, i) => {
          if (marks.length) t += i ? dit : before;
          const up = t + (e === '-' ? 3 : 1) * dit;
          marks.push({ down: t, up });
          t = up;
        });
      }),
    );
  return marks;
};

/** A row of the table below: letters as keyed, "|" and {AB} as said there. */
const keyRow = (keyed: string, dit: number): Mark[] => {
  const think = new Set<number>();
  const starts = new Set<number>();
  let n = 0;
  const words = keyed.split(' ').map((word) => {
    starts.add(n);
    return (word.match(/\|?(\{\w+\}|\w)/g) ?? []).map((token) => {
      if (token.startsWith('|')) think.add(n);
      n++;
      return codes(token.replace(/[|{}]/g, '')).join('');
    });
  });
  return keyGaps(words, dit, (i) => (think.has(i) ? 1500 : (starts.has(i) ? 7 : 3) * dit));
};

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
    ['A LLAMA ATE', 'E L|LAMA ATE', 'E LLAMA ATE', 1],
    ['CAT EEL', 'CA E|EL', 'CA EEL', 1],
  ];

  it('reads each row as written, keyed slow, medium or fast', () => {
    const wrong: string[] = [];
    for (const dit of [150, 100, 60]) {
      for (const [line, keyed, reads, most] of TABLE) {
        const got = readAsked(keyRow(keyed, dit), line).text;
        const words = line.split(' ');
        const lost = words.length - wordsRight(words, got.split(' '));
        if (got !== reads || lost > most) wrong.push(`${dit}: ${line} | ${keyed} -> ${got}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('reads right keying as the line, however long each stop to think', () => {
    const random = seededRandom(1556);
    const lines = TABLE.map(([line]) => line).concat(
      [1, 2, 3, 4, 5, 6].map(drill),
      [1, 2, 3].map((seed) => lampText(seededRandom(seed))),
    );
    const wrong: string[] = [];
    for (const dit of [60, 100, 150]) {
      const some = () => 2.7 * dit + random() * (1500 - 2.7 * dit);
      for (const line of new Set(lines)) {
        const letters = units(line).length;
        const ways = [
          ...Array.from({ length: 6 }, () => some),
          ...Array.from({ length: letters }, (_, at) => (n: number) => (n === at ? 1500 : 3 * dit)),
        ];
        for (const [way, gap] of ways.entries()) {
          const marks = keyGaps(line.split(' ').map(codes), dit, gap);
          for (const startDitMs of [undefined, dit]) {
            const got = readAsked(marks, line, { startDitMs });
            if (got.text !== line || got.slots.some((s) => s !== 'right'))
              wrong.push(`${dit}, way ${way}, saved ${startDitMs}: ${line} -> ${got.text}`);
          }
        }
      }
    }
    expect(wrong.slice(0, 8)).toEqual([]);
    expect(wrong).toHaveLength(0);
  });

  // Limit: in the line's first two letters no gap between letters has been heard, so a slip there
  // can run the first words together, as a beginner's slow letter would.
  it('never costs two words, whatever the slip and wherever past the first two letters', () => {
    const lines = [
      'CAT DOG',
      'CAT DOG SUN',
      'THE SUN IS UP',
      'NAME ADAM QTH HAIFA',
      'CAT TOG',
      'AT TEA TEN',
      'I AM A MAN',
      'SEE EAT TO ODD',
    ];
    const worse: string[] = [];
    for (const line of lines) {
      const words = of(line);
      const letters = line.split(' ');
      const firsts = words.map((w) => w[0] ?? '');
      words.forEach((word, w) => {
        word.forEach((code, l) => {
          const slips: Record<string, string[]> = {
            missing: [''],
            doubled: [code, code],
            // Every letter of the line in its place: the neighbors' are the ones that confuse.
            ...Object.fromEntries(
              [...new Set([...words.flat(), ...firsts, '.', '-'])]
                .filter((c) => c !== code)
                .map((c) => [`wrong ${charFor(c)}`, [c]]),
            ),
          };
          const tried = Object.entries(slips).map(
            ([name, put]) => [name, word.toSpliced(l, 1, ...put)] as const,
          );
          const next = word[l + 1];
          if (next) tried.push(['run together', word.toSpliced(l, 2, code + next)]);
          for (const [name, slipped] of tried) {
            const keyed = words.toSpliced(w, 1, slipped);
            const got = readAsked(keyGaps(keyed, 100), line).text;
            const lost = letters.length - wordsRight(letters, got.split(' '));
            const early = words.slice(0, w).flat().length + l < 2;
            if (lost > 1 && !early)
              worse.push(`${line}: ${name} at word ${w + 1} letter ${l + 1} -> ${got}`);
          }
        });
      });
    }
    expect(worse).toEqual([]);
  });

  it('moves past letters already right, so something is always highlighted', () => {
    const got = readAsked(keyGaps(of('MNAK'), 100), 'MKAS');
    expect(got.slots).toEqual(['right', 'right', 'right', undefined]);
    expect(got).toMatchObject({ next: 3, current: 3 });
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
