// The two links that need a live connection, the wire (wire.ts) and visiting together
// (home/liveLink.ts), load when one is first opened, not with the square (#991). Until then these
// stand in: a caller gets its link at once, and what it said meanwhile is passed on.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { LiveApi, LiveLink, Standing } from '../home/liveLink.ts';
import { reloadIfStale } from '../staleTab.ts';
import type { WireApi, WireLink } from './wire.ts';

/** The wire for a player with no database: no friends, and no line. */
export const NO_WIRE: WireApi = {
  friends: async () => [],
  open: (_friend, h) => {
    queueMicrotask(() => h.onState('failed'));
    return { key: () => {}, close: () => {} };
  },
};

export function laterWire(
  client: SupabaseClient,
  friends: WireApi['friends'],
  load = () => import('./wire.ts'),
): WireApi {
  return {
    friends,
    open(friendId, handlers) {
      let link: WireLink | null = null;
      let closed = false;
      load().then(
        (m) => {
          if (!closed) link = m.supabaseWire(client, friends).open(friendId, handlers);
        },
        (e: unknown) => {
          if (closed) return;
          reloadIfStale(e);
          handlers.onState('failed');
        },
      );
      return {
        // A key pressed before the line is up goes nowhere, as on a line still connecting.
        key: (down, t) => link?.key(down, t),
        close: () => {
          closed = true;
          link?.close();
        },
      };
    },
  };
}

export function laterLive(
  client: SupabaseClient,
  load = () => import('../home/liveLink.ts'),
): LiveApi {
  return {
    join(house, friends, onMates) {
      let link: LiveLink | null = null;
      let spot: Standing | null = null;
      let closed = false;
      load().then(
        (m) => {
          if (closed) return;
          link = m.supabaseLive(client).join(house, friends, onMates);
          if (spot) link.move(spot);
        },
        // The room works without it; nobody else is seen there.
        () => undefined,
      );
      return {
        move(s) {
          spot = s;
          link?.move(s);
        },
        close: () => {
          closed = true;
          link?.close();
        },
      };
    },
  };
}
