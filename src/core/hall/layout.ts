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
  /** The board with both lines, and below 700 px of height, where only the title shows. */
  board: 68,
  shortBoard: 44,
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

/** Where a place's named point lands on a screen, the picture covering it from the middle. */
export function onScreen(place: PlaceId, name: string, width: number, height: number) {
  const { wide, tall } = shapes(place);
  const picture = height >= width ? tall : wide;
  const ratio = picture.width / picture.height;
  const stage = Math.max(width, height * ratio);
  const [x, y] = share(place, picture, name);
  return { x: width / 2 + (x - 0.5) * stage, y: height / 2 + (y - 0.5) * (stage / ratio) };
}

/** The box a station's sign takes on a screen, badge included. */
export function signBox(place: PlaceId, station: string, width: number, height: number) {
  const size = width < 600 ? SIGN.phone : SIGN.wide;
  const at = onScreen(place, station, width, height);
  // Two side by side on any phone.
  const wide = width < 600 ? Math.min(size.width, width / 2 - 8) : size.width;
  const half = wide / 2;
  return {
    x: Math.min(Math.max(at.x, half + SIGN.edge), width - half - SIGN.edge) - half,
    y: at.y + size.gap - SIGN.badge,
    width: wide,
    height: SIGN.badge + (height < 700 ? SIGN.shortBoard : SIGN.board),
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
