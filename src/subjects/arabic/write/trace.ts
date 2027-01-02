// Writing by hand (#41, #1848): a rough check of a drawn letter against the font's own shape.
// No handwriting AI and no stroke order. Dots and body are judged apart: the pad's strokes say
// which ink is a dot, dots count by number and side (never by their exact place), and only bodies
// are compared by shape. Bodies are thinned to the lines down their middle, so the pen's width
// doesn't count. From memory the ink is first moved, resized and slanted onto the letter; tracing
// allows only a little of that. The other letters with the same dots are tried the same way, and
// one that clearly fits better fails the ink.

/** A square grid of on/off cells, row by row. */
export interface Grid {
  size: number;
  cells: Uint8Array;
  /** How big its font was against a single letter's: a long name is drawn smaller. */
  scale?: number;
  /** A font's shape: the letter or word it is. */
  word?: string;
  /** A font's shape of a name, not of one letter. */
  long?: boolean;
}

export type Mode = 'trace' | 'free';

type Point = [number, number];

/** Carries the last stroke on to `to`, a point every 4 px: a fast move leaves no gap. */
export function extend(strokes: Point[][], to: Point) {
  const last = strokes.at(-1);
  const from = last?.at(-1);
  if (!last || !from) return;
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 4);
  for (let i = 1; i <= steps; i++)
    last.push([
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps,
    ]);
}

/** What the pad read: the grid, and each stroke's points in the pad's pixels. */
export type Ink = Grid & { strokes?: Point[][] };

/** What is wrong with the ink. */
export type Miss =
  'small' | 'place' | 'other' | 'no-dots' | 'extra-dots' | 'dots' | 'shape' | 'extra';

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
  /** The asked name with a letter missing: no name of its own. */
  short?: boolean;
}

// All distances are in cells of the 64-cell grid (5 pixels of the pad each). Set by measuring
// the font's 28 letters, and three other fonts standing in for other hands (#1848).
const LIMITS = {
  // Near enough: a point of one line counts when the other line is this close.
  free: { reach: 3.5, cover: 0.8, stray: 0.22, shift: 12, scale: [0.6, 2.3], slant: 0.22 },
  trace: { reach: 3.8, cover: 0.85, stray: 0.22, shift: 6, scale: [0.82, 1.25], slant: 0.1 },
} as const;
/** A part of the font's shape with fewer cells than this is a dot (or ك's inner stroke). */
const DOT_CELLS = 110;
/** The pen's width on the grid, and on the pad in pixels. */
const PEN = 5;
const PEN_PX = 22;
/** Dots: how many, and where: a above or inside, h above only, j inside or below, b below. */
const DOTS: Record<string, [number, 'a' | 'h' | 'j' | 'b']> = {
  ب: [1, 'b'],
  ت: [2, 'a'],
  ث: [3, 'a'],
  ج: [1, 'j'],
  خ: [1, 'h'],
  ذ: [1, 'a'],
  ز: [1, 'a'],
  ش: [3, 'a'],
  ض: [1, 'a'],
  ظ: [1, 'a'],
  غ: [1, 'a'],
  ف: [1, 'a'],
  ق: [2, 'a'],
  ن: [1, 'a'],
  ي: [2, 'b'],
  ة: [2, 'a'],
};
/** Letters with a small mark of their own: only a tap is a dot in them. */
const SMALL_MARKS = 'كء';
/** A stroke no bigger than this, in pixels, is a tap or a small wiggle. */
const TAP = 22;
/** Dots drawn as a dash or a caret are no wider than this, and flat. */
const DASH = 75;
/** Three dots in one stroke are no wider than this. */
const CARET = 55;
/** A finger slips this far as it taps: a tap this close to where a line stopped is inside it. */
const SLIP = 6;
/** Strokes whose ends are this close, in pixels, are one line. */
const REJOIN = 16;
/** More strokes than this is a shape colored in: its connected parts are read instead. */
const STROKES = 12;
/** Ink smaller than this, both ways, is a speck. */
const SPECK = 11;
/**
 * Another shape wins when its cost is lower than the asked one's by this much: where two bodies
 * are close by hand (ر د و, ز ذ), the letter asked for wins.
 */
