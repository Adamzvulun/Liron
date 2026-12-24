// The keeper's sample friends and challenges (#1216): "Unlock everything" switches them on, so
// every place that needs a friend can be seen without one. Each friend source is wrapped here.
// They are drawn only for an account the server lists as a keeper (admin_listed) that has its
// own flag set in this browser. A call naming a sample never reaches the server, flag or not.
// The samples themselves (sampleData.ts), and what the player's own store does with them
// (sampleGear.ts), load only when they are on.

import { adminListed } from '../admin/keeper.ts';
import type { Db } from '../auth/db.ts';
import type { LiveApi } from '../home/liveLink.ts';
import type { ProgressStore } from '../progress/store.ts';
import {
  ChallengeError,
  takenOn,
  takeOn,
  type Challenge,
  type ChallengeSource,
} from './challenges.ts';
import type { FellowshipSource } from './fellowship.ts';
import type { World } from './sampleData.ts';
import { TogetherError, type TogetherSource } from './together.ts';
import type { WireApi } from './wire.ts';

/** How every sample's id starts: a UUID of no version, so the database never makes one. */
export const SAMPLE_PREFIX = '5a3b1e00-0000-0000-0000-';

export const isSample = (v: unknown): boolean =>
  typeof v === 'string' && v.toLowerCase().startsWith(SAMPLE_PREFIX);
const namesSample = (v: unknown): boolean =>
  isSample(v) || (Array.isArray(v) && v.some(namesSample));

/** The reads that are a sample roof (#1249): friends are told nothing of one. */
export const sampleRoofs = new WeakSet<object>();

type Client = Pick<Db, 'rpc' | 'auth'>;

const PREFIX = 'waymark:samples:';
const flagKey = (account: string) => `${PREFIX}${account}`;
/** What the keeper is trying (sampleGear.ts): gear, a title, sample rooms. Goes when the samples do. */
export const triedKey = (account: string) => `${flagKey(account)}:tried`;

/** The account the samples are on for, and since when (ISO). */
export interface SamplesOn {
  account: string;
  since: string;
}

const watchers = new Set<() => void>();
/** Calls `changed` when the samples are switched, in this tab or another. */
export function watchSamples(changed: () => void): () => void {
  const elsewhere = (e: StorageEvent) => {
    // Only the switch itself: what is tried on changes nothing for another tab.
    if (e.key?.startsWith(PREFIX) && !e.key.endsWith(':tried')) changed();
  };
  watchers.add(changed);
  window.addEventListener('storage', elsewhere);
  return () => {
    watchers.delete(changed);
    window.removeEventListener('storage', elsewhere);
  };
}
const accountOf = async (client: Client) => (await client.auth.getSession()).data.session?.user.id;

/** When this account's samples were switched on, or null. */
function flag(account: string): string | null {
  try {
    return localStorage.getItem(flagKey(account));
  } catch (e) {
    console.warn('samples: storage is blocked', e);
    return null;
  }
}

/** Whether the signed-in account has samples switched on in this browser. */
export async function samplesShown(client: Client): Promise<boolean> {
  const account = await accountOf(client);
  return !!account && flag(account) !== null;
}

/** Switches the signed-in account's samples on or off; false if it couldn't be kept. */
export async function setSamples(client: Client, on: boolean): Promise<boolean> {
  try {
    const account = await accountOf(client);
    if (!account) return false;
    if (on) localStorage.setItem(flagKey(account), String(Date.now()));
    else {
      localStorage.removeItem(flagKey(account));
      localStorage.removeItem(triedKey(account));
      if (isSample(takenOn()?.id)) takeOn(null);
    }
    watchers.forEach((changed) => changed());
    return true;
  } catch (e) {
    console.warn('samples: the switch couldn’t be kept', e);
    return false;
  }
}

/**
 * `real` with `own` in place of some methods. Every other method, one added later too, is
 * refused when an argument names a sample.
 */
function guard<T extends object>(real: T, own: Partial<T>): T {
  const all = Object.entries(real).map(([name, method]) => [
    name,
    own[name as keyof T] ??
      ((...args: unknown[]) =>
        args.some(namesSample)
          ? Promise.reject(new Error('A sample is never sent to the server.'))
          : (method as (...a: unknown[]) => unknown)(...args)),
  ]);
  return Object.fromEntries(all) as T;
}

