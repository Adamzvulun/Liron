// What the corner view shows (ADR 0069): the view is the SVG's own viewBox, moved after the
// figure, so the room never becomes a layer of its own.
import type { Pt } from './grid.ts';

/** The least and the most of the stage's height a screen shows. */
export const VIEW_HEIGHT = 1000;
const MOST_HEIGHT = 1250;

export type Box = readonly [x: number, y: number, width: number, height: number];

/** An upright phone's one distance (#1473), in stage px to a screen px: 1,100 across 390 px. */
export const UPRIGHT = 1100 / 390;

/**
 * The height that view shows on a screen of `width` × `height`: farther than `UPRIGHT` only where
 * `room` wouldn't otherwise fit between the buttons at `top` and `bottom` (screen px), and never
 * farther than its whole width. Where they take nearly all the screen, as if they left 30%.
 */
export function uprightHeight(
  room: Box,
  width: number,
  height: number,
  { top = 0, bottom = 0 } = {},
) {
  const space = Math.max(height - top - bottom, 0.3 * height);
  return height * Math.min(Math.max(UPRIGHT, room[3] / space), room[2] / width);
}

// Along one side: a room smaller than the view sits in its middle, else the view follows the
// focus and stops at the room's edges.
const along = (focus: number, view: number, start: number, size: number) =>
  view >= size
    ? start - (view - size) / 2
    : Math.min(Math.max(focus - view / 2, start), start + size - view);

/**
 * The viewBox for a screen of `width` × `height`, following `focus`, over the room in `room`.
 * `top` and `bottom` are screen px the buttons lie over: the focus is kept between them.
 * `fill`: nothing beside or below the room is ever shown, so a screen too wide shows less of its
 * height instead (the roof, whose picture is cut off there). Above it the view passes by what the
 * buttons cover, as the room's does: the caller paints the sky there. It can't pass the bottom,
 * so where the buttons there are tall it steps back less: `floorEnd`, the floor's lowest point,
 * stays above them. `kept` is what they cover with the gold button's place counted whether or not
 * it shows, so the scale doesn't change at each walk to and from a piece.
 */
export function viewBoxFor(
  focus: Pt,
  width: number,
  height: number,
  room: Box,
  { top = 0, bottom = 0, kept = 0, fill = false, floorEnd = NaN, shows = 0 } = {},
): Box {
  const sized = width > 0 && height > 0;
  const aspect = sized ? width / height : 16 / 9;
  // A step back (#1294), but never more than 2 stage px to a screen px, so a square stays a
  // finger high: a short screen, such as a phone on its side, keeps the nearer view.
  const under = Math.max(bottom, kept);
  const clear =
    fill && under > 0 && floorEnd ? ((room[1] + room[3] - floorEnd) * height) / under : Infinity;
  // `shows` asks for a height of its own.
  const step = shows || Math.max(VIEW_HEIGHT, Math.min(MOST_HEIGHT, 2 * height, clear));
  const h = fill ? Math.min(step, room[2] / aspect, room[3]) : step;
  const w = sized ? (h * width) / height : h * aspect;
  // Stage px to a screen px; the buttons never count for more than 0.85 of the screen.
  const px = height > 0 ? Math.min(h / height, (0.85 * h) / (top + bottom)) : 0;
  const y = along(focus[1], h - (top + bottom) * px, room[1], room[3]) - top * px;
  const down = fill ? Math.min(y, room[1] + room[3] - h) : y;
  return [along(focus[0], w, room[0], room[2]), down, w, h];
}

/** The middle of what the buttons leave of a view `viewBoxFor` gave, on the stage. */
export function middleOf([x, y, w, h]: Box, height: number, { top = 0, bottom = 0 } = {}): Pt {
  const px = height > 0 ? Math.min(h / height, (0.85 * h) / (top + bottom)) : 0;
  return [x + w / 2, y + top * px + (h - (top + bottom) * px) / 2];
}
