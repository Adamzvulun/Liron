// The rules of placing a piece while decorating (task 7.7, docs/game/the-home.md §6): where a
// piece goes for a press in the room, and which piece a press picks up.
import { OLD_COLS } from './paintHome.ts';
import {
  cellsOf,
  FURNITURE_PIECES,
  isFloor,
  isTurn,
  ROOM,
  slotsOf,
  STARTER_PIECES,
  type Facing,
  type Layout,
  type PieceDef,
  type Placed,
  type PlacedFloor,
  type Room,
  type RoomId,
} from './layout.ts';
import type { Cell } from './path.ts';
import type { Spot } from './Room.tsx';

export const ALL: ReadonlyMap<string, PieceDef> = new Map(
  [...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]),
);

/** The starter pieces, and the furniture the player owns: what they may place in a room. */
export function ownedPieces(
  owned: readonly string[],
  where: RoomId = 'home',
): ReadonlyMap<string, PieceDef> {
  const mine = new Set(owned);
  // The starter pieces stay in the house; the roof takes furniture only (§16).
  return new Map(
    [
      ...(where === 'home' ? STARTER_PIECES : []),
      ...FURNITURE_PIECES.filter((d) => mine.has(d.id)),
    ].map((d) => [d.id, d]),
  );
}

/**
 * The room without what is no longer the player's (the keeper's samples, taken away): item ids,
 * a style as `wallpaper-…` or `floor-…`. A style gone is left blank, for the saved room's own.
 */
export function without(layout: Layout, gone: ReadonlySet<string>): Layout {
  return {
    ...layout,
    pieces: layout.pieces.filter((p) => !gone.has(p.id)),
    wallpaper: gone.has(`wallpaper-${layout.wallpaper}`) ? '' : layout.wallpaper,
    floor: gone.has(`floor-${layout.floor}`) ? '' : layout.floor,
  };
}

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** A floor's size. The saved room's, unless the corner view's bigger one is given (#1025). */
type Grid = Pick<Room, 'cols' | 'rows'>;

/** Facing the room, from where a piece of width `w` stands at column `x`: toward the middle. */
export const towardMiddle = (x: number, w: number, { cols }: Grid = ROOM): Facing =>
  x + w / 2 <= cols / 2 ? 'right' : 'left';

/**
 * A floor piece put down around a cell: centered on its column, its front row on the cell's row,
 * kept on the floor, and facing the middle of the room (§6), or keeping the turn it had (§15).
 */
export function floorAt(
  def: PieceDef,
  [c, r]: Cell,
  keep?: Facing,
  room: Grid = ROOM,
): PlacedFloor {
  const [w, d] = def.size;
  const x = clamp(c - Math.floor((w - 1) / 2), 0, room.cols - w);
  const y = clamp(r - (d - 1), 0, room.rows - d);
  const facing = keep && isTurn(keep) ? keep : towardMiddle(x, w, room);
  return { id: def.id, at: [x, y], facing };
}

/**
 * The next way a floor piece faces, for Turn (task 8.3, §15): from facing the room through its
 * turns, then back. Null for a piece that doesn't turn.
 */
export function turn(def: PieceDef, p: PlacedFloor, room: Grid = ROOM): PlacedFloor | null {
  if (!def.turns?.length) return null;
  const order: Facing[] = [towardMiddle(p.at[0], def.size[0], room), ...def.turns];
  const now = isTurn(p.facing) ? order.indexOf(p.facing) : 0;
  return { ...p, facing: order[(now + 1) % order.length] ?? order[0] ?? p.facing };
}

/** How a facing reads aloud (§15). */
export const FACING_WORDS: Record<Facing, string> = {
  left: 'facing the room',
  right: 'facing the room',
  away: 'facing the wall',
  'to-left': 'facing left',
  'to-right': 'facing right',
};

/** A wall piece hung from a slot, moved along so it stays on its side of the window. */
export function wallAt(def: PieceDef, slot: number): Placed {
  const first = ROOM.slots.find((s) => s.slot === slot);
  const zone = ROOM.slots.filter((s) => s.wall === first?.wall).map((s) => s.slot);
  const lo = Math.min(...zone);
  const hi = Math.max(...zone) - def.size[0] + 1;
  return { id: def.id, slot: clamp(slot, lo, Math.max(lo, hi)) };
}

/** Where a held piece goes for a press in the room, or null when it can't go there at all. */
export function placeFor(def: PieceDef, spot: Spot, keep?: Facing): Placed | null {
  if (def.place === 'wall') {
    if ('slot' in spot) return wallAt(def, spot.slot);
    // A cell under the wall: the slot above its column.
    const above = ROOM.slots.find((s) => OLD_COLS[s.slot]?.includes(spot.cell[0]));
    return above ? wallAt(def, above.slot) : null;
  }
  return 'cell' in spot ? floorAt(def, spot.cell, keep) : null;
}

/** The piece at a press: a floor piece before a rug under it, or what hangs in a slot. */
export function pieceAt(layout: Layout, spot: Spot): Placed | null {
  if ('slot' in spot) {
    return (
      layout.pieces.find((p) => {
        const def = ALL.get(p.id);
        return (
          def && !isFloor(p) && (slotsOf(p, def, ROOM) ?? []).some((s) => s.slot === spot.slot)
        );
      }) ?? null
    );
  }
  const [x, y] = spot.cell;
  const under = layout.pieces.filter((p) => {
    const def = ALL.get(p.id);
    return def && isFloor(p) && cellsOf(p, def).some((c) => c[0] === x && c[1] === y);
  });
  return under.find((p) => ALL.get(p.id)?.place === 'floor') ?? under[0] ?? null;
}