const MARGIN = 0.2;
/** The most ink cells for each cell of line: more is a filled patch, not a line. */
const FILL = 10;
/** Ink this wide was colored in, not written: about twice the pen. */
const COLORED = 9;
/** Ink of many strokes this wide fills the shape in: a colored-in copy reads 7.5 and up. */
const FILLED = 7;
/** Wider than this is a solid blob: colored-in letters read 31 at most, a disc or square 46 up. */
const SOLID = 40;
/** A filled patch has more than this share of its cells well off the letter. */
const SPILL = 0.2;
/** The price of stretching or slanting the ink to fit, so the same shape isn't bent into another. */
const BEND = 2;
const CAP = 9;
// Names have their own limits. Less of one has to be covered than of one letter; more than this
// leaves room for half a name stretched over the whole.
const NAME_COVER = 0.75;
/** A name from memory strays further: this much will do, unless GONE of it has no ink near. */
const NAME_ROUGH = 0.65;
/** What a name doesn't account for counts this much against it, so the nearest name wins. */
const NAME_LEFT = 3;
/** Another name this close takes the ink, even one that wouldn't pass on its own. */
const NAME_NEAR = 2.6;
/** The most ink is stretched to fit a name. */
const NAME_STRETCH = 1.7;
const NAME_STRAY = 0.33;
/** With more than this share of a name far from any ink, it must cover NAME_COVER, not NAME_ROUGH. */
const GONE = 0.05;
/**
 * A name with a letter missing takes the ink where its lines lie this many times nearer to the ink
 * than the whole name's do. The lowest that refused no right name on four scripted hands, so some
 * names with a letter missing pass: a right name refused is worse (#1930).
 */
const SHORT_NEARER = 1.45;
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
function thin(g: Grid): Grid {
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
  size: number;
  /** Cells on, before thinning. */
  area: number;
  /** The middle lines, as x, y pairs. */
  line: number[];
  toLine: Float32Array;
  toCells: Float32Array;
  /** The cells of each part, largest first. */
  found: number[][];
  /** How many of `line`'s points each part gave. */
  counts: number[];
  /** A name: its letters are small and many. */
  long: boolean;
}

const shapes = new WeakMap<Grid, Shape>();

/** Thins a grid and keeps the result, ahead of the first Check. */
export const prepare = (g: Grid) => shapesFor(g.word ?? '', g).forEach(shapeOf);

