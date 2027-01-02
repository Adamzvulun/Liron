// The corner view's pictures: the walls for each wallpaper, the floor for each floor style and the
// lamp's light (art/corner/draw.py), and the furniture (art/corner/pieces/_make.py).
import listing from '../../../assets/corner/corner.json';
import {
  blockedCells,
  FURNITURE_PIECES,
  isFloor,
  isTurn,
  STARTER_PIECES,
  type Layout,
  type Placed,
} from '../layout.ts';
import { cellKey, type Cell, type Open } from '../path.ts';
import { COLS, drawOrder, floorPoint, GRIDS, ROWS, type Footprint, type Pt } from './grid.ts';
import type { Box } from './view.ts';
import { WALL_PLACES, wallPoint } from './walls.ts';

const files = import.meta.glob<string>('../../../assets/corner/*.avif', {
  eager: true,
  query: '?url',
  import: 'default',
});
// tests/corner-pictures.test.ts holds every listed file to exist.
const url = (file: string) => files[`../../../assets/corner/${file}`] ?? '';
const pick = (list: Record<string, string>, id: string, plain: string) =>
  url(list[id] ?? list[plain] ?? '');

/** What of the stage the walls' and the floor's pictures cover. */
export const ROOM_BOX = listing.box as unknown as Box;
export const GLOW = url(listing.glow);

const points = (all: readonly Pt[]) => all.map((p) => p.join(',')).join(' ');
const corner = (col: number, row: number, up = 0): Pt => {
  const [x, y] = floorPoint(col, row);
  return [x, y - up];
};
export const { top: TOP, behind: BEHIND } = listing;
const boundsOf = (all: readonly Pt[]): Box => {
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
};
/**
 * The walls and the floor as one shape on the stage, which the lamp's light keeps inside. Above
 * the back corner the two top trims leave a notch, which the shape goes around.
 */
const ROOM_SHAPE: Pt[] = [
  corner(-BEHIND, ROWS, TOP),
  corner(-BEHIND, 0, TOP),
  corner(0, 0, TOP),
  corner(0, -BEHIND, TOP),
  corner(COLS, -BEHIND, TOP),
  corner(COLS, 0),
  corner(COLS, ROWS),
  corner(0, ROWS),
];
export const ROOM_OUTLINE = points(ROOM_SHAPE);
/** The walls and the floor: what Decorate shows of the roof, and a little more (places.ts). */
export const ROOM_SPAN = boundsOf(ROOM_SHAPE);
/** The floor alone: the pieces' shadows stay on it. */
export const FLOOR_OUTLINE = points([
  corner(0, 0),
  corner(COLS, 0),
  corner(COLS, ROWS),
  corner(0, ROWS),
]);

const DEFS = new Map([...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]));

interface Picture {
  file: string;
  /** From the piece's anchor, in stage units. */
  box: number[];
}
/**
 * A piece's moving parts, all for the way `room`. `views.room` shows them at rest; to move them,
 * lay them on `bare`, the piece without them.
 */
