import type { CSSProperties } from 'react';
import places from '../../assets/places/places.json';
import type { PlaceId } from '../places/pictures.ts';

/**
 * Where a hall's signs stand (#1002), in CSS px at the usual text size. hall-frame.css gets these
 * numbers from here and repeats the arithmetic, so a test of these boxes is a test of the screen.
 */
export const SIGN = {
  /** `gap` is from the station's point down to the board. An upright phone (PHONE) has no signs. */
  wide: { width: 230, gap: 34 },
  /** The round badge over the board. */
  badge: 38,
  /** The board with both lines. */
  board: 68,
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
  // An upright phone has one row on top and a bar of up to three lines (#1295, measured at
  // 360 wide). Under 360 wide it has the shelf, not this picture.
  return { top: 52, bottom: 106 };
}

/**
 * Where the hall stops being one fixed screen and becomes a page that scrolls (WCAG 1.4.4, 1.4.10,
 * 2.4.11). In `em`, so it follows zoom and the browser's text size. Measured on three rooms
 * (hall-frame.spec.ts keeps only the smallest phone and an iPhone with the browser's bars):
 * - below 40em of height (640 px) the lower signs reach the next step's bar;
 * - under 20em of width (320 px) two signs don't fit side by side;
 * - a tablet or small window with larger text (30 to 65em wide, under 46em high) has taller bars;
 * - a window nearly square gets the tall picture so wide that signs and bars meet.
 * A 1280 × 720 and a 1366 × 657 window keep the picture. An upright phone never flows (PHONE).
 */
export const FLOW = [
  '(max-height: 39.9em)',
  '(max-width: 19.9em)',
  '(min-width: 30em) and (max-width: 65em) and (max-height: 45.9em)',
  '(min-aspect-ratio: 19/25) and (max-aspect-ratio: 1/1)',
].join(', ');
/**
 * An upright phone (#1295): the things in the picture are the buttons, a name tag under each. A
 * nearly square window is not one, and keeps FLOW's page.
 */
export const PHONE = '(max-width: 599px) and (max-aspect-ratio: 19/25)';
/**
 * On a phone, where the tags don't fit (under 360 px wide or 528 px high, at the usual text size):
 * the stations stand in a shelf under the room. In `em`, so larger text gets it too.
 */
export const SHELF = '(max-width: 22.4em), (max-height: 32.9em)';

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
  /** A tall picture's drawn things: left, top, right, bottom. */
  boxes?: Record<string, number[]>;
}

/**
 * A phone's room (#1295), in the tall picture's px: where your figure's feet stand, and the area to
 * tap where that isn't the thing's box (a name borrows another box's). Set by hand, so here:
 * art/draw.py rewrites a place's whole entry in places.json.
 */
const BY_HAND: Partial<
  Record<
    PlaceId,
    { you: Point; taps?: Record<string, number[] | string>; points?: Record<string, Point[]> }
  >
> = {
  court: {
    you: [398, 1186],
    taps: {
      fountain: [575, 561, 777, 784],
      gate: [289, 418, 491, 660],
      slate: [70, 579, 206, 774],
      // Lower than its cards, so that its name tag clears your feet on a short phone.
      pairs: [430, 1106, 546, 1210],
    },
    // Pairs' cards are laid in code (#1914), and the well's sign makes room for Pairs' own.
    points: {
      well: [
        [1650, 769],
        [655, 1090],
      ],
      pairs: [
        [1317, 770],
        [400, 1181],
      ],
      pairsCards: [
        [1317, 728],
        [502, 1138],
      ],
    },
  },
  common: { you: [398, 1112] },
  // Pairs' cards are laid on the floor in code, not drawn into the picture, so its sign's point
  // and theirs are named here, in the wide and the tall picture (#1913).
  ground: {
    you: [370, 1086],
    taps: { gate: 'gateway', pairs: [356, 1092, 478, 1161] },
    points: {
      pairs: [
        [960, 770],
        [395, 1176],
      ],
      pairsCards: [
        [960, 722],
        [408, 1124],
      ],
    },
  },
  lamp: { you: [330, 1190] },
};

/** The two pictures a place is drawn as; one without a tall one uses its wide one everywhere. */
export function shapes(place: PlaceId) {
  const all = places[place].pictures as unknown as Picture[];
  const wide = all.find((p) => p.width > p.height) ?? (all[0] as Picture);
  return { wide, tall: all.find((p) => p.height > p.width) ?? wide };
}

/** A named point of a picture, as shares of its width and height. */
function share(place: PlaceId, picture: Picture, name: string): Point {
  const byHand = BY_HAND[place]?.points?.[name]?.[picture.width > picture.height ? 0 : 1];
  const [x, y] = byHand ?? picture.stations[name] ?? [];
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
  const size = SIGN.wide;
  const at = onScreen(place, station, width, height);
  let wide: number = size.width;
  if (height < width) {
    const picture = shapes(place).wide;
    const stage = stageWidth(picture.width / picture.height, width, height);
    wide = Math.min(wide, SIGN.ofStage * stage, SIGN.ofScreen * width);
  }
  const half = wide / 2;
  return {
    x: Math.min(Math.max(at.x, half + SIGN.edge), width - half - SIGN.edge) - half,
    y: at.y + size.gap - SIGN.badge,
    width: wide,
    height: SIGN.badge + SIGN.board,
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

/** A station's thing in the tall picture, in its px. One without a drawn thing is its point. */
function thing(place: PlaceId, station: string): [number, number, number, number] {
  const { tall } = shapes(place);
  const tap = BY_HAND[place]?.taps?.[station] ?? station;
  const box = typeof tap === 'string' ? tall.boxes?.[tap] : tap;
  if (box) return box as [number, number, number, number];
  const [x, y] = share(place, tall, station);
  return [x * tall.width, y * tall.height, x * tall.width, y * tall.height];
}

/** For a phone's station button: its thing's sides, as shares of the tall picture. */
export function thingStyle(place: PlaceId, station: string): CSSProperties {
  const { width, height } = shapes(place).tall;
  const [l, t, r, b] = thing(place, station);
  return {
    '--l': l / width,
    '--t': t / height,
    '--r': r / width,
    '--b': b / height,
  } as CSSProperties;
}

/** Your figure's height in a tall picture's px. */
const YOU_TALL = 196;

/** Where your figure stands in a phone's room, and how big, as shares of the picture's width. */
export function youSpot(place: PlaceId) {
  const { tall } = shapes(place);
  const [x, y] = BY_HAND[place]?.you ?? [tall.width / 2, tall.height * 0.7];
  return { x: x / tall.width, y: y / tall.height, tall: YOU_TALL / tall.width };
}

/**
 * The square piece of the tall picture that shows a station's thing on the shelf, as multiples of
 * the small picture's side: the whole picture's width, and how far it is moved. None without a
 * drawn thing.
 */
export function crop(place: PlaceId, station: string) {
  const [l, t, r, b] = thing(place, station);
  if (l === r) return null;
  const side = Math.min(Math.max(r - l, b - t), 230);
  return {
    size: shapes(place).tall.width / side,
    x: ((l + r) / 2 - side / 2) / side,
    y: ((t + b) / 2 - side / 2) / side,
  };
}