/** The shape of a grid. A font's letter with dots (`dotted`) keeps its body alone. */
function shapeOf(g: Grid): Shape {
  const kept = shapes.get(g);
  if (kept) return kept;
  const { size } = g;
  const thinned = thin(g).cells;
  const all = parts(g);
  const dotted = [...(g.word ?? '')].some((c) => DOTS[c]);
  const dotCells = DOT_CELLS * (g.scale ?? 1) ** 2;
  const found = dotted ? all.filter((part, i) => i === 0 || part.length >= dotCells) : all;
  const counts: number[] = [];
  const line = found.flatMap((part) => {
    let on = part.filter((i) => thinned[i]);
    // Thinning can eat a small square whole: its middle stands for it.
    if (!on.length) on = [part.sort((a, b) => a - b)[Math.floor(part.length / 2)] as number];
    counts.push(on.length);
    return on.flatMap((i) => [i % size, Math.floor(i / size)]);
  });
  const cells = found.flat();
  const shape = {
    size,
    area: cells.length,
    line,
    found,
    counts,
    long: !!g.long,
    toLine: distances(line, size),
    toCells: distances(
      cells.flatMap((i) => [i % size, Math.floor(i / size)]),
      size,
    ),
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
  const [lo, most] = L.scale;
  // A name stretched further is half a name filling the whole of it.
  const hi = letter.long ? Math.min(most, NAME_STRETCH) : most;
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
  /** How far apart the two bodies are: less is a better fit. */
  cost: number;
  miss?: Miss;
  /** How far the shape's lines lie from the ink, on average. */
  apart: number;
}

function compare(letter: Shape, ink: Shape, mode: Mode, everyPart = false): Fit {
  const L = LIMITS[mode];
  const { size } = letter;
  if (!ink.line.length) return { cost: CAP * 2, apart: CAP, miss: 'shape' };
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
  const inside = (i: number) => [i % size, Math.floor(i / size)];
  const all = moved(ink.line);
  // A small loop fills with the pen and thins to a stub: ink over the spot counts too.
  const inkOver = (x: number, y: number) => {
    const dy = (y - home.y - ty) / b;
    const back = (x - home.x - tx - k * dy) / a + mine.x;
    return (at(ink.toCells, size, back, dy + mine.y) * (a + b)) / 2;
  };
  // From each of the letter's points to the ink's nearest.
  const covered: number[] = [];
  let gap = 0;
  for (let i = 0; i < letter.line.length; i += 2) {
    const [x, y] = [letter.line[i] as number, letter.line[i + 1] as number];
    let d = (CAP * 2) ** 2;
    for (let j = 0; j < all.length; j += 2) {
      const dx = x - (all[j] as number);
      const dy = y - (all[j + 1] as number);
      d = Math.min(d, dx * dx + dy * dy);
    }
    gap += Math.min(CAP, Math.sqrt(d));
    covered.push(Math.min(Math.sqrt(d), inkOver(x, y) + 2));
  }
  const inkGap: number[] = [];
  for (let i = 0; i < all.length; i += 2)
    inkGap.push(at(letter.toLine, size, all[i] as number, all[i + 1] as number));
  const share = (d: number[], test: (v: number) => boolean) => d.filter(test).length / d.length;
  const cost =
    (gap / covered.length + inkGap.reduce((s, v) => s + Math.min(CAP, v), 0) / inkGap.length) / 2 +
    BEND * (Math.abs(Math.log(a / b)) + Math.abs(k)) * 0.6 +
    // Names differ by whole letters: ink a name can't account for counts against it.
    (letter.long ? NAME_LEFT * share(inkGap, (v) => v > L.reach) : 0);

  // The share of the ink's cells well off the letter's own shape.
  const spilled = () => {
    const p = moved(ink.found.flat().flatMap(inside));
    let out = 0;
    for (let i = 0; i < p.length; i += 2)
      if (at(letter.toCells, size, p[i] as number, p[i + 1] as number) > 3) out++;
    return (out * 2) / p.length;
  };
  let from = 0;
  const near = (v: number) => v <= L.reach;
  // `everyPart`: half of each part, a dot as much as the body.
  // A real stretch with no ink anywhere near it.
  const gone = share(covered, (v) => v > L.reach * 2) > GONE;
  const short =
    share(covered, near) < (letter.long ? (gone ? NAME_COVER : NAME_ROUGH) : L.cover) ||
    (everyPart &&
      !letter.counts.every((n) => share(covered.slice(from, (from += n)), near) >= 0.5));
  // Ink stretched past twice its size has its errors stretched with it (a small ء).
  const strayReach = L.reach * Math.max(1, (a + b) / 4);
  const over =
    penWidth(ink) > SOLID ||
    share(inkGap, (v) => v > strayReach) > (letter.long ? NAME_STRAY : L.stray) ||
    // A patch, not lines; unless it stays on the letter, as a letter colored in does.
    (ink.area > FILL * Math.max(12, letter.line.length / 2 / ((a + b) / 2)) && spilled() > SPILL);
  const apart = covered.reduce((s, v) => s + Math.min(CAP, v), 0) / covered.length;
  return { cost, apart, miss: short ? 'shape' : over ? 'extra' : undefined };
}

interface Dot {
  /** How many dots this ink can be: a tap is one, a dash two or three. */
  min: number;
  max: number;
  side: 'above' | 'inside' | 'below';
}

/**
 * A line broken by a lifted finger is one line: a stroke that starts or ends where the one before
 * it did is joined to it, so its pieces aren't taken for dots. A tap, which slips 6 px at most,
 * joins nothing: a dot set on the end of a line is still a dot.
 */
function joined(strokes: Point[][]) {
  const out: Point[][] = [];
  const ends = (s: Point[]) => [s[0] as Point, s.at(-1) as Point];
  const moved = (s: Point[]) =>
    s.some(([x, y]) => Math.hypot(x - (s[0] as Point)[0], y - (s[0] as Point)[1]) > SLIP);
  for (const s of strokes) {
    const last = out.at(-1);
    if (
      last &&
      moved(s) &&
      moved(last) &&
      ends(s).some(([x, y]) => ends(last).some(([u, v]) => Math.hypot(x - u, y - v) <= REJOIN))
    )
      last.push(...s);
    else out.push([...s]);
  }
  return out;
}

/**
 * The strokes with each tiny one taken into the line drawn just before it, where it starts within a
 * slip of where that line stopped: hidden in its end, or running on from it. Any farther is a dot
 * the player can see.
 */
function endsTaken(strokes: Point[][]) {
  const out: Point[][] = [];
  const longest = (s: Point[]) => Math.max(box(s.flat()).w, box(s.flat()).h);
  for (const s of strokes) {
    const line = out.at(-1);
    const [x, y] = s[0] as Point;
    const [u, v] = line?.at(-1) ?? [Infinity, Infinity];
    if (line && longest(s) <= TAP && longest(line) > TAP && Math.hypot(x - u, y - v) <= SLIP)
      line.push(...s);
    else out.push([...s]);
  }
  return out;
}

/** The ink's dots, and its body: the ink without them. */
function split(ink: Ink, tapsOnly: boolean, stubs = false): { body: Grid; dots: Dot[] } {
  const { size } = ink;
  const px = 320 / size;
  const own = ink.strokes;
  const lines = own && joined(stubs ? endsTaken(own) : own);
  const colored = !lines || lines.length > STROKES;
  const strokes: Point[][] = colored
    ? parts(ink).map((part) =>
        part.map((i) => [((i % size) + 0.5) * px, (Math.floor(i / size) + 0.5) * px]),
      )
    : lines;
  // A part's cells reach half a pen past its middle line on each side.
  const rim = colored ? PEN_PX : 0;
  const boxes = strokes.map((s) => {
    const b = box(s.flat());
    return { x: b.x, y: b.y, w: Math.max(0, b.w - rim), h: Math.max(0, b.h - rim) };
  });
  const whole = box(strokes.flat(2));
  const most = Math.max(whole.w, whole.h) - rim;
  const long = (i: number) => Math.max(boxes[i]?.w ?? 0, boxes[i]?.h ?? 0);
  const main = boxes.reduce((best, _, i) => (long(i) > long(best) ? i : best), 0);
  // A dash is nearly level; three dots in one stroke are a caret, both its ends low. The head of
  // a small غ or ع is neither.
  const dash = (i: number) => {
    const { w, h } = boxes[i] as { w: number; h: number };
    if (w > DASH || w > most * 0.4 || h > w * 1.1) return false;
    if (h <= w * (colored ? 0.8 : 0.5)) return true;
    // A caret is small and open, unlike a loop whose ends meet.
    const stroke = strokes[i] as Point[];
    const [from, to] = [stroke[0] as Point, stroke.at(-1) as Point];
    const top = Math.min(...stroke.map((p) => p[1]));
    const path = stroke.reduce((n, [x, y], i) => {
      const [u, v] = stroke[i - 1] ?? [x, y];
      return n + Math.hypot(x - u, y - v);
    }, 0);
    return (
      w <= CARET &&
      path <= (w + h) * 2 &&
      Math.abs(to[0] - from[0]) >= w * 0.6 &&
      [from, to].every(([, y]) => y - top > h * 0.6)
    );
  };
  const isDot = boxes.map(
    (_, i) => i !== main && (long(i) <= (tapsOnly ? TAP / 2 : TAP) || (!tapsOnly && dash(i))),
  );
  const rest = strokes.filter((_, i) => !isDot[i]).flat();
  const mid = box(rest.flat()).y;
  const found: (Dot & { x: number; y: number })[] = [];
  boxes.forEach((b, i) => {
    if (!isDot[i]) return;
    // A second tap on the same dot is the same dot.
    if (found.some((d) => Math.hypot(d.x - b.x, d.y - b.y) < PEN_PX / 2)) return;
    // By nearly all of the body over or under the dot: a stray point doesn't turn it inside.
    const column = rest.filter(([x]) => Math.abs(x - b.x) <= 24).map((p) => p[1]);
    const ys = column.length ? column : [mid];
    const under = ys.filter((y) => y > b.y).length / ys.length;
    const side = under >= 0.8 ? 'above' : under <= 0.2 ? 'below' : 'inside';
    const m = long(i);
    const [min, max] = m <= 12 ? [1, 1] : m <= 30 ? [1, 2] : [2, 3];
    found.push({ x: b.x, y: b.y, min, max, side });
  });
  if (!found.length) return { body: ink, dots: [] };
  const dotPoints = strokes.filter((_, i) => isDot[i]).flat();
  const near = (p: Point[], x: number, y: number) =>
    p.some(([u, v]) => Math.hypot(u - x, v - y) <= PEN_PX / 2 + px / 2);
  const cells = ink.cells.map((on, i) => {
    const [x, y] = [((i % size) + 0.5) * px, (Math.floor(i / size) + 0.5) * px];
    return on && (near(rest, x, y) || !near(dotPoints, x, y)) ? 1 : 0;
  });
  return { body: { size, cells }, dots: found };
}

/**
 * A name with one letter left out, each way. Only letters without dots: ink missing a dotted one
 * is short of dots, and fails on them.
 */
export function shortened(name: string) {
  const chars = [...name];
  const without = (i: number) => chars.filter((_, j) => j !== i).join('');
  return chars.flatMap((c, i) => (DOTS[c] ? [] : [without(i)]));
}

/** A name's rivals: the other names, and itself with a letter left out (#1930). */
export const nameRivals = (
  name: string,
  names: readonly string[],
  gridOf: (word: string) => Grid | null,
): Rival[] =>
  [...names.filter((n) => n !== name), ...shortened(name)].flatMap((word) => {
    const grid = gridOf(word);
    return grid ? [{ name: word, grid, short: !names.includes(word) }] : [];
  });

/** Whether these dots are the ones `word` has: as many, on the right side. */
function dotsFit(word: string, dots: Dot[]): 'yes' | 'none' | 'many' | 'no' {
  const asked = [...word].flatMap((c) => (DOTS[c] ? [DOTS[c]] : []));
  const total = asked.reduce((n, [count]) => n + count, 0);
  if (!dots.length) return total ? 'none' : 'yes';
  if (!total || dots.reduce((n, d) => n + d.min, 0) > total) return 'many';
  if (dots.reduce((n, d) => n + d.max, 0) < total) return 'no';
  const [only] = asked;
  if (asked.length === 1 && only) {
    const sides = { a: ['above', 'inside'], h: ['above'], j: ['inside', 'below'], b: ['below'] };
    return dots.every((d) => sides[only[1]].includes(d.side)) ? 'yes' : 'no';
  }
  // A name: as many below as it has below, the rest above.
  const below = asked.reduce((n, [count, side]) => n + (side === 'b' ? count : 0), 0);
  // A dot inside a curve counts for either.
  const low = dots.filter((d) => d.side === 'below');
  const open = dots.filter((d) => d.side !== 'above');
  return low.reduce((n, d) => n + d.min, 0) <= below && open.reduce((n, d) => n + d.max, 0) >= below
    ? 'yes'
    : 'no';
}

/**
 * Other ways a hand writes a letter, as lines on the 64-cell grid: س and ش with small teeth and
 * a wide bowl; ع and غ with a small head over a big belly; ه as a ring, round, wide or tall; و and
 * ق with a small head.
 */
const ring = (rx: number, ry: number, cx = 32, cy = 32): Point[] =>
  Array.from({ length: 121 }, (_, i) => [
    cx + rx * Math.cos((i / 60) * Math.PI),
    cy + ry * Math.sin((i / 60) * Math.PI),
  ]);
const curve = (a: Point, b: Point, c: Point, d: Point): Point[] =>
  Array.from({ length: 61 }, (_, i) => {
    const [t, u] = [i / 60, 1 - i / 60];
    const on = (k: 0 | 1) =>
      u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    return [on(0), on(1)];
  });
const line = (...p: Point[]) =>
  p.slice(1).flatMap((to, i) => curve(p[i] as Point, p[i] as Point, to, to));
/** س and ش by hand: three small teeth, then a wide bowl to the left. */
const seen = (deep: number): Point[] => [
  ...line([54, 20], [53, 28], [49, 29], [47, 22], [45, 28], [41, 29], [39, 22], [37, 29], [34, 29]),
  ...curve([34, 29], [33, 29 + deep], [8, 29 + deep], [10, 27]),
];
/** ع and غ by hand: a small head open to the right, then a big belly below it. */
const ain = (belly: number): Point[] => [
  ...curve([40, 13], [24, 4], [20, 26], [33, 26]),
  ...line([33, 26], [41, 24]),
  ...curve([33, 26], [33 - belly, 30], [33 - belly, 60], [46, 52]),
];
const ALSO: Record<string, Point[][]> = {
  س: [seen(18)],
  ش: [seen(18)],
  ع: [ain(22)],
  غ: [ain(22)],
  // ق with a small head, its cup deep below it.
  ق: [[...ring(5, 5, 36, 28), ...curve([41, 28], [45, 52], [22, 60], [20, 38])]],
  ه: [ring(13, 13), ring(17, 12), ring(11, 16)],
  و: [
    [
      ...ring(5, 5, 37, 22),
      ...Array.from({ length: 61 }, (_, i): Point => {
        const t = i / 60;
        // From the head's right side down and away to the left.
        return [(1 - t) ** 2 * 42 + 2 * t * (1 - t) * 44 + t * t * 20, 22 + 30 * t - 4 * t * t];
      }),
    ],
  ],
};
const also = new Map<string, Grid[]>();
function shapesFor(word: string, grid: Grid): Grid[] {
  let kept = also.get(word);
  if (!kept) {
    kept = (ALSO[word] ?? []).map((line) => {
      const cells = Uint8Array.from({ length: 64 * 64 }, (_, i) => {
        const [x, y] = [i % 64, Math.floor(i / 64)];
        return line.some(([u, v]) => Math.hypot(u - x, v - y) <= PEN / 2) ? 1 : 0;
      });
      return { size: 64, cells, word };
    });
    also.set(word, kept);
  }
  return [grid, ...kept];
}

const wholes = new WeakMap<Grid, Grid>();
/** A font's shape with its dots left on. */
function wholeOf(g: Grid) {
  let kept = wholes.get(g);
  if (!kept) wholes.set(g, (kept = { size: g.size, cells: g.cells, scale: g.scale, long: g.long }));
  return kept;
}

/** Judges the ink as `letter`, and against the shapes it could be taken for. */
export function judgeInk(letter: Grid, ink: Ink, mode: Mode, rivals: Rival[] = []): Verdict {
  const word = letter.word ?? '';
  const all = [...ink.cells].flatMap((on, i) =>
    on ? [i % ink.size, Math.floor(i / ink.size)] : [],
  );
  if (!all.length) return { passed: false, miss: 'shape' };
  const inked = box(all);
  if (Math.max(inked.w, inked.h) < SPECK) return { passed: false, miss: 'small' };

  // Colored in, it copies the letter, dots and all, and they may have run together: compared whole.
  const drawn = (ink.strokes?.length ?? 0) > STROKES ? shapeOf(ink) : null;
  // Many strokes alone aren't coloring: the dots are still counted for a line written in pieces.
  if (drawn && penWidth(drawn) > FILLED) {
    const copy = shapeOf(wholeOf(letter));
    if (drawn.found.length <= copy.found.length && !compare(copy, drawn, mode, true).miss)
      return { passed: true };
  }

  const splits = new Map<boolean, ReturnType<typeof split>>();
  const read = (name: string) => {
    const chars = [...name];
    const tapsOnly = chars.some((c) => SMALL_MARKS.includes(c)) && !chars.some((c) => DOTS[c]);
    let kept = splits.get(tapsOnly);
    if (!kept) splits.set(tapsOnly, (kept = split(ink, tapsOnly)));
    const fit = dotsFit(name, kept.dots);
    if (fit !== 'many') return { ...kept, fit };
    // A dot too many may be the last bit of a line lifted on the way.
    const again = split(ink, tapsOnly, true);
    return dotsFit(name, again.dots) === 'yes'
      ? { ...again, fit: 'yes' as const }
      : { ...kept, fit };
  };
  /** The best of a word's shapes against this body: one that passes before one that doesn't. */
  const best = (name: string, grid: Grid, body: Grid, as = mode) =>
    shapesFor(name, grid)
      .map((g) => compare(shapeOf(g), shapeOf(body), as))
      .sort((x, y) => +!!x.miss - +!!y.miss || x.cost - y.cost)[0] as Fit;

  const mine = read(word);
  const own = best(word, letter, mine.body);
  const dotMiss: Miss =
    mine.fit === 'none' ? 'no-dots' : mine.fit === 'many' ? 'extra-dots' : 'dots';
  // The right body with the wrong dots is that, not another letter.
  if (!own.miss && mine.fit !== 'yes') return { passed: false, miss: dotMiss };
  // A letter colored in is a copy of its shape: nothing to compare.
  if (!own.miss && penWidth(shapeOf(mine.body)) > COLORED) return { passed: true };

  // Only a letter with these very dots can be what was written instead. A rough line-up of each,
  // then a close look at the few that lie nearest.
  // ك's mark stands apart: where the ink has it, a letter without one isn't what was written.
  const pieces = (g: Grid) => shapeOf(g).found.length;
  const marks = own.miss || shapeOf(letter).long ? 1 : Math.min(pieces(letter), pieces(mine.body));
  const closest = rivals
    .filter((r) => !r.short && pieces(r.grid) >= marks)
    .map((r) => ({ r, read: read(r.name) }))
    .filter((x) => x.read.fit === 'yes' && shapeOf(x.read.body).line.length)
    // Only its nearest shape gets the close look: each close look costs a Check time.
    .map((x) =>
      shapesFor(x.r.name, x.r.grid)
        .map((g) => ({ ...x, g, rough: lineUp(shapeOf(g), shapeOf(x.read.body), mode, true).cost }))
        .reduce((a, b) => (b.rough < a.rough ? b : a)),
    )
    .sort((x, y) => x.rough - y.rough)
    .slice(0, LOOKS);
  // The name with a letter missing is looked at closely every time, and only ink that would pass:
  // ink that fails anyway keeps its own message.
  const cut = own.miss
    ? []
    : rivals
        .filter((r) => r.short)
        .map((r) => ({ r, read: read(r.name), g: r.grid }))
        .filter((x) => x.read.fit === 'yes');
  let like: Rival | undefined;
  // Of two names the nearest wins: they differ by whole letters.
  let low = Infinity;
  /** How much better a rival has to fit than the letter asked. */
  const lead = shapeOf(letter).long ? 0 : MARGIN;
  for (const { r, read: theirs, g } of [...closest, ...cut]) {
    const other = compare(shapeOf(g), shapeOf(theirs.body), mode);
    // A name close enough takes the ink, even one that wouldn't pass on its own.
    const close = !other.miss || (shapeOf(letter).long && other.cost < NAME_NEAR);
    // A name with a letter missing has to explain the ink clearly better, not just cost less.
    const wins =
      (own.miss || other.cost < own.cost - lead) &&
      (!r.short || own.apart > SHORT_NEARER * other.apart);
    if (close && wins && other.cost < low) [like, low] = [r, other.cost];
  }
  if (like?.short) return { passed: false, miss: 'shape' };
  if (like) return { passed: false, miss: 'other', like: like.name };
  if (!own.miss) return { passed: true };
  // The right shape, drawn beside the guide or at another size. Ink that lies on the guide is
  // neither: lined up freely, a part of a letter would stretch to fit the whole.
  const astray = () => {
    const want = shapeOf(letter);
    const { line } = shapeOf(mine.body);
    let out = 0;
    for (let i = 0; i < line.length; i += 2)
      if (at(want.toLine, want.size, line[i] as number, line[i + 1] as number) > LIMITS.trace.reach)
        out++;
    return (out * 2) / line.length > LIMITS.trace.stray;
  };
  if (mode === 'trace' && astray() && !best(word, letter, mine.body, 'free').miss)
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

/**
 * What to tell the player after a miss; a name is never shown. The slate writes its own line
 * for another letter, with that letter marked as Arabic.
 */
export function missText(v: Verdict, kind: 'letter' | 'name' = 'letter') {
  const text: Record<Exclude<Miss, 'other'>, string> = {
    small: 'That’s too small. Write it bigger.',
    place: 'Right shape, wrong place. Trace over the faint letter, at its size.',
    'no-dots': 'Don’t forget the dots.',
    'extra-dots': 'There’s a dot too many.',
    dots: 'Check the dots: how many, and where they sit.',
    shape: `Not quite the shape yet. Look at the ${kind} and try again.`,
    extra: `Too much ink outside the ${kind}.`,
  };
  if (v.miss !== 'other') return v.miss ? text[v.miss] : '';
  return kind === 'name' ? 'It could be read as another one. Look at the name and try again.' : '';
}