/**
 * The player's own store, as `sampleStore` wraps it, loaded the first time the samples are on.
 * One copy from then on, also once they are off: it remembers what it showed and keeps that out
 * of saves. Until then nothing was shown, so every call is the real store's.
 */
export function lazySampleStore(
  real: ProgressStore,
  on: () => Promise<SamplesOn | null>,
  load = () => import('./sampleGear.ts'),
): ProgressStore {
  let loaded: ProgressStore | undefined;
  async function store(): Promise<ProgressStore> {
    if (loaded || !(await on())) return loaded ?? real;
    try {
      const { sampleStore } = await load();
      // Two calls at once share the first one made.
      return (loaded ??= sampleStore(real, on));
    } catch (e) {
      // shortcut: some browsers keep a failed import() until the page reloads; only the keeper's
      // samples wait for that.
      console.warn('samples: not shown', e);
      return real;
    }
  }
  return {
    ...real,
    profile: async () => (await store()).profile(),
    home: async (where) => (await store()).home(where),
    // Not through `store`: sampleStore takes its copy of the room, and its place in line, at once.
    saveHome: (layout, where) => (loaded ?? real).saveHome(layout, where),
    setAvatar: async (look) => (await store()).setAvatar(look),
    achievements: async () => (await store()).achievements(),
    setTitle: async (title) => (await store()).setTitle(title),
  };
}

