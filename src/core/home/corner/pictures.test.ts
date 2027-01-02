import { describe, expect, it } from 'vitest';
import { STARTER, type Layout } from '../layout.ts';
import { COLS, floorPoint } from './grid.ts';
import { litBut, ROOM_OUTLINE, roomScene, walkable, withFigure, type Drawn } from './pictures.ts';
import { wallPoint } from './walls.ts';
import chest from '../../../assets/corner/pieces/home-chest.json';
import lantern from '../../../assets/corner/pieces/home-lantern.json';

describe('a saved room in the corner view (#1015)', () => {
  it('lays its floor and walls, and the light where the lantern hangs', () => {
    expect(roomScene({ ...STARTER, wallpaper: 'zellige', floor: 'flagstone' })).toMatchObject({
      walls: expect.stringContaining('walls-zellige') as string,
      floor: expect.stringContaining('floor-flagstone') as string,
      light: wallPoint(1),
    });
  });

  it('shows the plain room for a style it doesn’t draw', () => {
    expect(roomScene({ ...STARTER, wallpaper: 'x', floor: 'y' })).toMatchObject({
      walls: expect.stringContaining('walls-plaster') as string,
      floor: expect.stringContaining('floor-planks') as string,
    });
  });

  it('has no light without a lantern', () => {
    expect(roomScene({ ...STARTER, pieces: [] })).toMatchObject({ light: null });
  });
});

const room = (...pieces: Layout['pieces']): Layout => ({ ...STARTER, pieces });
const onStage = ([ax, ay]: readonly [number, number], [x = 0, y = 0, w = 0, h = 0]: number[]) => [
  ax + x,
  ay + y,
  w,
  h,
];

