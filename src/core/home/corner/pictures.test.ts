import { describe, expect, it } from 'vitest';
import { STARTER } from '../layout.ts';
import { roomScene } from './pictures.ts';
import { wallPoint } from './walls.ts';

describe('a saved room in the corner view (#1015)', () => {
  it('lays its floor and walls, and the light where the lantern hangs', () => {
    expect(roomScene({ ...STARTER, wallpaper: 'zellige', floor: 'flagstone' })).toEqual({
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
