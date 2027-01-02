// Writing by hand (#41, #1848): a rough check of a drawn letter against the font's own shape.
// No handwriting AI and no stroke order. Both are thinned to the lines down their middle, so the
// pen's width and the font's bold don't count, and distances are compared both ways: how much of
// the letter has ink near it, and how much of the ink is near the letter. From memory the ink is
// first moved, resized and slanted onto the letter; tracing allows only a little of that. The
// dots count by where they stand to the body. The other letters are tried the same way, and one
// that clearly fits better fails the ink, which is what lets the limits be generous.

/** A square grid of on/off cells, row by row. */
export interface Grid {
  size: number;
  cells: Uint8Array;
  /** How big its font was against a single letter's: a long name is drawn smaller. */
  scale?: number;
}

export type Mode = 'trace' | 'free';

/** What is wrong with the ink. */
export type Miss =
  'small' | 'place' | 'other' | 'no-dots' | 'extra-dots' | 'dots' | 'missing' | 'extra';

export interface Verdict {
  passed: boolean;
  miss?: Miss;
  /** For `other`: the shape the ink looks more like. */
  like?: string;
}

/** A letter or word the ink may be mistaken for. */
export interface Rival {
  name: string;
  grid: Grid;
}

// All distances are in cells of the 64-cell grid (5 pixels of the pad each). Set by measuring
// the font's 28 letters, and three other fonts standing in for other hands (#1848).
const LIMITS = {
  // Near enough: a point of one line counts when the other line is this close.
  free: { reach: 3.5, cover: 0.8, stray: 0.22, shift: 12, scale: [0.6, 2.3], slant: 0.22 },
  trace: { reach: 3.8, cover: 0.8, stray: 0.22, shift: 6, scale: [0.82, 1.25], slant: 0.1 },
} as const;
/** A part apart from the rest with fewer cells than this is a dot (or ك's inner stroke). */
const DOT_CELLS = 110;
/** The pen's width, and a font dot's. */
const PEN = 5;
const DOT = 6;
/** How far a dot may sit from its place. */
const DOT_REACH = 6.5;
/** Share of each dot's line that needs ink. */
const DOT_COVER = 0.6;
/** Ink farther than this from the body's line is a dot's (or stray). */
const OFF_BODY = 4;
/** Ink smaller than this, both ways, is a speck. */
const SPECK = 11;
/**
 * Another shape wins when its cost is lower than the asked one's by this much. At 0.05 right letters
 * were vetoed by a look-alike a hair closer; from memory on fresh draws, 0.05 passed 94% of them and
 * 0.15 passes 95 to 96%; 0.2 let a clean traced ز pass as ذ.
 * Can still pass wrongly (drawn, as asked): د as ر, ر as د, ز as ذ, ذ as ز, ذ as ا, خ as ع, ت as ث,
 * ض as ر or ش, ل as ر. docs/game/arabic-script-lessons.md lists what else the check lets by.
 * shortcut: ه drawn as a plain circle passes only small or a little wide; large or tall it reads as
 * و. Teach a round ه as a second shape if players write it so.
 */
const MARGIN = 0.15;
/** The most ink cells for each cell of line: more is a filled patch, not a line. */
const FILL = 10;
/** Ink this wide was colored in, not written: about twice the pen. */
const COLORED = 9;
/** Wider than this is a solid blob: colored-in letters read 31 at most, a disc or square 46 up. */
const SOLID = 40;
/** A filled patch has more than this share of its cells well off the letter. */
const SPILL = 0.2;
/** The price of stretching or slanting the ink to fit, so the same shape isn't bent into another. */
const BEND = 2;
const CAP = 9;
/**
 * A name: its letters are small and many, so less of it may be missing, and less ink may be off
 * it, than of one letter. Two names differ by one letter (سامي, رامي).
 */
const NAME_COVER = 0.9;
const NAME_STRAY = 0.14;
/** How many rivals get the close look. */
const LOOKS = 6;

