// Where things stand on the square (stage coordinates, 1920×1080), and which subject
// lives in which building. Each subject names its building (ADR 0019), so the city never
// imports a subject.
import places from '../../assets/places/places.json';
import type { SubjectInfo } from '../subject.ts';

/** The buildings on the square that are places to go. */
export type PlaceId = 'tower' | 'caravanserai' | 'board' | 'house' | 'market';

/** What art/draw.py measured on the square's picture (#1040): outlines, paths, spots. */
export const SQUARE = places.square.stage;

export const STAGE = { width: 1920, height: 1080 } as const;

/** At most this share of the stage's width or height may be cut off to fill the window. */
const MAX_CROP = 0.18;
/** When height is cut off, this share of it comes off the top (sky), the rest off the bottom. */
const CROP_FROM_TOP = 0.7;

/**
 * Scale and position for the 1920×1080 stage: it fills the window without distortion, cutting
 * off at most 18% of an edge (mostly sky); windows further from 16:9 show the scene's sky and
 * ground colours around it.
 */
export function stageFit(width: number, height: number) {
  const sx = width / STAGE.width;
  const sy = height / STAGE.height;
  const scale = Math.min(Math.max(sx, sy), sx / (1 - MAX_CROP), sy / (1 - MAX_CROP));
  const overX = STAGE.width * scale - width;
  const overY = STAGE.height * scale - height;
  return {
    scale,
    x: -overX / 2,
    y: overY > 0 ? -overY * CROP_FROM_TOP : -overY / 2,
  };
}

/** How many stage px an upright phone shows across (#1472). */
export const UPRIGHT_SHOWN = 1400;
/** A computer and a phone on its side step back too with a number here (asked of Adam, #1472). */
export const WIDE_SHOWN: number | null = null;
/** Where the compass comes down the view: low enough that a message under the top covers no sign. */
const COMPASS_AT = 0.62;
/** A short view (large text) moves the compass to keep the highest sign under the top bar and,
 * first, the lowest one above the view's foot. Screen px, then stage y. */
export const TOP_BAR = 96;
const HIGHEST = 350;
const LOWEST = 1365;
/** What the tall picture covers, in stage coordinates: left, top, width, height. */
export const TALL_BOX = places.square.tall.box;

/**
 * The camera further back: `shown` stage px across, over the tall picture. Its edges never show: a
 * picture too short or narrow for the view is drawn a little larger.
 */
export function stepBack(
  width: number,
  height: number,
  shown: number,
  box = TALL_BOX,
  /** Text larger than the app's own: signs that don't fit may then be slid to, down and up. */
  large = false,
) {
  const [bx = 0, by = 0, bw = 0, bh = 0] = box;
  const scale = Math.max(width / shown, height / bh, width / bw);
  const compass = SQUARE.you[1] ?? 0;
  // How much further the view slides down, from the highest sign under the top to the lowest.
  const more = large ? Math.max(0, TOP_BAR + (LOWEST - HIGHEST) * scale - height) : 0;
  const within = (want: number, size: number, from: number, span: number) =>
    Math.min(Math.max(want, size - (from + span) * scale), -from * scale);
  return {
    scale,
    more,
    x: within(width / 2 - (STAGE.width / 2) * scale, width, bx, bw),
    y: within(
      more
        ? TOP_BAR - HIGHEST * scale
        : Math.min(
            Math.max(height * COMPASS_AT - compass * scale, TOP_BAR - HIGHEST * scale),
            height - LOWEST * scale,
          ),
      height + more,
      by,
      bh,
    ),
  };
}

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
  arena: { x: 608, y: 405, mid: -63 },
  tower: { x: 808, y: 648, mid: 0, foot: 0 },
  caravanserai: { x: 808, y: 650, mid: 182, foot: 0 },
};
/** `wide` for a computer; `small` for a phone held sideways. */
export const SIGN_SPOTS: Record<'wide' | 'small', Record<PlaceId | 'arena', SignSpot>> = {
  wide: {
    ...shared,
    house: { x: 398, y: 924, mid: 0, foot: 0 },
    board: { x: 398, y: 1050, mid: 0, foot: 0 },
    market: { x: 1502, y: 1038, mid: 0, foot: 0 },
  },
  small: {
    ...shared,
    house: { x: 478, y: 897, mid: -101, foot: 0 },
    board: { x: 558, y: 806, mid: 0, foot: 0 },
    market: { x: 1490, y: 960, mid: 52, foot: 32 },
  },
};
/** Upright, seen from further back (#1472): signs are large against the picture, so each stands
 * by its own middle (`mid` 0), by its building and whole at the start (`START_X`). */
export const UPRIGHT_SIGN_SPOTS: (typeof SIGN_SPOTS)['small'] = {
  arena: { x: 560, y: 590, mid: 0, foot: 0 },
  house: { x: 580, y: 880, mid: 0, foot: 0 },
  board: { x: 590, y: 1200, mid: 0, foot: 0 },
  tower: { x: 935, y: 630, mid: 0, foot: 0 },
  caravanserai: { x: 1340, y: 630, mid: 0, foot: 0 },
  market: { x: 1650, y: 1200, mid: 0, foot: 0 },
};

/** A sign is drawn at the approved size (name 27) and grows only to keep its name at 14 px. */
export const signScale = (scale: number) => Math.max(1, 14 / (27 * scale));
/** Past this a sign is its badge alone: not on a phone from 320 px (k 2.3, #1472). */
export const TINY = 2.5;
/** A friend's name (18) stays at least 11 px, 12 on an upright phone (`px`, #1472). */
export const nameScale = (scale: number, px = 11) => Math.max(1, px / (18 * scale));
/** The “New” mark (16) on a sign stays at least 12 px. */
export const markScale = (scale: number) => Math.max(1, 12 / (16 * scale * signScale(scale)));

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
export const START_X = 1090;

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
  ...[830, 1337, 680, 1487].map((x) => ({ x, feetY: 808 })),
  ...[905, 1262, 755, 1412].map((x) => ({ x, feetY: 770 })),
];
/**
 * A computer's layout this short is a phone held sideways (or a window like it): there the bar
 * reaches the front row, so only the back one is seated. City marks it `city--short` for the CSS.
 */
export const SHORT = '(max-height: 500px)';
export const SHORT_FRIEND_SPOTS = WIDE_FRIEND_SPOTS.slice(4);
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
