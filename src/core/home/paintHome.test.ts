import { describe, expect, it } from 'vitest';
import * as house from '../city/paintHouse.ts';
import {
  FURNITURE_PIECES,
  ROOF,
  ROOF_STARTER,
  STARTER,
  STARTER_PIECES,
  type Facing,
  type Layout,
  type PieceDef,
} from './layout.ts';
import { chair } from './paintFurniture.ts';
import { homeLayers, paintHome } from './paintHome.ts';
import { roof, roofLight } from './paintRoof.ts';
import { cellsQuad, moveFloor } from './projection.ts';

const defs = new Map<string, PieceDef>(STARTER_PIECES.map((d) => [d.id, d]));
const moved = (id: string, at: [number, number]): Layout => ({
  ...STARTER,
  pieces: STARTER.pieces.map((p) => (p.id === id ? { ...p, at } : p)),
});

describe('the room on the stage (projection.ts)', () => {
  it('makes rows shallower toward the back', () => {
    const height = (r: number) => (cellsQuad(0, r)[3]?.[1] ?? 0) - (cellsQuad(0, r)[0]?.[1] ?? 0);
    for (let r = 1; r < 5; r++) expect(height(r)).toBeGreaterThan(height(r - 1));
  });
});

describe('paintHome (task 7.1)', () => {
  it('draws the starter room exactly as painted: every piece in place, none moved', () => {
    const svg = paintHome(STARTER, defs);
    for (const paint of [
      house.bed,
      house.rug,
      house.desk,
      house.cupboard,
      house.chest,
      house.pictureOverTheBed,
      house.lantern,
      house.shelf,
      house.letterbox,
    ])
      expect(svg).toContain(paint());
    expect(svg).not.toContain('<g transform');
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('carries a moved piece, and draws nearer pieces over farther ones', () => {
    const svg = paintHome(moved('home:chest', [6, 1]), defs);
    expect(svg).toContain(`<g transform="${moveFloor([1475, 960], [6, 1], [2, 2])}">`);
    // The chest now stands behind the bed, so it comes first.
    expect(svg.indexOf(house.chest())).toBeLessThan(svg.indexOf(house.bed()));
    expect(paintHome(STARTER, defs).indexOf(house.chest())).toBeGreaterThan(
      paintHome(STARTER, defs).indexOf(house.bed()),
    );
  });

  it('puts what stands in the room among the pieces by row', () => {
    const svg = paintHome(STARTER, defs, { standing: [{ row: 0, svg: '<g id="me"/>' }] });
    // Standing at the back, the avatar is drawn behind the bed.
    expect(svg.indexOf('<g id="me"/>')).toBeLessThan(svg.indexOf(house.bed()));
  });
});

describe('a turned chair (task 8.3)', () => {
  const all = new Map<string, PieceDef>(
    [...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]),
  );
  const at = (x: number, facing: Facing): Layout => ({
    ...STARTER,
    pieces: [...STARTER.pieces, { id: 'home-chair', at: [x, 2], facing }],
  });

  it('is painted four different ways', () => {
    const ways = (['right', 'away', 'to-left', 'to-right'] as const).map((f) => chair(f));
    expect(new Set(ways).size).toBe(4);
    // Facing the room is the same chair whichever side it stands.
    expect(chair('left')).toBe(chair('right'));
  });

  it('keeps facing the way it was turned when mirrored across the middle', () => {
    // Left of the middle the chair is painted as turned; right of it, mirrored, the side turns
    // swap, so a chair turned to the left still looks left.
    expect(paintHome(at(2, 'to-left'), all)).toContain(chair('to-left'));
    expect(paintHome(at(9, 'to-left'), all)).toContain(chair('to-right'));
    expect(paintHome(at(9, 'away'), all)).toContain(chair('away'));
    expect(paintHome(at(9, 'left'), all)).toContain(chair());
  });
});

describe('the roof (task 8.4)', () => {
  const all = new Map<string, PieceDef>(
    [...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]),
  );

  it('is painted behind what stands on it, under the evening light, with no lantern glow', () => {
    const layout: Layout = {
      ...ROOF_STARTER,
      pieces: [{ id: 'home-chair', at: [6, 2], facing: 'away' }],
    };
    const svg = paintHome(layout, all, {}, 'roof');
    expect(svg).toContain(roof(ROOF.door));
    expect(svg).toContain(chair('away'));
    expect(svg).toContain(roofLight());
    expect(svg).not.toContain(house.windowToTheSquare());
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    const layers = homeLayers(layout, all, 'roof');
    expect(layers.back).toContain(roof(ROOF.door));
    expect(layers.glow).toBe('');
  });
});
