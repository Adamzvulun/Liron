import { DYES, GEAR, SLOTS } from '../avatar/looks.ts';
import home from '../../../content/core/home.json' with { type: 'json' };
import { MAX_SHIELDS } from '../progress/economy.ts';
import type { Ware } from '../progress/store.ts';

// Read from the content, not layout.ts, so the stall and the chests don't load the room's rules.
const FURNITURE = new Map(
  home.items
    .filter((i) => i.type === 'home-furniture' || i.type === 'home-style')
    .map((i) => [i.id, i.data as { name: string; place?: string; line?: string }]),
);
const furniture = (id: string) => FURNITURE.get(id);

/** Whether an item is for the room, furniture or a wallpaper or floor (§7, #443). */
export const isFurniture = (id: string): boolean => FURNITURE.has(id);

/** A ware for your house: shown in your room. */
export const forHome = (w: Pick<Ware, 'kind'>): boolean =>
  w.kind === 'furniture' || w.kind === 'style' || w.kind === 'treasure';

/** A ware's name: the gear's, the dye's or the furniture's, or the streak shield. */
export function wareName(w: Pick<Ware, 'id'>): string {
  const piece = furniture(w.id);
  if (piece) return piece.name.charAt(0).toUpperCase() + piece.name.slice(1);
  return (
    GEAR.find((g) => g.id === w.id)?.name ??
    DYES.find((d) => d.id === w.id)?.label ??
    (w.id === 'streak-shield' ? 'Streak shield' : w.id)
  );
}

/** What the ware is, in a few words. */
export function wareNote(w: Ware): string {
  if (w.kind === 'functional')
    return `Saves your streak on a missed day. Hold up to ${MAX_SHIELDS}.`;
  if (w.kind === 'color') return 'Dyes your traveler’s tunic.';
  // A rare thing has its own line.
  if (w.kind === 'treasure') return furniture(w.id)?.line ?? '';
  const rarity = w.rarity.charAt(0).toUpperCase() + w.rarity.slice(1);
  if (w.kind === 'furniture' || w.kind === 'style')
    return `${rarity} · ${furniture(w.id)?.place === 'wall' ? 'for your wall' : 'for your room'}`;
  if (!w.slot) return rarity;
  // A pet is a companion; the rest is worn on the slot named (head, torso, …).
  const slot = SLOTS.find((s) => s.id === w.slot)?.label.toLowerCase() ?? w.slot;
  return `${rarity} · ${slot}`;
}

/** Where a ware just bought is found, in the words of the screen that holds it (#1418). */
export function whereIs(w: Pick<Ware, 'id' | 'kind' | 'slot'> & Partial<Ware>): string {
  if (w.kind === 'treasure') return 'At your house, press Decorate.';
  if (w.kind === 'furniture') return 'At your house, press Decorate. It’s under “In the tray”.';
  if (w.kind === 'style') {
    const under = w.id.startsWith('floor-') ? 'Floor' : 'Wallpaper';
    return `At your house, press Decorate, then choose it under ${under}.`;
  }
  const under = w.kind === 'color' ? 'Tunic dye' : SLOTS.find((s) => s.id === w.slot)?.label;
  return `In the Wardrobe, look under Gear, then ${under}.`;
}

/** Said while another go at them is on its way. */
export const READING_HOME = 'Reading your room…';

/** Said when your walls and floor can’t be read, on the board and in “See it at home”. */
export const UNREAD_HOME =
  'Your room couldn’t be read, so these are the starting walls and floor. Check your connection.';
