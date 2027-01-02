// The keeper's room in the browser's history (#1400): one entry for the room and one for an
// opened player, so one Back is one step. In the startup script: App reads it.
import { createContext } from 'react';
import { pushEntry } from '../router.ts';
import { ADMIN_PATH } from './path.ts';

/** What an entry's state holds. The player is never in the address. */
type Entry = { keeper?: { player?: string } } | null;

/** 0: not in the room; 1: in it; 2: on a player. At /admin the page's own entry is the room's. */
export function levelOf(state: unknown, path: string): 0 | 1 | 2 {
  const keeper = (state as Entry)?.keeper;
  return keeper?.player ? 2 : keeper || path === ADMIN_PATH ? 1 : 0;
}

export const playerOf = (state: unknown) => (state as Entry)?.keeper?.player;

const level = () => levelOf(window.history.state, window.location.pathname);

// A second tap before the first is drawn must not make a second entry.
export const openRoom = () => {
  if (level() === 0) pushEntry({ keeper: {} });
};
export const openPlayer = (id: string) => {
  if (level() < 2) pushEntry({ keeper: { player: id } });
};

/** What the sheet hands the room inside it. */
export interface Room {
  /** How deep the drawn page is. */
  atRef: { current: number };
  /** That page's history entry. */
  entryRef: { current: number | undefined };
  /** A step of our own under way: 'leaving', or the level a Back was undone to ask about. */
  goingRef: { current: 'leaving' | 0 | 1 | null };
  /** Set by the room's chunk (Leaving.tsx): true when it asks first. */
  asksRef: { current: ((to: 0 | 1) => boolean) | null };
  leave: (to: 0 | 1) => void;
  /** What ×, Escape and “‹ People” do: leave, unless asked first. */
  ask: (to: 0 | 1) => void;
}

export const RoomContext = createContext<Room | null>(null);
