// What the dice table asks of the game (#1964): the platform hands it over, so the screen needs
// neither the store nor the player.
import { createContext } from 'react';
import type { DiceBet, DiceTable, DiceThrow } from '../progress/store.ts';

export interface DiceApi {
  /** The table and the purse as they stand; rejects when the database doesn’t know dice. */
  open(): Promise<{ table: DiceTable; gold: number }>;
  throw(key: string, bet: DiceBet, stake: number): Promise<DiceThrow>;
  /** Shows the gold in the game’s purse: only once the player may see it. */
  show(gold: number): void;
  /** `open` has answered once, so the way in stands there at once the next time. */
  known?: boolean;
}

export const DiceContext = createContext<DiceApi | null>(null);