/** A grid's connected groups of on cells (touching sideways or diagonally), largest first. */
export function parts(g: Grid): number[][] {
  const { size, cells } = g;
  const seen = new Uint8Array(size * size);
  const out: number[][] = [];
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== 1 || seen[i]) continue;
    const part: number[] = [];
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop() as number;
      part.push(j);
      for (const k of around(j, size)) {
        if (k < 0 || seen[k] || cells[k] !== 1) continue;
        seen[k] = 1;
        stack.push(k);
      }
    }
    out.push(part);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** A cell's 8 neighbors, clockwise from above; -1 off the grid. */
function around(i: number, size: number) {
  const x = i % size;
  const y = Math.floor(i / size);
  return [
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
  ].map(([dx, dy]) => {
    const nx = x + (dx as number);
    const ny = y + (dy as number);
    return nx < 0 || ny < 0 || nx >= size || ny >= size ? -1 : ny * size + nx;
  });
}

/** Thins a shape to the lines down its middle (Zhang and Suen's method). */
export function thin(g: Grid): Grid {
  const { size } = g;
  const cells = g.cells.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (const step of [0, 1]) {
      const gone: number[] = [];
      for (let i = 0; i < cells.length; i++) {
        if (!cells[i]) continue;
        const x = i % size;
        const up = i >= size;
        const down = i < size * (size - 1);
        const west = x > 0;
        const east = x < size - 1;
        const p2 = up ? (cells[i - size] as number) : 0;
        const p3 = up && east ? (cells[i - size + 1] as number) : 0;
        const p4 = east ? (cells[i + 1] as number) : 0;
        const p5 = down && east ? (cells[i + size + 1] as number) : 0;
        const p6 = down ? (cells[i + size] as number) : 0;
        const p7 = down && west ? (cells[i + size - 1] as number) : 0;
        const p8 = west ? (cells[i - 1] as number) : 0;
        const p9 = up && west ? (cells[i - size - 1] as number) : 0;
        const count = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (count < 2 || count > 6) continue;
        // How often the ring of neighbors steps from off to on: once for an edge cell.
        const turns =
          +(!p2 && p3 > 0) +
          +(!p3 && p4 > 0) +
          +(!p4 && p5 > 0) +
          +(!p5 && p6 > 0) +
          +(!p6 && p7 > 0) +
          +(!p7 && p8 > 0) +
          +(!p8 && p9 > 0) +
          +(!p9 && p2 > 0);
        if (turns !== 1) continue;
        if (
          step === 0 ? (p2 && p4 && p6) || (p4 && p6 && p8) : (p2 && p4 && p8) || (p2 && p6 && p8)
        )
          continue;
        gone.push(i);
      }
      for (const i of gone) cells[i] = 0;
      changed ||= gone.length > 0;
    }
  }
  return { size, cells };
}

/** Each cell's distance to the nearest of the points (a two-pass chamfer). */
function distances(points: number[], size: number) {
  const d = new Float32Array(size * size).fill(1e3);
  for (let i = 0; i < points.length; i += 2)
    d[(points[i + 1] as number) * size + (points[i] as number)] = 0;
  const pass = (from: number, to: number, by: number) => {
    for (let i = from; i !== to; i += by) {
      const x = i % size;
      let best = d[i] as number;
      for (const [o, cost, dx] of [
        [by, 1, -by],
        [by * size, 1, 0],
        [by * (size + 1), 1.4, -by],
        [by * (size - 1), 1.4, by],
      ] as const) {
        const j = i - o;
        if (j < 0 || j >= size * size || x + dx < 0 || x + dx >= size) continue;
        best = Math.min(best, (d[j] as number) + cost);
      }
      d[i] = best;
    }
  };
  pass(0, size * size, 1);
  pass(size * size - 1, -1, -1);
  return d;
}

