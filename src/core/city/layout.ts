// Where things stand on the square (stage coordinates, 1920×1080), and which subject
// lives in which building. Each subject names its building (ADR 0019), so the city never
// imports a subject.
import places from '../../assets/places/places.json' with { type: 'json' };
import type { SubjectInfo } from '../subject.ts';

/** The buildings on the square that are places to go. */
export type PlaceId = 'tower' | 'caravanserai' | 'board' | 'house' | 'market';

/** What art/draw.py measured on the square's picture (#1040): outlines, paths, spots. */
export const SQUARE = places.square.stage;

export const STAGE = { width: 1920, height: 1080 } as const;

/** How many stage px an upright phone shows across (#1472). */
export const UPRIGHT_SHOWN = 1400;
/** And how many a computer and a phone on its side see, over the wide picture's `box` (#1472). */
export const WIDE_SHOWN = 2400;
/** The stage y in the middle of such a view: rooftops over the places, street under them. */
const WIDE_MIDDLE = 580;
/** A phone on its side looks a little lower, so the Notice Board stands clear of the next-step bar. */
const SHORT_MIDDLE = 660;
/** The stage y that no wide window cuts: the lowest sign’s foot and a little. */
const LOWEST_WIDE = 1060;
/** Where the compass comes down the view: low enough that a message under the top covers no sign. */
const COMPASS_AT = 0.62;
/** A short view (large text) moves the compass to keep the highest sign under the top bar and,
 * first, the lowest one above the view's foot. Screen px, then stage y. */
export const TOP_BAR = 96;
const HIGHEST = 350;
const LOWEST = 1365;
/** Screen px from the Caravanserai sign’s top down to its anchor, upright (measured). */
const SIGN_ABOVE = 77;
/** And from the top of the Arena’s “New” down to its anchor, which stands higher (#1700, measured). */
const NEW_ABOVE = 78;
/** What each picture covers, in stage coordinates: left, top, width, height. */
export const TALL_BOX = places.square.tall.box;
export const WIDE_BOX = places.square.box;

/**
 * The camera further back: `shown` stage px across, over a picture that reaches past the stage. Its
 * edges never show: a picture too short or narrow for the view is drawn a little larger. `top` says
 * where the stage's top edge would best lie in the view.
 */
export function stepBack(
  width: number,
  height: number,
  shown: number,
  box = TALL_BOX,
  top = compassLow,
  /** Text larger than the app's own: signs that don't fit may then be slid to, down and up. */
  large = false,
  /** How far down the top boards reach: larger text makes them taller (#1414). */
  bar = TOP_BAR,
  /** The Arena’s sign wears the “New”, which then stands highest (#1700). */
  marked = false,
) {
  const [bx = 0, by = 0, bw = 0, bh = 0] = box;
  const scale = Math.max(width / shown, height / bh, width / bw);
  // The highest sign’s top, down the stage in screen px. Signs keep their px on a narrow phone, so
  // there one stands higher than HIGHEST: the Caravanserai’s, the tallest, or the Arena’s “New”.
  const highest = Math.min(
    HIGHEST * scale,
    UPRIGHT_SIGN_SPOTS.caravanserai.y * scale - SIGN_ABOVE,
    marked ? UPRIGHT_SIGN_SPOTS.arena.y * scale - NEW_ABOVE : Infinity,
  );
  // How much further the view slides down, from the highest sign under the top to the lowest.
  const more = large ? Math.max(0, bar + LOWEST * scale - highest - height) : 0;
  // All fit: still none under the taller boards.
  const clear = () => (large ? Math.max(top(height, scale), bar - highest) : top(height, scale));
  const within = (want: number, size: number, from: number, span: number) =>
    Math.min(Math.max(want, size - (from + span) * scale), -from * scale);
  return {
    scale,
    more,
    bar,
    x: within(width / 2 - (STAGE.width / 2) * scale, width, bx, bw),
    y: within(more ? bar - highest : clear(), height + more, by, bh),
  };
}

/** Over the tall picture: the compass low, every sign clear of the top bar and the view's foot. */
function compassLow(height: number, scale: number) {
  const compass = SQUARE.you[1] ?? 0;
  return Math.min(
    Math.max(height * COMPASS_AT - compass * scale, TOP_BAR - HIGHEST * scale),
    height - LOWEST * scale,
  );
}

/** A computer and a phone on its side: the wide picture fills the window, whatever its shape. */
export const wideFit = (width: number, height: number) =>
  stepBack(width, height, WIDE_SHOWN, WIDE_BOX, (h, scale) => {
    const middle = h / 2 - (h <= 500 ? SHORT_MIDDLE : WIDE_MIDDLE) * scale;
    // A wide, low window shows less height: the lowest signs stay in it.
    return Math.min(middle, h - LOWEST_WIDE * scale);
  });

