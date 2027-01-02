// A model of a hand for trace.test.ts: each part's middle line drawn with the pad's round 22 px
// pen, sized, slanted, wobbling and set down somewhere, with a dot left clear of the body.
import { GLYPHS } from './glyphs.fixture.ts';
import { gridFrom, type Grid } from './trace.ts';

type Point = [number, number];
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const glyph = (word: string) => GLYPHS[word] as [string, string[], number];

const grids = new Map<string, Grid & { scale: number }>();
/** Kept, so the shape made from it is made once, as in the app. */
export function letter(word: string) {
  const kept = grids.get(word);
  if (kept) return kept;
  const bits = bytes(glyph(word)[0]);
  const cells = Uint8Array.from({ length: 4096 }, (_, i) => ((bits[i >> 3] ?? 0) >> (i & 7)) & 1);
  const grid = { size: 64, cells, scale: glyph(word)[2], word, long: [...word].length > 1 };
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
  const isDot = (p: Point[], i: number) => i > 0 && Math.max(box(p).w, box(p).h) < 40;
  const strokes = parts.filter((p, i) => !isDot(p, i)).map((p) => p.map(shake));
  const body = strokes.flat();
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
    // The font runs two dots together in one part; a hand sets down two, clear of each other.
    const b2 = box(part);
    if (b2.w >= 12) {
      const m = box(dot);
      const two = [-14, 14].map((off): Point[] => [[m.x + off, m.y]]);
      strokes.push(...two);
      return two.flat();
    }
    strokes.push(dot);
    return dot;
  });
  // The strokes go with the grid, as the pad hands them over.
  return { ...ink([...body, ...dots]), strokes };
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

/** A second hand, its own shapes: each letter’s strokes, then its taps, on the pad. */
const OTHER: Record<string, [string, string]> = {
  ا: ['158,72 161,120 163,190 165,248', ''],
  ل: ['195,55 198,110 202,170 196,215 170,242 138,245 117,225 112,198 118,180', ''],
  ب: ['232,125 238,160 222,185 185,196 140,198 100,190 84,170 85,145 92,128', '160,238'],
  ت: ['232,135 238,170 222,195 185,206 140,208 100,200 84,180 85,155 92,138', '145,135 180,135'],
  ث: [
    '232,145 238,180 222,205 185,216 140,218 100,210 84,190 85,165 92,148',
    '145,150 180,150 162,122',
  ],
  ن: ['212,130 222,170 212,210 182,238 148,240 118,222 106,190 108,160 116,145', '162,135'],
  ي: [
    '218,98 190,85 165,105 172,132 205,148 220,175 205,205 165,225 125,228 100,210 92,185 100,160',
    '145,265 182,265',
  ],
  ج: [
    '95,115 130,92 170,108 228,108 | 205,112 160,140 118,175 105,212 122,245 162,258 225,245',
    '172,195',
  ],
  ح: [
    '95,115 130,92 170,108 228,108 | 205,112 160,140 118,175 105,212 122,245 162,258 225,245',
    '',
  ],
  خ: [
    '95,135 130,112 170,128 228,128 | 205,132 160,155 118,185 105,218 122,250 162,262 225,250',
    '160,68',
  ],
  د: ['150,105 180,145 200,185 195,205 160,212 115,205', ''],
  ذ: ['150,125 180,165 200,200 195,220 160,227 115,220', '158,72'],
  ر: ['188,105 198,150 195,190 175,222 140,240 108,244', ''],
  ز: ['188,125 198,165 192,200 172,228 140,243 108,246', '185,72'],
  س: [
    '265,105 270,145 250,165 228,160 220,128 215,160 190,168 172,158 168,130 172,175 168,205 140,232 105,238 72,225 60,195 62,160',
    '',
  ],
  ش: [
    '265,135 270,170 250,190 228,185 220,155 215,185 190,193 172,183 168,155 172,198 168,225 140,250 105,255 72,243 60,215 62,182',
    '205,100 238,100 222,72',
  ],
  ص: [
    '150,170 185,128 225,105 262,112 278,135 260,158 222,170 180,170 150,168 | 148,130 155,170 150,205 120,232 88,236 62,220 55,190 60,162',
    '',
  ],
  ض: [
    '150,180 185,138 225,115 262,122 278,145 260,168 222,180 180,180 150,178 | 148,140 155,180 150,215 120,242 88,246 62,230 55,200 60,172',
    '220,68',
  ],
  ط: [
    '140,65 147,130 155,210 | 100,218 155,215 185,178 225,155 252,170 245,198 215,215 160,218',
    '',
  ],
  ظ: [
    '140,65 147,130 155,210 | 100,218 155,215 185,178 225,155 252,170 245,198 215,215 160,218',
    '200,105',
  ],
  ع: [
    '200,92 172,75 142,88 135,118 152,138 180,138 210,125 | 155,142 118,170 105,208 118,242 155,258 195,255 225,242',
    '',
  ],
  غ: [
    '200,112 172,95 142,108 135,135 152,153 180,153 210,142 | 155,157 118,182 105,218 118,250 155,265 195,262 225,250',
    '175,52',
  ],
  ف: [
    '238,170 210,172 190,152 198,128 222,122 240,140 242,175 232,205 190,215 130,218 90,208 75,185 80,155',
    '215,72',
  ],
  ق: [
    '218,140 188,142 172,122 184,98 208,95 222,115 225,155 215,200 180,235 140,245 105,230 92,198 98,165',
    '178,58 212,58',
  ],
  ك: [
    '212,62 216,130 222,205 205,222 165,228 120,226 100,215 98,188 | 180,128 158,135 150,148 175,158 165,172 148,178',
    '',
  ],
  م: [
    '190,120 165,108 142,122 145,148 170,158 192,145 190,120 | 145,148 122,155 115,180 115,220 118,262',
    '',
  ],
  ه: ['162,115 135,130 122,162 132,195 160,208 190,195 200,162 188,130 162,115', ''],
  و: ['196,140 170,152 148,138 148,112 170,98 192,108 202,135 200,170 185,205 158,228 118,240', ''],
};

