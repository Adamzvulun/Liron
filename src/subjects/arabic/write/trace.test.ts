import { describe, expect, it } from 'vitest';
import finale from '../../../../content/arabic/finale.json' with { type: 'json' };
import { LETTERS } from '../letters.ts';
import {
  boxOf,
  another,
  draw,
  fromMemory,
  ink,
  letter,
  stroke,
  traced,
  linesOf,
  type How,
  seeded,
} from './hand.fixture.ts';
import {
  extend,
  gridFrom,
  judgeInk,
  missText,
  nameRivals,
  parts,
  type Grid,
  type Ink,
  type Mode,
  type Verdict,
} from './trace.ts';

const SINGLE = LETTERS.map((l) => l.letter).filter((l) => l.length === 1 && l !== 'ء');
/** The 28 of the alphabet (ة ء ى are extras). */
const ABC = SINGLE.filter((l) => !'ةءى'.includes(l));
const NAMES = finale.items.flatMap((i) => ('arabic' in i.data ? [i.data.arabic as string] : []));
/** As the app gives them: a finale name also gets itself with a letter left out. */
const rivals = (word: string, all: string[]) =>
  all === NAMES
    ? nameRivals(word, NAMES, letter)
    : all.filter((w) => w !== word).map((name) => ({ name, grid: letter(name) }));
const judge = (want: string, drawn: Ink, mode: Mode = 'free', all = SINGLE) =>
  judgeInk(letter(want), drawn, mode, rivals(want, all));
/** The ones that didn't pass, so a failure names them. */
const failed = (words: string[], how: (w: string) => How, mode: Mode = 'free', all = SINGLE) =>
  words.filter((w) => !judge(w, draw(w, how(w)), mode, all).passed);
const passing = (pairs: string[], how: How = {}, mode: Mode = 'free') =>
  pairs.filter(([drawn, asked]) => judge(asked as string, draw(drawn as string, how), mode).passed);

