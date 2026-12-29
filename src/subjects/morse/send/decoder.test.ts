import { describe, expect, it } from 'vitest';
import { codeFor, sendable } from '../code.ts';
import { keyedRight } from '../qso/farStation.ts';
import { seededRandom } from '../lesson/build.ts';
import { decode, sortElements, type Mark, shownWpm } from './decoder.ts';
import { analyseFist } from './fist.ts';

/** Keys `text` like a person would: in units of `dit` ms, with a given dah and gap shape. */
function key(
  text: string,
  dit: number,
  shape: {
    dah?: number;
    element?: number;
    letter?: number;
    word?: number;
    jitter?: number;
    seed?: number;
  } = {},
): Mark[] {
  const { dah = 3, element = 1, letter = 3, word = 7, jitter = 0, seed = 7 } = shape;
  const random = seededRandom(seed);
  const wobble = (ms: number) => ms * (1 + (random() * 2 - 1) * jitter);
  const marks: Mark[] = [];
  let t = 0;
  let first = true;
  text.split(' ').forEach((w, wi) => {
    sendable(w).forEach((c, ci) => {
      const code = codeFor(c) ?? '';
      [...code].forEach((e, ei) => {
        if (!first) t += wobble((ei ? element : ci ? letter : wi ? word : 0) * dit);
        first = false;
        const len = wobble((e === '-' ? dah : 1) * dit);
        marks.push({ down: t, up: t + len });
        t += len;
      });
    });
  });
  return marks;
}

