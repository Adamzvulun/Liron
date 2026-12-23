// What the corner view shows and how the figure gets about in it (ADR 0069): the view is the
// SVG's own viewBox, moved after the figure, so the room never becomes a layer of its own.
import type { Cell } from '../path.ts';
import type { Pt } from '../projection.ts';

/** The height of the stage a screen shows, so the figure is about a fifth of it. */
export const VIEW_HEIGHT = 1000;
/** Squares a second, as in today's room. */
export const SPEED = 4;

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

/** A new way while walking: the step under way is finished first, so no corner is cut. */
export const afterStep = (walking: readonly Cell[], path: readonly Cell[]): readonly Cell[] =>
  walking[0] ? [walking[0], ...path] : path;

/** Walks `squares` of the way along `path` from `at`: where that ends, and what is left of it. */
export function advance(
  at: Pt,
  path: readonly Cell[],
  squares: number,
): { at: Pt; path: readonly Cell[] } {
  let [x, y] = at;
  let left = squares;
  let next = 0;
  for (let to = path[next]; to; to = path[next]) {
    const far = Math.hypot(to[0] - x, to[1] - y);
    if (far > left) {
      x += ((to[0] - x) * left) / far;
      y += ((to[1] - y) * left) / far;
      break;
    }
    [x, y] = to;
    left -= far;
    next++;
  }
  return { at: [x, y], path: path.slice(next) };
}
