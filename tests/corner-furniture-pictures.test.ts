import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import home from '../content/core/home.json';
import { HALF_H, HALF_W } from '../src/core/home/corner/grid.ts';
import { GRAND_IDS } from '../src/core/home/layouts.fixture.ts';

// The corner view's furniture (#1017): every script in art/corner/pieces/ has its pictures, drawn
// from the scripts as they are (as tests/corner-pictures.test.ts holds the walls' and floor's).
const art = join(import.meta.dirname, '../art');
const scripts = join(art, 'corner/pieces');
const pictures = join(import.meta.dirname, '../src/assets/corner/pieces');

// Empty when the folder is missing, so the first test fails on its assertion, not at collection.
const inScripts = existsSync(scripts) ? readdirSync(scripts) : [];
const names = inScripts
  .filter((f) => f.endsWith('.py') && !f.startsWith('_'))
  .map((f) => f.slice(0, -3));
const helpers = inScripts.filter((f) => f.startsWith('_') && f.endsWith('.py')).sort();

const pieces = new Map(
  home.items
    .filter((i) => i.type === 'home-piece' || i.type === 'home-furniture')
    .map((i) => [
      i.id.replace(':', '-'),
      i.data as { place?: string; size?: number[]; turns?: string[] },
    ]),
);

type Listing = {
  states: string[];
  size?: number[];
  views: Record<string, { file: string; box: [number, number, number, number] }>;
  hash: string;
};
const listing = (name: string): Listing => {
  const file = join(pictures, `${name}.json`);
  expect(existsSync(file), `draw it: art/corner/pieces/_make.py ${name}`).toBe(true);
  return JSON.parse(readFileSync(file, 'utf8')) as Listing;
};

/** The pieces with a second picture, and its state. */
const STATES: Record<string, string[]> = {
  'home-lantern': ['lit'],
  'home-lamp-tree': ['lit'],
  'home-letterbox': ['mail'],
  'home-shelf': ['trophies'],
};

/** Stage units a floor picture may pass its squares by, left, right and below: the ink line and a lip. */
const OVER = 10;

describe("the corner view's furniture (#1017)", () => {
  it('draws each of the grand pieces (#1908)', () => {
    expect(names).toEqual(expect.arrayContaining(GRAND_IDS));
  });

  it('has a script for every piece', () => {
    expect([...pieces.keys()].filter((id) => !names.includes(id))).toEqual([]);
  });

  describe.each(names)('%s', (name) => {
    it('was drawn from the scripts as they are', () => {
      const hash = createHash('sha256');
      for (const file of [
        'ink.py',
        'toon.py',
        ...helpers.map((f) => `corner/pieces/${f}`),
        `corner/pieces/${name}.py`,
      ])
        hash
          .update(`${file}\0`)
          .update(readFileSync(join(art, file)))
          .update('\0');
      expect(listing(name).hash, `redraw it: art/corner/pieces/_make.py ${name}`).toBe(
        hash.digest('hex'),
      );
    });

    it('has every way it can face, in every state', () => {
      const piece = pieces.get(name);
      expect(piece, `no piece in home.json is called ${name}`).toBeDefined();
      const ways = piece?.place === 'wall' ? ['left', 'right'] : ['room', ...(piece?.turns ?? [])];
      const { states, views } = listing(name);
      expect(states).toEqual(STATES[name] ?? []);
      const wanted = ways.flatMap((w) => [w, ...states.map((s) => `${w}.${s}`)]);
      expect(Object.keys(views).sort()).toEqual(wanted.sort());
      for (const { file } of Object.values(views))
        expect(existsSync(join(pictures, file)), file).toBe(true);
    });

    it('was drawn at the size it has now', () => {
      expect(listing(name).size, `redraw it: art/corner/pieces/_make.py ${name}`).toEqual(
        pieces.get(name)?.size,
      );
    });

    it('stays in its squares’ space, if it stands on the floor', () => {
      const piece = pieces.get(name);
      if (piece?.place === 'wall') return;
      const [w = 0, d = 0] = piece?.size ?? [];
      // From the back corner of its squares: their diamond's left, right and lowest points.
      for (const [way, { box }] of Object.entries(listing(name).views)) {
        const [x, y, width, height] = box;
        expect(x, `${way}: left`).toBeGreaterThanOrEqual(-d * HALF_W - OVER);
        expect(x + width, `${way}: right`).toBeLessThanOrEqual(w * HALF_W + OVER);
        expect(y + height, `${way}: below`).toBeLessThanOrEqual((w + d) * HALF_H + OVER);
      }
    });
  });
});
