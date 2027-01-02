// A model of a hand for trace.test.ts: each part's middle line drawn with the pad's round 22 px
// pen, sized, slanted, wobbling and set down somewhere, with a dot left clear of the body.
import { GLYPHS } from './glyphs.fixture.ts';
import { gridFrom } from './trace.ts';

type Point = [number, number];
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const glyph = (word: string) => GLYPHS[word] as [string, string[], number];

const grids = new Map<string, { size: number; cells: Uint8Array; scale: number }>();
/** Kept, so the shape made from it is made once, as in the app. */
export function letter(word: string) {
  const kept = grids.get(word);
  if (kept) return kept;
  const bits = bytes(glyph(word)[0]);
  const cells = Uint8Array.from({ length: 4096 }, (_, i) => ((bits[i >> 3] ?? 0) >> (i & 7)) & 1);
  const grid = { size: 64, cells, scale: glyph(word)[2] };
  grids.set(word, grid);
  return grid;
}

export const linesOf = (word: string): Point[][] =>
  glyph(word)[1].map((s) => {
    const b = bytes(s);
    return Array.from({ length: b.length / 2 }, (_, i) => [
      (b[i * 2] as number) * 2 + 1,
      (b[i * 2 + 1] as number) * 2 + 1,
    ]);
  });

/** The grid the pad would read for ink through these points of the pad (a lone point is a tap). */
export function ink(points: Point[]) {
  const pixels = new Uint8ClampedArray(320 * 320 * 4);
  for (const [x, y] of points)
    for (let py = Math.max(0, Math.floor(y - 11)); py <= Math.min(319, y + 11); py++)
      for (let px = Math.max(0, Math.floor(x - 11)); px <= Math.min(319, x + 11); px++)
        if ((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2 <= 121) pixels[(py * 320 + px) * 4 + 3] = 255;
  return gridFrom(pixels, 320, 320, 64);
}

/** Points along a straight stroke. */
export const stroke = (x0: number, y0: number, x1: number, y1: number): Point[] =>
  Array.from({ length: 81 }, (_, i) => [x0 + ((x1 - x0) * i) / 80, y0 + ((y1 - y0) * i) / 80]);

const box = (p: Point[]) => {
  const x = p.map((q) => q[0]);
  const y = p.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
  return { x0, x1, y0, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
};
export const boxOf = (word: string) => box(linesOf(word).flat());

/** The same numbers for the same seed. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface How {
  size?: number;
  /** Width and height apart, as factors. */
  wide?: number;
  tall?: number;
  /** In degrees. */
  slant?: number;
  /** In pixels. */
  wobble?: number;
  /** Moved this far, in pixels. */
  dx?: number;
  dy?: number;
  /** Set down anywhere it fits on the pad. */
  anywhere?: boolean;
  /** How far each dot strays, in pixels. */
  jitter?: number;
  /** The dots alone moved, up (-) or down. */
  dotsBy?: number;
  /** Leave the dots out. */
  bare?: boolean;
  seed?: number;
}

export function draw(word: string, how: How = {}) {
  const { size = 1, wide = 1, tall = 1, slant = 0, wobble = 0, jitter = 0, seed = 1 } = how;
  const R = seeded(seed);
  const parts = linesOf(word);
  const b = box(parts.flat());
  const [sx, sy, k] = [size * wide, size * tall, Math.tan((slant * Math.PI) / 180)];
  const phase = [R() * 7, R() * 7, R() * 7, R() * 7];
  const wave = [18 + R() * 14, 18 + R() * 14];
  let { x: cx, y: cy } = b;
  if (how.anywhere) {
    cx = 160 + (R() - 0.5) * Math.max(0, 278 - b.w * sx - Math.abs(k) * b.h * sy);
    cy = 160 + (R() - 0.5) * Math.max(0, 278 - b.h * sy);
  }
  cx += how.dx ?? 0;
  cy += how.dy ?? 0;
  const shake = ([x, y]: Point): Point => {
    const h = (y - b.y) * sy;
    let X = cx + (x - b.x) * sx - k * h;
    let Y = cy + h;
    X +=
      wobble *
      (Math.sin(Y / (wave[0] as number) + (phase[0] as number)) +
        0.4 * Math.sin(X / 11 + (phase[2] as number)));
    Y +=
      wobble *
      (Math.sin(X / (wave[1] as number) + (phase[1] as number)) +
        0.4 * Math.sin(Y / 11 + (phase[3] as number)));
    return [X, Y];
  };
  // A name's letters are parts of the body too; only the small parts are dots.
  const isDot = (p: Point[], i: number) => i > 0 && Math.max(box(p).w, box(p).h) < 80;
  const body = parts
    .filter((p, i) => !isDot(p, i))
    .flat()
    .map(shake);
  const dots = (how.bare ? [] : parts.filter(isDot)).flatMap((part) => {
    const [jx, jy] = [(R() - 0.5) * jitter, (R() - 0.5) * jitter];
    let dot = part.map(shake).map(([x, y]): Point => [x + jx, y + jy + (how.dotsBy ?? 0)]);
    // A person leaves a dot clear of the body: one that would touch goes the shortest way out.
    const clear = (p: Point[]) =>
      Math.min(...p.flatMap(([x, y]) => body.map(([u, v]) => Math.hypot(x - u, y - v))));
    const moved = (r: number, turn: number) =>
      dot.map(([x, y]): Point => [x + r * Math.sin(turn), y - r * Math.cos(turn)]);
    for (let r = 3; r <= 36 && clear(dot) < 30; r += 3) {
      // Up or down first, as a dot sits; then to a side.
      const best = [0, 4, 2, 6, 1, 7, 3, 5]
        .map((k) => moved(r, (k * Math.PI) / 4))
        .sort((p, q) => Math.min(30, clear(q)) - Math.min(30, clear(p)))[0] as Point[];
      if (clear(best) >= 30 || r === 36) dot = best;
    }
    return dot;
  });
  return ink([...body, ...dots]);
}

/** An unsteady hand writing from memory: 60 to 130% of the size, anywhere, 10° of slant. */
export function fromMemory(seed: number): How {
  const R = seeded(seed);
  return {
    size: 0.6 + R() * 0.7,
    wide: 0.9 + R() * 0.2,
    tall: 0.9 + R() * 0.2,
    slant: (R() * 2 - 1) * 10,
    wobble: 2 + R() * 3,
    jitter: 8,
    anywhere: true,
    seed,
  };
}

/** The same hand tracing the guide: a little off, a little slanted. */
export function traced(seed: number): How {
  const R = seeded(seed);
  return {
    size: 0.96 + R() * 0.08,
    slant: (R() * 2 - 1) * 5,
    wobble: 2 + R() * 3,
    jitter: 8,
    dx: (R() - 0.5) * 20,
    dy: (R() - 0.5) * 20,
    seed,
  };
}