/** That hand from memory: 60 to 130% of the size, anywhere, turned and shaken a little. */
export function another(word: string, seed: number) {
  const R = seeded(seed * 131 + (word.codePointAt(0) as number));
  const read = (s: string) => s.split(' ').map((p) => p.split(',').map(Number) as Point);
  const [size, shake, turn] = [0.6 + R() * 0.7, 2 + R() * 2, ((R() - 0.5) * 16 * Math.PI) / 180];
  const [lines, taps] = OTHER[word] as [string, string];
  const body = lines.split(' | ').map(read);
  const dots = taps ? read(taps) : [];
  const b = box([...body.flat(), ...dots]);
  const room = (side: number) => 160 + (R() - 0.5) * Math.max(0, 272 - side * size);
  const [cx, cy] = [room(b.w), room(b.h)];
  const move = ([x, y]: Point): Point => {
    const [u, v] = [(x - b.x) * size, (y - b.y) * size];
    return [
      cx + u * Math.cos(turn) - v * Math.sin(turn),
      cy + u * Math.sin(turn) + v * Math.cos(turn),
    ];
  };
  // A smooth curve through the points (Catmull-Rom), a point every 4 px, then a slow wobble.
  const written = (s: Point[]) => {
    const out: Point[] = [];
    let len = 0;
    const phase = [R() * 7, R() * 7];
    for (let i = 0; i + 1 < s.length; i++) {
      const [p, q] = [s[i] as Point, s[i + 1] as Point];
      const [o, r] = [s[i - 1] ?? p, s[i + 2] ?? q];
      const n = Math.max(1, Math.ceil((Math.hypot(q[0] - p[0], q[1] - p[1]) * size) / 4));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n;
        const at = (d: 0 | 1) =>
          0.5 *
          (2 * p[d] +
            (q[d] - o[d]) * t +
            (2 * o[d] - 5 * p[d] + 4 * q[d] - r[d]) * t * t +
            (3 * p[d] - o[d] - 3 * q[d] + r[d]) * t * t * t);
        const [x, y] = move([at(0), at(1)]);
        len += 4;
        out.push([
          x + shake * Math.sin(len * 0.07 + (phase[0] as number)),
          y + shake * Math.sin(len * 0.07 + (phase[1] as number)),
        ]);
      }
    }
    return out;
  };
  const strokes = body.map(written);
  const line = strokes.flat();
  const marks = dots.map(move);
  // A person sees the ink: dots apart from each other, and clear of the letter.
  for (let pass = 0; pass < 6; pass++)
    for (const d of marks) {
      for (const e of marks) {
        const far = Math.hypot(d[0] - e[0], d[1] - e[1]);
        if (e === d || far >= 29) continue;
        d[0] += (((d[0] - e[0]) / (far || 1)) * (29 - far)) / 2;
        d[1] += (((d[1] - e[1]) / (far || 1)) * (29 - far)) / 2;
      }
      const near = line.reduce((a, p) =>
        Math.hypot(d[0] - p[0], d[1] - p[1]) < Math.hypot(d[0] - a[0], d[1] - a[1]) ? p : a,
      );
      const far = Math.hypot(d[0] - near[0], d[1] - near[1]);
      if (far >= 34 || !far) continue;
      d[0] += ((d[0] - near[0]) / far) * (34 - far);
      d[1] += ((d[1] - near[1]) / far) * (34 - far);
    }
  const all = [...strokes, ...marks.map((d) => [d])];
  return { ...ink(all.flat()), strokes: all };
}