/** The distance at a point, which may lie off the grid. */
function at(d: Float32Array, size: number, x: number, y: number) {
  const cx = Math.max(0, Math.min(size - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(size - 1, Math.round(y)));
  return (d[cy * size + cx] as number) + Math.abs(x - cx) + Math.abs(y - cy);
}

interface Shape {
  cells: Uint8Array;
  size: number;
  /** Cells on, before thinning. */
  area: number;
  /** The middle lines, as x, y pairs: all (with each pair's cell), the body (its largest part),
   * and each other part. */
  line: number[] & { at: number[] };
  body: number[];
  marks: number[][];
  markCells: number[];
  toLine: Float32Array;
  toCells: Float32Array;
  /** The cells of each part, largest first. */
  found: number[][];
  /** A name: its letters are small and many, so less of it may be missing. */
  long: boolean;
  /** A part with fewer cells than this is a dot. */
  dotCells: number;
  toMarks: Float32Array | null;
  toBody: Float32Array;
}

const shapes = new WeakMap<Grid, Shape>();

/** Thins a grid and keeps the result, ahead of the first Check. */
export const prepare = (g: Grid) => void shapeOf(g);

function shapeOf(g: Grid): Shape {
  const kept = shapes.get(g);
  if (kept) return kept;
  const { size } = g;
  const thinned = thin(g).cells;
  const found = parts(g);
  const where: number[] = [];
  const lines = found.map((part) => {
    let on = part.filter((i) => thinned[i]);
    // Thinning can eat a small square dot whole: its middle stands for it.
    if (!on.length) on = [part.sort((a, b) => a - b)[Math.floor(part.length / 2)] as number];
    where.push(...on);
    return on.flatMap((i) => [i % size, Math.floor(i / size)]);
  });
  // A name has several big parts (its letters): all of them are body. The small ones are dots.
  const dotCells = DOT_CELLS * (g.scale ?? 1) ** 2;
  const big = found.map((part, i) => i === 0 || part.length >= dotCells);
  const body = lines.filter((_, i) => big[i]).flat();
  const marks = lines.filter((_, i) => !big[i]);
  const line = Object.assign(lines.flat(), { at: where });
  const shape = {
    cells: g.cells,
    size,
    area: g.cells.reduce((a, b) => a + b, 0),
    line,
    body,
    marks,
    found,
    long: (g.scale ?? 1) < 1,
    dotCells,
    toMarks: marks.length ? distances(marks.flat(), size) : null,
    markCells: found.filter((_, i) => !big[i]).flat(),
    toLine: distances(line, size),
    toCells: distances(
      found.flat().flatMap((i) => [i % size, Math.floor(i / size)]),
      size,
    ),
    toBody: distances(body, size),
  };
  shapes.set(g, shape);
  return shape;
}

function box(p: number[]) {
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i] as number);
    x1 = Math.max(x1, p[i] as number);
    y0 = Math.min(y0, p[i + 1] as number);
    y1 = Math.max(y1, p[i + 1] as number);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/** Every nth point, so that the search stays quick. */
function some(p: number[], most = 90) {
  const every = Math.ceil(p.length / 2 / most);
  return every <= 1 ? p : p.filter((_, i) => Math.floor(i / 2) % every === 0);
}

/** Ink point (x, y) lands on the letter at (a·dx + k·dy + tx, b·dy + ty), from the ink's middle. */
type Move = [a: number, b: number, tx: number, ty: number, k: number];

/** Ink cells for each cell of its lines: the pen's width, or more when ink is colored in. */
const penWidth = (ink: Shape) => ink.area / (ink.line.length / 2);