export interface Moving {
  bare: Picture;
  /** What stands in front of a planet with sin a < 0: lay those, then this, then the others. */
  over?: Picture;
  /**
   * `box` is from the planet's own point, which is (cx + rx·cos a, cy + ry·sin a) from the
   * anchor, `ring` being [cx, cy, rx, ry] and the screen's y down. `rest` is `a` in degrees.
   */
  planets?: (Picture & { ring: number[]; rest: number })[];
  /**
   * One file, `size` big, with a frame for each step of a round, the first at the station. A
   * frame is the part of the file from `from`, as big as its `box`, laid at `box`.
   */
  train?: { file: string; size: number[]; frames: { from: number[]; box: number[] }[] };
}
// What _make.py writes for a piece: each way it faces (and, as `way.state`, in each state).
interface PieceListing {
  views: Record<string, Picture & { shadow?: number[][] }>;
  moving?: Moving;
}
const pieceLists = import.meta.glob<PieceListing>('../../../assets/corner/pieces/*.json', {
  eager: true,
  import: 'default',
});
// Never inlined into the script, however small: only the pieces in the room are fetched.
const pieceFiles = import.meta.glob<string>('../../../assets/corner/pieces/*.avif', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

/** A piece's picture and where it goes on the stage. */
export interface Drawn extends Footprint {
  id: string;
  href: string;
  box: Box;
  /** The state the picture shows it in. */
  state?: string;
  /** Its shadow on the floor, as a path's `d`. */
  shadow?: string;
}

/** A saved piece as the corner view draws it, or null: unknown, or with no picture yet. */
function drawn(p: Placed, states: Readonly<Record<string, string>>): Drawn | null {
  const name = p.id.replace(':', '-');
  const def = DEFS.get(p.id);
  const views = pieceLists[`../../../assets/corner/pieces/${name}.json`]?.views;
  if (!def || !views) return null;
  let anchor: Pt | null;
  let way: string | undefined;
  if (isFloor(p)) {
    anchor = floorPoint(...p.at);
    // A saved turn with no picture still blocks its squares, so it is drawn as `room`.
    way = isTurn(p.facing) && views[p.facing] ? p.facing : 'room';
  } else {
    anchor = wallPoint(p.slot);
    way = WALL_PLACES[p.slot]?.wall;
  }
  const state = states[p.id];
  const inState = state ? views[`${way}.${state}`] : undefined;
  const view = inState ?? views[way ?? ''];
  if (!anchor || !view) return null;
  const [ax, ay] = anchor;
  const [x = 0, y = 0, w = 0, h = 0] = view.box;
  return {
    id: p.id,
    at: isFloor(p) ? p.at : [0, 0],
    size: def.size,
    flat: def.place === 'rug',
    href: pieceFiles[`../../../assets/corner/pieces/${view.file}`] ?? '',
    box: [ax + x, ay + y, w, h],
    ...(inState && { state }),
    ...(view.shadow && {
      shadow: `M${view.shadow.map(([dx = 0, dy = 0]) => `${ax + dx},${ay + dy}`).join('L')}Z`,
    }),
  };
}

/** The pieces in their state unless told otherwise: every light is lit. */
const LIT: Readonly<Record<string, string>> = Object.fromEntries(
  [...DEFS.values()].flatMap((d) => (d.does === 'light' ? [[d.id, 'lit']] : [])),
);
/** The lights still lit, with those in `out` put out. */
export const litBut = (out: ReadonlySet<string>) =>
  Object.fromEntries(Object.entries(LIT).filter(([id]) => !out.has(id)));

/**
 * A saved room as the corner view lays it: its pictures (the plain room's for a style this
 * build doesn't draw), where the lamp's light falls (null with no lit lantern hung), what hangs
 * on the walls, and what is on the floor in the order to draw it. `states` names the pieces
 * that show their state's picture.
 */
export function roomScene(
  { wallpaper, floor, pieces }: Layout,
  states: Readonly<Record<string, string>> = LIT,
) {
  const lamp = pieces.find((p) => p.id === 'home:lantern');
  // Wall pieces back to front, however they were saved: farther along a wall is nearer the player.
  const square = (p: Placed) => (isFloor(p) ? 0 : (WALL_PLACES[p.slot]?.square ?? 0));
  const placed = [...pieces].sort((a, b) => square(a) - square(b));
  const all = (floorPieces: boolean) =>
    placed.flatMap((p) => (isFloor(p) === floorPieces ? (drawn(p, states) ?? []) : []));
  return {
    walls: pick(listing.walls, wallpaper, 'plaster'),
    floor: pick(listing.floors, floor, 'planks'),
    light: lamp && !isFloor(lamp) && states[lamp.id] === 'lit' ? wallPoint(lamp.slot) : null,
    hung: all(false),
    standing: drawOrder(all(true)),
  };
}

/**
 * What is on the floor in the order to draw it, with the figure (`null`) on its square, and its
 * pet, if it has one, on the pet's: in front where they share one, unless it stands behind.
 */
export function withFigure(
  standing: readonly Drawn[],
  on: Cell,
  petOn?: Cell,
  petBehind?: boolean,
): (Drawn | 'pet' | null)[];
export function withFigure(
  standing: readonly Drawn[],
  on: Cell,
  petOn: Cell | undefined,
  petBehind: boolean,
  others: readonly Cell[],
): (Drawn | 'pet' | number | null)[];
export function withFigure(
  standing: readonly Drawn[],
  on: Cell,
  petOn?: Cell,
  petBehind = false,
  /** Friends' squares, each given back as its number here; behind you on a shared square. */
  others: readonly Cell[] = [],
): (Drawn | 'pet' | number | null)[] {
  const one = (at: Cell) => ({ at, size: [1, 1] as const, flat: false });
  const figure = one(on);
  const pet = petOn && one(petOn);
  // `drawOrder` leaves two on one square as they are given.
  const both = !pet ? [figure] : petBehind ? [pet, figure] : [figure, pet];
  const friends = others.map(one);
  return drawOrder<Footprint>([...standing, ...friends, ...both]).map((p) => {
    const friend = friends.indexOf(p as (typeof friends)[number]);
    if (friend >= 0) return friend;
    return p === figure ? null : p === pet ? 'pet' : (p as Drawn);
  });
}

/** The squares the figure can walk on: the floor, less what stands on it (rugs lie flat). */
export function walkable(layout: Layout, { cols, rows } = GRIDS.home): Open {
  const taken = blockedCells(layout, DEFS);
  return (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && !taken.has(cellKey([x, y]));
}
