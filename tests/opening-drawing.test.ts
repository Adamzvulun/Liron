import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { expect, it } from 'vitest';
import places from '../src/assets/places/places.json';

// The gold drawing against the square as it is, so a change to places.json without
// `art/opening/draw.py` run again fails (art/README.md). tests/e2e/opening-square.spec.ts measures
// the places the same way in a browser; this is that without one, and the compass too.
const file = join(import.meta.dirname, '../src/core/opening/opening.html');
// No drawing reads as an empty one, so each test fails on what it claims.
const html = existsSync(file) ? readFileSync(file, 'utf8') : '';
const { stage } = places.square;

/** The points a path goes through: only M, m, L, l and z, which is all the script writes. */
function strokes(d: string) {
  const out: [number, number][][] = [];
  let [x, y] = [0, 0];
  for (const [, command = '', rest = ''] of d.matchAll(/([MmLlz])([^MmLlz]*)/g)) {
    const numbers = rest.match(/-?\d+/g)?.map(Number) ?? [];
    if (command === 'z') {
      const stroke = out.at(-1);
      [x, y] = stroke?.[0] ?? [x, y];
      stroke?.push([x, y]);
    }
    for (let i = 0; i < numbers.length; i += 2) {
      const relative = command === 'm' || command === 'l';
      x = (numbers[i] ?? NaN) + (relative ? x : 0);
      y = (numbers[i + 1] ?? NaN) + (relative ? y : 0);
      if (i === 0 && command.toLowerCase() === 'm') out.push([]);
      out.at(-1)?.push([x, y]);
    }
  }
  return out;
}

/** Points every `step` px along the line from a to b, its end left out. */
function along([x, y]: number[], [nx, ny]: number[], step: number) {
  const [ax = NaN, ay = NaN, bx = NaN, by = NaN] = [x, y, nx, ny];
  const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
  return Array.from({ length: steps }, (_, s): [number, number] => [
    ax + ((bx - ax) * s) / steps,
    ay + ((by - ay) * s) / steps,
  ]);
}

it('draws each place where places.json puts it (#1619)', () => {
  const near = 1.5;
  const cell = (x: number, y: number) => `${Math.floor(x / near)},${Math.floor(y / near)}`;
  const cells = new Map<string, [number, number][]>();
  // The places' lines are in steps of 2 stage px.
  for (const [, d = ''] of html.matchAll(/<path class="line line--\d" d="([^"]*)"/g))
    for (const stroke of strokes(d))
      stroke.slice(1).forEach((end, i) => {
        const [x, y] = stroke[i] ?? end;
        for (const [px, py] of along([x * 2, y * 2], [end[0] * 2, end[1] * 2], 1)) {
          const key = cell(px, py);
          cells.set(key, [...(cells.get(key) ?? []), [px, py]]);
        }
      });
  const drawnAt = (x: number, y: number) =>
    [-near, 0, near].some((dx) =>
      [-near, 0, near].some((dy) =>
        cells.get(cell(x + dx, y + dy))?.some(([px, py]) => Math.hypot(px - x, py - y) <= near),
      ),
    );
  // The share of each outline with a line on it: a little under what the drawing has today.
  const AT_LEAST: Record<string, number> = {
    arena: 0.34,
    board: 0.26,
    caravanserai: 0.2,
    house: 0.23,
    market: 0.35,
    tower: 0.155,
  };
  expect(Object.keys(stage.places).sort()).toEqual(Object.keys(AT_LEAST).sort());
  const shareOf = (samples: [number, number][], dx = 0) =>
    samples.filter(([x, y]) => drawnAt(x + dx, y)).length / samples.length;
  for (const [id, { outline }] of Object.entries(stage.places)) {
    const edges = outline.map((from, i) => [from, outline[(i + 1) % outline.length] ?? from]);
    const share = shareOf(edges.flatMap(([from = [], to = []]) => along(from, to, 4)));
    expect(share, `${id}: run art/opening/draw.py (art/README.md)`).toBeGreaterThanOrEqual(
      AT_LEAST[id] ?? 1,
    );
  }
  // The Tower’s outline alone misses a move sideways. Its two walls are drawn 20 px inside it.
  const { outline } = stage.places.tower;
  const walls = outline.flatMap(([x = NaN, y = NaN], i) => {
    const [nx = NaN, ny = NaN] = outline[(i + 1) % outline.length] ?? [];
    return Math.abs(ny - y) > 300 ? [shareOf(along([x, y], [nx, ny], 4), ny < y ? 20 : -20)] : [];
  });
  expect(walls).toHaveLength(2);
  for (const share of walls)
    expect(share, 'tower: run art/opening/draw.py (art/README.md)').toBeGreaterThanOrEqual(0.3);
});

it('draws the compass where you stand (#1619)', () => {
  const star = /line line--1"><g transform="scale\(\.5\)"><path pathLength="1" d="([^"]*)"/;
  const points = strokes(html.match(star)?.[1] ?? '')[0] ?? [];
  const [youX = NaN, youY = NaN] = stage.you;
  const middle = (axis: 0 | 1) => {
    const values = points.map((p) => p[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  // You stand 22 px in front of the compass's middle.
  expect(Math.abs(youX - middle(0))).toBeLessThan(5);
  expect(Math.abs(youY - middle(1) - 22)).toBeLessThan(5);
});

// It comes with every page, before the app: draw.py orders the strokes to pack small (8.6 kB before).
it('stays small on the way to the player (#1620)', () => {
  expect(brotliCompressSync(html).length).toBeLessThan(8200);
});