/**
 * Where a place's sign stands (docs/design/redrawn-v0/square-layout.md). `x, y` is the anchor,
 * which stays put when the sign grows; `mid` is from it to the sign's middle and `foot` to the
 * post's foot, and both grow with the sign. Without `foot` the sign hangs: its top is the anchor.
 */
export interface SignSpot {
  x: number;
  y: number;
  mid: number;
  foot?: number;
}
const shared = {
  tower: { x: 808, y: 648, mid: 0, foot: 0 },
  caravanserai: { x: 808, y: 650, mid: 182, foot: 0 },
};
/** `wide` for a computer; `small` for a phone held sideways. */
export const SIGN_SPOTS: Record<'wide' | 'small', Record<PlaceId | 'arena', SignSpot>> = {
  wide: {
    ...shared,
    arena: { x: 608, y: 405, mid: -63 },
    house: { x: 312, y: 880, mid: 0, foot: 0 },
    board: { x: 530, y: 985, mid: 0, foot: 0 },
    market: { x: 1715, y: 1025, mid: 0, foot: 0 },
  },
  small: {
    ...shared,
    arena: { x: 576, y: 405, mid: -63 },
    house: { x: 203, y: 844, mid: 0, foot: 0 },
    board: { x: 495, y: 963, mid: 0, foot: 0 },
    market: { x: 1675, y: 1045, mid: 0, foot: 0 },
  },
};
/** Upright, seen from further back (#1472): signs are large against the picture, so each stands
 * by its own middle (`mid` 0), by its building and whole at the start (`START_X`). */
export const UPRIGHT_SIGN_SPOTS: (typeof SIGN_SPOTS)['small'] = {
  arena: { x: 555, y: 580, mid: 0, foot: 0 },
  house: { x: 580, y: 880, mid: 0, foot: 0 },
  board: { x: 590, y: 1200, mid: 0, foot: 0 },
  tower: { x: 931, y: 630, mid: 0, foot: 0 },
  caravanserai: { x: 1340, y: 630, mid: 0, foot: 0 },
  market: { x: 1650, y: 1200, mid: 0, foot: 0 },
};

/**
 * The words don’t step back with the camera (#1472): on a computer and a sideways phone they stay
 * the size they had when the stage filled the window, at most 18% of an edge cut off.
 */
export const wordScale = (width: number, height: number) => {
  const [sx, sy] = [width / STAGE.width, height / STAGE.height];
  return Math.min(Math.max(sx, sy), sx / 0.82, sy / 0.82);
};
/** A sign is drawn at the approved size (name 27) and grows to keep its name at 14 px, or at the
 * size `words` would give it. */
export const signScale = (scale: number, words = scale) =>
  Math.max(1, 14 / (27 * scale), words / scale);
/** Past this a sign is its badge alone: not on a phone from 320 px (k 2.3, #1472). */
export const TINY = 2.5;
/** The same for the wide picture: full signs meet each other from here (320 to 512 px windows). */
export const TINY_WIDE = 2.3;
/** A friend's name (18) stays at least 12 px (#1472). */
export const nameScale = (scale: number) => Math.max(1, 12 / (18 * scale));
/** The “New” mark (16) on a sign stays at least 12 px. */
export const markScale = (scale: number, k = signScale(scale)) =>
  Math.max(1, 12 / (16 * scale * k));

/** Name shown on a place's sign when no subject lives there. */
export const PLAQUES: Record<PlaceId, { title: string }> = {
  tower: { title: 'Signal Tower' },
  caravanserai: { title: 'Caravanserai' },
  board: { title: 'Notice Board' },
  house: { title: 'Your House' },
  market: { title: 'Market' },
};

/** What each building is, for screen readers. A hall's resident subject gives its own. */
export const PLACE_LABELS: Record<PlaceId, string> = {
  tower: 'An empty guild hall',
  caravanserai: 'An empty guild hall',
  board: 'Today’s quests',
  house: 'Wardrobe, trophies and stats',
  market: 'Gear and items',
};

/** Each place's address. Halls and screens get shareable URLs; the square is "/". */
export const PLACE_PATHS: Record<PlaceId, string> = {
  tower: '/signal-tower',
  caravanserai: '/caravanserai',
  board: '/notice-board',
  house: '/house',
  market: '/market',
};

const stands = ([x = 0, feetY = 0]: readonly number[]) => ({ x, feetY });

/** The stage x an upright view opens with in its middle: every sign and the Market's stall are
 * whole (square-layout.md, rule 7). */
export const START_X = 1085;

/** Where the player's avatar stands: on the compass. The scale sizes today's figures to the
 * picture, about 165 stage pixels tall. */
export const AVATAR_SPOT = { ...stands(SQUARE.you), scale: 0.62 };

