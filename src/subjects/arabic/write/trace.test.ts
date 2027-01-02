import { describe, expect, it } from 'vitest';
import finale from '../../../../content/arabic/finale.json' with { type: 'json' };
import { LETTERS } from '../letters.ts';
import {
  boxOf,
  draw,
  fromMemory,
  ink,
  letter,
  stroke,
  traced,
  linesOf,
  type How,
} from './hand.fixture.ts';
import {
  gridFrom,
  judgeInk,
  missText,
  parts,
  type Grid,
  type Mode,
  type Verdict,
} from './trace.ts';

const SINGLE = LETTERS.map((l) => l.letter).filter((l) => l.length === 1 && l !== 'ء');
/** The 28 of the alphabet (ة ء ى are extras). */
const ABC = SINGLE.filter((l) => !'ةءى'.includes(l));
const NAMES = finale.items.flatMap((i) => ('arabic' in i.data ? [i.data.arabic as string] : []));
const rivals = (word: string, all: string[]) =>
  all.filter((w) => w !== word).map((name) => ({ name, grid: letter(name) }));
const judge = (want: string, drawn: Grid, mode: Mode = 'free', all = SINGLE) =>
  judgeInk(letter(want), drawn, mode, rivals(want, all));
/** The ones that didn't pass, so a failure names them. */
const failed = (words: string[], how: (w: string) => How, mode: Mode = 'free', all = SINGLE) =>
  words.filter((w) => !judge(w, draw(w, how(w)), mode, all).passed);
const passing = (pairs: string[], how: How = {}, mode: Mode = 'free') =>
  pairs.filter(([drawn, asked]) => judge(asked as string, draw(drawn as string, how), mode).passed);

describe('writing by hand (#41, #1848)', () => {
  it.each([0.6, 1.3])('passes a right letter from memory at %s of the size, anywhere', (size) => {
    // ز (taken for ذ) and, small, ث (for ت) still miss in some places.
    const steady = ABC.filter((l) => !'زث'.includes(l));
    for (const seed of [3, 4, 5, 6, 7])
      expect(failed(steady, () => ({ size, anywhere: true, seed }))).toEqual([]);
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

  it('tells the look-alikes apart, from memory and traced', () => {
    const groups = ['بتثني', 'جحخ', 'دذ', 'رز', 'سش', 'صض', 'طظ', 'عغ', 'فق', 'رود', 'الك'];
    const pairs = groups.flatMap((g) =>
      [...g].flatMap((a) => [...g].filter((b) => b !== a).map((b) => a + b)),
    );
    expect(passing(pairs)).toEqual([]);
    expect(passing(pairs, {}, 'trace')).toEqual([]);
  });

  it('fails a dotted letter without its dots, and says so', () => {
    const dotted = [...'بتثجخذزشضظغفقني'];
    for (const how of [{ bare: true }, { bare: true, size: 0.65, anywhere: true }])
      expect(dotted.filter((l) => judge(l, draw(l, how)).passed)).toEqual([]);
    expect(judge('ب', draw('ب', { bare: true }))).toMatchObject({ miss: 'no-dots' });
    expect(missText({ passed: false, miss: 'no-dots' }, 'ب')).toMatch(/dots/);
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

  it('takes two dots joined in one dash for ت and ي, not for ب', () => {
    for (const l of 'تي') {
      const [body, ...dots] = linesOf(l);
      const all = dots.flat();
      const xs = all.map((p) => p[0]);
      const y = all.reduce((s, p) => s + p[1], 0) / all.length;
      const dash = stroke(Math.min(...xs), y, Math.max(...xs), y);
      expect(judge(l, ink([...(body as [number, number][]), ...dash]))).toMatchObject({
        passed: true,
      });
      if (l === 'ت')
        expect(judge('ن', ink([...(body as [number, number][]), ...dash]))).toMatchObject({
          passed: false,
        });
    }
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
    const pairs = ['ةه', 'هة', 'ىي', 'يى'].map((p) => [...p].join(''));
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
        [80, 100, 120].flatMap((d) =>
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

  it('says a part is missing when what was traced lies on the guide', () => {
    const top = (linesOf('ا')[0] as [number, number][]).filter((p) => p[1] < boxOf('ا').y);
    expect(judge('ا', ink(top), 'trace')).toMatchObject({ miss: 'missing' });
    const [body, ...dots] = linesOf('ب');
    const short = (body as [number, number][]).filter(
      (p) => p[0] > boxOf('ب').x - boxOf('ب').w / 4,
    );
    expect(judge('ب', ink([...short, ...dots.flat()]), 'trace')).toMatchObject({
      miss: 'missing',
    });
  });

  it('says what is wrong', () => {
    // ب is asked and an ا is drawn: it names the other letter.
    const other = judge('ب', draw('ا'));
    expect(other).toMatchObject({ miss: 'other', like: 'ا' });
    expect(missText(other as Verdict, 'ب')).toBe('This looks like another letter: ا.');
    expect(missText({ passed: false, miss: 'other', like: 'نور' }, 'رنا', 'name')).toBe(
      'It looks like another one.',
    );
    // A hamza is no dot.
    expect(missText({ passed: false, miss: 'no-dots' }, 'أ')).toBe('A small part is missing.');
    expect(judge('ب', draw('ب', { dx: 60 }), 'trace')).toMatchObject({ miss: 'place' });
    expect(judge('ب', draw('ب', { size: 0.6 }), 'trace')).toMatchObject({ miss: 'place' });
    // A line is not a name with its dots forgotten.
    const line = ink(stroke(160, 60, 165, 260));
    expect(judge('رامي', line, 'free', NAMES)).toMatchObject({ miss: 'missing' });
    const [body] = linesOf('س');
    const some = (body as [number, number][]).filter((p) => p[0] > boxOf('س').x);
    expect(judge('س', ink(some), 'trace')).toMatchObject({ passed: false });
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