/** The move that lays the ink's lines best on the letter's, within the mode's limits. */
function lineUp(letter: Shape, ink: Shape, mode: Mode, rough: boolean) {
  const L = LIMITS[mode];
  const { size } = letter;
  const mine = box(ink.line);
  const theirs = box(letter.line);
  // Tracing starts where the ink is; from memory, at the letter's middle.
  const home = mode === 'trace' ? mine : theirs;
  const inkPts = some(ink.line, rough ? 30 : 70);
  const letterPts = some(letter.line, rough ? 30 : 70);
  const cost = ([a, b, tx, ty, k]: Move) => {
    let there = 0;
    for (let i = 0; i < inkPts.length; i += 2) {
      const dy = (inkPts[i + 1] as number) - mine.y;
      const x = a * ((inkPts[i] as number) - mine.x) + k * dy + home.x + tx;
      there += Math.min(CAP, at(letter.toLine, size, x, b * dy + home.y + ty));
    }
    let back = 0;
    for (let i = 0; i < letterPts.length; i += 2) {
      const dy = ((letterPts[i + 1] as number) - home.y - ty) / b;
      const x = ((letterPts[i] as number) - home.x - tx - k * dy) / a + mine.x;
      back += Math.min(CAP, (at(ink.toLine, size, x, dy + mine.y) * (a + b)) / 2);
    }
    return (
      (there * 2) / inkPts.length +
      (back * 2) / letterPts.length +
      BEND * (Math.abs(Math.log(a / b)) + Math.abs(k))
    );
  };
  const [lo, hi] = L.scale;
  const fits = ([a, b, tx, ty, k]: Move) =>
    a >= lo &&
    a <= hi &&
    b >= lo &&
    b <= hi &&
    a / b <= 1.4 &&
    b / a <= 1.4 &&
    Math.abs(tx) <= L.shift &&
    Math.abs(ty) <= L.shift &&
    Math.abs(k) <= L.slant;

  // Where to start: as it lies, the same size as the letter, or the same width and height.
  const clamp = (v: number) => Math.max(lo, Math.min(hi, v || 1));
  const even = clamp(Math.max(theirs.w, theirs.h) / Math.max(1, mine.w, mine.h));
  const starts: Move[] = [[1, 1, 0, 0, 0]];
  if (mode === 'free') {
    starts.push([even, even, 0, 0, 0]);
    if (Math.min(mine.w, mine.h, theirs.w, theirs.h) > 6)
      starts.push([clamp(theirs.w / mine.w), clamp(theirs.h / mine.h), 0, 0, 0]);
    // A missing or extra dot changes the ink's box: also start body on body.
    const [main = []] = ink.found;
    const b = box(main.flatMap((i) => [i % size, Math.floor(i / size)]));
    const t = box(letter.body);
    const s = clamp(Math.max(t.w, t.h) / Math.max(1, b.w, b.h));
    const tx = t.x - theirs.x - s * (b.x - mine.x);
    const ty = t.y - theirs.y - s * (b.y - mine.y);
    starts.push([s, s, tx, ty, 0]);
  }
  // From each of the best starts: one descent alone can settle on a poor fit nearby.
  const tried = starts
    .filter(fits)
    .map((m) => ({ m, c: cost(m) }))
    .sort((x, y) => x.c - y.c)
    .slice(0, rough ? 1 : 3);
  let best: Move = [1, 1, 0, 0, 0];
  let low = Infinity;
  for (const start of tried) {
    let { m: here, c: now } = start;
    const step: Move = [0.16, 0.16, 3, 3, 0.08];
    for (let round = 0; round < (rough ? 3 : 5); round++) {
      let moved = true;
      for (let guard = 0; moved && guard < 8; guard++) {
        moved = false;
        // Both sizes together first, then one thing at a time.
        for (const which of [[0, 1], [0], [1], [2], [3], [4]])
          for (const way of [1, -1]) {
            const m = [...here] as Move;
            for (const i of which) m[i] = (m[i] as number) + way * (step[i] as number);
            if (!fits(m)) continue;
            const c = cost(m);
            if (c < now - 1e-6) [here, now, moved] = [m, c, true];
          }
      }
      for (let i = 0; i < 5; i++) step[i] = (step[i] as number) / 2;
    }
    if (now < low) [best, low] = [here, now];
  }
  return { move: best, cost: low };
}

