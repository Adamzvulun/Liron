import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import items from '../content/core/items.json';
import { paintFigure, type FigureShapes } from '../src/core/avatar/figure';
import {
  BUILDS,
  DEFAULT_LOOK,
  GEAR,
  HAIRS,
  parseLook,
  parseOthersLook,
  SCARVES,
  type Look,
} from '../src/core/avatar/looks';

// The five rare things to wear (#1955).
const RARE = [
  ['thobe', 'torso'],
  ['star-coat', 'torso'],
  ['field-radio', 'back'],
  ['parasol', 'hand'],
  ['inlaid-drum', 'hand'],
] as const;

const written = join(import.meta.dirname, '../src/core/avatar');
const read = (name: string) => JSON.parse(readFileSync(join(written, `${name}.json`), 'utf8'));
const shapes = (build: string) =>
  ({
    body: read(`parts/${build}`),
    head: read('parts/head'),
    pieces: Object.fromEntries(GEAR.map((g) => [g.id, read(`pieces/${g.id}`)])),
  }) as FigureShapes;

describe.each(RARE)('the %s', (id, slot) => {
  it('is a treasure, in the same slot as its drawing', () => {
    expect(items.items.find((i) => i.id === id)?.data).toMatchObject({ kind: 'treasure', slot });
    expect(GEAR.find((g) => g.id === id)).toMatchObject({ slot, starter: false });
  });

  it('is worn by its owner and on a friend, and taken off anyone else', () => {
    const saved = { ...DEFAULT_LOOK, gear: { [slot]: id } };
    expect(parseLook(saved, new Set([id])).gear[slot]).toBe(id);
    expect(parseOthersLook(saved).gear[slot]).toBe(id);
    expect(parseLook(saved).gear[slot]).toBeUndefined();
  });

  it('is painted from the front, the back and sitting, on every build, whatever is on the head', () => {
    const heads = [undefined, ...GEAR.filter((g) => g.slot === 'head').map((g) => g.id)];
    const missing: string[] = [];
    for (const { id: build } of BUILDS) {
      const all = shapes(build);
      for (const head of heads)
        for (const hair of HAIRS)
          for (const scarf of [undefined, SCARVES[0].id]) {
            const look: Look = {
              ...DEFAULT_LOOK,
              build,
              hair: hair.id,
              scarf,
              gear: { head, [slot]: id },
            };
            for (const at of [{}, { side: 'back' }, { sit: true }] as const)
              if (!paintFigure(look, all, at).includes(`data-wear="${id}"`))
                missing.push(`${build} ${head} ${hair.id} ${scarf} ${JSON.stringify(at)}`);
          }
    }
    expect(missing).toEqual([]);
  });
});

describe('the thobe and the star coat', () => {
  it.each(['thobe', 'star-coat'])('the %s takes no dye', (torso) => {
    const all = shapes('average');
    const draw = (dye?: Look['dye']) => paintFigure({ ...DEFAULT_LOOK, dye, gear: { torso } }, all);
    expect(draw('crimson-dye')).toBe(draw());
  });

  // The top bar’s and a friend’s card’s portrait is the box from y = 17 to 167 (Avatar.tsx).
  it.each(['thobe', 'star-coat'])('the %s reaches into the portrait', (id) => {
    for (const { id: build } of BUILDS) {
      const body = (read(`pieces/${id}`)[build] ?? read(`pieces/${id}`)).front.body as {
        d: string;
      }[];
      const ys = body.flatMap((s) =>
        [...s.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => 300 + 0.7 * Number(m[2])),
      );
      expect(Math.min(...ys), build).toBeLessThan(150);
    }
  });
});
