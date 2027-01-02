// Trading a thing for a thing with a friend (#1948), through the database's functions (#1947).
// Every rule is the database's; this reads its answers.
import { wareName } from '../player/market.ts';
import type { Db } from '../auth/db.ts';

export type Whose = 'yours' | 'theirs' | null;

export interface Offer {
  id: string;
  /** You made it; else it was made to you. */
  mine: boolean;
  to: string;
  /** The other player's name. */
  name: string;
  /** What the one who offered gives, and what they ask for. */
  give: string;
  want: string;
  until: string;
  state: 'open' | 'yes' | 'no' | 'back';
  /** What stands in the way of a yes right now, and whose thing it is about. */
  why: string | null;
  whose: Whose;
}

export interface TradeThings {
  mine: { id: string; why: string | null }[];
  theirs: string[];
  /** Offers you can still make now; null if the database didn't say. */
  left: number | null;
}

export class TradeError extends Error {
  constructor(
    /** The database's hint, or 'failed' for anything that isn't a refusal. */
    readonly hint: string,
    readonly whose: Whose = null,
  ) {
    super(hint);
  }
}

export interface Trades {
  things(friend: string): Promise<TradeThings>;
  /**
   * Open offers and lately closed ones; rejects on a database without trades. `fresh`, as the
   * screen opens, reads what you own again too: a friend may have said yes since it was read.
   */
  list(fresh?: boolean): Promise<Offer[]>;
  /** The same offer asked again keeps its key until an answer comes, so it is made once. */
  offer(friend: string, give: string, want: string): Promise<Offer>;
  answer(id: string, yes: boolean): Promise<Offer>;
  withdraw(id: string): Promise<Offer>;
}

const UUID = /^[0-9a-f-]{36}$/i;
const STATES = ['open', 'yes', 'no', 'back'] as const;
const record = (v: unknown) =>
  v && typeof v === 'object' ? (v as Record<string, unknown>) : undefined;
/** Can this build name it? A newer kind of thing it can't, and never shows its id. */
export const isNamed = (id: string) => wareName({ id }) !== id;
const named = (v: unknown): v is string => typeof v === 'string' && isNamed(v);
const word = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 40) : null);
const whose = (v: unknown): Whose => (v === 'yours' || v === 'theirs' ? v : null);

export function readOffer(raw: unknown, me: string): Offer | null {
  const r = record(raw);
  const state = STATES.find((s) => s === r?.state);
  if (!r || !state || typeof r.id !== 'string' || !UUID.test(r.id)) return null;
  if (typeof r.from !== 'string' || typeof r.to !== 'string') return null;
  if (typeof r.give !== 'string' || typeof r.want !== 'string') return null;
  if (typeof r.until !== 'string' || Number.isNaN(Date.parse(r.until))) return null;
  return {
    id: r.id,
    mine: r.from === me,
    to: r.to,
    // Null once the two are no longer friends.
    name: r.name === null ? 'Someone who was your friend' : word(r.name)?.trim() || 'A traveler',
    give: r.give,
    want: r.want,
    until: r.until,
    state,
    why: word(r.why),
    whose: whose(r.whose),
  };
}

export function readThings(raw: unknown): TradeThings | null {
  const r = record(raw);
  if (!r || !Array.isArray(r.mine) || !Array.isArray(r.theirs)) return null;
  return {
    mine: r.mine.flatMap((x) => {
      const t = record(x);
      return t && named(t.id) ? [{ id: t.id, why: word(t.why) }] : [];
    }),
    theirs: r.theirs.flatMap((x) => {
      const t = record(x);
      return t && named(t.id) ? [t.id] : [];
    }),
    left: typeof r.left === 'number' ? r.left : null,
  };
}

/** An open offer made to you: what puts mail in the letterbox. */
export const waitingForYou = (offers: readonly Offer[]) =>
  offers.some((o) => !o.mine && o.state === 'open');

/** `onSwap` reads again what you own; null means it couldn't, and it is asked again. */
export function supabaseTrades(client: Db, onSwap: () => Promise<unknown>): Trades {
  const call = async (fn: string, args?: Record<string, unknown>) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) {
      const { code, hint, details } = error as { code?: string; hint?: string; details?: string };
      throw code === 'P0001' && hint
        ? new TradeError(hint, whose(details))
        : new TradeError('failed');
    }
    return data as unknown;
  };
  const me = async () => (await client.auth.getSession()).data.session?.user.id ?? '';
  // shortcut: kept while the page is; a reload forgets them, and the list then shows what landed.
  const keys = new Map<string, string>();
  const pair = (friend: string, give: string, want: string) => `${friend} ${give} ${want}`;
  /** The yeses whose swap has been read. */
  const swapped = new Set<string>();
  const reread = (failed: () => void) =>
    void onSwap().then(
      (read) => read === null && failed(),
      (error: unknown) => {
        failed();
        console.warn('trade: what you own wasn’t read again', error);
      },
    );
  /** True if this yes is new, and so is read for. */
  const swap = (o: Offer) => {
    if (o.state !== 'yes' || swapped.has(o.id)) return false;
    swapped.add(o.id);
    reread(() => swapped.delete(o.id));
    return true;
  };
  const one = async (raw: unknown) => {
    const offer = readOffer(raw, await me());
    if (!offer) throw new TradeError('failed');
    swap(offer);
    return offer;
  };
  return {
    things: async (friend) => {
      const things = readThings(await call('trade_things', { p_friend: friend }));
      if (!things) throw new TradeError('failed');
      return things;
    },
    list: async (fresh) => {
      const [raw, id] = await Promise.all([call('my_trades'), me()]);
      if (!Array.isArray(raw)) throw new TradeError('failed');
      const offers = raw.map((r) => readOffer(r, id)).filter((o): o is Offer => o !== null);
      const read = offers.map(swap).includes(true);
      if (fresh && !read) reread(() => {});
      return offers;
    },
    offer: async (friend, give, want) => {
      const what = pair(friend, give, want);
      const key = keys.get(what) ?? crypto.randomUUID();
      keys.set(what, key);
      try {
        const made = await one(
          await call('offer_trade', { p_friend: friend, p_give: give, p_want: want, p_key: key }),
        );
        keys.delete(what);
        // An earlier try's offer, answered or run out since: the next press is a new one.
        if (made.state !== 'open') throw new TradeError('closed');
        return made;
      } catch (e) {
        // A refusal made nothing. Without an answer the key stays.
        if (e instanceof TradeError && e.hint !== 'failed') keys.delete(what);
        throw e;
      }
    },
    answer: async (id, yes) => one(await call('answer_trade', { p_id: id, p_yes: yes })),
    withdraw: async (id) => {
      const back = await one(await call('withdraw_trade', { p_id: id }));
      keys.delete(pair(back.to, back.give, back.want));
      return back;
    },
  };
}