interface Fit {
  /** How far apart the two are, dots and body counted apart: less is a better fit. */
  cost: number;
  miss?: Miss;
  /** The lines themselves fit, whatever the dots do. */
  body: boolean;
}

function compare(letter: Shape, ink: Shape, mode: Mode): Fit {
  const L = LIMITS[mode];
  const { size } = letter;
  const [a, b, tx, ty, k] = lineUp(letter, ink, mode, false).move;
  const mine = box(ink.line);
  const home = mode === 'trace' ? mine : box(letter.line);
  const moved = (p: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 2) {
      const dy = (p[i + 1] as number) - mine.y;
      out.push(a * ((p[i] as number) - mine.x) + k * dy + home.x + tx, b * dy + home.y + ty);
    }
    return out;
  };
  // Distances from the letter's points to these points of ink.
  const gaps = (from: number[], to: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < from.length; i += 2) {
      let d = (CAP * 2) ** 2;
      for (let j = 0; j < to.length; j += 2) {
        const dx = (from[i] as number) - (to[j] as number);
        const dy = (from[i + 1] as number) - (to[j + 1] as number);
        d = Math.min(d, dx * dx + dy * dy);
      }
      out.push(Math.sqrt(d));
    }
    return out;
  };
  const share = (d: number[], test: (v: number) => boolean) =>
    d.length ? d.filter(test).length / d.length : 0;
  const mean = (d: number[]) =>
    d.length ? d.reduce((s, v) => s + Math.min(CAP, v), 0) / d.length : CAP;

  const all = moved(ink.line);
  const inside = (i: number) => [i % size, Math.floor(i / size)];
  const { toMarks } = letter;
  // Written small, the pen is big against the letter: a dot has to stand further off to be seen.
  const reach = DOT_REACH * Math.max(1, (a + b) / 2);
  const nearMark = (x: number, y: number) => !!toMarks && at(toMarks, size, x, y) <= reach;
  const pairs = (p: number[], test: (x: number, y: number) => boolean) => {
    for (let i = 0; i < p.length; i += 2)
      if (!test(p[i] as number, p[i + 1] as number)) return false;
    return true;
  };
  // The ink's dots are its small parts apart from the largest. A dot that touches the body is no
  // part of its own: then the ink nearer a dot than the body stands for it.
  const small = ink.found
    .slice(1)
    .map((part) => ({ part, points: moved(part.flatMap(inside)) }))
    .filter(({ part }) => part.length * Math.min(1, a * b) < letter.dotCells);
  const apart = new Set(small.flatMap(({ part }) => part));
  const touching: number[] = [];
  const onBody: number[] = [];
  const dotInk: number[] = [];
  for (let i = 0; i < all.length; i += 2) {
    const [x, y] = [all[i] as number, all[i + 1] as number];
    if (apart.has(ink.line.at[i / 2] as number)) dotInk.push(x, y);
    else if (
      toMarks
        ? at(toMarks, size, x, y) < at(letter.toBody, size, x, y)
        : at(letter.toBody, size, x, y) > OFF_BODY
    )
      touching.push(x, y);
    else onBody.push(x, y);
  }
  const off = dotInk.length ? dotInk : touching;
  const marks = letter.marks.flat();
  const markGap = (p: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 2)
      out.push(toMarks ? at(toMarks, size, p[i] as number, p[i + 1] as number) : CAP);
    return out;
  };
  const near = (p: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 2)
      out.push(at(letter.toLine, size, p[i] as number, p[i + 1] as number));
    return out;
  };

  // A small loop fills with the pen and thins to a stub, and a dot that touches the body has no
  // line of its own: ink over the spot counts too.
  const inkOver = (p: number[], i: number) => {
    const dy = ((p[i * 2 + 1] as number) - home.y - ty) / b;
    const x = ((p[i * 2] as number) - home.x - tx - k * dy) / a + mine.x;
    return (at(ink.toCells, size, x, dy + mine.y) * (a + b)) / 2;
  };
  const bodyGap = gaps(letter.body, all);
  const covered = bodyGap.map((d, i) => Math.min(d, inkOver(letter.body, i) + 2));
  const inkGap = near(all);
  // Fewer dots apart than the letter has: one of them may touch the body.
  const merged = small.length < letter.marks.length;
  const dotGaps = letter.marks.map((m) =>
    merged
      ? gaps(m, [...dotInk, ...touching]).map((d, i) => (inkOver(m, i) < 1.5 ? 0 : d))
      : gaps(m, dotInk),
  );
  // How wide and tall the dots are together, less the width of one: two lie flat, three stack.
  let spread = 0;
  if (marks.length && dotInk.length) {
    const drawn = box(moved(small.flatMap(({ part }) => part).flatMap(inside)));
    const asked = box(letter.markCells.flatMap(inside));
    // How wide this ink is: a letter colored in is far wider than the pen.
    const wide = Math.max(PEN, penWidth(ink));
    spread =
      (Math.abs(Math.max(0, drawn.w - wide * a) - Math.max(0, asked.w - DOT)) +
        Math.abs(Math.max(0, drawn.h - wide * b) - Math.max(0, asked.h - DOT))) /
      4;
  }
  const dotsCost = marks.length ? (mean(dotGaps.flat()) + mean(markGap(off))) / 2 + spread : 0;
  const cost =
    (mean(bodyGap) + mean(near(marks.length && onBody.length ? onBody : all))) / 2 +
    dotsCost * 0.6 +
    BEND * (Math.abs(Math.log(a / b)) + Math.abs(k)) * 0.6;

  // A small part apart that lies neither by a dot nor along the body is a dot too many.
  const extraDot = small.some(
    ({ points }) =>
      !pairs(points, (x, y) => at(letter.toBody, size, x, y) <= 2) &&
      pairs(points, (x, y) => !nearMark(x, y)),
  );
  // The share of the ink's cells well off the letter's own shape.
  const spilled = () => {
    const p = moved(ink.found.flat().flatMap(inside));
    let out = 0;
    for (let i = 0; i < p.length; i += 2)
      if (at(letter.toCells, size, p[i] as number, p[i + 1] as number) > 3) out++;
    return (out * 2) / p.length;
  };
  const dotless = dotGaps.some((d) => share(d, (v) => v <= reach) < DOT_COVER);
  const short = share(covered, (v) => v <= L.reach) < (letter.long ? NAME_COVER : L.cover);
  // Ink stretched past twice its size has its errors stretched with it (a small ء).
  const strayReach = L.reach * Math.max(1, (a + b) / 4);
  const over =
    penWidth(ink) > SOLID ||
    share(inkGap, (v) => v > strayReach) > (letter.long ? NAME_STRAY : L.stray) ||
    // A patch, not lines; unless it stays on the letter, as a letter colored in does.
    (ink.area > FILL * Math.max(12, letter.line.length / 2 / ((a + b) / 2)) && spilled() > SPILL);
  // Dots are the thing to say when some are misplaced, or the rest is right.
  const miss: Miss | undefined =
    dotless && (off.length || (!short && !over))
      ? off.length
        ? 'dots'
        : 'no-dots'
      : extraDot
        ? 'extra-dots'
        : short
          ? 'missing'
          : over
            ? 'extra'
            : undefined;
  return { cost, miss, body: !short && !over };
}