/**
 * Where friends stand on an upright phone (task 3.3), nearest first: two beside you on the circle,
 * three on its front rim, three below; far enough apart for about eight letters of a name (#1472).
 * At most eight, so the square stays inside the speed budget (fellowship-build.md §5).
 */
export const FRIEND_SPOTS = [
  ...[870, 1340].map((x) => ({ x, feetY: 850 })),
  ...[1160, 920, 1400].map((x) => ({ x, feetY: 1060 })),
  ...[1160, 920, 1400].map((x) => ({ x, feetY: 1270 })),
];
/**
 * The same eight on a computer, where the Next bar lies over the square's foot (#1010): two
 * staggered rows each side, nobody's name low enough to meet the bar. The front row comes first,
 * so the back row is painted after it and no name is hidden. The picture has nobody in it.
 */
export const WIDE_FRIEND_SPOTS = [
  ...[830, 1336, 658, 1507].map((x) => ({ x, feetY: 816 })),
  ...[891, 1270, 721, 1440].map((x) => ({ x, feetY: 770 })),
];
/**
 * A computer's layout this short is a phone held sideways (or a window like it): there the bar
 * reaches the front row, so only four are seated, further apart and clear of you (#1472).
 * City marks it `city--short` for the CSS.
 */
export const SHORT = '(max-height: 500px)';
export const SHORT_FRIEND_SPOTS = [
  // The first as far in as leaves them beside you (90 from you), and low enough for their name to
  // pass under your feet (#1478).
  { x: 920, feetY: 900 },
  { x: 1220, feetY: 900 },
  // Their name lies between the Notice Board’s sign (to 688 in the narrowest window) and the first
  // one’s face (from 898), ends high enough to leave the first one 24 px to tap, and their head
  // stays under the Signal Tower’s sign (to 648).
  { x: 793, feetY: 794 },
  { x: 1470, feetY: 800 },
];
const outerLeft = (x: number, feetY: number) =>
  SHORT_FRIEND_SPOTS.map((spot, i) => (i === 2 ? { x, feetY } : spot));
/** A very wide, low window, where city.css moves the Signal Tower’s sign 57 down. */
export const STRIP = '(max-height: 500px) and (min-aspect-ratio: 7/2)';
/** A window over 31 of the browser’s text ems tall: `next-bar.css` uses the same limit. */
export const ROOMY = '(min-height: 31.01em)';
/** There the outer left one stands 26 lower, their head under that sign, and 13 further from you:
 * clear of its post (803 to 813) and the name well off the middle of the first one. */
export const STRIP_FRIEND_SPOTS = outerLeft(780, 820);
/** A small computer window: the Notice Board’s sign is wider against the picture and names are
 * wider too, so the outer left one stands 21 further from you than sideways, the name ending
 * before the first one’s face and above the board. */
export const SMALL_FRIEND_SPOTS = outerLeft(772, 775);
/** In a window drawn smaller than this the two rows stand closer than a name is tall (12 px): only
 * four are seated, further apart. City marks it `city--small` for the CSS. */
export const computerSeats = (scale: number, roomy = true) =>
  scale >= 0.372
    ? WIDE_FRIEND_SPOTS
    : roomy
      ? SMALL_FRIEND_SPOTS
      : // With large browser text the next-step bar stands higher: the back row, clear of it.
        WIDE_FRIEND_SPOTS.slice(4);
export const FRIEND_SCALE = 0.54;

/** Where Nour, the lamplighter, stands (the-guide.md §2, #406): beside the player. */
export const NOUR_SPOT = { ...stands(SQUARE.nour), scale: 0.58 };

/** Which subject lives in which building. */
export function residentsOf(subjects: readonly SubjectInfo[]): Map<PlaceId, SubjectInfo> {
  const residents = new Map<PlaceId, SubjectInfo>();
  for (const s of subjects) {
    if (s.building) residents.set(s.building, s);
  }
  return residents;
}

/** The place at a path, if any; a trailing slash ("/market/") is the same place. */
export function placeAt(path: string): PlaceId | undefined {
  const at = path.replace(/\/+$/, '') || '/';
  return (Object.keys(PLACE_PATHS) as PlaceId[]).find((id) => PLACE_PATHS[id] === at);
}

/** How long the avatar walks before the place opens, in ms: long enough to see, short enough not to wait. */
export const WALK_MS = 300;

/** The avatar's walk toward a place's door (the end of its path): part of the way, at most
 * 240 stage pixels. */
export function stepToward(path: readonly (readonly number[])[]) {
  const [x = AVATAR_SPOT.x, y = AVATAR_SPOT.feetY] = path.at(-1) ?? [];
  const dx = x - AVATAR_SPOT.x;
  const dy = y - AVATAR_SPOT.feetY;
  const far = Math.hypot(dx, dy) || 1;
  const go = Math.min(far * 0.4, 240) / far;
  return { dx: Math.round(dx * go), dy: Math.round(dy * go) };
}
