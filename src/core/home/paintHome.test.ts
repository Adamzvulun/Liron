import { describe, expect, it } from 'vitest';
import * as house from '../city/paintHouse.ts';
import {
  FURNITURE_PIECES,
  parseLayout,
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
import { avatarScale, cellsQuad, depthAt, floorPoint, moveFloor, moveWall } from './projection.ts';

const defs = new Map<string, PieceDef>(STARTER_PIECES.map((d) => [d.id, d]));
const moved = (id: string, at: [number, number]): Layout => ({
  ...STARTER,
  pieces: STARTER.pieces.map((p) => (p.id === id ? { ...p, at } : p)),
});

describe('a piece in the bigger floor the database takes (#1016)', () => {
  const chairAt = (at: [number, number]): Layout => ({
    ...STARTER,
    pieces: [...STARTER.pieces, { id: 'home-chair', at, facing: 'left' }],
  });
  const all = new Map<string, PieceDef>(
    [...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]),
  );

  it('is read, and left out of today’s picture', () => {
    for (const at of [
      [13, 9],
      [3, 9],
      [3, 5],
      [12, 0],
      [17, 12],
    ] as [number, number][]) {
      const layout = parseLayout(chairAt(at));
      expect(layout).toEqual(chairAt(at));
      expect(paintHome(chairAt(at), all)).toBe(paintHome(STARTER, all));
      expect(homeLayers(chairAt(at), all)).toEqual(homeLayers(STARTER, all));
    }
  });

  it('is left out of today’s roof too (#1294)', () => {
    for (const at of [
      [12, 0],
      [3, 5],
      [17, 12],
    ] as [number, number][]) {
      const far: Layout = { ...ROOF_STARTER, pieces: [{ id: 'home-chair', at, facing: 'left' }] };
      expect(paintHome(far, all, {}, 'roof')).toBe(paintHome(ROOF_STARTER, all, {}, 'roof'));
      expect(homeLayers(far, all, 'roof')).toEqual(homeLayers(ROOF_STARTER, all, 'roof'));
    }
  });

  it('is left out when only part of it sticks out', () => {
    const without = STARTER.pieces.filter((p) => p.id !== 'home:desk');
    const out: Layout = {
      ...STARTER,
      pieces: [...without, { id: 'home:desk', at: [11, 0], facing: 'left' }],
    };
    expect(paintHome(out, all)).toBe(paintHome({ ...STARTER, pieces: without }, all));
  });

  it('still draws one in the last square of today’s floor', () => {
    expect(paintHome(chairAt([11, 4]), all)).not.toBe(paintHome(STARTER, all));
  });
});

describe('the room on the stage (projection.ts)', () => {
  it('lays the grid from the back wall to the front of the floor', () => {
    expect(depthAt(0)).toBe(1);
    expect(depthAt(5)).toBe(2);
    expect(floorPoint(0, 0)).toEqual([510, 720]);
    expect(floorPoint(12, 0)).toEqual([1410, 720]);
    expect(floorPoint(6, 5)).toEqual([960, 1010]);
    expect(floorPoint(0, 5)).toEqual([60, 1010]);
  });

  it('makes rows shallower toward the back', () => {
    const height = (r: number) => (cellsQuad(0, r)[3]?.[1] ?? 0) - (cellsQuad(0, r)[0]?.[1] ?? 0);
    for (let r = 1; r < 5; r++) expect(height(r)).toBeGreaterThan(height(r - 1));
  });

  it('sets a moved piece down on its new front edge, smaller farther back', () => {
    // The chest, painted standing on (1475, 960), carried to columns 6–7, rows 1–2.
    const t = moveFloor([1475, 960], [6, 1], [2, 2]);
    const [x, y] = floorPoint(7, 3);
    expect(t).toContain(`translate(${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100})`);
    const s = Number(/scale\(([\d.]+)\)/.exec(t)?.[1]);
    expect(s).toBeCloseTo(depthAt(3) / ((960 - 430) / 290), 2);
    expect(t).not.toContain('scale(-1 1)');
    // Across the middle of the room it is mirrored.
    expect(moveFloor([1475, 960], [1, 3], [2, 2])).toContain('scale(-1 1)');
    expect(moveWall(530, 530)).toBe('');
    expect(moveWall(530, 640)).toBe('translate(110 0)');
  });

  it('draws the avatar larger at the front', () => {
    expect(avatarScale(0)).toBe(1.22);
    expect(avatarScale(4)).toBe(1.72);
  });
});

describe('paintHome (task 7.1)', () => {
  it('draws the starter room exactly as painted: every piece in place, none moved', () => {
    const svg = paintHome(STARTER, defs);
    for (const paint of [
      house.bed,
      house.rug,
      house.desk,
      house.chest,
      house.pictureOverTheBed,
      house.lantern,
      house.shelf,
      house.letterbox,
    ])
      expect(svg).toContain(paint());
    // The starter cupboard now stands in column 14, past this view’s floor.
    expect(svg).not.toContain(house.cupboard());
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

  it('shows the grid, the wall slots and the marks only in Decorate', () => {
    const cells = (svg: string) => (svg.match(/<path d="M[^"]*Z"\/>/g) ?? []).length;
    expect(cells(paintHome(STARTER, defs, { grid: true })) - cells(paintHome(STARTER, defs))).toBe(
      60,
    );
    expect(paintHome(STARTER, defs, { grid: true })).toContain('stroke-dasharray="8 6"');
    expect(
      paintHome(STARTER, defs, {
        marks: [
          {
            cells: [
              [5, 1],
              [6, 1],
            ],
            tone: 'no',
          },
        ],
      }),
    ).toContain('#E0655A');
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
