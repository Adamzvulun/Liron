import { describe, expect, it } from 'vitest';
import { STARTER } from '../layout.ts';
import { roomScene } from './pictures.ts';
import { wallPoint } from './walls.ts';

describe('a saved room in the corner view (#1015)', () => {
  it('lays its floor and walls, and the light where the lantern hangs', () => {
    const scene = roomScene({ ...STARTER, wallpaper: 'zellige', floor: 'flagstone' });
    expect(scene.walls).toContain('walls-zellige');
    expect(scene.floor).toContain('floor-flagstone');
    expect(scene.light).toEqual(wallPoint(1));
  });

  it('shows the plain room for a style it doesn’t draw', () => {
    const scene = roomScene({ ...STARTER, wallpaper: 'x', floor: 'y' });
    expect(scene.walls).toContain('walls-plaster');
    expect(scene.floor).toContain('floor-planks');
  });

  it('has no light without a lantern', () => {
    expect(roomScene({ ...STARTER, pieces: [] }).light).toBeNull();
  });
});