/** Judges the ink as `letter`, and against the shapes it could be taken for. */
export function judgeInk(letter: Grid, ink: Grid, mode: Mode, rivals: Rival[] = []): Verdict {
  const want = shapeOf(letter);
  const drawn = shapeOf(ink);

  const inked = box(drawn.found.flat().flatMap((i) => [i % ink.size, Math.floor(i / ink.size)]));
  if (!want.line.length || !drawn.line.length) return { passed: false, miss: 'missing' };
  if (Math.max(inked.w, inked.h) < SPECK) return { passed: false, miss: 'small' };
  const own = compare(want, drawn, mode);
  // The letter with its dots left out is that, not another letter that has none.
  if (own.miss === 'no-dots' && own.body) return { passed: false, miss: 'no-dots' };
  // Another shape that passes, and clearly fits better than the asked one.
  let like: string | undefined;
  // A right letter gives way only to a clearly better fit; a wrong one is named by the best.
  let low = own.miss ? Infinity : own.cost - MARGIN;
  const dotted = drawn.found.length > 1;
  // A letter colored in is a copy of its shape, with its dots run into it: nothing to compare.
  if (!own.miss && penWidth(drawn) > COLORED) return { passed: true };
  // A rough line-up of every rival, then a close look at the few that lie nearest.
  const nearest = rivals
    .map((r) => ({ r, shape: shapeOf(r.grid) }))
    // A dot can't be read out of a stroke that touches: only a dot drawn apart makes a dotless
    // letter look like a dotted one.
    .filter(({ shape }) =>
      dotted ? shape.marks.length || !want.marks.length : want.marks.length || !shape.marks.length,
    )
    .map((x) => ({ ...x, rough: lineUp(x.shape, drawn, mode, true).cost }))
    .sort((x, y) => x.rough - y.rough)
    .slice(0, LOOKS);
  for (const { r, shape } of nearest) {
    const other = compare(shape, drawn, mode);
    if (!other.miss && other.cost < low) [like, low] = [r.name, other.cost];
  }
  if (like !== undefined) return { passed: false, miss: 'other', like };
  if (!own.miss) return { passed: true };
  // The right shape, drawn beside the guide or at another size. Ink that lies on the guide is
  // neither: lined up freely, a part of a letter would stretch to fit the whole.
  const astray = () => {
    let out = 0;
    for (let i = 0; i < drawn.line.length; i += 2) {
      const [x, y] = [drawn.line[i] as number, drawn.line[i + 1] as number];
      if (at(want.toLine, want.size, x, y) > LIMITS.trace.reach) out++;
    }
    return (out * 2) / drawn.line.length > LIMITS.trace.stray;
  };
  if (mode === 'trace' && astray() && !compare(want, drawn, 'free').miss)
    return { passed: false, miss: 'place' };
  return { passed: false, miss: own.miss };
}