describe('the straight-key decoder (#36)', () => {
  it('reads clean keying at any speed', () => {
    for (const dit of [240, 120, 60, 40]) {
      expect(decode(key('KMR SEN', dit)).text).toBe('KMR SEN');
    }
  });

  it('finds the sender’s speed', () => {
    expect(decode(key('PARIS PARIS', 100)).ditMs).toBeCloseTo(100, 0);
    expect(decode(key('PARIS PARIS', 60)).ditMs).toBeCloseTo(60, 0);
  });

  it('reads a slow sender’s first dits as dits once a dah has shown the speed', () => {
    // 5 wpm: a 240 ms dit is longer than the 12-wpm guess's dah cut-off.
    expect(decode(key('EEM', 240)).text).toBe('EEM');
  });

  it('copes with sloppy timing: short dahs, wobbly gaps', () => {
    const sloppy = key('KMURES ANSWER', 90, { dah: 2.2, letter: 2.6, word: 6, jitter: 0.2 });
    expect(decode(sloppy).text).toBe('KMURES ANSWER');
  });

  it('only finishes the last letter once the key has been up for a letter gap', () => {
    const marks = key('K', 100);
    const end = marks[marks.length - 1]?.up ?? 0;
    expect(decode(marks, { now: end + 50 })).toMatchObject({ text: '', keying: true });
    expect(decode(marks, { now: end + 250 })).toMatchObject({ text: 'K', keying: false });
  });

  it('reads wide letter spacing as letters, not words (#1556)', () => {
    expect(decode(key('PARIS PARIS', 100, { letter: 6, word: 14 })).text).toBe('PARIS PARIS');
  });

  it('keeps one-letter words apart (#1556)', () => {
    for (const text of ['R R', 'R R R', 'I A M']) expect(decode(key(text, 100)).text).toBe(text);
    expect(decode(key('R R', 100, { word: 10 })).text).toBe('R R');
  });

  it('keeps one-letter words apart beside a few letter gaps (#1617)', () => {
    const texts = ['I A M HI', 'R R R 73', 'E E TU', 'U R A OK', 'R R TU 73 E E'];
    // And the same after a longer text.
    texts.push('NAME ADAM QTH HAIFA I A M HI');
    for (const dit of [60, 100, 150, 200]) {
      for (const jitter of [0, 0.15]) {
        for (const text of texts) {
          expect(decode(key(text, dit, { jitter })).text, `${dit} ms, ${jitter}`).toBe(text);
        }
      }
    }
  });

  it('reads one word with a quick letter and long pauses as separate words, as 2.5.0 did: I A M HI sends the same pauses (#1638)', () => {
    // PARIS at a 100 ms dit: letter pauses, and the first pause inside a letter.
    for (const [waits, inside] of [
      [[300, 950, 900, 1000], 100],
      [[300, 1200, 1350, 1500], 100],
      [[230, 600, 600, 600], 100],
      [[300, 700, 650, 750], 150],
    ] as const) {
      let at = 0;
      let n = 0;
      let t = 0;
      const marks = key('PARIS', 100).map((m, i, all) => {
        const gap = i ? m.down - (all[i - 1]?.up ?? 0) : 0;
        t += gap > 200 ? (waits[at++] ?? 0) : i && !n++ ? inside : gap;
        const down = t;
        t += m.up - m.down;
        return { down, up: t };
      });
      expect(decode(marks).text, waits.join()).toBe('PA R I S');
    }
  });

  it('reads words apart when letter pauses are no longer than 5 dits (#1638)', () => {
    expect(decode(key('I A M HI', 100, { letter: 5, word: 10 })).text).toBe('I A M HI');
    for (const [letter, word] of [
      [4.5, 7],
      [5, 7],
      [5, 8],
    ] as const) {
      expect(decode(key('PARIS SEA', 100, { letter, word })).text).toBe('PARIS SEA');
    }
  });

  it('keeps uneven one-letter words apart (#1638)', () => {
    const right = (jitter: number) => {
      let n = 0;
      for (let seed = 1; seed <= 900; seed++) {
        if (decode(key('I A M HI', 100, { jitter, seed })).text === 'I A M HI') n++;
      }
      return n;
    };
    expect(right(0.2)).toBeGreaterThanOrEqual(895);
    // Chosen, under 2.5.0’s 844 of these: the letter cut that costs it lets a beginner’s close letters be read.
    expect(right(0.3)).toBeGreaterThanOrEqual(720);
  });

  it('reads words whole when letter pauses are far over 5 dits (#1638)', () => {
    for (const [letter, word] of [
      [6, 12],
      [7, 14],
      [8, 16],
    ] as const) {
      for (const text of ['PARIS SEA', 'THE TOWER IS LIT TONIGHT']) {
        expect(decode(key(text, 100, { letter, word })).text).toBe(text);
      }
    }
  });

  it('keeps standard word pauses when one pause is to think (#1638)', () => {
    for (const rest of [12, 20]) {
      const marks = key('NAME ADAM QTH HAIFA', 100);
      // The space before QTH.
      const at = key('NAME ADAM', 100).length;
      const later = marks.map((m, i) =>
        i < at ? m : { down: m.down + rest * 100, up: m.up + rest * 100 },
      );
      expect(decode(later).text, `${rest}`).toBe('NAME ADAM QTH HAIFA');
    }
  });

  /** `text` with a pause of `dits` in place of the one before `rest` starts. */
  const think = (text: string, rest: string, dits: number, letter = 3, word = 7) => {
    const marks = key(text, 100, { letter, word });
    const at = marks.length - key(rest, 100).length;
    const by = dits * 100 - ((marks[at]?.down ?? 0) - (marks[at - 1]?.up ?? 0));
    return marks.map((m, i) => (i < at ? m : { down: m.down + by, up: m.up + by }));
  };

  it('keeps short words apart around one pause to think (#1638)', () => {
    expect(decode(think('U R OK', 'OK', 14)).text).toBe('U R OK');
    expect(decode(think('R R UR FB', 'FB', 15)).text).toBe('R R UR FB');
  });

  it('keeps one-letter words apart around two pauses to think (#1638)', () => {
    const marks = think('R R UR FB', 'UR FB', 12);
    const at = key('R R UR', 100).length;
    const by = 500;
    const twice = marks.map((m, i) => (i < at ? m : { down: m.down + by, up: m.up + by }));
    expect(decode(twice).text).toBe('R R UR FB');
  });

  /** `text` with these pauses between its words, in dits; letters 3 dits apart. */
  const spoken = (text: string, pauses: readonly number[], letter = 3) => {
    let t = 0;
    return text.split(' ').flatMap((word, w) => {
      const marks = key(word, 100, { letter });
      if (w) t += (pauses[w - 1] ?? 7) * 100;
      const at = t;
      t += marks.at(-1)?.up ?? 0;
      return marks.map((m) => ({ down: at + m.down, up: at + m.up }));
    });
  };

  it('leaves ordinary pauses alone when a clear step already parts them (#1638)', () => {
    for (const pauses of [
      [14, 14, 7, 7],
      [5.6, 12, 5.6, 8.4],
    ]) {
      expect(decode(spoken('R R UR FB K', pauses)).text).toBe('R R UR FB K');
    }
  });

  it('keeps standard words while most letter pauses are ordinary ones (#1638)', () => {
    const marks = spoken('NAME ADAM QTH HAIFA', [6, 12, 12], 4.5);
    expect(decode(marks).text).toBe('NAME ADAM QTH HAIFA');
  });

  it('reads uneven word pauses of one size as word pauses (#1638)', () => {
    expect(decode(spoken('R R R K', [6, 8, 7])).text).toBe('R R R K');
  });

  it('reads wide-spaced words whole beside one shorter letter pause (#1638)', () => {
    const marks = key('PARIS SEA', 100, { letter: 6, word: 12 });
    // The pause after the P, at 5 dits.
    const at = key('P', 100).length;
    const by = 100;
    const one = marks.map((m, i) => (i < at ? m : { down: m.down - by, up: m.up - by }));
    expect(decode(one).text).toBe('PARIS SEA');
  });

  it('counts a rest as one long word pause, not a size of its own (#1638)', () => {
    const text = 'NAME ADAM QTH HAIFA';
    expect(decode(think(text, 'QTH HAIFA', 25, 6, 12)).text).toBe(text);
  });

  it('reads very long word pauses as word pauses (#1638)', () => {
    const text = 'NAME ADAM QTH HAIFA';
    expect(decode(key(text, 100, { letter: 8, word: 32 })).text).toBe(text);
  });

  it('keeps wide-spaced words whole around a long rest (#1638)', () => {
    const marks = key('NAME ADAM QTH HAIFA', 100, { letter: 6, word: 12 });
    const at = key('NAME ADAM', 100).length;
    const later = marks.map((m, i) => (i < at ? m : { down: m.down + 10_000, up: m.up + 10_000 }));
    expect(decode(later).text).toBe('NAME ADAM QTH HAIFA');
  });

  it('reads prosigns as one character, but -...- stays "=" (#155)', () => {
    expect(decode(key('CQ <AR>', 60)).text).toBe('CQ <AR>');
    expect(decode(key('TU <SK> <KN>', 60)).text).toBe('TU <SK> <KN>');
    expect(decode(key('<BT>', 60)).text).toBe('=');
  });

  it('reads a code we don’t teach as "?"', () => {
    // ..-- is not a character.
    const marks: Mark[] = [
      { down: 0, up: 100 },
      { down: 200, up: 300 },
      { down: 400, up: 700 },
      { down: 800, up: 1100 },
    ];
    expect(decode(marks).text).toBe('?');
  });

  it('uses the last known dit until both kinds have been keyed', () => {
    expect(sortElements([300, 310], 100).dah).toEqual([true, true]);
    expect(sortElements([300, 310], 250).dah).toEqual([false, false]);
    expect(decode([]).text).toBe('');
  });
});

