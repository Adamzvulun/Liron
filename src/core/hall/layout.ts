import type { CSSProperties } from 'react';
import places from '../../assets/places/places.json';
import type { PlaceId } from '../places/pictures.ts';

/**
 * Where a hall's signs stand (#1002), in CSS px at the usual text size. hall-frame.css gets these
 * numbers from here and repeats the arithmetic, so a test of these boxes is a test of the screen.
 */
export const SIGN = {
  /** 600 px wide and up, and below that. `gap` is from the station's point down to the board. */
  wide: { width: 230, gap: 34 },
  phone: { width: 168, gap: 20 },
  /** The round badge over the board. */
  badge: 38,
  /** The board with both lines, and below 720 px of height, where only the title shows. */
  board: 68,
  shortBoard: 44,
  /** A wide picture's signs are no wider than these shares of the picture and of the screen, so
   *  neighbors stay apart on a low or narrow window. */
  ofStage: 0.168,
  ofScreen: 0.195,
  /** The closest a sign comes to the screen's side. */
  edge: 5,
} as const;

/**
 * What the frame's bars cover, measured from the screen's top and bottom: no sign, lamp or other
 * thing to see belongs there. Measured with a next step of about 80 characters; the bar grows with
 * its words, so a longer one covers more.
 */
export function clearArea(width: number) {
  if (width >= 600) return { top: 76, bottom: 104 };
  return { top: 117, bottom: width < 412 ? 142 : 114 };
}

/**
 * Where the hall stops being one fixed screen and becomes a page that scrolls (WCAG 1.4.4, 1.4.10,
 * 2.4.11). In `em`, so it follows zoom and the browser's text size. Measured on three rooms
 * (hall-frame.spec.ts):
 * - below 40em of height (640 px) the lower signs reach the next step's bar;
 * - under 20em of width (320 px) two signs don't fit side by side;
 * - a tablet or small window with larger text (30 to 65em wide, under 46em high) has taller bars;
 * - a window nearly square gets the tall picture so wide that signs and bars meet.
 * A phone from 360 × 640 up, a 1280 × 720 and a 1366 × 657 window keep the picture.
 */
export const FLOW = [
  '(max-height: 39.9em)',
  '(max-width: 19.9em)',
  '(min-width: 30em) and (max-width: 65em) and (max-height: 45.9em)',
  '(min-aspect-ratio: 19/25) and (max-aspect-ratio: 1/1)',
].join(', ');
/** Below this the way back and the rank share a row, with the switch under them. */
export const STACK = '(max-width: 599px)';

/**
 * How far from a picture's middle its farthest lamp reaches, as a share of the picture: sideways in
 * a wide one, upward in a tall one (the ground floor's lamp1 and lamp9, with half a lamp).
 */
export const REACH = { side: 0.463, up: 0.246 };

/**
 * How wide a picture is drawn on a screen: it covers it, but is never cut past its farthest lamp. A
 * wide one is never cut at top or bottom, and at its sides only that far; a tall one, never so far
 * that a lamp slips under the top bar. Where it then falls short, the place's ground color shows.
 */
export function stageWidth(ratio: number, width: number, height: number) {
  if (height < width) return Math.min(height * ratio, (width * 0.5) / REACH.side);
  const lamps = ((height / 2 - clearArea(width).top) / REACH.up) * ratio;
  return Math.min(Math.max(width, height * ratio), lamps);
}

type Point = [x: number, y: number];
interface Picture {
  width: number;
  height: number;
  stations: Record<string, number[]>;
}

/** The two pictures a place is drawn as; one without a tall one uses its wide one everywhere. */
export function shapes(place: PlaceId) {
  const all: Picture[] = places[place].pictures;
  const wide = all.find((p) => p.width > p.height) ?? (all[0] as Picture);
  return { wide, tall: all.find((p) => p.height > p.width) ?? wide };
}

/** A named point of a picture, as shares of its width and height. */
function share(place: PlaceId, picture: Picture, name: string): Point {
  const [x, y] = picture.stations[name] ?? [];
  if (x === undefined || y === undefined)
    throw new Error(`places.json has no "${name}" in ${place} (${picture.width} wide)`);
  return [x / picture.width, y / picture.height];
}

/** Where a place's named point lands on a screen, the picture drawn from the middle. */
export function onScreen(place: PlaceId, name: string, width: number, height: number) {
  const { wide, tall } = shapes(place);
  const picture = height >= width ? tall : wide;
  const ratio = picture.width / picture.height;
  const stage = stageWidth(ratio, width, height);
  const [x, y] = share(place, picture, name);
  return { x: width / 2 + (x - 0.5) * stage, y: height / 2 + (y - 0.5) * (stage / ratio) };
}

/** The box a station's sign takes on a screen, badge included. */
export function signBox(place: PlaceId, station: string, width: number, height: number) {
  const size = width < 600 ? SIGN.phone : SIGN.wide;
  const at = onScreen(place, station, width, height);
  // Two side by side on any phone.
  let wide: number = size.width;
  if (width < 600) wide = Math.min(wide, width / 2 - 8);
  else if (height < width) {
    const picture = shapes(place).wide;
    const stage = stageWidth(picture.width / picture.height, width, height);
    wide = Math.min(wide, SIGN.ofStage * stage, SIGN.ofScreen * width);
  }
  const half = wide / 2;
  return {
    x: Math.min(Math.max(at.x, half + SIGN.edge), width - half - SIGN.edge) - half,
    y: at.y + size.gap - SIGN.badge,
    width: wide,
    height: SIGN.badge + (height < 720 ? SIGN.shortBoard : SIGN.board),
  };
}

/**
 * For `className="hall-spot"`: puts anything a hall adds to a room (a lamp, a lit milestone) on a
 * named point of its picture, centered there.
 */
export function spotStyle(place: PlaceId, name: string): CSSProperties {
  const { wide, tall } = shapes(place);
  const [x, y] = share(place, wide, name);
  const [tx, ty] = share(place, tall, name);
  return { '--fx': x, '--fy': y, '--tfx': tx, '--tfy': ty } as CSSProperties;
}