describe('writing by hand (#41, #1848)', () => {
  it.each([0.6, 1.3])('passes a right letter from memory at %s of the size, anywhere', (size) => {
    // Two near misses at 60%, each by a hair: seed 6’s ذ reads as ز, and seed 7’s ك, its mark
    // touching the rest, as د.
    const misses: Record<string, string[]> = { '0.6 6': ['ذ'], '0.6 7': ['ك'] };
    for (const seed of [3, 4, 5, 6, 7])
      expect(failed(ABC, () => ({ size, anywhere: true, seed }))).toEqual(
        misses[`${size} ${seed}`] ?? [],
      );
  });

  it('passes at least 95% of an unsteady hand’s letters, from memory and traced', () => {
    const at = (seed: number) => (w: string) => seed * 977 + (w.codePointAt(0) as number);
    for (const [mode, hand] of [
      ['free', fromMemory],
      ['trace', traced],
    ] as const) {
      let bad = 0;
      // Seeds no limit was set on. Over 30 others, from memory passes 95 to 96%.
      for (const seed of [7, 8, 9]) bad += failed(ABC, (w) => hand(at(seed)(w)), mode).length;
      expect(bad / (ABC.length * 3), mode).toBeLessThanOrEqual(0.05);
    }
  });

  it('gives a trace more room than the guide itself', () => {
    expect(failed(ABC, () => ({ size: 0.9 }), 'trace')).toEqual([]);
    expect(failed(ABC, () => ({ dx: 15, dy: -15 }), 'trace')).toEqual([]);
  });

  // Every ordered pair of the 28, drawn clean. No near pair is allowed to pass here.
  it.each(ABC)('passes a clean %s as no other letter, from memory and traced', (drawn) => {
    const pairs = ABC.filter((asked) => asked !== drawn).map((asked) => drawn + asked);
    expect(passing(pairs)).toEqual([]);
    expect(passing(pairs, {}, 'trace')).toEqual([]);
  });

  it('fails a dotted letter without its dots, and says so', () => {
    const dotted = [...'بتثجخذزشضظغفقني'];
    for (const how of [{ bare: true }, { bare: true, size: 0.65, anywhere: true }])
      expect(dotted.filter((l) => judge(l, draw(l, how)).passed)).toEqual([]);
    expect(judge('ب', draw('ب', { bare: true }))).toMatchObject({ miss: 'no-dots' });
    expect(missText({ passed: false, miss: 'no-dots' })).toMatch(/dots/);
  });

  it('counts the dots by where they stand to the body, at any size', () => {
    for (const size of [0.65, 1.2]) {
      const how = { size, anywhere: true, seed: 5 };
      expect(judge('ب', draw('ب', how))).toMatchObject({ passed: true });
      // The dot above instead of below, and one dot too many.
      const [body, dot] = linesOf('ب') as [[number, number][], [number, number][]];
      const above = dot.map(([x, y]): [number, number] => [x, y - 190]);
      expect(judge('ب', ink([...body, ...above]))).toMatchObject({ passed: false });
      const two = dot.map(([x, y]): [number, number] => [x + 45, y]);
      expect(judge('ب', ink([...body, ...dot, ...two]))).toMatchObject({ passed: false });
    }
  });

  it('takes two dots joined in one dash for ت and ي, and three in a caret for ث and ش', () => {
    type Line = [number, number][];
    const joined = (word: string, asked = word) => {
      const [body, ...dots] = linesOf(word) as Line[];
      const all = dots.flat();
      const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
      const y = all.reduce((sum, p) => sum + p[1], 0) / all.length;
      // One dot is a small triangle of taps apart; two are a flat line; three, its peak raised.
      const mark: Line = 'ثش'.includes(word)
        ? [
            ...stroke(x0, y + 12, (x0 + x1) / 2, y - 12),
            ...stroke((x0 + x1) / 2, y - 12, x1, y + 12),
          ]
        : stroke(x0, y, x1, y);
      const strokes = [body as Line, mark];
      return judge(asked, { ...ink(strokes.flat()), strokes });
    };
    expect([...'تيثش'].filter((l) => !joined(l).passed)).toEqual([]);
    // Two dots are not ب’s one, nor ن’s: each on its own body, so only the dots are wrong.
    const two = (word: string, y: number) => {
      const body = linesOf(word)[0] as Line;
      const x = boxOf(word).x;
      const strokes = [body, stroke(x - 17, y, x + 17, y)];
      return judge(word, { ...ink(strokes.flat()), strokes });
    };
    expect(two('ب', boxOf('ب').y1 - 5)).toMatchObject({ passed: false, miss: 'extra-dots' });
    expect(two('ن', boxOf('ن').y0 + 5)).toMatchObject({ passed: false, miss: 'extra-dots' });
  });

  it('fails a scribble, a single line, a speck and a tap', () => {
    const rows = (x0: number, x1: number, y0: number, y1: number) => {
      const out: [number, number][] = [];
      for (let y = y0; y <= y1; y += 20) out.push(...stroke(x0, y, x1, y + 8));
      return out;
    };
    const full = ink(rows(20, 300, 20, 290));
    // No lining up may blow a speck up to a letter.
    const speck = ink(stroke(158, 158, 168, 168));
    const passed = ABC.flatMap((l) => {
      const b = boxOf(l);
      // Inside ا’s own narrow shape a fill is an ا, and one line is the letter.
      const junk: [string, Grid][] = [
        ['full', full],
        ['speck', speck],
        ['tap', ink([[160, 160]])],
        ...(l === 'ا'
          ? []
          : ([
              ['upright', ink(stroke(160, 60, 165, 260))],
              ['flat', ink(stroke(60, 160, 260, 165))],
              ['slash', ink(stroke(220, 80, 120, 230))],
            ] as [string, Grid][])),
        ...(l === 'ا' ? [] : ([['fill', ink(rows(b.x0, b.x1, b.y0, b.y1))]] as [string, Grid][])),
      ];
      return junk
        .filter(([, g]) => (['free', 'trace'] as const).some((m) => judge(l, g, m).passed))
        .map(([kind]) => `${l} ${kind}`);
    });
    expect(passed).toEqual([]);
    expect(judge('ب', speck)).toMatchObject({ miss: 'small' });
  });

  it('judges the finale’s names by the same rules', () => {
    const small = { size: 0.65, anywhere: true, seed: 2 };
    expect(failed(NAMES, () => small, 'free', NAMES)).toEqual([]);
    const pairs = NAMES.flatMap((a) => NAMES.filter((b) => b !== a).map((b) => [a, b] as const));
    expect(pairs.filter(([a, b]) => judge(b, draw(a, small), 'free', NAMES).passed)).toEqual([]);
    const half = NAMES.filter((n) => {
      const all = linesOf(n).flat();
      const mid = boxOf(n).x;
      return judge(n, ink(all.filter((p) => p[0] > mid)), 'free', NAMES).passed;
    });
    expect(half).toEqual([]);
  });

  it('passes the finale’s names from an unsteady hand, and never as one another', () => {
    const drawn = [7, 8, 9].flatMap((seed) =>
      NAMES.map(
        (n) => [n, draw(n, fromMemory(seed * 977 + (n.codePointAt(0) as number)))] as const,
      ),
    );
    const missed = drawn.filter(([n, g]) => !judge(n, g, 'free', NAMES).passed).map(([n]) => n);
    expect(missed.length, missed.join(' ')).toBeLessThanOrEqual(1);
    const taken = drawn.flatMap(([n, g]) =>
      NAMES.filter((o) => o !== n && judge(o, g, 'free', NAMES).passed).map((o) => `${n} as ${o}`),
    );
    expect(taken).toEqual([]);
  });

  // The hand of the measuring: 65 to 120% of the size, anywhere, slanted and shaken.
  const unsteady = (word: string, size: number, seed: number): Ink => {
    const R = seeded(seed);
    const [wide, tall] = [0.9 + R() * 0.2, 0.9 + R() * 0.2];
    const [slant, wobble] = [(R() * 2 - 1) * 10, 2 + R() * 3];
    return draw(word, { size, wide, tall, slant, wobble, jitter: 8, anywhere: true, seed });
  };
  const SIZES = [0.65, 0.8, 1, 1.2];
  const judged = (name: string, drawn: Ink) =>
    judgeInk(letter(name), drawn, 'free', nameRivals(name, NAMES, letter));

  it('fails a finale name with any one letter left out, and calls it no other name (#1930)', () => {
    const verdicts = NAMES.flatMap((name) =>
      [...name].flatMap((gone, i) => {
        const cut = [...name].filter((_, j) => j !== i).join('');
        return SIZES.map((size) => {
          const seed = 11 * 977 + (name.codePointAt(0) as number) + i;
          const v = judged(name, unsteady(cut, size, seed));
          return { what: `${name} without ${gone} at ${size}`, v };
        });
      }),
    );
    // Of the 120, these still pass: they lie nearer the shortened writing by less than it takes,
    // or fit the whole name better. Asking for less refused right names.
    expect(verdicts.filter((x) => x.v.passed).map((x) => x.what)).toEqual([
      'سامي without ا at 0.8',
      'كريم without ر at 0.65',
      'سلمى without ل at 0.65',
      'سلمى without م at 0.65',
      'سلمى without ى at 0.8',
    ]);
    // A shortened writing is no name, so it is never “another one”.
    const named = verdicts.flatMap((x) => (x.v.like ? [x.v.like] : []));
    expect(named.filter((n) => !NAMES.includes(n))).toEqual([]);
    const without = judged('سامي', draw('سمي'));
    expect(without).toEqual({ passed: false, miss: 'shape' });
    expect(missText(without, 'name')).toBe(
      'Not quite the shape yet. Look at the name and try again.',
    );
  });

  it('still passes every right finale name from that hand (#1930)', () => {
    const missed = NAMES.flatMap((name) =>
      SIZES.flatMap((size) =>
        [21, 22, 23, 24]
          .map((s) => s * 977 + (name.codePointAt(0) as number))
          .filter((seed) => !judged(name, unsteady(name, size, seed)).passed)
          .map((seed) => `${name} ${size} ${seed}`),
      ),
    );
    expect(missed).toEqual([]);
  });

  // One long dot counts as one or two, a dash as two or three: a dotted letter can be left out and
  // the count still fit.
  it('fails a finale name without a dotted letter, its dots drawn long enough to count (#1930)', () => {
    // The word as the font has it, its last `dots` taps drawn as one line `width` px long.
    const dabbed = (cut: string, dots: number, width: number): Ink => {
      const all = draw(cut).strokes;
      const tail = all.slice(-dots).flat();
      const x = tail.reduce((n, p) => n + p[0], 0) / tail.length;
      const y = tail.reduce((n, p) => n + p[1], 0) / tail.length;
      const s = [...all.slice(0, -dots), stroke(x - width / 2, y, x + width / 2, y)];
      return { ...ink(s.flat()), strokes: s };
    };
    const cases = [
      ['مازن', 'مان', 1, 20],
      ['مازن', 'ماز', 1, 20],
      ['لينا', 'ليا', 2, 50],
    ] as const;
    const passed = cases.filter(([n, cut, d, w]) => judged(n, dabbed(cut, d, w)).passed);
    expect(passed.map(([n, cut]) => `${n} as ${cut}`)).toEqual([]);
  });

  // Squashed or drawn out, slanted and shaken, these lie a little nearer to a shortened writing
  // (1.13 and 1.18 times): no reason to refuse them.
  it('passes a right name drawn squashed and slanted (#1930)', () => {
    const squashed = (name: string, size: number, seed: number): Ink => {
      const R = seeded(seed);
      const [wide, tall] = [0.78 + R() * 0.44, 0.78 + R() * 0.44];
      const [slant, wobble] = [(R() * 2 - 1) * 18, 4 + R() * 2.5];
      return draw(name, { size, wide, tall, slant, wobble, jitter: 8, anywhere: true, seed });
    };
    expect(judged('سلمى', squashed('سلمى', 0.65, 125038)).passed).toBe(true);
    expect(judged('مازن', squashed('مازن', 0.8, 125056)).passed).toBe(true);
  });

  // A stretch with no ink near it asks for more of the rest (GONE). Judged with no rivals, which
  // could refuse such ink by themselves.
  it('fails a finale name with a stretch of it missing', () => {
    const cut = (name: string, from: number, width: number) => {
      const { x0, w } = boxOf(name);
      const [a, b] = [x0 + from * w, x0 + (from + width) * w];
      return ink(
        linesOf(name)
          .flat()
          .filter(([x]) => x < a || x > b),
      );
    };
    const alone = (name: string, drawn: Ink) => judgeInk(letter(name), drawn, 'free');
    expect(alone('لينا', cut('لينا', 0, 0.2)).passed).toBe(false);
    expect(alone('سامي', cut('سامي', 0.3, 0.15)).passed).toBe(false);
    expect(alone('نور', cut('نور', 0.4, 0.3)).passed).toBe(false);
  });

  it('passes ة ء ى by hand, and none of them as its neighbor', () => {
    const extras = ['ة', 'ء', 'ى'];
    for (const seed of [7, 8, 9]) {
      const at = (w: string) => seed * 977 + (w.codePointAt(0) as number);
      expect(failed(extras, (w) => fromMemory(at(w)))).toEqual([]);
      expect(failed(extras, (w) => traced(at(w)), 'trace')).toEqual([]);
    }
    // ء is small: near “too small”, and stretched far to fit.
    for (const size of [0.6, 1.3])
      for (const seed of [1, 2, 3, 4, 5, 6])
        expect(failed(['ء'], () => ({ size, anywhere: true, seed }))).toEqual([]);
    const pairs = ['ةه', 'هة', 'ىي', 'يى'];
    expect(passing(pairs)).toEqual([]);
    expect(passing(pairs, {}, 'trace')).toEqual([]);
  });

  it.each([true, false])('fails a solid blob, whatever the letter (round: %s)', (round) => {
    const blob = (d: number, x: number, y: number) => {
      const r = d / 2 - 11;
      const out: [number, number][] = [];
      for (let dy = -r; dy <= r; dy += 6)
        for (let dx = -r; dx <= r; dx += 6)
          if (!round || dx * dx + dy * dy <= r * r) out.push([x + dx, y + dy]);
      for (let i = 0; round && i < 120; i++)
        out.push([x + r * Math.cos(i / 19), y + r * Math.sin(i / 19)]);
      return ink(out);
    };
    const passed = LETTERS.map((l) => l.letter)
      .filter((l) => l.length === 1)
      .flatMap((l) =>
        [60, 70, 80, 100, 120].flatMap((d) =>
          (['free', 'trace'] as const)
            .filter((mode) => {
              const at = mode === 'trace' ? boxOf(l) : { x: 160, y: 160 };
              return judge(l, blob(d, at.x, at.y), mode).passed;
            })
            .map((mode) => `${l} ${mode} ${d}`),
        ),
      );
    expect(passed).toEqual([]);
  });

  it('fails a part traced on the guide', () => {
    const top = (linesOf('ا')[0] as [number, number][]).filter((p) => p[1] < boxOf('ا').y);
    expect(judge('ا', ink(top), 'trace')).toMatchObject({ miss: 'shape' });
    const [body, ...dots] = linesOf('ب');
    const short = (body as [number, number][]).filter(
      (p) => p[0] > boxOf('ب').x - boxOf('ب').w / 4,
    );
    expect(judge('ب', ink([...short, ...dots.flat()]), 'trace')).toMatchObject({
      miss: 'shape',
    });
  });

  // The check can’t tell a part left out from a small or odd shape (#1848).
  it('never says a part is missing, of a small whole letter or of half a one', () => {
    const half = (linesOf('ا')[0] as [number, number][]).filter((p) => p[1] < boxOf('ا').y);
    const small = draw('م', { ...fromMemory(13), size: 0.55 });
    for (const verdict of [judge('م', small), judge('ا', ink(half), 'trace')]) {
      expect(verdict).toMatchObject({ passed: false });
      expect(missText(verdict)).toBe('Not quite the shape yet. Look at the letter and try again.');
    }
  });

  it('says what is wrong', () => {
    // ب is asked and an ا is drawn: it names the other letter.
    const other = judge('ب', draw('ا'));
    expect(other).toMatchObject({ miss: 'other', like: 'ا' });
    // The slate writes the letter’s sentence itself, with the letter marked as Arabic.
    expect(missText(other as Verdict)).toBe('');
    expect(missText({ passed: false, miss: 'other', like: 'نور' }, 'name')).toBe(
      'It could be read as another one. Look at the name and try again.',
    );
    expect(judge('ب', draw('ب', { dx: 60 }), 'trace')).toMatchObject({ miss: 'place' });
    expect(judge('ب', draw('ب', { size: 0.6 }), 'trace')).toMatchObject({ miss: 'place' });
    // A line is not a name with its dots forgotten.
    const line = ink(stroke(160, 60, 165, 260));
    expect(judge('رامي', line, 'free', NAMES)).toMatchObject({ miss: 'shape' });
    const [body] = linesOf('س');
    const some = (body as [number, number][]).filter((p) => p[0] > boxOf('س').x);
    expect(judge('س', ink(some), 'trace')).toMatchObject({ passed: false });
  });

  it('passes a second hand’s letters, its own shapes', () => {
    let bad: string[] = [];
    for (const seed of [11, 12, 13])
      bad = bad.concat(ABC.filter((l) => !judge(l, another(l, seed)).passed));
    expect(bad.length / (ABC.length * 3), bad.join(' ')).toBeLessThanOrEqual(0.05);
  });

  it('takes a dot 30 px off its place, on its right side', () => {
    const missed = ABC.filter((l) => linesOf(l).length > 1 && l !== 'ك').filter((l) => {
      const dotsBy = 'بجي'.includes(l) ? 30 : -30;
      return !judge(l, draw(l, { dotsBy })).passed;
    });
    expect(missed).toEqual([]);
  });

  it('never passes a letter with another number of dots', () => {
    // The body as drawn, then taps above it, well apart.
    const taps = (l: string, n: number) => {
      const body = linesOf(l)[0] as [number, number][];
      const top = Math.min(...body.map((p) => p[1]));
      const dots = Array.from({ length: n }, (_, i): [number, number][] => [
        [120 + i * 40, top - 40],
      ]);
      return { ...ink([...body, ...dots.flat()]), strokes: [body, ...dots] };
    };
    const wrong = Object.entries({ ن: 1, ت: 2, ث: 3 }).flatMap(([l, has]) =>
      [0, 1, 2, 3].filter((n) => n !== has && judge(l, taps(l, n)).passed).map((n) => `${l} ${n}`),
    );
    expect(wrong).toEqual([]);
    // One dot that touches the cup of a ن is still one dot: never called ت or ث.
    const cup = linesOf('ن')[0] as [number, number][];
    const low = Math.max(...cup.map((p) => p[1]));
    const dot: [number, number] = [boxOf('ن').x, low - 28];
    expect(judge('ن', { ...ink([...cup, dot]), strokes: [cup, [dot]] })).toEqual({ passed: true });
  });

  it('takes ه as a ring of any shape, and not as و', () => {
    const ring = (rx: number, ry: number) => {
      const line = Array.from({ length: 121 }, (_, i): [number, number] => [
        160 + rx * Math.cos(i / 19),
        160 + ry * Math.sin(i / 19),
      ]);
      return { ...ink(line), strokes: [line] };
    };
    const rings = [ring(50, 50), ring(75, 70), ring(70, 48), ring(45, 70)];
    expect(rings.map((r) => judge('ه', r).passed)).toEqual([true, true, true, true]);
    expect(rings.map((r) => judge('و', r).passed)).toEqual([false, false, false, false]);
  });

  it('takes a و written with a small head', () => {
    const head = Array.from({ length: 121 }, (_, i): [number, number] => [
      185 + 24 * Math.cos(i / 19),
      110 + 24 * Math.sin(i / 19),
    ]);
    const tail = Array.from({ length: 61 }, (_, i): [number, number] => {
      const t = i / 60;
      return [(1 - t) ** 2 * 209 + 2 * t * (1 - t) * 220 + t * t * 100, 110 + 150 * t - 20 * t * t];
    });
    const drawn = { ...ink([...head, ...tail]), strokes: [[...head, ...tail]] };
    expect(judge('و', drawn)).toEqual({ passed: true });
  });

  it('passes a colored-in copy of a word, dots run together, but not one without them', () => {
    // A tap on every cell of the font's shape, as coloring it in.
    const colored = (word: string, cells = letter(word).cells) => {
      const taps = [...cells].flatMap((on, i): [number, number][][] =>
        on ? [[[(i % 64) * 5 + 2.5, Math.floor(i / 64) * 5 + 2.5]]] : [],
      );
      return { ...ink(taps.flat()), strokes: taps };
    };
    expect(NAMES.filter((n) => !judge(n, colored(n), 'free', NAMES).passed)).toEqual([]);
    const [body] = parts(letter('ن'));
    const bare = new Uint8Array(4096);
    for (const i of body as number[]) bare[i] = 1;
    expect(judge('ن', colored('ن', bare)).passed).toBe(false);
  });

  it('takes a line broken by lifting the finger, dots and all', () => {
    // The body in eight short pieces, each starting where the last one ended.
    const broken = (word: string) => {
      const [body, ...dots] = linesOf(word) as [number, number][][];
      const line = body as [number, number][];
      const step = (line.length - 1) / 8;
      const pieces = Array.from({ length: 8 }, (_, i) =>
        line.slice(Math.floor(i * step), Math.floor((i + 1) * step) + 1),
      );
      return { ...ink([...line, ...dots.flat()]), strokes: [...pieces, ...dots] };
    };
    const words = ['ا', 'ب', 'س', 'ن', 'ل', 'ط'];
    expect(words.filter((w) => !judge(w, broken(w)).passed)).toEqual([]);
  });

  type Line = [number, number][];
  /** `n` pieces of one line, each starting where the last one ended. */
  const pieces = (line: Line, n: number) => {
    const full: Line = [line[0] as [number, number]];
    const strokes = [full];
    for (const p of line.slice(1)) extend(strokes, p);
    return Array.from({ length: n }, (_, i) =>
      full.slice(
        Math.floor((i * (full.length - 1)) / n),
        Math.floor(((i + 1) * (full.length - 1)) / n) + 1,
      ),
    );
  };
  const written = (strokes: Line[]) => ({ ...ink(strokes.flat()), strokes });

  it('counts the dots of a letter written in many pieces: that many strokes aren’t coloring', () => {
    const passed = Object.entries({ ق: 1, ث: 1, ش: 2 }).filter(([l, n]) => {
      const body = linesOf(l)[0] as Line;
      const top = Math.min(...body.map((p) => p[1]));
      const taps = Array.from({ length: n }, (_, i): Line => [[boxOf(l).x + i * 30, top - 30]]);
      return judge(l, written([...pieces(body, 13), ...taps])).passed;
    });
    expect(passed).toEqual([]);
  });

  it('keeps a touching dot apart from a body written in many pieces', () => {
    const body = linesOf('ب')[0] as Line;
    const x = boxOf('ب').x;
    const under = Math.max(...body.filter((p) => Math.abs(p[0] - x) < 10).map((p) => p[1]));
    const drawn = written([...pieces(body, 13), [[x, under + 18]]]);
    expect(judge('ب', drawn)).toEqual({ passed: true });
  });

  // A finger slips a little as it taps, and that is no line carried on.
  it.each([...'بنتز'])('takes a slipped tap as ’%s’s dot, close by or on the line’s end', (l) => {
    const below = l === 'ب';
    const body = linesOf(l)[0] as Line;
    const x =
      (linesOf(l)[1] as Line).reduce((a, p) => a + p[0], 0) / (linesOf(l)[1] as Line).length;
    // The body's point by the dot, and the line drawn in two so that its last stroke ends there.
    const near = body.filter((p) => Math.abs(p[0] - x) < 12);
    const y = (below ? Math.max : Math.min)(...near.map((p) => p[1]));
    const end = near.find((p) => p[1] === y) as [number, number];
    const at = body.indexOf(end);
    const halves = [body.slice(0, at + 1), body.slice(at).reverse()];
    const tries = [0, 12, 20].flatMap((gap) =>
      [0, 2, 4, 6].map((slip) => {
        const taps = (l === 'ت' ? [-14, 14] : [0]).map((off): Line => {
          const [u, v] = [end[0] + off, end[1] + (below ? gap : -gap)];
          return slip ? stroke(u, v, u + slip, v) : [[u, v]];
        });
        return { gap, slip, verdict: judge(l, written([...halves, ...taps])) };
      }),
    );
    // Never taken into the body; clear of the line, it passes.
    expect(tries.filter((t) => t.verdict.miss === 'no-dots')).toEqual([]);
    expect(tries.filter((t) => t.gap && !t.verdict.passed)).toEqual([]);
  });

  // By its font's size alone ص was judged as a name, and this one failed.
  it('judges ص as one letter, not as a name', () => {
    expect(judge('ص', draw('ص', fromMemory(49 * 977 + ('ص'.codePointAt(0) as number))))).toEqual({
      passed: true,
    });
  });

  it('takes a ق written with a small head', () => {
    const head = Array.from({ length: 121 }, (_, i): [number, number] => [
      180 + 16 * Math.cos(i / 19),
      140 + 16 * Math.sin(i / 19),
    ]);
    const cup = Array.from({ length: 61 }, (_, i): [number, number] => {
      const [t, u] = [i / 60, 1 - i / 60];
      return [
        u ** 3 * 196 + 3 * u * u * t * 225 + 3 * u * t * t * 110 + t ** 3 * 80,
        u ** 3 * 140 + 3 * u * u * t * 260 + 3 * u * t * t * 300 + t ** 3 * 190,
      ];
    });
    const dots: [number, number][][] = [[[165, 80]], [[195, 80]]];
    const line = [...head, ...cup];
    const drawn = { ...ink([...line, ...dots.flat()]), strokes: [line, ...dots] };
    expect(judge('ق', drawn)).toEqual({ passed: true });
  });

  // By hand: س’s teeth are small beside its bowl, and ع’s head beside its belly.
  const bent = (a: [number, number], b: [number, number], c: [number, number], d = c): Line =>
    Array.from({ length: 61 }, (_, i) => {
      const [t, u] = [i / 60, 1 - i / 60];
      const on = (k: 0 | 1) =>
        u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k];
      return [on(0), on(1)];
    });
  const through = (...p: Line) =>
    p.slice(1).flatMap((to, i) => stroke(...(p[i] as [number, number]), ...to));
  const teeth: Line = [
    ...through(
      [285, 108],
      [280, 138],
      [263, 140],
      [257, 114],
      [246, 138],
      [226, 140],
      [218, 112],
      [209, 140],
      [201, 140],
    ),
    ...bent([201, 140], [201, 220], [60, 220], [60, 130]),
  ];
  const belly: Line = [
    ...bent([195, 80], [115, 40], [100, 135], [165, 120]),
    ...stroke(165, 120, 210, 112),
    ...bent([165, 120], [65, 140], [65, 312], [230, 262]),
  ];

  it.each([
    ['س', teeth, []],
    [
      'ش',
      teeth,
      [
        [230, 83],
        [262, 83],
        [246, 58],
      ],
    ],
    ['ع', belly, []],
    ['غ', belly, [[165, 35]]],
  ] as [string, Line, Line][])('takes %s as a hand writes it', (l, line, dots) => {
    const drawn = written([line, ...dots.map((d): Line => [d])]);
    expect(judge(l, drawn)).toEqual({ passed: true });
  });

  // The line’s last bit, put down again where the finger came up, is no dot.
  it.each([...'ادكمب'])('takes the tiny end of %s’s line, lifted late, as the line', (l) => {
    const [body, ...dots] = linesOf(l) as Line[];
    const cut = pieces(body as Line, 5);
    const last = cut[4] as Line;
    const end = last.at(-1) as [number, number];
    const drawn = written([...cut.slice(0, 4), last, [end], ...dots]);
    expect(judge(l, drawn)).toEqual({ passed: true });
  });

  /** One tap more, 12 px from `at`: above, below, left and right of it. */
  const around = ([x, y]: [number, number]) =>
    [
      [x, y - 12],
      [x, y + 12],
      [x - 12, y],
      [x + 12, y],
    ] as Line;

  // A tap the player can see is a dot, wherever it lies on the line: another letter’s, or one more.
  it.each(SINGLE.filter((l) => !'بتثجخذزشضظغفقنيةء'.includes(l)))(
    'fails %s with a dot near its line’s end or top',
    (l) => {
      const lines = linesOf(l) as Line[];
      const line = lines[0] as Line;
      const top = line.reduce((a, p) => (p[1] < a[1] ? p : a));
      const passed = [line[0] as [number, number], line.at(-1) as [number, number], top]
        .flatMap(around)
        .flatMap((dot) =>
          (['free', 'trace'] as const).filter(
            (mode) => judge(l, written([...lines, [dot]]), mode).passed,
          ),
        );
      expect(passed).toEqual([]);
    },
  );

  it.each([...'بجخزغفن'])('fails %s with one dot more near its line’s end', (l) => {
    const [body, ...dots] = linesOf(l) as Line[];
    const line = body as Line;
    const passed = around(line.at(-1) as [number, number]).filter(
      (dot) => judge(l, written([...dots, line, [dot]])).passed,
    );
    expect(passed).toEqual([]);
  });

  // Written off one level, a name strays further than a letter, with no part of it left out.
  it('takes a right name that strays, and not half of one or another name that does', () => {
    const stepped = (name: string, down: number, at = 0, narrow = 1) => {
      const cut = boxOf(name).x + at * boxOf(name).w;
      return written(
        (linesOf(name) as Line[]).map((line) =>
          line.map(([x, y]): [number, number] =>
            x > cut ? [x, y + down] : [cut + (x - cut) * narrow, y],
          ),
        ),
      );
    };
    const right: [string, Ink][] = [
      ['نور', stepped('نور', 36, 0.1, 0.8)],
      ['سلمى', stepped('سلمى', 36)],
      ['رامي', stepped('رامي', 36, 0, 0.8)],
    ];
    expect(right.filter(([n, g]) => !judge(n, g, 'free', NAMES).passed)).toEqual([]);
    const half = (linesOf('هدى') as Line[]).flat().filter((p) => p[0] > boxOf('هدى').x);
    expect(judgeInk(letter('هدى'), ink(half), 'free').passed).toBe(false);
    const other = draw('سلمى', fromMemory(2 * 977 + ('س'.codePointAt(0) as number)));
    expect(judgeInk(letter('هدى'), other, 'free').passed).toBe(false);
  });

  it('fails a whole letter of an odd shape', () => {
    // ل whole, its hook run out far to the left.
    const odd = [
      ...stroke(205, 55, 205, 240),
      ...stroke(205, 240, 170, 250),
      ...stroke(170, 250, 100, 120),
    ];
    const verdict = judge('ل', written([odd]));
    expect(verdict).toMatchObject({ passed: false, miss: 'shape' });
    expect(missText(verdict)).toBe('Not quite the shape yet. Look at the letter and try again.');
  });

  it('carries a stroke on with no gap wider than 4 px', () => {
    const strokes: [number, number][][] = [[[0, 0]]];
    extend(strokes, [10, 0]);
    expect(strokes[0]?.map((p) => Math.round(p[0]))).toEqual([0, 3, 7, 10]);
    const none: [number, number][][] = [];
    extend(none, [10, 0]);
    expect(none).toEqual([]);
  });

  it('finds a letter’s body and dot as separate parts, body first', () => {
    const p = parts(letter('ب'));
    expect(p.length).toBe(2);
    expect(p[0]?.length).toBeGreaterThan(p[1]?.length ?? 0);
  });

  it('reads a canvas’s alpha onto a smaller grid', () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    for (const x of [0, 1]) data[(1 * 4 + x) * 4 + 3] = 255; // half of the first cell
    const grid = gridFrom(data, 4, 4, 2);
    expect([...grid.cells]).toEqual([1, 0, 0, 0]);
  });
});
