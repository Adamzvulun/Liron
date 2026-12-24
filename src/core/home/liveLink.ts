// Visiting together, live (task 9.1, #482; the-home.md §17, ADR 0056). While you're in a house,
// yours or a friend's, the friends there see where you walk, sit and climb, in real time. It goes
// over the wire's kind of channel (ADR 0046): a private Supabase Realtime channel per friendship,
// `visit:<low id>:<high id>`, which only the two friends may join. A guest opens the one to their
// host; a host at home opens one to each friend, so whoever comes by is seen. What goes over it
// is whose house, which room, the cell, the seat, who sent it and when you last did something in
// that tab. Nothing is stored.
//
// With several tabs open you're in one place (#1303): a tab that hears another of yours, used
// more recently, says nothing on that line until that one is gone or you do something here. It
// only asks, showing nothing, after a friend it shows who has no reason to beat to it (#1324).

import type { RealtimeChannel } from '@supabase/realtime-js';
import { ownSession } from '../auth/pageAccount.ts';
import type { Db } from '../auth/db.ts';
import { GONE_AFTER_MS, HERE_EVERY_MS } from '../fellowship/wire.ts';
import { GRIDS, type Grid } from './corner/grid.ts';
// Kept free of the house's content and React: fellowship/liveLinks.ts loads this when a house is
// first opened to friends (#991).
import type { RoomId } from './layout.ts';
import type { Cell } from './path.ts';
import type { Pt } from './projection.ts';

export { GONE_AFTER_MS, HERE_EVERY_MS };

/**
 * Sitting: the point on the floor and the row it's drawn at (Room's `seated`). The point is one
 * of today's picture, so the corner view goes by the seat's own square and the way faced (#1026).
 */
export interface Seat {
  point: Pt;
  row: number;
  square?: Cell;
  facing?: Cell;
}

/** Where you are in a house: which room, the cell, and the seat if you're sitting. */
export interface Standing {
  room: RoomId;
  at: Cell;
  seat: Seat | null;
}

/** A friend in the same house, as last heard. */
export interface Mate extends Standing {
  id: string;
}

/** The pair's channel: the same from both sides. */
export const visitTopic = (a: string, b: string) => (a < b ? `visit:${a}:${b}` : `visit:${b}:${a}`);

/** A cell's coordinates are below this; the room's own grid is checked where it's drawn. */
const MOST_CELLS = 64;

/** After joining, "here" is said once more this much later, in case the friend joined at once. */
export const SAY_AGAIN_MS = 3_000;

/** The most friends a house listens for: Realtime allows 100 channels a connection. */
export const MOST_LINES = 40;

/**
 * Two beats missed, with time to spare before GONE_AFTER_MS: a quiet tab takes over then, before
 * the friend gives up on the old one, or asks after a friend it still shows (#1324).
 */
export const MISSED_MS = 2 * HERE_EVERY_MS + 2_000;

/** What goes over the channel. */
interface Said {
  h: string;
  r: RoomId;
  c: [number, number];
  s?: [number, number, number];
  q?: [number, number];
  f?: [number, number];
}

export const said = (house: string, spot: Standing): Said => ({
  h: house,
  r: spot.room,
  c: [spot.at[0], spot.at[1]],
  ...(spot.seat
    ? {
        s: [Math.round(spot.seat.point[0]), Math.round(spot.seat.point[1]), spot.seat.row] as [
          number,
          number,
          number,
        ],
      }
    : {}),
  ...(spot.seat?.square && spot.seat.facing
    ? {
        q: [spot.seat.square[0], spot.seat.square[1]] as [number, number],
        f: [spot.seat.facing[0], spot.seat.facing[1]] as [number, number],
      }
    : {}),
});

