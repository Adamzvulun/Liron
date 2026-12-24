import { describe, expect, it } from 'vitest';
import { everyRow } from '../everyRow.fixture.ts';
import * as house from './paintHouse.ts';
import { HOUSE_STAGE, paintHouse } from './paintHouse.ts';
import { MARKET_STAGE, paintMarket } from './paintMarket.ts';

const WIDE = { width: 1920, height: 1080 };
// Each painted scene of the city: its painter, its stage, that stage's size and what it must hold.
const SCENES = [
  // The room in Your House (roadmap A2).
  ['House', paintHouse, HOUSE_STAGE, WIDE, ['<defs>', 'hs-pane']],
  // The bazaar lane behind the Market (roadmap A3).
  ['Market', paintMarket, MARKET_STAGE, WIDE, ['<defs>', 'mk-sky']],
] as const;

// The home is drawn from these pieces (task 7.1, the-home.md §3).
const PIECES = {
  bed: house.bed,
  rug: house.rug,
  desk: house.desk,
  cupboard: house.cupboard,
  chest: house.chest,
  picture: house.pictureOverTheBed,
  lantern: house.lantern,
  shelf: house.shelf,
  letterbox: house.letterbox,
};

describe('the painted scenes of the city', () => {
  it('paints each scene the same every time', () =>
    everyRow(
      SCENES,
      ([name]) => name,
      ([, paint], name) => {
        expect.soft(paint(), name).toBe(paint());
      },
    ));

  it('paints each whole scene for its stage, with no unfinished numbers', () =>
    everyRow(
      SCENES,
      ([name]) => name,
      ([, paint, stage, size, marks], name) => {
        const svg = paint();
        expect.soft(stage, name).toEqual(size);
        for (const mark of marks) expect.soft(svg, name).toContain(mark);
        expect.soft(svg, name).not.toMatch(/NaN|undefined|Infinity/);
      },
    ));

  it('paints each piece of the house as one finished piece', () =>
    everyRow(
      Object.entries(PIECES),
      ([name]) => name,
      ([, paint], name) => {
        const svg = paint();
        expect.soft(svg, name).toBe(paint());
        expect.soft(svg.length, name).toBeGreaterThan(100);
        expect.soft(svg, name).not.toMatch(/NaN|undefined|Infinity/);
        expect.soft(svg, name).not.toContain('<defs>');
        // Every element is closed, so the piece can be wrapped in a <g> and moved.
        expect
          .soft(svg.match(/<[a-z]+[\s>]/g)?.length, name)
          .toBe((svg.match(/\/>/g)?.length ?? 0) + (svg.match(/<\/[a-z]+>/g)?.length ?? 0));
      },
    ));
});
