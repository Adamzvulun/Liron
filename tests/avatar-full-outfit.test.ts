import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { paintFigure, type FigureShapes } from '../src/core/avatar/figure';
import { BUILDS, DEFAULT_LOOK, GEAR, HAIRS, SLOTS, type Look } from '../src/core/avatar/looks';

// How heavy a fully dressed figure may be (#1039): just above the heaviest there is, 199 shapes and
// 13.2 kB with what clothes hide left out. A heavier piece means measuring the square again, eight
// friends and you at 393 × 852 at 3×.
const MOST_SHAPES = 205;
const MOST_BYTES = 13_600; // compressed

const read = (path: string) =>
  JSON.parse(readFileSync(`src/core/avatar/${path}.json`, 'utf8')) as never;

describe('a full outfit', () => {
  const shapes = {
    head: read('parts/head'),
    pieces: Object.fromEntries(GEAR.map((g) => [g.id, read(`pieces/${g.id}`)])),
  };
  const count = (svg: string) => svg.split('<path').length - 1;

  it.each(BUILDS)('stays inside the limit on the $label build', ({ id: build }) => {
    const all = { ...shapes, body: read(`parts/${build}`) } as unknown as FigureShapes;
    for (const sit of [false, true]) {
      const paint = (gear: Look['gear'], hair: Look['hair']) =>
        paintFigure({ ...DEFAULT_LOOK, build, hair, beard: 'full', gear }, all, { sit });
      const heaviest = (svgs: string[]) => svgs.reduce((a, b) => (count(b) > count(a) ? b : a));
      // The heaviest piece of each slot in turn, then the heaviest hair.
      const gear: Look['gear'] = {};
      for (const slot of SLOTS) {
        const of = GEAR.filter((g) => g.slot === slot.id);
        const worn = of.map((g) => ({ ...gear, [slot.id]: g.id }));
        const counts = worn.map((w) => count(paint(w, 'curly')));
        gear[slot.id] = of[counts.indexOf(Math.max(...counts))]?.id;
      }
      const svg = heaviest(HAIRS.map((h) => paint(gear, h.id)));
      expect(count(svg)).toBeLessThanOrEqual(MOST_SHAPES);
      expect(gzipSync(svg).length).toBeLessThanOrEqual(MOST_BYTES);
    }
  });
});
