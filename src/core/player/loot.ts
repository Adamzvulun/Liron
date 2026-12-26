// What an opened chest held, as words. Apart from chests.ts, which the first load needs, so that
// the names of wares (market.ts) load with the Notice Board.
import { isFurniture, wareName } from './market.ts';
import type { ChestContents } from '../progress/store.ts';

/** One thing that came out of a chest, in the order they rise. */
export interface Loot {
  key: string;
  /** None for something to wear or for your room: no icon here says that. */
  icon?: 'coin' | 'gem' | 'shield';
  text: string;
}

/** What an opened chest held, as lines to show one by one. */
export function lootOf(c: ChestContents): Loot[] {
  const loot: Loot[] = [{ key: 'gold', icon: 'coin', text: `+${c.gold} gold` }];
  if (c.gems)
    loot.push({ key: 'gems', icon: 'gem', text: `+${c.gems} ${c.gems === 1 ? 'gem' : 'gems'}` });
  if (c.item) {
    const name = wareName({ id: c.item });
    const home = isFurniture(c.item);
    loot.push(
      c.itemGold
        ? { key: 'item', icon: 'coin', text: `${name}, already yours: +${c.itemGold} gold` }
        : { key: 'item', text: `${name}, new ${home ? 'for your room' : 'to wear'}` },
    );
  }
  if (c.shield) {
    loot.push(
      c.shieldGold
        ? { key: 'shield', icon: 'coin', text: `Streak shield, you hold 2: +${c.shieldGold} gold` }
        : { key: 'shield', icon: 'shield', text: 'A streak shield' },
    );
  }
  return loot;
}
