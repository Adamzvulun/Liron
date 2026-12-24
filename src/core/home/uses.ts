// What the two rooms of Your House share about using a piece (docs/game/the-home.md §4–5).
import {
  FURNITURE_PIECES,
  STARTER_PIECES,
  type Does,
  type PieceDef,
  type Placed,
} from './layout.ts';
import { cellKey, type Cell } from './path.ts';

export const DEFS: ReadonlyMap<string, PieceDef> = new Map(
  [...STARTER_PIECES, ...FURNITURE_PIECES].map((d) => [d.id, d]),
);

/** What using a piece does, for the list "In this room" and the corner view's button. */
export const USES: Record<Does, string> = {
  wardrobe: 'open the wardrobe',
  trophies: 'see your trophies',
  ledger: 'read your ledger',
  fellowship: 'open the Fellowship',
  sit: 'sit down',
  light: 'light or put out',
  look: 'look',
};

/** The same in a friend's room, where only their shelf and letterbox open (§8). */
export const VISITING: Record<Does, string> = {
  ...USES,
  wardrobe: 'look',
  trophies: 'see their trophies',
  ledger: 'look',
  fellowship: 'leave a note',
};

export const thingName = (def: PieceDef, uses: Record<Does, string> = USES): string =>
  `${def.name.charAt(0).toUpperCase()}${def.name.slice(1)}: ${uses[def.does]}`;

export const STEPS: Record<string, Cell> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
};

/** A longer walk than this and a piece opens as you set off (§12). */
export const OPEN_AFTER_MS = 2000;

/**
 * The piece you face, or failing that one you stand by (§4). `standsBy` says whether this is a
 * square to use a piece from, `onWallAhead` whether it hangs on the wall you face, which wins.
 */
export function faced(
  pieces: readonly Placed[],
  blocked: ReadonlyMap<string, string>,
  [x, y]: Cell,
  [dx, dy]: Cell,
  standsBy: (p: Placed, def: PieceDef) => boolean,
  onWallAhead: (p: Placed) => boolean,
): string | null {
  const ahead = blocked.get(cellKey([x + dx, y + dy]));
  if (ahead) return ahead;
  const by = pieces.filter((p) => {
    const def = DEFS.get(p.id);
    return def && def.place !== 'rug' && standsBy(p, def);
  });
  return (by.find(onWallAhead) ?? by[0])?.id ?? null;
}
