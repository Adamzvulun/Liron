// The corner view's pictures (art/corner/draw.py): the walls for each wallpaper, the floor for
// each floor style, and the lamp's light.
import listing from '../../../assets/corner/corner.json';
import { isFloor, type Layout } from '../layout.ts';
import { COLS, floorPoint, ROWS } from './grid.ts';
import type { Box } from './view.ts';
import { wallPoint } from './walls.ts';

const files = import.meta.glob<string>('../../../assets/corner/*.avif', {
  eager: true,
  query: '?url',
  import: 'default',
});
// tests/corner-pictures.test.ts holds every listed file to exist.
const url = (file: string) => files[`../../../assets/corner/${file}`] ?? '';
const pick = (list: Record<string, string>, id: string, plain: string) =>
  url(list[id] ?? list[plain] ?? '');

/** What of the stage the walls' and the floor's pictures cover. */
export const ROOM_BOX = listing.box as unknown as Box;
export const GLOW = url(listing.glow);

// The walls' pictures reach this far above the floor, and this many squares out behind it: the
// height and the depth of their top trim (art/corner/draw.py).
const TOP = 262;
const BEHIND = 0.46;
const corner = (col: number, row: number, up = 0) => {
  const [x, y] = floorPoint(col, row);
  return `${x},${y - up}`;
};
/** The walls and the floor as one shape on the stage, which the lamp's light keeps inside. */
export const ROOM_OUTLINE = [
  corner(-BEHIND, ROWS, TOP),
  corner(-BEHIND, -BEHIND, TOP),
  corner(COLS, -BEHIND, TOP),
  corner(COLS, 0),
  corner(COLS, ROWS),
  corner(0, ROWS),
].join(' ');

/**
 * A saved room as the corner view lays it: its pictures (the plain room's for a style this
 * build doesn't draw), and where the lamp's light falls, or null with no lantern hung.
 */
export function roomScene({ wallpaper, floor, pieces }: Layout) {
  const lamp = pieces.find((p) => p.id === 'home:lantern');
  return {
    walls: pick(listing.walls, wallpaper, 'plaster'),
    floor: pick(listing.floors, floor, 'planks'),
    light: lamp && !isFloor(lamp) ? wallPoint(lamp.slot) : null,
  };
}
