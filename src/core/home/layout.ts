// The home's layout and its rules (docs/game/the-home.md §3 and §6, ADR 0055): which pieces
// stand where, and whether an arrangement is allowed. The same rules are checked again by
// the database when a layout is saved (save_home, task 7.3); `layouts.fixture.ts` holds the
// cases both sides are tested on.
import * as z from 'zod/mini';
import home from '../../../content/core/home.json' with { type: 'json' };
import { cellKey, neighbors, reachable, type Cell } from './path.ts';

/** What a piece does when used (§5). The four panels can be moved but never stored. */
export const PANELS = ['wardrobe', 'trophies', 'ledger', 'fellowship'] as const;
export type Does = (typeof PANELS)[number] | 'sit' | 'light' | 'look';
export type Place = 'floor' | 'rug' | 'wall';

export interface PieceDef {
  id: string;
  name: string;
  place: Place;
  /** Width across and depth into the room, in cells. Wall pieces are 1 deep and 1 to 3 slots wide. */
  size: readonly [number, number];
  does: Does;
  line: string;
  /** The line in a friend's room (§8), where "your" would be wrong; else `line`. */
  visit?: string;
  /** The ways it can turn besides facing the room (task 8.3, §15), in the order Turn goes. */
  turns?: readonly Turn[];
}

/** A turned floor piece: facing the back wall, or across the room (task 8.3). */
export type Turn = 'away' | 'to-left' | 'to-right';
/**
 * Which way a floor piece faces. `left` and `right` both face the room: they are set by where
 * it stands, toward the middle, and drawn the same (§6). The turns are set by Turn (§15).
 */
export type Facing = 'left' | 'right' | Turn;
export const isTurn = (f: Facing): f is Turn => f !== 'left' && f !== 'right';

export interface Room {
  cols: number;
  rows: number;
  door: Cell;
  caps: { floor: number; wall: number };
  /**
   * The wall places: which wall each is on, and its square along it (the row on the left wall,
   * the column on the right). You use what hangs there from the first free square straight out.
   */
  slots: { slot: number; wall: 'left' | 'right'; square: number }[];
  wallpapers: string[];
  floors: string[];
}

const Id = z.string().check(z.regex(/^[a-z0-9][a-z0-9:._-]{0,63}$/));
const Coord = z.int().check(z.nonnegative(), z.lte(63));
const FloorPiece = z.strictObject({
  id: Id,
  at: z.tuple([Coord, Coord]),
  facing: z.enum(['left', 'right', 'away', 'to-left', 'to-right']),
});
const WallPiece = z.strictObject({ id: Id, slot: Coord });

export const Layout = z.strictObject({
  v: z.literal(1),
  wallpaper: Id,
  floor: Id,
  pieces: z.array(z.union([FloorPiece, WallPiece])).check(z.maxLength(64)),
});
export type Layout = z.infer<typeof Layout>;
export type Placed = Layout['pieces'][number];
export type PlacedFloor = z.infer<typeof FloorPiece>;

export const isFloor = (p: Placed): p is PlacedFloor => 'at' in p;

