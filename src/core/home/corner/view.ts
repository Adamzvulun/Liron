// What the corner view shows (ADR 0069): the view is the SVG's own viewBox, moved after the
// figure, so the room never becomes a layer of its own.
import type { Pt } from '../projection.ts';

/** The height of the stage a screen shows, so the figure is about a fifth of it. */
export const VIEW_HEIGHT = 1000;

export type Box = readonly [x: number, y: number, width: number, height: number];

// Along one side: a room smaller than the view sits in its middle, else the view follows the
// focus and stops at the room's edges.
const along = (focus: number, view: number, start: number, size: number) =>
  view >= size
    ? start - (view - size) / 2
    : Math.min(Math.max(focus - view / 2, start), start + size - view);

/** The viewBox for a screen of `width` × `height`, following `focus`, over the room in `room`. */
export function viewBoxFor(focus: Pt, width: number, height: number, room: Box): Box {
  const h = VIEW_HEIGHT;
  const w = width > 0 && height > 0 ? (h * width) / height : (h * 16) / 9;
  return [along(focus[0], w, room[0], room[2]), along(focus[1], h, room[1], room[3]), w, h];
}
