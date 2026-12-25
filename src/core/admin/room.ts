// The keeper's room in the browser's history (#1400): one entry for the room and one for an
// opened player, so one Back is one step. In the startup script: App reads it.
import { createContext, useEffect } from 'react';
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

/** What “‹ People” does: the sheet's way, which asks before dropping anything. */
export const RoomBack = createContext(() => window.history.back());

type Draft = 'gift' | 'message';
const drafts = new Set<{ kind: Draft }>();

/** Something half-written that leaving would drop. */
export const hasDraft = (kind?: Draft) => [...drafts].some((d) => !kind || d.kind === kind);

/** Says so while `dirty`: the sheet asks first, and the browser does where the page is left. */
export function useDraft(kind: Draft, dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const draft = { kind };
    drafts.add(draft);
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => {
      drafts.delete(draft);
      window.removeEventListener('beforeunload', ask);
    };
  }, [kind, dirty]);
}