/** Reads a canvas's alpha channel onto a size×size grid: a cell is on if half of it is. */
export function gridFrom(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  size: number,
): Grid {
  const on = new Uint16Array(size * size);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(size - 1, Math.floor((y * size) / height));
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) < 128) continue;
      const gx = Math.min(size - 1, Math.floor((x * size) / width));
      on[gy * size + gx] = (on[gy * size + gx] as number) + 1;
    }
  }
  // Not every cell a pixel touches: that closes the gap between a dot and its letter.
  const half = (width * height) / (size * size) / 2;
  return { size, cells: Uint8Array.from(on, (n) => (n >= half ? 1 : 0)) };
}

/** What to tell the player after a miss. `word` is what was asked; a name is never shown. */
export function missText(v: Verdict, word: string, kind: 'letter' | 'name' = 'letter') {
  const dotted = /[بتثجخذزشضظغفقنية]/.test(word);
  const text: Record<Exclude<Miss, 'other'>, string> = {
    small: 'That’s too small. Write it bigger.',
    place: 'Right shape, wrong place. Trace over the faint letter, at its size.',
    'no-dots': dotted ? 'Don’t forget the dots.' : 'A small part is missing.',
    'extra-dots': 'There’s a dot too many.',
    dots: dotted
      ? 'Check the dots: how many, and where they sit.'
      : 'Check where the small part sits.',
    missing: `Some of the ${kind} is missing.`,
    extra: `Too much ink outside the ${kind}.`,
  };
  if (v.miss !== 'other') return v.miss ? text[v.miss] : '';
  return kind === 'name'
    ? 'It looks like another one.'
    : `This looks like another letter: ${v.like}.`;
}
