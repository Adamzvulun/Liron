import { clearArea, onScreen, shapes, stageWidth } from '../src/core/hall/layout.ts';
import type { PlaceId } from '../src/core/places/pictures.ts';

// What a room's layout test measures on a screen (inn-rooms.test.ts, places-tower.test.ts).

export interface Box {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
export const clashes = (some: Box[], others: Box[]) =>
  some.flatMap((a) =>
    others.filter((b) => b !== a && overlaps(a, b)).map((b) => `${a.name} on ${b.name}`),
  );
/** Off the screen, or under the frame's bars. */
export const outside = (boxes: Box[], width: number, height: number) => {
  const { top, bottom } = clearArea(width);
  return boxes
    .filter(
      (b) => b.x < 0 || b.x + b.width > width || b.y < top || b.y + b.height > height - bottom,
    )
    .map((b) => b.name);
};

/** A thing's `[left, top, right, bottom]` in the picture a screen gets, moved as its point is. */
export function boxOnScreen(
  place: PlaceId,
  name: string,
  box: number[],
  point: number[],
  width: number,
  height: number,
): Box {
  const { wide, tall } = shapes(place);
  const picture = height >= width ? tall : wide;
  const scale = stageWidth(picture.width / picture.height, width, height) / picture.width;
  const [left = NaN, top = NaN, right = NaN, bottom = NaN] = box;
  const [x = NaN, y = NaN] = point;
  const at = onScreen(place, name, width, height);
  return {
    name,
    x: at.x + (left - x) * scale,
    y: at.y + (top - y) * scale,
    width: (right - left) * scale,
    height: (bottom - top) * scale,
  };
}

/** The share of a thing that lies under a sign. */
export function covered(thing: Box, sign: Box) {
  const across = Math.min(thing.x + thing.width, sign.x + sign.width) - Math.max(thing.x, sign.x);
  const down = Math.min(thing.y + thing.height, sign.y + sign.height) - Math.max(thing.y, sign.y);
  return (Math.max(0, across) * Math.max(0, down)) / (thing.width * thing.height);
}

/** As much of another station's thing as a sign may hide. */
export const SLIVER = 0.05;
