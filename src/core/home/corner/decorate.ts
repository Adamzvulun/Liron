// Decorating seen from the corner (#1025, #1027): the rules of decorate.ts and layout.ts, with a
// wall place reached by the diamond at its foot. Pure.
import { floorAt, ownedPieces, wallAt } from '../decorate.ts';
import {
  cellsOf,
  isFloor,
  ROOM,
  slotsOf,
  type Facing,
  type Layout,
  type PieceDef,
  type Placed,
  type Room,
} from '../layout.ts';
import type { Cell } from '../path.ts';
import { DEFS } from '../uses.ts';
import { WALL_PLACES } from './walls.ts';

const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];

/** The diamond under a wall place, or null for a number the room hasn't got. */
export function footOf(slot: number): Cell | null {
  const place = WALL_PLACES[slot];
  if (!place) return null;
  return place.wall === 'left' ? [0, place.square] : [place.square, 0];
}

/** Where a held piece goes for a diamond, or null: a wall piece goes only at a wall place's foot. */
export function placeAt(
  def: PieceDef,
  cell: Cell,
  keep?: Facing,
  room: Room = ROOM,
): Placed | null {
  if (def.place !== 'wall') return floorAt(def, cell, keep, room);
  const slot = ROOM.slots.find((s) => {
    const foot = footOf(s.slot);
    return foot && same(foot, cell);
  });
  return slot ? wallAt(def, slot.slot) : null;
}

/** The diamonds a placed piece is marked on: its squares, or the feet of its wall places. */
export function cellsUnder(p: Placed, def: PieceDef): Cell[] {
  if (isFloor(p)) return cellsOf(p, def);
  return (slotsOf(p, def, ROOM) ?? []).flatMap(({ slot }) => {
    const foot = footOf(slot);
    return foot ? [foot] : [];
  });
}

/**
 * With the roof unread there is no telling what stands up there: every piece that may, and isn’t
 * downstairs, is kept out of the room’s tray.
 */
export function maybeUpThere(owned: readonly string[], ...downstairs: (Layout | null)[]): string[] {
  const here = new Set(downstairs.flatMap((room) => room?.pieces.map((p) => p.id) ?? []));
  return [...ownedPieces(owned, 'roof').keys()].filter((id) => !here.has(id));
}

/** A wall place's own name: which wall, which place along it, and what hangs there. */
export function wallName(layout: Layout, slot: number): string {
  const there = layout.pieces.flatMap((p) => {
    const def = DEFS.get(p.id);
    const covers = def && !isFloor(p) && slotsOf(p, def, ROOM)?.some((s) => s.slot === slot);
    return covers ? [`the ${def.name} hangs here`] : [];
  });
  const wall = WALL_PLACES[slot]?.wall === 'left' ? 'Left' : 'Right';
  const at = `${wall} wall, place ${(slot % 3) + 1}`;
  return there.length ? `${at}: ${there.join(', ')}` : at;
}

/** The same for two rooms that look the same: where each piece is, not the order they’re kept in. */
export function roomKey({ wallpaper, floor, pieces }: Layout): string {
  const each = pieces.map((p) => (isFloor(p) ? [p.id, ...p.at, p.facing] : [p.id, p.slot]).join());
  return JSON.stringify([wallpaper, floor, each.sort()]);
}

/** A diamond's own name: where it is, and what is there. */
export function cellName(layout: Layout, cell: Cell, door: Cell = ROOM.door): string {
  const there = layout.pieces.flatMap((p) => {
    const def = DEFS.get(p.id);
    return def && isFloor(p) && cellsOf(p, def).some((c) => same(c, cell)) ? [def.name] : [];
  });
  if (same(cell, door)) there.unshift('the door');
  const at = `Column ${cell[0] + 1}, row ${cell[1] + 1}`;
  return there.length ? `${at}: ${there.join(', ')}` : at;
}