/** A layout read from anywhere (the database, a friend): the right shape, or null. */
export function parseLayout(value: unknown): Layout | null {
  const parsed = Layout.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const roomData = home.items.find((i) => i.type === 'home-room')?.data as unknown as Room & {
  starter: unknown;
};
export const ROOM: Room = roomData;
export const STARTER: Layout = Layout.parse(roomData.starter);

/**
 * The second room (task 8.4, §16): the roof, opened once for `ROOF_PRICE` gems. The same grid,
 * caps and wall slots as the house, its own lime wash and slabs, and nothing on it at first.
 */
const roofData = home.items.find((i) => i.type === 'home-roof')?.data as unknown as Room & {
  price: number;
  starter: unknown;
};
export const ROOF: Room = roofData;
export const ROOF_STARTER: Layout = Layout.parse(roofData.starter);
export const ROOF_PRICE: number = roofData.price;

/** Which of a player's rooms: the house, or the roof above it. */
export type RoomId = 'home' | 'roof';
// An alias tests/e2e/samples.spec.ts still reads (#1029, step 2), and the old view draws by: the
// x of each wall place there. Not enumerable, so the slots stay equal to the content's.
[530, 640, 710, 1235, 1335, 1435].forEach((x, i) =>
  Object.defineProperty(ROOM.slots[i] ?? {}, 'x', { value: x }),
);
type OldRoom = Omit<Room, 'slots'> & { slots: (Room['slots'][number] & { x: number })[] };
export const ROOMS = { home: ROOM, roof: ROOF } as { home: OldRoom; roof: Room };
const piecesOf = (type: string): PieceDef[] =>
  home.items
    .filter((i) => i.type === type)
    .map((i) => ({ id: i.id, ...(i.data as unknown as Omit<PieceDef, 'id'>) }));
/** The pieces every player has without owning them (§3). */
export const STARTER_PIECES: PieceDef[] = piecesOf('home-piece');
/** The furniture to buy or find (§7, task 7.4); placed only by players who own it. */
export const FURNITURE_PIECES: PieceDef[] = piecesOf('home-furniture');

/** A wallpaper or floor to own (§7, #443): its item id, its name, and the style it paints. */
export interface StyleDef {
  id: string;
  name: string;
  part: 'wallpaper' | 'floor';
  style: string;
}
export const STYLES: StyleDef[] = home.items
  .filter((i) => i.type === 'home-style')
  .map((i) => ({ id: i.id, ...(i.data as unknown as Omit<StyleDef, 'id'>) }));

/**
 * The wallpapers and floors a player may use: the room's own, and those they own. The roof
 * keeps its own (§16).
 */
export function ownedStyles(
  owned: readonly string[],
  room: Room = ROOM,
): { wallpapers: string[]; floors: string[] } {
  if (room === ROOF) return { wallpapers: [...ROOF.wallpapers], floors: [...ROOF.floors] };
  const mine = STYLES.filter((s) => owned.includes(s.id));
  return {
    wallpapers: [
      ...ROOM.wallpapers,
      ...mine.filter((s) => s.part === 'wallpaper').map((s) => s.style),
    ],
    floors: [...ROOM.floors, ...mine.filter((s) => s.part === 'floor').map((s) => s.style)],
  };
}

/** Why a layout is refused, and the piece it is about. */
export type Refusal =
  | { why: 'unknown'; id: string }
  | { why: 'twice'; id: string }
  | { why: 'elsewhere'; id: string }
  | { why: 'wrong-place'; id: string }
  | { why: 'off-floor'; id: string }
  | { why: 'overlap'; id: string; with: string }
  | { why: 'on-door'; id: string }
  | { why: 'slot'; id: string }
  | { why: 'slot-taken'; id: string; with: string }
  | { why: 'too-many'; place: 'floor' | 'wall' }
  | { why: 'panel-missing'; does: (typeof PANELS)[number] }
  | { why: 'cut-off'; id: string }
  | { why: 'style' };

/** The cells a floor piece covers. */
export function cellsOf(p: PlacedFloor, def: PieceDef): Cell[] {
  const [w, d] = def.size;
  const out: Cell[] = [];
  for (let dy = 0; dy < d; dy++)
    for (let dx = 0; dx < w; dx++) out.push([p.at[0] + dx, p.at[1] + dy]);
  return out;
}

/**
 * The slots a wall piece covers, from its slot along the wall, or null when it would run off
 * the end or across the window.
 */
export function slotsOf(p: { slot: number }, def: PieceDef, room: Room): Room['slots'] | null {
  const first = room.slots.find((s) => s.slot === p.slot);
  if (!first) return null;
  const out: Room['slots'] = [];
  for (let i = 0; i < def.size[0]; i++) {
    const s = room.slots.find((t) => t.slot === p.slot + i);
    if (!s || s.wall !== first.wall) return null;
    out.push(s);
  }
  return out;
}

/** Which cells are taken by something you can't walk through (rugs don't count). */
export function blockedCells(
  layout: Layout,
  defs: ReadonlyMap<string, PieceDef>,
): Map<string, string> {
  const taken = new Map<string, string>();
  for (const p of layout.pieces) {
    const def = defs.get(p.id);
    if (!def || !isFloor(p) || def.place !== 'floor') continue;
    for (const c of cellsOf(p, def)) taken.set(cellKey(c), p.id);
  }
  return taken;
}

/**
 * The cells you can stand on to use a piece: the free cells beside a floor piece, in front first
 * (toward the viewer), then the sides, then behind; or the first free cell straight out from each
 * wall place a wall piece covers.
 */
export function standCells(
  p: Placed,
  def: PieceDef,
  room: Room,
  blocked: ReadonlyMap<string, string>,
): Cell[] {
  const free = ([x, y]: Cell) =>
    x >= 0 && y >= 0 && x < room.cols && y < room.rows && !blocked.has(cellKey([x, y]));
  if (!isFloor(p)) {
    const out: Cell[] = [];
    for (const { wall, square } of slotsOf(p, def, room) ?? []) {
      const left = wall === 'left';
      for (let far = 0; far < (left ? room.cols : room.rows); far++) {
        const cell: Cell = left ? [far, square] : [square, far];
        if (free(cell)) {
          out.push(cell);
          break;
        }
      }
    }
    return out;
  }
  const own = new Set(cellsOf(p, def).map(cellKey));
  const front: Cell[] = [];
  const rest: Cell[] = [];
  const seen = new Set<string>();
  for (const c of cellsOf(p, def))
    for (const n of neighbors(c)) {
      const k = cellKey(n);
      if (own.has(k) || seen.has(k) || !free(n)) continue;
      seen.add(k);
      (n[1] > c[1] ? front : rest).push(n);
    }
  return [...front, ...rest];
}

/**
 * Checks a layout against the room's rules. `owned` is every piece the player may place there:
 * the starter pieces (in the house only) and the furniture they own. `elsewhere` holds the
 * pieces standing in their other room, which can't stand here too (§16). The four panels must
 * stay in the house, not on the roof. Returns the first problem found, or null.
 */
export function checkLayout(
  layout: Layout,
  owned: ReadonlyMap<string, PieceDef>,
  room: Room = ROOM,
  styles: { wallpapers: readonly string[]; floors: readonly string[] } = room,
  elsewhere: ReadonlySet<string> = new Set(),
): Refusal | null {
  if (!styles.wallpapers.includes(layout.wallpaper) || !styles.floors.includes(layout.floor))
    return { why: 'style' };
  const seen = new Set<string>();
  const covered = new Map<string, string>();
  const rugs = new Map<string, string>();
  const slots = new Map<number, string>();
  let floor = 0;
  let wall = 0;
  const doorKey = cellKey(room.door);
  for (const p of layout.pieces) {
    const def = owned.get(p.id);
    if (!def) return { why: 'unknown', id: p.id };
    if (seen.has(p.id)) return { why: 'twice', id: p.id };
    seen.add(p.id);
    if (elsewhere.has(p.id)) return { why: 'elsewhere', id: p.id };
    if (isFloor(p) !== (def.place !== 'wall')) return { why: 'wrong-place', id: p.id };
    if (!isFloor(p)) {
      wall++;
      const hung = slotsOf(p, def, room);
      if (!hung) return { why: 'slot', id: p.id };
      for (const { slot } of hung) {
        const other = slots.get(slot);
        if (other) return { why: 'slot-taken', id: p.id, with: other };
        slots.set(slot, p.id);
      }
      continue;
    }
    floor++;
    const [w, d] = def.size;
    if (p.at[0] + w > room.cols || p.at[1] + d > room.rows) return { why: 'off-floor', id: p.id };
    const layer = def.place === 'rug' ? rugs : covered;
    for (const c of cellsOf(p, def)) {
      const k = cellKey(c);
      const other = layer.get(k);
      if (other) return { why: 'overlap', id: p.id, with: other };
      if (def.place === 'floor' && k === doorKey) return { why: 'on-door', id: p.id };
      layer.set(k, p.id);
    }
  }
  if (floor > room.caps.floor) return { why: 'too-many', place: 'floor' };
  if (wall > room.caps.wall) return { why: 'too-many', place: 'wall' };
  for (const does of room === ROOF ? [] : PANELS)
    if (!layout.pieces.some((p) => owned.get(p.id)?.does === does))
      return { why: 'panel-missing', does };

  // The way from the door must reach every piece that does something (§6).
  const open = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < room.cols && y < room.rows && !covered.has(cellKey([x, y]));
  const reach = reachable(open, room.door);
  for (const p of layout.pieces) {
    const def = owned.get(p.id);
    if (!def || def.does === 'look' || def.place === 'rug') continue;
    if (!standCells(p, def, room, covered).some((c) => reach.has(cellKey(c))))
      return { why: 'cut-off', id: p.id };
  }
  return null;
}

/** What the room says when it refuses a layout, in the guide's plain voice. */
export function refusalText(
  r: Refusal,
  defs: ReadonlyMap<string, PieceDef>,
  where: RoomId = 'home',
): string {
  const name = (id: string) => `the ${defs.get(id)?.name ?? 'piece'}`;
  switch (r.why) {
    case 'unknown':
      return 'That piece isn’t yours to place.';
    case 'twice':
      return `${cap(name(r.id))} is already in the room.`;
    case 'elsewhere':
      return where === 'roof'
        ? `${cap(name(r.id))} is in your room downstairs. Store it there first.`
        : `${cap(name(r.id))} is up on the roof. Store it there first.`;
    case 'wrong-place':
      return `${cap(name(r.id))} doesn’t go there.`;
    case 'off-floor':
      return `${cap(name(r.id))} doesn’t fit there.`;
    case 'overlap':
      return `${cap(name(r.id))} would stand on ${name(r.with)}.`;
    case 'on-door':
      return 'That would block the door.';
    case 'slot':
      return `${cap(name(r.id))} doesn’t fit on the wall there.`;
    case 'slot-taken':
      return `${cap(name(r.with))} already hangs there.`;
    case 'too-many':
      return r.place === 'floor'
        ? `The floor holds ${ROOM.caps.floor} pieces at most.`
        : `The walls hold ${ROOM.caps.wall} pieces at most.`;
    case 'panel-missing':
      return 'The cupboard, shelf, desk and letterbox always stay in the room.';
    case 'cut-off':
      return `That would block the way to ${name(r.id)}.`;
    case 'style':
      return 'That wallpaper or floor isn’t yours yet.';
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The free cell nearest the window, nearest the back wall first, where a host stands. */
export function byTheWindow(free: (x: number, y: number) => boolean, room: Room = ROOM): Cell {
  const middle = (room.cols - 1) / 2;
  for (let y = 0; y < room.rows; y++) {
    const xs = [...Array(room.cols).keys()].sort(
      (a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b,
    );
    const x = xs.find((c) => free(c, y));
    if (x !== undefined) return [x, y];
  }
  return room.door;
}