describe('fist analysis (#37)', () => {
  it('calls clean keying clean', () => {
    const fist = analyseFist(decode(key('KMURES ANSWER', 100)));
    expect(shownWpm(decode(key('KMURES ANSWER', 100)).ditMs)).toBe(12);
    expect(fist.ratio?.value).toBeCloseTo(3);
    expect(fist.letter?.value).toBeCloseTo(3);
    expect(fist.word?.value).toBeCloseTo(7);
    expect(fist.steadiness).toBeCloseTo(1);
    expect(fist.tip).toMatch(/clean fist/i);
  });

  it('doesn’t judge a press or three', () => {
    const fist = analyseFist(decode(key('T', 100)));
    expect(fist.tip).toMatch(/too little keying/i);
    expect(analyseFist(decode(key('KM', 100))).tip).toMatch(/clean fist/i);
  });

  it('names the worst habit', () => {
    expect(analyseFist(decode(key('KMURES ANSWER', 100, { dah: 2 }))).tip).toMatch(
      /dahs are short/,
    );
    expect(analyseFist(decode(key('KMURES ANSWER', 100, { letter: 2.1 }))).tip).toMatch(
      /letters run together/,
    );
    expect(analyseFist(decode(key('KMR SEN', 100, { word: 12 }))).tip).toMatch(
      /word gaps are long/,
    );
    expect(analyseFist(decode(key('KMURES ANSWER', 100, { jitter: 0.3 }))).steadiness).toBeLessThan(
      0.75,
    );
  });
});

describe('keying past the learner’s slips (review, 2026-11-15)', () => {
  it('a held key (testing the tone) is a dah, and leaves the speed alone', () => {
    const clean = key('KMR KMR', 100);
    const held = [{ down: -4000, up: -1000 }, ...clean];
    const after = [...clean, { down: 9000, up: 12000 }];
    expect(decode(clean).ditMs).toBeCloseTo(100, -1);
    expect(decode(held).text).toBe('T KMR KMR');
    expect(decode(after).text).toBe('KMR KMR T');
    for (const marks of [held, after]) expect(decode(marks).ditMs).toBeCloseTo(100, -1);
  });

  it('a bounce or a brush of the key is not a dit', () => {
    const clean = key('KMR KMR', 100);
    const first = clean[0] ?? { down: 0, up: 100 };
    const bounce = [first, { down: first.up + 2, up: first.up + 3 }, ...clean.slice(1)];
    const brush = [...clean, { down: 5000, up: 5012 }];
    expect(decode(bounce).text).toBe('KMR KMR');
    expect(decode(brush).text).toBe('KMR KMR');
  });

  it('a BT keyed on the air is read as "=", and counts as keyed right', () => {
    const line = 'R TU NILS UR RST 599 <BT> NAME ADAM <BT> QTH HAIFA K';
    const read = decode(key(line, 60)).text;
    expect(read).toBe('R TU NILS UR RST 599 = NAME ADAM = QTH HAIFA K');
    expect(keyedRight(line, read)).toBe(true);
  });
});