/** The wrappers for one page's sources; they share one set of samples. */
export function samplesFor(client: Client | null) {
  /** Set by `fellowship` below, for your own name in the sample league. */
  let people: FellowshipSource | null = null;
  let keeper: { account: string; listed: Promise<boolean> } | null = null;
  let kept: { key: string; world: World } | null = null;

  /** Whether the samples are on for whoever is signed in now; else null. */
  async function on(): Promise<SamplesOn | null> {
    if (!client) return null;
    try {
      const account = await accountOf(client);
      const since = account ? flag(account) : null;
      if (!account || since === null) return null;
      if (keeper?.account !== account) keeper = { account, listed: adminListed(client) };
      if (!(await keeper.listed)) {
        keeper = null; // asked again next time: the answer may have been an error
        return null;
      }
      return { account, since: new Date(Number(since) || 0).toISOString() };
    } catch (e) {
      console.warn('samples: not shown', e);
      return null;
    }
  }

  /** The samples themselves, if they are on; else null. */
  async function world(): Promise<World | null> {
    const who = await on();
    if (!who) return null;
    const { account, since } = who;
    try {
      const key = `${account}:${since}`;
      if (kept?.key !== key) {
        const { makeWorld } = await import('./sampleData.ts');
        // Two reads at once share the first one made.
        if (kept?.key !== key) kept = { key, world: makeWorld(account, new Date()) };
      }
      return kept.world;
    } catch (e) {
      console.warn('samples: not shown', e);
      return null;
    }
  }

  /** The real list, with the samples beside it when they are on. */
  async function beside<R>(real: Promise<R[]>, pick: (w: World) => R[]): Promise<R[]> {
    const [rows, w] = await Promise.all([real, world()]);
    return w ? [...rows, ...pick(w)] : rows;
  }

  return {
    on,
    fellowship(real: FellowshipSource): FellowshipSource {
      people = real;
      return guard(real, {
        cards: () => beside(real.cards(), (w) => w.cards),
        requests: () => beside(real.requests(), (w) => w.requests),
        notes: () => beside(real.notes(), (w) => w.notes),
        feed: async () => {
          const rows = await beside(real.feed(), (w) => w.feed);
          return [...rows].sort((a, b) => b.day.localeCompare(a.day));
        },
        answer: async (id, accept) => {
          if (!isSample(id)) return real.answer(id, accept);
          const w = await world();
          const asked = w?.requests.find((r) => r.id === id);
          if (!w || !asked) return;
          w.requests = w.requests.filter((r) => r !== asked);
          if (accept) w.cards.push(w.card(asked));
        },
        remove: async (id) => {
          if (!isSample(id)) return real.remove(id);
          const w = await world();
          if (!w) return;
          // What the database stops showing once a friendship ends.
          const theirs = (c: Challenge) => c.from.id === id || c.to.id === id;
          if (w.challenges.some((c) => c.id === takenOn()?.id && theirs(c))) takeOn(null);
          w.challenges = w.challenges.filter((c) => !theirs(c));
          w.cards = w.cards.filter((c) => c.id !== id);
          w.requests = w.requests.filter((r) => r.id !== id);
          w.feed = w.feed.filter((m) => m.who !== id);
          w.notes = w.notes.filter((n) => n.from !== id);
          w.gifts = w.gifts.filter((g) => g.from !== id);
          w.league = w.league.filter((r) => r.id !== id);
          w.left = Object.fromEntries(Object.entries(w.left).filter(([to]) => to !== id));
        },
        home: async (id, where = 'home') => {
          if (!isSample(id)) return real.home(id, where);
          return (where === 'home' && (await world())?.room) || null;
        },
        leaveNote: async (id, note) => {
          if (!isSample(id)) return real.leaveNote(id, note);
          const w = await world();
          if (w) w.left[id] = note;
        },
        noteFor: async (id) => {
          if (!isSample(id)) return real.noteFor(id);
          return (await world())?.left[id] ?? null;
        },
      });
    },

    challenges(real: ChallengeSource): ChallengeSource {
      return guard(real, {
        list: () => beside(real.list(), (w) => w.challenges.map((c) => ({ ...c }))),
        decline: async (id) => {
          if (!isSample(id)) return real.decline(id);
          const c = (await world())?.challenges.find((x) => x.id === id);
          if (c?.state === 'open') c.state = 'declined';
        },
        send: async (friendId, sessionId) => {
          if (isSample(friendId)) throw new ChallengeError('sample');
          return real.send(friendId, sessionId);
        },
        record: async (sessionId, kind, score) => {
          if (isSample(sessionId)) return null;
          const taken = takenOn();
          if (!taken || taken.kind !== kind || !isSample(taken.id))
            return real.record(sessionId, kind, score);
          takeOn(null); // first, so the round is saved as any other
          const saved = await real.record(sessionId, kind, score);
          const w = await world();
          if (!saved) {
            if (w) takeOn(taken);
            return saved;
          }
          const c = w?.challenges.find((x) => x.id === taken.id && x.state === 'open');
          if (!c) return saved;
          c.state = 'answered';
          c.to = { ...c.to, score };
          return { answered: { name: taken.name, theirs: taken.theirs } };
        },
      });
    },

    together(real: TogetherSource): TogetherSource {
      return guard(real, {
        quest: async () => {
          const quest = await real.quest();
          if (quest) return quest;
          const w = await world();
          return w?.cards.length ? w.quest : null; // a quest needs a friend
        },
        league: async () => {
          const [league, w] = await Promise.all([real.league(), world()]);
          // A real league with anyone else in it is shown as it is.
          if (!w?.league.length || league?.rows.some((r) => !r.me)) return league;
          let rows = league?.rows;
          if (!rows) {
            const me = (await people?.cards())?.find((c) => c.me);
            rows = me ? [{ id: me.id, name: me.name, xp: 0, me: true }] : [];
          }
          return {
            lastWeek: 0,
            reward: null,
            ...league,
            rows: [...rows, ...w.league].sort((a, b) => b.xp - a.xp),
          };
        },
        gifts: () => beside(real.gifts(), (w) => w.gifts),
        give: async (friendId, item) => {
          if (isSample(friendId)) throw new TogetherError('sample');
          return real.give(friendId, item);
        },
      });
    },

    /** A sample is never there: the line waits, as for a friend who is away. */
    wire(real: WireApi): WireApi {
      return guard(real, {
        open: (friendId, handlers) => {
          if (!isSample(friendId)) return real.open(friendId, handlers);
          let closed = false;
          queueMicrotask(() => {
            if (!closed) handlers.onState('waiting');
          });
          return {
            key: () => {},
            close: () => {
              closed = true;
            },
          };
        },
      });
    },

    live(real: LiveApi): LiveApi {
      return guard(real, {
        join: (house, friends, onMates) => {
          const others = friends.filter((f) => !isSample(f));
          if (isSample(house) || (friends.length > 0 && others.length === 0))
            return { move: () => {}, close: () => {} };
          return real.join(house, others, onMates);
        },
      });
    },
  };
}