const whole = (n: unknown, below: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < below;
const fine = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 10_000;

const pair = (p: unknown): p is [unknown, unknown] => Array.isArray(p) && p.length === 2;

/** A seat's square and the way faced, or neither: a bad one leaves the point to go by. */
function heardOn(q: unknown, f: unknown, { cols, rows }: Grid): Pick<Seat, 'square' | 'facing'> {
  if (!pair(q) || !whole(q[0], cols) || !whole(q[1], rows) || !pair(f)) return {};
  const [x, y] = f;
  // One step along the grid, one way.
  if (!(x === 0 ? y === 1 || y === -1 : y === 0 && (x === 1 || x === -1))) return {};
  return { square: [q[0], q[1]], facing: [x as number, y as number] };
}

/** Reads what a friend said: whose house and where in it, or null for anything else. */
export function heardSpot(p: unknown): { house: string; spot: Standing } | null {
  if (!p || typeof p !== 'object') return null;
  const { h, r, c, s, q, f } = p as Record<string, unknown>;
  if (typeof h !== 'string' || h.length > 64) return null;
  if (r !== 'home' && r !== 'roof') return null;
  if (!Array.isArray(c) || c.length !== 2 || !whole(c[0], MOST_CELLS) || !whole(c[1], MOST_CELLS))
    return null;
  let seat: Seat | null = null;
  if (s !== undefined) {
    if (
      !Array.isArray(s) ||
      s.length !== 3 ||
      !fine(s[0]) ||
      !fine(s[1]) ||
      !whole(s[2], MOST_CELLS)
    )
      return null;
    seat = { point: [s[0], s[1]], row: s[2], ...heardOn(q, f, GRIDS[r]) };
  }
  return { house: h, spot: { room: r, at: [c[0], c[1]], seat } };
}

/**
 * Who is in this house now, from what each friend last said: pure timing, so it can be tested
 * without a network. `now` is ms on this side's clock.
 */
export class Gathering {
  private heard = new Map<string, { spot: Standing; at: number }>();
  private last = '';

  constructor(
    private readonly house: string,
    private readonly onMates: (mates: Mate[]) => void,
  ) {}

  /** A friend said where they are; true when they've just come into this house. */
  hear(friend: string, house: string, spot: Standing, now: number): boolean {
    if (house !== this.house) {
      const was = this.heard.delete(friend);
      if (was) this.tell();
      return false;
    }
    const fresh = !this.heard.has(friend);
    this.heard.set(friend, { spot, at: now });
    this.tell();
    return fresh;
  }

  /** A friend said goodbye. */
  left(friend: string) {
    if (this.heard.delete(friend)) this.tell();
  }

  /** Call every second or so: a friend silent too long has gone. */
  tick(now: number) {
    let gone = false;
    for (const [id, h] of this.heard) {
      if (now - h.at >= GONE_AFTER_MS) {
        this.heard.delete(id);
        gone = true;
      }
    }
    if (gone) this.tell();
  }

  /** When a friend in this house was last heard. */
  heardAt(friend: string) {
    return this.heard.get(friend)?.at;
  }

  /** Whether a friend is in this house. */
  has(friend: string) {
    return this.heard.has(friend);
  }

  get mates(): Mate[] {
    return [...this.heard].map(([id, { spot }]) => ({ id, ...spot }));
  }

  private tell() {
    const mates = this.mates;
    const key = JSON.stringify(mates);
    if (key === this.last) return;
    this.last = key;
    this.onMates(mates);
  }
}

export interface LiveLink {
  /** Where you are now. */
  move(spot: Standing): void;
  close(): void;
}

export interface LiveApi {
  /**
   * Opens the lines of a house: `house` is its owner's id, `friends` whom to open a line to (a
   * guest: the host; the owner: their friends). `onMates` hears who is in the house.
   */
  join(house: string, friends: readonly string[], onMates: (mates: Mate[]) => void): LiveLink;
}

/** Without a database: nobody else is ever there. */
export const NO_LIVE: LiveApi = {
  join: () => ({ move: () => {}, close: () => {} }),
};

export function supabaseLive(client: Db): LiveApi {
  return {
    join(house, friends, onMates) {
      let closed = false;
      let spot: Standing | null = null;
      const now = () => performance.now();
      const gathering = new Gathering(house, (m) => {
        if (!closed) onMates(m);
      });
      const lines = new Map<string, RealtimeChannel>();
      let live: Awaited<ReturnType<Db['live']>> | null = null;
      let me: string | undefined;
      // When you last did something in this tab, and the latest heard from another of yours.
      let mine = 0;
      let seen = 0;
      // Lines another tab of yours speaks on: the house it's in, since when it's been silent, and
      // the friend's last message already asked after.
      const quiet = new Map<string, { house: string; since: number; asked?: number }>();
      const say = (friend: string, event: string) => {
        const ch = lines.get(friend);
        if (!ch || !spot || quiet.has(friend) || ch.state !== 'joined') return;
        // `u` says who sent it: your own other tabs are on this line too (#1270).
        const payload = { ...said(house, spot), u: me, t: mine };
        void ch.send({ type: 'broadcast', event, payload });
      };
      const speak = (friend: string) => {
        quiet.delete(friend);
        say(friend, 'here');
      };
      // Past anything heard, so a slow clock can't stop you; the fraction settles a tie.
      const touch = () => {
        mine = Math.max(Date.now(), seen + 1) + Math.random();
      };
      // Another tab of yours spoke. An older build's names no time and can't fall quiet, so it
      // silences nobody.
      const another = (friend: string, where: string, t: unknown) => {
        // Nor does a number too big to be a time, which +1 couldn't pass.
        if (typeof t !== 'number' || !(t < 1e15)) return;
        seen = Math.max(seen, t);
        if (t > mine) quiet.set(friend, { house: where, since: now() });
        // It was used before this one, so it hasn't heard this one: tell it.
        else if (t < mine) say(friend, 'here');
      };
      // Looking at a tab is using it: a tab shut with no goodbye leaves the others quiet.
      const shown = () => {
        if (document.visibilityState !== 'visible' || !quiet.size) return;
        touch();
        for (const f of [...quiet.keys()]) speak(f);
      };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', shown);
      const timer = setInterval(() => {
        gathering.tick(now());
        for (const [f, q] of quiet) {
          // The other tab beats only to a friend in its house: only then is silence news.
          const at = gathering.heardAt(f);
          if (q.house === house && at !== undefined) {
            if (now() - q.since >= MISSED_MS) speak(f);
            continue;
          }
          q.since = now();
          // The other tab is elsewhere, so your friend doesn't see you and won't beat: ask, once.
          if (at === undefined || now() - at < MISSED_MS || q.asked === at) continue;
          const ch = lines.get(f);
          // A line reconnecting keeps the question for the next second.
          if (ch?.state !== 'joined') continue;
          q.asked = at;
          void ch.send({ type: 'broadcast', event: 'who', payload: { u: me } });
        }
      }, 1_000);
      // The beat goes only to friends in this house: an empty line costs nothing. Someone coming
      // in says so as they join (and once more, in case both joined at once), and is answered.
      const beat = setInterval(() => {
        for (const f of lines.keys()) if (gathering.has(f)) say(f, 'here');
      }, HERE_EVERY_MS);
      const again = new Set<ReturnType<typeof setTimeout>>();

      void (async () => {
        me = (await ownSession(client))?.user.id;
        if (closed || !me) return;
        live = await client.live();
        await live.setAuth();
        if (closed) return;
        for (const friend of friends.slice(0, MOST_LINES)) {
          if (friend === me) continue;
          const ch = live.channel(visitTopic(me, friend), {
            config: { private: true, broadcast: { self: false } },
          });
          lines.set(friend, ch);
          const from = (p: unknown) => (p as { u?: unknown } | null | undefined)?.u;
          // Only the friend's, or an older tab's, which names no sender.
          const theirs = (p: unknown) => from(p) === undefined || from(p) === friend;
          const heard = ({ payload }: { payload: unknown }) => {
            const got = heardSpot(payload);
            if (!got || closed) return;
            if (from(payload) === me) another(friend, got.house, (payload as { t?: unknown }).t);
            if (!theirs(payload)) return;
            // Answer a newcomer at once, so both see each other without waiting for a beat.
            if (gathering.hear(friend, got.house, got.spot, now())) say(friend, 'here');
          };
          ch.on('broadcast', { event: 'here' }, heard)
            .on('broadcast', { event: 'at' }, heard)
            .on('broadcast', { event: 'who' }, ({ payload }) => {
              if (theirs(payload)) say(friend, 'here');
            })
            .on('broadcast', { event: 'bye' }, ({ payload }) => {
              // Your other tab's goodbye: you're still here, so say so.
              if (from(payload) === me) speak(friend);
              else if (theirs(payload)) gathering.left(friend);
            })
            .subscribe((status) => {
              if (status !== 'SUBSCRIBED') return;
              say(friend, 'here');
              const t = setTimeout(() => {
                again.delete(t);
                if (!gathering.has(friend)) say(friend, 'here');
              }, SAY_AGAIN_MS);
              again.add(t);
            });
        }
      })().catch(() => undefined);

      return {
        move(s) {
          const first = spot === null;
          // Only a change is you doing something: a room can tell the same place twice.
          const acted =
            !spot || JSON.stringify(said(house, s)) !== JSON.stringify(said(house, spot));
          spot = s;
          if (acted) touch();
          // Moves go to friends in this house; the first place you stand, and the first after
          // being quiet, to every line.
          for (const f of lines.keys()) {
            const woke = acted && quiet.delete(f);
            if (gathering.has(f)) say(f, 'at');
            else if (first || woke) say(f, 'here');
          }
        },
        close() {
          closed = true;
          clearInterval(timer);
          clearInterval(beat);
          if (typeof document !== 'undefined')
            document.removeEventListener('visibilitychange', shown);
          for (const t of again) clearTimeout(t);
          for (const [f, ch] of lines) {
            if (ch.state === 'joined' && spot) say(f, 'bye');
            void live?.removeChannel(ch);
          }
          lines.clear();
        },
      };
    },
  };
}
