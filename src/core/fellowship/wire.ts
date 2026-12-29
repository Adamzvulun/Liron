// The wire: live Morse between two friends (task 3.6, #331; ADR 0046). A private Supabase
// Realtime channel per friendship, `wire:<low id>:<high id>`, which only the two friends may
// join (migration 20270103000000_the_wire.sql). What goes over it is the key's edges, each with
// the sender's own clock, and a short "here" now and then, so each side knows the other is on
// the line; each says who sent it. Nothing is stored.

import type { RealtimeChannel } from '@supabase/realtime-js';
import { ownSession } from '../auth/pageAccount.ts';
import type { Db } from '../auth/db.ts';

/** One edge of the friend's key: down or up, at `t` ms on their clock since their line opened. */
export interface KeyEdge {
  down: boolean;
  t: number;
}

/**
 * - `connecting`: joining the line.
 * - `waiting`: on the line; the friend isn't.
 * - `open`: both on the line.
 * - `dropped`: the connection fell; it's coming back by itself.
 * - `lost`: it didn't come back. Close and open again.
 * - `failed`: the line couldn't be opened at all.
 */
export type WireState = 'connecting' | 'waiting' | 'open' | 'dropped' | 'lost' | 'failed';

export interface WireHandlers {
  onEdge(edge: KeyEdge): void;
  onState(state: WireState): void;
}

export interface WireLink {
  /** Sends an edge of your key; `t` is ms on your clock since the line opened. */
  key(down: boolean, t: number): void;
  close(): void;
}

export interface WireApi {
  /** Friends you can open a line to (none for a player alone). */
  friends(): Promise<{ id: string; name: string }[]>;
  open(friendId: string, handlers: WireHandlers): WireLink;
}

/** The pair's channel name: the same from both sides. */
export const wireTopic = (a: string, b: string) => (a < b ? `wire:${a}:${b}` : `wire:${b}:${a}`);

/** How often each side says it's here, and how long silence means the friend has gone. */
export const HERE_EVERY_MS = 5_000;
export const GONE_AFTER_MS = 16_000;
/** How long a dropped line may take to come back before it's called lost. */
export const LOST_AFTER_MS = 20_000;

/**
 * Keeps the line's state from what the channel says and what the friend sends: pure timing, so
 * it can be tested without a network. `now` is ms on this side's clock.
 */
export class LineWatch {
  private joined = false;
  private everJoined = false;
  private heardAt: number | null = null;
  private droppedAt: number | null = null;
  private last: WireState = 'connecting';

  constructor(private readonly onState: (s: WireState) => void) {}

  /** The channel's own status, as realtime-js reports it. */
  status(status: string, now: number) {
    if (status === 'SUBSCRIBED') {
      this.joined = true;
      this.everJoined = true;
      this.droppedAt = null;
    } else if (this.everJoined) {
      this.joined = false;
      this.droppedAt ??= now;
    } else {
      this.set('failed');
      return;
    }
    this.update(now);
  }

  /** Anything from the friend: a key edge or a "here". */
  heard(now: number) {
    this.heardAt = now;
    this.update(now);
  }

  /** The friend said goodbye. */
  left(now: number) {
    this.heardAt = null;
    this.update(now);
  }

  /** Call every second or so: silence and slow reconnects are noticed here. */
  tick(now: number) {
    this.update(now);
  }

  get state() {
    return this.last;
  }

  private update(now: number) {
    if (this.last === 'failed' || this.last === 'lost') return;
    if (!this.joined) {
      if (this.droppedAt === null) return;
      this.set(now - this.droppedAt > LOST_AFTER_MS ? 'lost' : 'dropped');
      return;
    }
    const here = this.heardAt !== null && now - this.heardAt < GONE_AFTER_MS;
    this.set(here ? 'open' : 'waiting');
  }

  private set(s: WireState) {
    if (s === this.last) return;
    this.last = s;
    this.onState(s);
  }
}

export function supabaseWire(
  client: Db,
  friends: () => Promise<{ id: string; name: string }[]>,
): WireApi {
  return {
    friends,
    open(friendId, given) {
      let closed = false;
      // Nothing reaches the screen once it has closed the line: removing the channel reports
      // CLOSED, and edges already on their way still arrive (review, 2026-11-19).
      const h: WireHandlers = {
        onState: (s) => {
          if (!closed) given.onState(s);
        },
        onEdge: (e) => {
          if (!closed) given.onEdge(e);
        },
      };
      const watch = new LineWatch(h.onState);
      let channel: RealtimeChannel | null = null;
      let live: Awaited<ReturnType<Db['live']>> | null = null;
      let me: string | undefined;
      const now = () => performance.now();
      // The screen has said the line is down, or never opened. The channel may still rejoin by
      // itself: then nothing but the goodbye goes out, and nothing of theirs is played (#1662).
      const over = () => watch.state === 'lost' || watch.state === 'failed';
      const say = (event: string, payload: Record<string, unknown> = {}) => {
        if (over() && event !== 'bye') return;
        // `u` says who sent it: your own other tabs are on this line too (#1302).
        void channel?.send({ type: 'broadcast', event, payload: { ...payload, u: me } });
      };
      // Only the friend's, or an older tab's, which names no sender.
      const theirs = (p: unknown) => {
        const u = (p as { u?: unknown } | null | undefined)?.u;
        return u === undefined || u === friendId;
      };
      let lastHere = 0;
      const timer = setInterval(() => {
        watch.tick(now());
        const on = watch.state === 'open' || watch.state === 'waiting';
        if (on && now() - lastHere >= HERE_EVERY_MS) {
          lastHere = now();
          say('here');
        }
      }, 1_000);

      void (async () => {
        me = (await ownSession(client))?.user.id;
        if (closed) return;
        if (!me) {
          h.onState('failed');
          return;
        }
        live = await client.live();
        await live.setAuth();
        if (closed) return;
        channel = live.channel(wireTopic(me, friendId), {
          config: { private: true, broadcast: { self: false } },
        });
        channel
          .on('broadcast', { event: 'key' }, ({ payload }) => {
            const p = payload as { d?: unknown; t?: unknown } | null | undefined;
            if (!theirs(p) || typeof p?.t !== 'number' || !Number.isFinite(p.t)) return;
            watch.heard(now());
            if (!over()) h.onEdge({ down: p.d === 1, t: p.t });
          })
          .on('broadcast', { event: 'here' }, ({ payload }) => {
            if (!theirs(payload)) return;
            const first = watch.state !== 'open';
            watch.heard(now());
            // Answer a newcomer at once, so both sides open together.
            if (first && now() - lastHere > 500) {
              lastHere = now();
              say('here');
            }
          })
          .on('broadcast', { event: 'bye' }, ({ payload }) => {
            if (theirs(payload)) watch.left(now());
          })
          .subscribe((status) => {
            watch.status(status, now());
            if (status === 'SUBSCRIBED') {
              lastHere = now();
              say('here');
            }
          });
      })().catch(() => h.onState('failed'));

      return {
        key: (down, t) => say('key', { d: down ? 1 : 0, t: Math.round(t) }),
        close: () => {
          closed = true;
          clearInterval(timer);
          // Only over a line that is up: on a refused or half-open channel the client would
          // post it over HTTP instead, a request with no one to hear it (review, 2026-11-19).
          if (channel?.state === 'joined') say('bye');
          const c = channel;
          channel = null;
          if (c) void live?.removeChannel(c);
        },
      };
    },
  };
}
