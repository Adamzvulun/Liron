// The two rooms the corner view shows (#1027): what differs between the house and the roof.
import { ROOMS, type Room, type RoomId } from '../layout.ts';
import type { Cell } from '../path.ts';
import { GRIDS, HALF_H, type Grid } from './grid.ts';
import { FLOOR_OUTLINE, ROOM_BOX, ROOM_OUTLINE, ROOM_SPAN, type roomScene } from './pictures.ts';
import { ROOF_BOX, ROOF_FLOOR_OUTLINE, ROOF_PICTURE, ROOF_TALL } from './roof.ts';
import type { Box } from './view.ts';

export interface Place {
  grid: Grid;
  door: Cell;
  /** What of the stage its pictures cover. */
  box: Box;
  /** One picture for an upright phone, in place of `backs`, on a box of its own (#1473). */
  tall?: { href: string; box: Box; sky: string };
  /** What Decorate fits to the screen and opens on. */
  span: Box;
  /** Whether the view must never show past `box`'s sides and bottom (view.ts). */
  fill: boolean;
  /** Painted above `box`, where the view may go: the color of its top edge. */
  sky?: string;
  /** The pictures under everything, back to front. */
  backs: (scene: ReturnType<typeof roomScene>) => string[];
  /** The floor alone: the pieces' shadows stay on it. */
  floor: string;
  /** What the lamp's light keeps inside; null under the open sky. */
  outline: string | null;
  /** What the view calls it: “Your room”, “the roof’s pictures”. */
  word: 'room' | 'roof';
  /** The floor’s rules while decorating (decorate.ts), and what Decorate is headed. */
  room: Room;
  title: string;
}

const [spanX, spanY, spanW, spanH] = ROOM_SPAN;

export const PLACES: Readonly<Record<RoomId, Place>> = {
  home: {
    grid: GRIDS.home,
    door: ROOMS.home.door,
    box: ROOM_BOX,
    // All of it: the walls, the floor and the slab under the floor.
    span: ROOM_BOX,
    fill: false,
    backs: (scene) => [scene.floor, scene.walls],
    floor: FLOOR_OUTLINE,
    outline: ROOM_OUTLINE,
    word: 'room',
    room: ROOMS.home,
    title: 'Your House',
  },
  roof: {
    grid: GRIDS.roof,
    door: ROOMS.roof.door,
    box: ROOF_BOX,
    // The walls' span, which the floor shares, and in front the slabs outside the grid (roof.py's
    // MARGIN, .6 of a square); the sky and the city are past it.
    span: [spanX, spanY, spanW, spanH + 0.6 * 2 * HALF_H],
    fill: true,
    sky: '#5f3448',
    backs: () => [ROOF_PICTURE],
    tall: ROOF_TALL,
    floor: ROOF_FLOOR_OUTLINE,
    outline: null,
    word: 'roof',
    room: ROOMS.roof,
    title: 'Your roof',
  },
};
