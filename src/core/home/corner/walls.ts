// Where the six wall places of a saved room are in the corner view (docs/game/the-home.md §3):
// the three left of the window on the left wall, the three right of it on the right wall, each
// keeping its number. The window and the door are in the walls' pictures (art/corner/draw.py).
import { ROOM, type Room } from '../layout.ts';
import type { Pt } from '../projection.ts';
import { floorPoint } from './grid.ts';

/** Each wall place by its number: the room's own (content/core/home.json). */
export const WALL_PLACES: Readonly<Record<number, Room['slots'][number]>> = Object.fromEntries(
  ROOM.slots.map((s) => [s.slot, s]),
);

/** How high on the wall a place’s middle is: 1.9 of the drawing’s units (1920 px to 21.4), seen 30° down. */
const HANGS = 1.9 * Math.cos(Math.PI / 6) * (1920 / 21.4);

/** A wall place's middle on the stage, or null for a number the room hasn't got. */
export function wallPoint(slot: number): Pt | null {
  const place = WALL_PLACES[slot];
  if (!place) return null;
  const [x, y] =
    place.wall === 'left' ? floorPoint(0, place.square + 0.5) : floorPoint(place.square + 0.5, 0);
  return [x, y - HANGS];
}