describe('the furniture in the corner view (#1017)', () => {
  it('puts a floor piece’s box by the back corner of its squares, with its shadow', () => {
    const [drawn] = roomScene(room({ id: 'home:chest', at: [9, 3], facing: 'left' })).standing;
    expect(drawn?.box).toEqual(onStage(floorPoint(9, 3), chest.views.room.box));
    expect(drawn?.href).toContain('home-chest.room');
    const [dx = 0, dy = 0] = chest.views.room.shadow[0] ?? [];
    const [ax, ay] = floorPoint(9, 3);
    expect(drawn?.shadow?.startsWith(`M${ax + dx},${ay + dy}L`)).toBe(true);
  });

  it('puts a wall piece’s box by its slot, on the wall the slot is on', () => {
    for (const [slot, way] of [
      [1, 'left'],
      [4, 'right'],
    ] as const) {
      const [drawn] = roomScene(room({ id: 'home:lantern', slot }), {}).hung;
      expect(drawn?.box).toEqual(onStage(wallPoint(slot) ?? [0, 0], lantern.views[way].box));
      expect(drawn?.href).toContain(`home-lantern.${way}`);
      expect(drawn?.href).not.toContain('lit');
    }
  });

  it('lights the lantern unless told otherwise, and only a lit one lights the room', () => {
    const hung = room({ id: 'home:lantern', slot: 1 });
    const lit = roomScene(hung);
    expect(lit.hung[0]?.href).toContain('home-lantern.left.lit');
    expect(lit.hung[0]?.state).toBe('lit');
    const out = roomScene(hung, {});
    expect(out.hung[0]?.state).toBeUndefined();
    expect(out.light).toBeNull();
  });

  it('lights the lamp tree, and puts out each light by itself (#1908)', () => {
    const both = room(
      { id: 'home:lantern', slot: 1 },
      { id: 'home-lamp-tree', at: [6, 6], facing: 'right' },
    );
    expect(roomScene(both).standing[0]?.href).toContain('home-lamp-tree.room.lit');
    const out = roomScene(both, litBut(new Set(['home-lamp-tree'])));
    expect(out.standing[0]?.href).toContain('home-lamp-tree.room.');
    expect(out.standing[0]?.href).not.toContain('lit');
    expect(out.hung[0]?.state).toBe('lit');
    // The wall glow is the lantern’s alone.
    expect(out.light).not.toBeNull();
    expect(roomScene(both, litBut(new Set(['home:lantern']))).light).toBeNull();
  });

  it('leaves out what it doesn’t know or can’t draw', () => {
    const scene = roomScene(
      room(
        { id: 'home:nothing', at: [0, 0], facing: 'right' },
        { id: 'home:lantern', slot: 63 },
        { id: 'home:chest', slot: 1 },
      ),
    );
    expect([...scene.hung, ...scene.standing]).toEqual([]);
  });

  it('draws what overlaps on a wall back to front, however it was saved', () => {
    // Left wall: the lower slot is farther from the back corner. Right wall: the higher one.
    for (const [back, front] of [
      [1, 0],
      [3, 4],
    ] as const) {
      const pair = [
        { id: 'home-clock', slot: back },
        { id: 'home:letterbox', slot: front },
      ];
      for (const saved of [pair, [...pair].reverse()])
        expect(roomScene(room(...saved)).hung.map((p) => p.id)).toEqual([
          'home-clock',
          'home:letterbox',
        ]);
    }
  });

  it('draws a floor piece saved with a turn it has no picture for as it stands in the room', () => {
    const [drawn] = roomScene(room({ id: 'home-bench', at: [2, 2], facing: 'away' })).standing;
    expect(drawn?.href).toContain('home-bench.room');
  });

  it('draws the figure behind a piece or in front of it by its square', () => {
    const { standing } = roomScene(room({ id: 'home:chest', at: [4, 4], facing: 'left' }));
    const order = (col: number, row: number) =>
      withFigure(standing, [col, row]).map((p) => (p === null ? 'you' : (p as Drawn).id));
    expect(order(4, 3)).toEqual(['you', 'home:chest']);
    expect(order(3, 5)).toEqual(['you', 'home:chest']);
    expect(order(4, 6)).toEqual(['home:chest', 'you']);
    expect(order(6, 4)).toEqual(['home:chest', 'you']);
  });

  it('draws the pet by its own square, and in front of the figure on a shared one', () => {
    const { standing } = roomScene(room({ id: 'home:chest', at: [4, 4], facing: 'left' }));
    const order = (pet: [number, number], petBehind?: boolean) =>
      withFigure(standing, [4, 6], pet, petBehind).map((p) =>
        p === null ? 'you' : p === 'pet' ? 'pet' : p.id,
      );
    expect(order([4, 3])).toEqual(['pet', 'home:chest', 'you']);
    expect(order([4, 6])).toEqual(['home:chest', 'you', 'pet']);
    expect(order([4, 6], true)).toEqual(['home:chest', 'pet', 'you']);
  });

  it('keeps the figure off what stands on the floor, but not off a rug', () => {
    const open = walkable(STARTER);
    expect(open(9, 3)).toBe(false);
    expect(open(10, 4)).toBe(false);
    expect(open(4, 2)).toBe(true);
    expect(open(8, 4)).toBe(true);
    expect([open(COLS - 1, 0), open(COLS, 0)]).toEqual([true, false]);
    // The far corner of the 18 × 13 floor (#1294).
    expect([open(17, 12), open(18, 12), open(17, 13)]).toEqual([true, false, false]);
  });
});

describe('the lamp light’s outline', () => {
  it('goes around the notch the two top trims leave above the back corner', () => {
    const outline = ROOM_OUTLINE.split(' ').map((p) => p.split(',').map(Number));
    // The point where the trims' outer edges would meet, straight above the back corner.
    const top = Math.min(...outline.map(([, y = 0]) => y));
    const [x] = floorPoint(0, 0);
    expect(outline.filter(([px, py = 0]) => Math.abs((px ?? 0) - x) < 1 && py <= top + 1)).toEqual(
      [],
    );
  });
});
