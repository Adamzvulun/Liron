import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStore, type SessionWrite } from './store.ts';
import type { SaveStatus } from '../subject.ts';

// A round finished without a connection is kept on the device and counted once (#1698).
// Each "visit" loads the modules afresh, over the same device storage and database.

const KEY = 'waymark-unsaved:adam';
const SESSION = 'sb-x-auth-token';
let device: Map<string, string>;
let blocked: boolean;
let full: boolean;

beforeEach(() => {
  device = new Map();
  blocked = false;
  full = false;
  const check = () => {
    if (blocked) throw new Error('blocked');
  };
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (check(), device.get(k) ?? null),
    setItem: (k: string, v: string) => {
      check();
      // A full device still takes what is no bigger than what it replaces.
      if (full && v.length > (device.get(k)?.length ?? 0)) throw new Error('full');
      device.set(k, v);
    },
    removeItem: (k: string) => (check(), void device.delete(k)),
    key: (n: number) => [...device.keys()][n] ?? null,
    get length() {
      return device.size;
    },
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const database = () => {
  const base = memoryStore();
  const line = { up: false, refuse: 0 };
  const sent: SessionWrite[] = [];
  const up = () => {
    if (!line.up) throw new Error('offline');
  };
  const store = {
    ...base,
    loadState: async (id: string) => (up(), base.loadState(id)),
    reviewCards: async (...a: Parameters<typeof base.reviewCards>) => (
      up(),
      base.reviewCards(...a)
    ),
    saveState: async (...a: Parameters<typeof base.saveState>) => (up(), base.saveState(...a)),
    saveSession: async (...a: Parameters<typeof base.saveSession>) => {
      up();
      // The page's own class: each visit loads the modules afresh.
      if (line.refuse && a[1].xp === line.refuse)
        throw new (await import('./store.ts')).Refused('refused');
      sent.push(a[1]);
      return base.saveSession(...a);
    },
  };
  return { base, store, line, sent };
};
type Database = ReturnType<typeof database>;
// Read so that the same test also runs on the code from before the marks.
const stored = async (db: Database) => {
  const got: unknown = await db.base.loadState('morse');
  const both = got as { mark?: unknown; state?: unknown } | null;
  return both && 'mark' in both ? both.state : got;
};

/** Opens the app as `user`: a page of its own, as after a reload. */
async function visit(db: Database, user = 'adam') {
  vi.resetModules();
  const window = Object.assign(new EventTarget(), { location: { assign: vi.fn() } });
  vi.stubGlobal('window', window);
  if (!blocked) device.set(SESSION, JSON.stringify({ user: { id: user }, access_token: 'a.b.c' }));
  const page = await import('../auth/pageAccount.ts');
  const { subjectApi } = await import('./subjectApi.ts');
  const tab = await import('../staleTab.ts');
  const accounts = await import('../auth/accounts.ts');
  const paid: number[] = [];
  const open = () =>
    subjectApi<{ a?: number; b?: number }>({ id: 'morse' }, db.store, (w) => paid.push(w.xpEarned));
  const api = open();
  page.isPageAccount(user);
  let status: SaveStatus = null;
  // Guarded so the check on the old code gets as far as an assertion.
  if ('watchSaves' in api) api.watchSaves((s) => (status = s));
  return { api, open, tab, accounts, window, paid, status: () => status };
}

const xp = async (db: Database) => (await db.base.summary('morse')).xp;
const review = { itemId: 'char:K', grade: 'good' as const };
const settled = (api: { loadState: () => Promise<unknown> }) => api.loadState().catch(() => null);

/** A page that loaded `start`, then finished a round with the connection down. */
async function offlineRound(db: Database, start: { a?: number; b?: number } = { a: 1, b: 1 }) {
  await db.base.saveState('morse', start);
  db.line.up = true;
  const first = await visit(db);
  await first.api.loadState();
  db.line.up = false;
  await expect(
    first.api.saveSession({ state: { a: 2, b: 1 }, reviews: [review], xp: 7 }),
  ).rejects.toThrow('offline');
  return first;
}

describe('a round that didn’t get through', () => {
  it('is kept at once, sent at the next visit, and removed', async () => {
    const db = database();
    const first = await offlineRound(db);
    expect(first.status()).toBe('kept');
    expect(device.get(KEY)).toContain('"xp":7');
    db.line.up = true;
    const next = await visit(db);
    expect(await next.api.loadState()).toEqual({ a: 2, b: 1 });
    expect(await xp(db)).toBe(7);
    expect(next.paid).toEqual([7]);
    expect(db.sent[0]?.reviews[0]?.reviewedAt).toBeInstanceOf(Date);
    expect(device.has(KEY)).toBe(false);
    expect(next.status()).toBe('saved');
  });

  it('row 37: is kept before it is answered, so closing during a slow send loses nothing', async () => {
    const db = database();
    db.line.up = true;
    const first = await visit(db);
    db.store.saveSession = () => new Promise<never>(() => {});
    void first.api.saveSession({ xp: 7 });
    expect(device.get(KEY)).toContain('"xp":7');
    expect(first.tab.unsentWork()).toBe(false);
    expect(first.tab.unsentPlaces()).toEqual(['morse']);
  });

  it('gives the kept state while it can’t be sent, and sends when the connection is back', async () => {
    const db = database();
    await offlineRound(db);
    const next = await visit(db);
    expect(await next.api.loadState()).toEqual({ a: 2, b: 1 });
    expect(next.status()).toBe('kept');
    db.line.up = true;
    next.window.dispatchEvent(new Event('online'));
    await settled(next.api);
    expect(await xp(db)).toBe(7);
    expect(next.status()).toBe('saved');
  });

  it('row 39: goes on demand, and counts once from two tabs', async () => {
    const db = database();
    await offlineRound(db);
    const next = await visit(db);
    const other = next.open();
    await settled(next.api);
    await settled(other);
    db.line.up = true;
    await Promise.all([next.api.saveNow(), other.saveNow(), next.api.saveNow()]);
    await next.api.saveNow();
    expect(await xp(db)).toBe(7);
    expect(device.has(KEY)).toBe(false);
  });

  it('a reload would not lose it, signing out would', async () => {
    const db = database();
    const first = await offlineRound(db);
    expect(first.tab.unsentWork()).toBe(false);
    expect(first.tab.unsentPlaces()).toEqual(['morse']);
    // Also for one kept from an earlier visit.
    const next = await visit(db);
    await settled(next.api);
    expect(next.tab.unsentPlaces()).toEqual(['morse']);
  });

  it('stays in the open page, and says so, when the device can’t keep it', async () => {
    const db = database();
    db.line.up = true;
    const first = await visit(db);
    await first.api.loadState();
    blocked = true;
    db.line.up = false;
    await expect(first.api.saveSession({ state: { a: 2 }, xp: 7 })).rejects.toThrow('offline');
    expect(first.status()).toBe('open');
    expect(first.tab.unsentWork()).toBe(true);
    expect(await first.api.loadState()).toEqual({ a: 2 });
    db.line.up = true;
    await first.api.saveNow();
    expect(await xp(db)).toBe(7);
    expect(first.status()).toBe('saved');
  });
});

describe('its state, sent late', () => {
  const late = async (meanwhile?: { a?: number; b?: number }) => {
    const db = database();
    await offlineRound(db);
    if (meanwhile) await db.base.saveState('morse', meanwhile);
    db.line.up = true;
    const next = await visit(db);
    const state = await next.api.loadState();
    return { db, state, next };
  };

  it('goes with the round when the database still has what it was built on', async () => {
    const { db, state } = await late();
    expect(db.sent[0]?.reviews).toHaveLength(1);
    expect(state).toEqual({ a: 2, b: 1 });
    expect(await stored(db)).toEqual({ a: 2, b: 1 });
  });

  it('gives way to newer progress, quietly at the next visit; the rest counts', async () => {
    const { db, state, next } = await late({ a: 9 });
    expect(state).toEqual({ a: 9 });
    expect(await stored(db)).toEqual({ a: 9 });
    expect(db.sent[0]?.reviews).toHaveLength(1);
    expect(await xp(db)).toBe(7);
    // No screen held the old progress, so there is nothing to catch up on.
    expect(next.api.behind()).toBe(false);
  });

  it('is not forgotten when a round without state goes through first', async () => {
    const db = database();
    const first = await offlineRound(db);
    db.line.up = true;
    await first.api.saveSession({ xp: 1 });
    expect(await stored(db)).toEqual({ a: 2, b: 1 });
  });

  it('of two tabs, the newer one is kept; both rounds’ XP counts', async () => {
    const db = database();
    db.line.up = true;
    const one = await visit(db);
    const two = one.open();
    await one.api.loadState();
    await two.loadState();
    db.line.up = false;
    await expect(one.api.saveSession({ state: { a: 2 }, xp: 2 })).rejects.toThrow();
    await expect(two.saveSession({ state: { a: 3 }, xp: 3 })).rejects.toThrow();
    db.line.up = true;
    const next = await visit(db);
    expect(await next.api.loadState()).toEqual({ a: 3 });
    expect(await xp(db)).toBe(5);
  });

  it('several rounds of one page send the newest state, once', async () => {
    const db = database();
    const first = await offlineRound(db);
    await expect(first.api.saveSession({ state: { a: 3, b: 1 }, xp: 5 })).rejects.toThrow();
    db.line.up = true;
    const next = await visit(db);
    expect(await next.api.loadState()).toEqual({ a: 3, b: 1 });
    expect(db.sent.map((w) => w.state)).toEqual([null, { a: 3, b: 1 }]);
    expect(await xp(db)).toBe(12);
  });
});

// The rows of the list of ways (#1698) that the page and the database hold between them.
describe('older progress never replaces newer', () => {
  const newer = { a: 9, b: 9 };
  /** A page whose screen loaded `{ a: 1 }`, then another device saved `newer`. */
  async function leftOpen() {
    const db = database();
    await db.base.saveState('morse', { a: 1 });
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    await db.base.saveState('morse', newer);
    return { db, ...page };
  }

  it('row 1: a screen left open finishes a round; only its XP and cards count', async () => {
    const { db, api } = await leftOpen();
    await api.saveSession({ state: { a: 2 }, reviews: [review], xp: 7 });
    expect(await stored(db)).toEqual(newer);
    expect(await xp(db)).toBe(7);
    expect((await db.base.reviewCards('morse', ['char:K'])).size).toBe(1);
    expect(api.behind()).toBe(true);
  });

  it('row 2: a setting on an old screen is refused', async () => {
    const { db, api } = await leftOpen();
    await expect(api.saveState({ a: 1, b: 5 })).rejects.toMatchObject({ name: 'MovedOnError' });
    expect(await stored(db)).toEqual(newer);
  });

  it('row 3: starting over on an old hall writes nothing, nor does taking it back', async () => {
    const { db, api } = await leftOpen();
    await expect(api.saveState({ a: 0 }, { keep: false })).rejects.toThrow();
    await expect(api.saveState({ a: 1 })).rejects.toThrow();
    expect(await stored(db)).toEqual(newer);
  });

  it('row 4: a reset elsewhere stays reset; the round still pays', async () => {
    const { db, api } = await leftOpen();
    await db.base.saveState('morse', {});
    await api.saveSession({ state: { a: 2 }, xp: 7 });
    expect(await stored(db)).toBeNull();
    expect(await xp(db)).toBe(7);
    // A screen opened after the reset read its mark, so it saves as ever.
    api.catchUp();
    await api.loadState();
    await api.saveState({ a: 3 });
    expect(await stored(db)).toEqual({ a: 3 });
  });

  it('row 5: a page brought back by the Back button is held to what it read', async () => {
    const { db, api, window } = await leftOpen();
    window.dispatchEvent(new Event('pageshow'));
    await api.saveSession({ state: { a: 2 }, xp: 1 });
    expect(await stored(db)).toEqual(newer);
  });

  it('row 7: a reader that never saves doesn’t pass the old screen off as new', async () => {
    const { db, api } = await leftOpen();
    // Guarded so the check on the old code gets as far as an assertion.
    const read =
      'peek' in api
        ? () => api.peek()
        : () => (api as { loadState: () => Promise<unknown> }).loadState();
    expect(await read()).toEqual(newer);
    await api.saveSession({ state: { a: 2 }, xp: 1 });
    expect(await stored(db)).toEqual(newer);
  });

  it('row 8: a send given up on arrives after a later one, and changes no state', async () => {
    vi.useFakeTimers();
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    db.line.up = false;
    await expect(page.api.saveSession({ state: { a: 2 }, xp: 2 })).rejects.toThrow();
    db.line.up = true;
    const send = db.store.saveSession;
    let arrive = async (): Promise<unknown> => undefined;
    db.store.saveSession = (...a) => {
      db.store.saveSession = send;
      arrive = () => send(...a);
      return new Promise<never>(() => {});
    };
    const retry = page.api.saveNow();
    await vi.advanceTimersByTimeAsync(15_000);
    await retry;
    await page.api.saveSession({ state: { a: 3 }, xp: 3 });
    await arrive();
    expect(await stored(db)).toEqual({ a: 3 });
    expect(page.api.behind()).toBe(false);
    vi.useRealTimers();
  });

  it('row 8: two setting taps that arrive the wrong way round are no one else’s progress', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    const send = db.store.saveState;
    let late = () => {};
    const held = new Promise<void>((done) => (late = done));
    db.store.saveState = async (...a) => {
      db.store.saveState = send;
      await held;
      return send(...a);
    };
    const one = page.api.saveState({ a: 1 });
    await page.api.saveState({ a: 2 });
    late();
    await expect(one).resolves.toBeUndefined();
    expect(await stored(db)).toEqual({ a: 2 });
    expect(page.api.behind()).toBe(false);
  });

  it('row 9: of two devices saving at once one state wins, and both rounds count', async () => {
    const db = database();
    db.line.up = true;
    const one = await visit(db);
    const two = one.open();
    await one.api.loadState();
    await two.loadState();
    await Promise.all([
      one.api.saveSession({ state: { a: 2 }, xp: 2 }),
      two.saveSession({ state: { a: 3 }, xp: 3 }),
    ]);
    expect(await xp(db)).toBe(5);
    expect([one.api.behind(), two.behind()].filter(Boolean)).toHaveLength(1);
    expect(await stored(db)).toEqual(one.api.behind() ? { a: 3 } : { a: 2 });
  });

  it.each(['read, and there was none', 'never read here'])(
    'a new player’s first state is written; a page that %s can’t write over a later one',
    async (how) => {
      const db = database();
      db.line.up = true;
      const page = await visit(db);
      if (how !== 'never read here') await page.api.loadState();
      await db.base.saveState('morse', newer);
      await page.api.saveSession({ state: { a: 2 }, xp: 1 });
      expect(await stored(db)).toEqual(newer);
    },
  );
});

describe('what a resend keeps', () => {
  it('row 16: a round sent after a later one keeps its cards', async () => {
    const db = database();
    const first = await offlineRound(db);
    db.line.up = true;
    db.line.refuse = 7;
    await first.api.saveSession({ reviews: [{ itemId: 'char:M', grade: 'good' }], xp: 1 });
    db.line.refuse = 0;
    await first.api.saveNow();
    expect((await db.base.reviewCards('morse', ['char:K', 'char:M'])).size).toBe(2);
  });

  it('row 24: a connection that keeps failing never counts against a round', async () => {
    const db = database();
    const first = await offlineRound(db);
    db.line.up = true;
    const send = db.store.saveSession;
    db.store.saveSession = async (...a) => {
      if (a[1].xp === 7) throw new Error('offline');
      return send(...a);
    };
    for (let n = 0; n < 4; n++) await first.api.saveSession({ xp: 1 });
    db.store.saveSession = send;
    await first.api.saveNow();
    expect(await xp(db)).toBe(11);
  });

  it('row 32: an older answer sent late doesn’t move a newer card', async () => {
    const db = database();
    db.line.up = true;
    const first = await visit(db);
    db.line.up = false;
    const at = new Date(Date.now() - 3_600_000);
    await expect(first.api.saveSession({ reviews: [review], at, xp: 7 })).rejects.toThrow();
    db.line.up = true;
    const other = await visit(db, 'bea'); // another device: it can't see what waits for Adam
    await other.api.saveSession({ reviews: [{ itemId: 'char:K', grade: 'again' }] });
    const card = await db.base.reviewCards('morse', ['char:K']);
    await settled((await visit(db)).api);
    expect(await xp(db)).toBe(7);
    expect(await db.base.reviewCards('morse', ['char:K'])).toEqual(card);
  });

  it('a reset, a reload, a round: saved', async () => {
    const db = database();
    await db.base.saveState('morse', { a: 5 });
    await db.base.saveState('morse', {});
    db.line.up = true;
    const page = await visit(db);
    expect(await page.api.loadState()).toBeNull();
    await page.api.saveSession({ state: { a: 1 }, xp: 1 });
    expect(await stored(db)).toEqual({ a: 1 });
  });

  /** Makes the next call of `how` arrive, and its answer get lost. */
  const loseAnswer = (db: Database, how: 'saveSession' | 'saveState') => {
    const send = db.store[how] as (...a: unknown[]) => Promise<unknown>;
    Object.assign(db.store, {
      [how]: async (...a: unknown[]) => {
        Object.assign(db.store, { [how]: send });
        await send(...a);
        throw new Error('the answer was lost');
      },
    });
  };

  it('a resend goes with the marks its state was made on, never newer ones', async () => {
    const db = database();
    const first = await offlineRound(db);
    db.line.up = true;
    // Tried again later than the setting below, whose answer is lost.
    const send = db.store.saveSession;
    db.store.saveSession = async () => Promise.reject(new Error('offline'));
    loseAnswer(db, 'saveState');
    await expect(first.api.saveState({ a: 3 }, { keep: false })).rejects.toThrow('lost');
    db.store.saveSession = send;
    await first.api.saveNow();
    expect(await stored(db)).toEqual({ a: 3 });
    expect(await xp(db)).toBe(7);
  });

  it('a round sent again after this page’s own later setting is no other device', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    loseAnswer(db, 'saveSession');
    await expect(page.api.saveSession({ state: { a: 2 }, xp: 7 })).rejects.toThrow('lost');
    loseAnswer(db, 'saveState');
    await expect(page.api.saveState({ a: 3 }, { keep: false })).rejects.toThrow('lost');
    await page.api.saveNow();
    expect(await stored(db)).toEqual({ a: 3 });
    expect(page.api.behind()).toBe(false);
  });

  it('row 38: a round or a setting whose answer was lost counts once and is its own', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    for (const how of ['saveSession', 'saveState'] as const) {
      const send = db.store[how] as (...a: unknown[]) => Promise<unknown>;
      Object.assign(db.store, {
        [how]: async (...a: unknown[]) => {
          Object.assign(db.store, { [how]: send });
          await send(...a);
          throw new Error('the answer was lost');
        },
      });
      const lost =
        how === 'saveSession'
          ? page.api.saveSession({ state: { a: 2 }, xp: 7 })
          : page.api.saveState({ a: 3 });
      await expect(lost).rejects.toThrow('lost');
    }
    await page.api.saveSession({ state: { a: 4 }, xp: 1 });
    expect(await stored(db)).toEqual({ a: 4 });
    expect(await xp(db)).toBe(8);
    expect(page.api.behind()).toBe(false);
  });
});

describe('whose it is', () => {
  it('row 40: another account never gets it, and its own still has it', async () => {
    const db = database();
    await offlineRound(db);
    db.line.up = true;
    const bea = await visit(db, 'bea');
    await bea.api.saveNow();
    expect(db.sent).toEqual([]);
    expect(device.has(KEY)).toBe(true);
    await settled((await visit(db)).api);
    expect(await xp(db)).toBe(7);
  });

  it('signing out removes it, and a tab still open can’t write it back or send it', async () => {
    const db = database();
    const first = await offlineRound(db);
    const client = {
      auth: {
        admin: { signOut: async () => ({ error: null }) },
        signOut: async () => ({ error: null }),
      },
    } as unknown as Parameters<typeof first.accounts.signOutHere>[0];
    await first.accounts.signOutHere(client, 'adam');
    expect(device.has(KEY)).toBe(false);
    await expect(first.api.saveSession({ xp: 3 })).rejects.toThrow('offline');
    expect(device.get(KEY) ?? '').not.toContain('"xp":7');
    expect(device.has(KEY)).toBe(false);
  });

  it('what another tab sent or removed is dropped here, not sent again', async () => {
    const db = database();
    const first = await offlineRound(db);
    device.delete(KEY);
    db.line.up = true;
    await first.api.saveNow();
    expect(db.sent).toEqual([]);
  });
});

describe('what is read from the device', () => {
  const round = { reviews: [], results: [], events: [], xp: 3, minutes: 0 };
  const entry = (over: object) => ({
    id: 'one',
    subject: 'morse',
    refused: 0,
    round: { ...round, at: '2026-12-27T10:00:00.000Z' },
    ...over,
  });

  it.each([
    ['not JSON', '{'],
    ['not a list', '{"a":1}'],
    ['too much XP', JSON.stringify([entry({ round: { ...round, xp: 10_001 } })])],
    ['no date', JSON.stringify([entry({ round })])],
  ])('is ignored and removed when damaged: %s', async (_, raw) => {
    const db = database();
    db.line.up = true;
    device.set(KEY, raw);
    const page = await visit(db);
    await page.api.saveNow();
    expect(db.sent).toEqual([]);
    expect(device.has(KEY)).toBe(false);
  });

  it('keeps the good entries beside a damaged one, and another subject’s', async () => {
    const db = database();
    db.line.up = true;
    device.set(
      KEY,
      JSON.stringify([entry({}), { junk: true }, entry({ id: 'two', subject: 'x' })]),
    );
    await settled((await visit(db)).api);
    expect(await xp(db)).toBe(3);
    expect(JSON.parse(device.get(KEY) ?? '[]')).toMatchObject([{ id: 'two' }]);
  });
});

it('tries again by itself a minute after a failed try, with one timer and none after', async () => {
  vi.useFakeTimers();
  const db = database();
  db.line.up = true;
  const page = await visit(db);
  db.line.up = false;
  await expect(page.api.saveSession({ xp: 7 })).rejects.toThrow('offline');
  await expect(page.api.saveSession({ xp: 2 })).rejects.toThrow('offline');
  expect(vi.getTimerCount()).toBe(1);
  await vi.advanceTimersByTimeAsync(60_000); // still down: it stays, and another is set
  expect(await xp(db)).toBe(0);
  db.line.up = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await xp(db)).toBe(9);
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

it('a kept round refused three times beside good ones is let go, as before', async () => {
  const db = database();
  await offlineRound(db);
  db.line.up = true;
  db.line.refuse = 7;
  const next = await visit(db);
  await settled(next.api);
  for (const n of [1, 2]) {
    await next.api.saveSession({ xp: n });
    expect(JSON.parse(device.get(KEY) ?? '[]')).toMatchObject([{ refused: n }]);
  }
  await next.api.saveSession({ xp: 3 });
  // The round is gone; its state stays, as a failed state save does.
  expect(device.get(KEY)).not.toContain('"round"');
  expect(next.status()).not.toBe('saved');
});

it('a round that didn’t get through is on the device at once', async () => {
  const page = await visit(database());
  await page.api.saveSession({ xp: 7 }).catch(() => {});
  expect(device.get(KEY) ?? '').toContain('"xp":7');
});

describe('after the review', () => {
  it('a save during a resend doesn’t let the resend write the older state after it', async () => {
    const db = database();
    const first = await offlineRound(db);
    db.line.up = true;
    let go = () => {};
    const held = new Promise<void>((done) => (go = done));
    const cards = db.store.reviewCards;
    db.store.reviewCards = async (...a) => (await held, cards(...a));
    const resend = first.api.saveNow();
    await new Promise((done) => setTimeout(done, 10));
    const newer = first.api.saveState({ a: 5 });
    go();
    await Promise.all([resend, newer]);
    expect(db.sent.map((w) => w.state)).toEqual([null]);
    expect(await stored(db)).toEqual({ a: 5 });
  });

  it('an older save of its own that arrived unanswered is no one else’s progress', async () => {
    const db = database();
    const first = await offlineRound(db);
    await expect(first.api.saveSession({ state: { a: 3, b: 1 }, xp: 5 })).rejects.toThrow();
    // The first round's arrived after all, its answer lost.
    const [w] = JSON.parse(device.get(KEY) ?? '[]') as { id: string }[];
    const on = [(await db.base.loadState('morse')).mark];
    await db.base.saveState('morse', { a: 2, b: 1 }, { on, id: w?.id ?? '' });
    db.line.up = true;
    const next = await visit(db);
    expect(await next.api.loadState()).toEqual({ a: 3, b: 1 });
    expect(await stored(db)).toEqual({ a: 3, b: 1 });
  });

  it('a full device keeps the older state when the newer one doesn’t fit', async () => {
    const db = database();
    const first = await offlineRound(db);
    full = true;
    await first.api.saveSession({ state: { a: 3, b: 1 }, xp: 1 }).catch(() => {});
    expect(device.get(KEY)).toContain('"a":2');
  });

  it('a round that signing out removed isn’t called saved', async () => {
    const db = database();
    const first = await offlineRound(db);
    device.delete(KEY);
    device.delete(SESSION);
    first.window.dispatchEvent(new Event('storage'));
    expect(first.status()).toBeNull();
  });
});

describe('after the second review', () => {
  it('holds every round, past twenty too, and each one’s XP counts once', async () => {
    const db = database();
    const first = await visit(db);
    for (let n = 0; n < 25; n++) await first.api.saveSession({ xp: 1 }).catch(() => {});
    expect(first.status()).toBe('kept');
    db.line.up = true;
    await first.api.saveNow();
    expect(await xp(db)).toBe(25);
  });

  it.each(['alone', 'with a resend already running'])(
    'a setting built on a waiting state doesn’t go over progress made elsewhere, %s',
    async (how) => {
      const db = database();
      const first = await offlineRound(db);
      await db.base.saveState('morse', { a: 9 });
      db.line.up = true;
      const resend = how === 'alone' ? null : first.api.saveNow();
      const setting = first.api.saveState({ a: 3, b: 1 }, { keep: false });
      await expect(setting).rejects.toMatchObject({ name: 'MovedOnError' });
      await resend;
      expect(await stored(db)).toEqual({ a: 9 });
    },
  );
});

describe('an open screen after its state gave way', () => {
  it.each(['the resend found it', 'its own next save found it'])(
    'row 6: writes no old progress over the other device’s: %s',
    async (how) => {
      const db = database();
      const first = await offlineRound(db);
      const newer = { a: 9, b: 9 };
      await db.base.saveState('morse', newer);
      db.line.up = true;
      if (how === 'the resend found it') await first.api.saveNow();
      else await first.api.saveSession({ state: { a: 3, b: 1 }, xp: 1 });
      expect(first.api.behind()).toBe(true);
      await first.api.saveSession({ state: { a: 4, b: 1 }, reviews: [review], xp: 2 });
      await expect(first.api.saveState({ a: 4, b: 1 })).rejects.toMatchObject({
        name: 'MovedOnError',
      });
      expect(await stored(db)).toEqual(newer);
      expect(db.sent.at(-1)).toMatchObject({ state: null, xp: 2 });
      expect(db.sent.at(-1)?.reviews).toHaveLength(1);
      // A screen that opens afresh holds the newest, is told so, and saves as ever.
      first.api.catchUp();
      expect(first.status()).toBe('newest');
      expect(await first.api.loadState()).toEqual(newer);
      await first.api.saveSession({ state: { a: 10, b: 9 }, xp: 1 });
      expect(await stored(db)).toEqual({ a: 10, b: 9 });
      expect(first.status()).toBe('saved');
    },
  );
});

it('sends no more marks than it needs, and never more than the database takes', async () => {
  const db = database();
  db.line.up = true;
  const page = await visit(db);
  await page.api.loadState();
  let sent: readonly unknown[] = [];
  const send = db.store.saveState;
  db.store.saveState = async (...a) => ((sent = a[2]?.on ?? []), send(...a));
  db.line.up = false;
  for (let n = 0; n < 1005; n++) await page.api.saveState({ a: n }).catch(() => {});
  expect(sent).toHaveLength(1000);
  db.line.up = true;
  await page.api.saveState({ a: -1 });
  await page.api.saveState({ a: -2 });
  // The one the database just took is all the next needs.
  expect(sent).toHaveLength(1);
  expect(await stored(db)).toEqual({ a: -2 });
});

describe('a slow connection with rounds kept (#1743)', () => {
  const SLOW = 4_000;
  afterEach(() => void vi.useRealTimers());

  /** Three rounds finished offline, then a page opened where each answer takes 4 s. */
  async function slowVisit({
    state = true,
    meanwhile,
  }: { state?: boolean; meanwhile?: object } = {}) {
    const db = database();
    await db.base.saveState('morse', { a: 1 });
    db.line.up = true;
    const first = await visit(db);
    await first.api.loadState();
    db.line.up = false;
    for (const n of [1, 2, 3]) {
      const round = { reviews: [{ ...review, itemId: `char:${n}` }], xp: n };
      await expect(
        first.api.saveSession(state ? { ...round, state: { a: n + 1 } } : round),
      ).rejects.toThrow();
    }
    if (meanwhile) await db.base.saveState('morse', meanwhile);
    db.line.up = true;
    const fast = db.store;
    /** A store for the next page to open; the returned function leaves that page. */
    const slowStore = () => {
      let left = false;
      const slow =
        <A extends unknown[], R>(f: (...a: A) => Promise<R>) =>
        async (...a: A) => {
          await new Promise((done) => setTimeout(done, SLOW));
          if (left) return new Promise<never>(() => {});
          return f(...a);
        };
      db.store = {
        ...fast,
        loadState: slow(fast.loadState),
        reviewCards: slow(fast.reviewCards),
        saveState: slow(fast.saveState),
        saveSession: slow(fast.saveSession),
      };
      return () => void (left = true);
    };
    const leave = slowStore();
    vi.useFakeTimers();
    const page = await visit(db);
    await vi.dynamicImportSettled();
    const reload = () => {
      leave();
      slowStore();
      return visit(db);
    };
    return { db, page, reload };
  }
  /** What a load has answered after `ms`; 'waiting' if it hasn't. */
  async function after(ms: number, load: Promise<unknown>) {
    let got: unknown = 'waiting';
    void load.then((s) => (got = s));
    await vi.advanceTimersByTimeAsync(ms);
    return got;
  }
  const rest = () => vi.advanceTimersByTimeAsync(120_000);
  const sentXp = (db: Database) => db.sent.map((s) => s.xp);

  it('opens a hall within 10 s, and each round still counts once, in order', async () => {
    const { db, page } = await slowVisit();
    expect(await after(10_000, page.api.loadState())).toEqual({ a: 4 });
    expect(page.status()).toBe('kept');
    // Still on their way: its word isn't due.
    const status = page.api.reviewStatus(['char:3']);
    await vi.advanceTimersByTimeAsync(SLOW);
    expect((await status).get('char:3')?.waiting).toBe(true);
    await rest();
    expect(sentXp(db)).toEqual([1, 2, 3]);
    expect(await xp(db)).toBe(6);
    expect(await stored(db)).toEqual({ a: 4 });
    expect(device.has(KEY)).toBe(false);
  });

  it('counts each round once when the page is reloaded while sending', async () => {
    const { db, page, reload } = await slowVisit();
    await after(10_000, page.api.loadState());
    expect(sentXp(db)).toEqual([1]);
    const again = await reload();
    await rest();
    expect(sentXp(db)).toEqual([1, 2, 3]);
    expect(await after(10_000, again.api.loadState())).toEqual({ a: 4 });
    expect(await xp(db)).toBe(6);
    expect(await stored(db)).toEqual({ a: 4 });
    expect(device.has(KEY)).toBe(false);
  });

  it('takes a setting and a round from the hall while the others are still going', async () => {
    const { db, page } = await slowVisit();
    await after(10_000, page.api.loadState());
    const setting = page.api.saveState({ a: 8 });
    const round = page.api.saveSession({ state: { a: 9 }, xp: 9 });
    await rest();
    await expect(setting).resolves.toBeUndefined();
    await round;
    expect(sentXp(db)).toEqual([1, 2, 3, 9]);
    expect(await xp(db)).toBe(15);
    expect(await stored(db)).toEqual({ a: 9 });
    expect(page.api.behind()).toBe(false);
  });

  it('accepts the hall’s next save once the kept state has arrived', async () => {
    const { db, page } = await slowVisit();
    await after(10_000, page.api.loadState());
    await rest();
    const next = page.api.saveState({ a: 8 });
    await rest();
    await expect(next).resolves.toBeUndefined();
    expect(await stored(db)).toEqual({ a: 8 });
  });

  it('keeps another device’s newer progress, and says so at the next door', async () => {
    const { db, page } = await slowVisit({ meanwhile: { a: 50 } });
    expect(await after(10_000, page.api.loadState())).toEqual({ a: 4 });
    await rest();
    expect(await stored(db)).toEqual({ a: 50 });
    expect(await xp(db)).toBe(6);
    expect(page.api.behind()).toBe(true);
    const door = page.api.loadState();
    page.api.catchUp();
    expect(page.status()).toBe('newest');
    expect(await after(10_000, door)).toEqual({ a: 50 });
    expect(page.api.behind()).toBe(false);
  });

  it('refuses the hall’s save on the old state before the database has answered', async () => {
    const { db, page } = await slowVisit({ meanwhile: { a: 50 } });
    await after(10_000, page.api.loadState());
    const early = page.api.saveState({ a: 8 }).then(
      () => 'saved',
      (e: unknown) => (e as Error).constructor.name,
    );
    await rest();
    expect(await early).toBe('MovedOnError');
    expect(await stored(db)).toEqual({ a: 50 });
    expect(await xp(db)).toBe(6);
  });

  it('saves from a door opened just before the database says there is newer', async () => {
    const { db, page } = await slowVisit({ meanwhile: { a: 50 } });
    await after(10_000, page.api.loadState());
    await vi.advanceTimersByTimeAsync(12_000);
    // The door: the last kept round is still unanswered.
    expect(page.api.behind()).toBe(false);
    // As at a real door: the screen's effect asks before the hall's catches up.
    const door = page.api.loadState();
    page.api.catchUp();
    await rest();
    expect(await door).toEqual({ a: 50 });
    expect(page.api.behind()).toBe(false);
    expect(page.status()).toBe('newest');
    const round = page.api.saveSession({ state: { a: 51 }, xp: 9 });
    await rest();
    await round;
    expect(await stored(db)).toEqual({ a: 51 });
  });

  it('isn’t made current by a reread no door asked for', async () => {
    const { db, page } = await slowVisit({ meanwhile: { a: 50 } });
    expect(await after(10_000, page.api.loadState())).toEqual({ a: 4 });
    await rest();
    expect(page.api.behind()).toBe(true);
    // A second read with no `catchUp`, as a screen makes before it saves a choice.
    await after(10_000, page.api.loadState());
    const old = page.api.saveState({ a: 8 }).then(
      () => 'saved',
      (e: unknown) => (e as Error).constructor.name,
    );
    await rest();
    expect(await old).toBe('MovedOnError');
    expect(await stored(db)).toEqual({ a: 50 });
    page.api.catchUp();
    expect(page.status()).toBe('newest');
  });

  it('reads the database early when what waits holds no state', async () => {
    const { db, page } = await slowVisit({ state: false });
    expect(await after(10_000, page.api.loadState())).toEqual({ a: 1 });
    await rest();
    expect(await xp(db)).toBe(6);
  });

  it('still waits in full for a change that isn’t queued', async () => {
    const { db, page } = await slowVisit();
    await after(10_000, page.api.loadState());
    const write = db.store.saveState;
    db.store.saveState = async (...a) => {
      await new Promise((done) => setTimeout(done, 12_000));
      return write(...a);
    };
    const change = page.api.saveState({ a: 7 }, { keep: false });
    const load = page.api.loadState();
    let got: unknown = 'waiting';
    void load.then((s) => (got = s));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(got).toBe('waiting');
    await rest();
    await change;
    expect(got).toEqual({ a: 7 });
  });

  const tried = (p: Promise<unknown>) =>
    p.then(
      () => 'saved',
      (e: unknown) => (e as Error).constructor.name,
    );

  /**
   * Door 1 asks while a replay's minutes are slow to arrive, so it waits for everything; door 2
   * opens meanwhile, on the kept progress.
   */
  async function twoDoors(meanwhile?: object) {
    const visit = await slowVisit({ ...(meanwhile && { meanwhile }) });
    const { db, page } = visit;
    const record = db.store.record;
    db.store.record = async (...a) => {
      await new Promise((done) => setTimeout(done, 6_000));
      return record(...a);
    };
    const minutes = page.api.recordPractice(1);
    const first = page.api.loadState();
    page.api.catchUp();
    await vi.advanceTimersByTimeAsync(10_000);
    await minutes;
    const second = page.api.loadState();
    page.api.catchUp();
    expect(await after(8_000, second)).toEqual({ a: 4 });
    return { ...visit, first };
  }

  it('isn’t made current for an open door by the reading of a door already left', async () => {
    const { db, page, first } = await twoDoors({ a: 50 });
    await rest();
    expect(await first).toEqual({ a: 50 });
    const save = tried(page.api.saveState({ a: 8 }));
    await rest();
    expect(await stored(db)).toEqual({ a: 50 });
    expect(await save).toBe('MovedOnError');
  });

  it('keeps another device’s progress from a door whose neighbor read it late', async () => {
    const { db, page, first } = await twoDoors();
    // The kept rounds have arrived; door 1 is reading the database.
    await vi.advanceTimersByTimeAsync(7_000);
    expect(sentXp(db)).toEqual([1, 2, 3]);
    await db.base.saveState('morse', { a: 50 });
    await rest();
    expect(await first).toEqual({ a: 50 });
    const save = tried(page.api.saveState({ a: 8 }));
    await rest();
    expect(await stored(db)).toEqual({ a: 50 });
    expect(await save).toBe('MovedOnError');
  });

  it('isn’t made current by a second reading in the same screen', async () => {
    const { db, page } = await slowVisit({ meanwhile: { a: 50 } });
    const first = page.api.loadState();
    page.api.catchUp();
    expect(await after(10_000, first)).toEqual({ a: 4 });
    // Asked while the last kept round is still unanswered: the screen may go on showing the first.
    await vi.advanceTimersByTimeAsync(12_000);
    const second = page.api.loadState();
    await rest();
    expect(await second).toEqual({ a: 50 });
    const save = tried(page.api.saveState({ a: 8 }));
    await rest();
    expect(await stored(db)).toEqual({ a: 50 });
    expect(await save).toBe('MovedOnError');
  });

  it('is current after a door’s failed reading is tried again', async () => {
    const { db, page } = await slowVisit({ meanwhile: { a: 50 } });
    await after(10_000, page.api.loadState());
    await rest();
    const load = db.store.loadState;
    db.store.loadState = async () => {
      throw new Error('offline');
    };
    const failed = tried(page.api.loadState());
    page.api.catchUp();
    await rest();
    expect(await failed).toBe('Error');
    // Found again, before “Try again”.
    await db.base.saveState('morse', { a: 60 });
    const old = tried(page.api.saveState({ a: 8 }));
    await rest();
    expect(await old).toBe('MovedOnError');
    db.store.loadState = load;
    expect(page.api.behind()).toBe(true);
    expect(await after(10_000, page.api.loadState())).toEqual({ a: 60 });
    expect(page.api.behind()).toBe(false);
  });

  it('a first send that takes 20 s still answers and pays', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    await vi.dynamicImportSettled();
    const send = db.store.saveSession;
    db.store.saveSession = async (...a) => {
      await new Promise((done) => setTimeout(done, 20_000));
      return send(...a);
    };
    vi.useFakeTimers();
    let got: unknown = 'waiting';
    void page.api.saveSession({ xp: 7 }).then(
      () => (got = 'saved'),
      (e: unknown) => (got = (e as Error).message),
    );
    await vi.advanceTimersByTimeAsync(20_000);
    expect(got).toBe('saved');
    expect(page.paid).toEqual([7]);
  });
});

describe('a send that gets no answer (#1887)', () => {
  afterEach(() => void vi.useRealTimers());

  /** A database whose next sends are held until `answer`; `fail` makes them fail instead. */
  function hanging(db: Database) {
    const real = db.store.saveSession;
    const held: ((fail?: boolean) => void)[] = [];
    const line = { hang: true, sends: 0 };
    db.store.saveSession = async (...a) => {
      line.sends++;
      if (line.hang) {
        const fail = await new Promise<boolean | undefined>((go) => held.push(go));
        if (fail) throw new Error('offline');
      }
      return real(...a);
    };
    const answer = async (fail?: boolean) => {
      line.hang = false;
      held.splice(0).forEach((go) => go(fail));
      await vi.advanceTimersByTimeAsync(0);
    };
    return { line, answer };
  }
  async function playing(db = database()) {
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    const server = hanging(db);
    vi.useFakeTimers();
    return { db, ...page, ...server };
  }

  it('says after 15 s that it is kept, stays one send, and counts and pays once', async () => {
    const page = await playing();
    let done = 0;
    void page.api.saveSession({ xp: 7 }).then(() => done++);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(page.status()).toBe(null);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(page.status()).toBe('sending');
    await page.api.saveNow();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(page.line.sends).toBe(1);
    expect(done).toBe(0);
    await page.answer();
    expect(page.status()).toBe('saved');
    expect(done).toBe(1);
    expect(page.paid).toEqual([7]);
    expect(await xp(page.db)).toBe(7);
    expect(device.has(KEY)).toBe(false);
  });

  it('says to keep the page open when the device can’t keep it', async () => {
    const page = await playing();
    full = true;
    void page.api.saveSession({ xp: 7 });
    await vi.advanceTimersByTimeAsync(16_000);
    expect(page.status()).toBe('sending-open');
  });

  it('a fast save never says it, and its clock stops', async () => {
    const page = await playing();
    void page.api.saveSession({ xp: 7 });
    await vi.advanceTimersByTimeAsync(3_000);
    await page.answer();
    const seen: SaveStatus[] = [];
    page.api.watchSaves((s) => seen.push(s));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toEqual(['saved']);
  });

  it('that fails after all is an ordinary waiting round, which can be sent', async () => {
    const page = await playing();
    const done = page.api.saveSession({ xp: 7 }).catch(() => 'failed');
    await vi.advanceTimersByTimeAsync(16_000);
    await page.answer(true);
    expect(await done).toBe('failed');
    expect(page.status()).toBe('kept');
    await page.api.saveNow();
    expect(page.status()).toBe('saved');
    expect(await xp(page.db)).toBe(7);
  });

  it('a newer round behind it goes at once, and each pays once', async () => {
    const page = await playing();
    void page.api.saveSession({ xp: 7 });
    await vi.advanceTimersByTimeAsync(16_000);
    page.line.hang = false;
    await page.api.saveSession({ xp: 2 });
    expect(page.paid).toEqual([2]);
    expect(page.status()).toBe('sending');
    await page.answer();
    expect(page.paid).toEqual([2, 7]);
    expect(await xp(page.db)).toBe(9);
  });

  it('a setting that hangs says so too', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    db.store.saveState = () => new Promise<never>(() => {});
    vi.useFakeTimers();
    void page.api.saveState({ a: 2 });
    await vi.advanceTimersByTimeAsync(16_000);
    expect(page.status()).toBe('sending');
  });

  // The Arabic start test’s “Start here” (#1907): it loads, then saves without keeping.
  it('one not kept holds later loads only for a while, so the next try is sent', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    const real = db.store.saveState;
    let sends = 0;
    db.store.saveState = (...a) => (++sends === 1 ? new Promise<never>(() => {}) : real(...a));
    vi.useFakeTimers();
    void page.api.saveState({ a: 2 }, { keep: false });
    await vi.advanceTimersByTimeAsync(16_000);
    let loaded = false;
    void page.api.loadState().then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(loaded).toBe(true);
    await page.api.saveState({ a: 2 }, { keep: false });
    expect(sends).toBe(2);
    expect(await stored(db)).toEqual({ a: 2 });
  });
});

// The review of #1920: a load that stopped waiting for a change must not disown it.
describe('a change not kept that a load stopped waiting for (#1887)', () => {
  afterEach(() => void vi.useRealTimers());

  /** A page whose first change is held until `land`; a load has since stopped waiting for it. */
  async function gaveUp() {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    const real = db.store.saveState;
    let go = () => {};
    let sends = 0;
    db.store.saveState = async (...a) => {
      if (++sends === 1) await new Promise<void>((done) => (go = done));
      return real(...a);
    };
    vi.useFakeTimers();
    const first = page.api.saveState({ a: 1 }, { keep: false }).then(
      () => 'saved',
      (e: Error) => e.name,
    );
    await vi.advanceTimersByTimeAsync(16_000);
    void page.api.loadState();
    await vi.advanceTimersByTimeAsync(5_000);
    const land = async () => {
      go();
      await vi.advanceTimersByTimeAsync(0);
      return first;
    };
    return { db, ...page, land };
  }

  it('lands before the next save: that one is still written', async () => {
    const page = await gaveUp();
    expect(await page.land()).toBe('saved');
    await page.api.saveState({ a: 2 }, { keep: false });
    expect(await stored(page.db)).toEqual({ a: 2 });
    expect(page.api.behind()).toBe(false);
  });

  it('lands after the next save: it changes nothing and says nothing of another device', async () => {
    const page = await gaveUp();
    await page.api.saveState({ a: 2 }, { keep: false });
    expect(await page.land()).toBe('saved');
    expect(page.api.behind()).toBe(false);
    expect(await stored(page.db)).toEqual({ a: 2 });
  });

  it('landed before a load: the save after it is written', async () => {
    const page = await gaveUp();
    await page.land();
    await page.api.loadState();
    await page.api.saveState({ a: 2 }, { keep: false });
    expect(await stored(page.db)).toEqual({ a: 2 });
  });

  it('lands after a later round that failed: that round keeps its state', async () => {
    const page = await gaveUp();
    page.db.line.refuse = 2;
    await expect(page.api.saveSession({ state: { a: 2 }, xp: 2 })).rejects.toThrow('refused');
    await page.land();
    page.db.line.refuse = 0;
    await page.api.saveNow();
    expect(await stored(page.db)).toEqual({ a: 2 });
  });

  it('a later one that hangs is waited for again, however the first one ended', async () => {
    const page = await gaveUp();
    await page.land();
    let quick = true;
    const real = page.db.store.saveState;
    page.db.store.saveState = (...a) => (quick ? real(...a) : new Promise<never>(() => {}));
    await page.api.saveState({ a: 2 }, { keep: false });
    await vi.advanceTimersByTimeAsync(16_000);
    quick = false;
    void page.api.saveState({ a: 3 }, { keep: false });
    let loaded = false;
    void page.api.loadState().then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(loaded).toBe(false);
  });

  it('minutes that get no answer hold a load back only so long too', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    db.store.record = () => new Promise<never>(() => {});
    vi.useFakeTimers();
    void page.api.recordPractice(3);
    await vi.advanceTimersByTimeAsync(16_000);
    let loaded = false;
    void page.api.loadState().then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(loaded).toBe(true);
  });

  /** A page of its own with a working line and fake timers, and the sends it holds until `go`. */
  async function held() {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    const real = db.store.saveState;
    const go: (() => void)[] = [];
    db.store.saveState = async (...a) => {
      await new Promise<void>((done) => go.push(done));
      return real(...a);
    };
    vi.useFakeTimers();
    return { ...page, db, real, go };
  }

  it.each(['a change', 'minutes'])(
    'a load begun before %s was given up on is answered too',
    async (what) => {
      const page = await held();
      page.db.store.record = () => new Promise<never>(() => {});
      if (what === 'minutes') void page.api.recordPractice(3);
      else void page.api.saveState({ a: 1 }, { keep: false });
      await vi.advanceTimersByTimeAsync(1_000);
      let loaded = false;
      void page.api.loadState().then(() => (loaded = true));
      await vi.advanceTimersByTimeAsync(20_000);
      expect(loaded).toBe(true);
    },
  );

  it('a load waits for a change sent while it waits too', async () => {
    const page = await held();
    // The first of the two is let through at once, by the database and not by the line.
    const record = page.db.store.record;
    page.db.store.record = async (...a) => {
      await new Promise((done) => setTimeout(done, 6_000));
      return record(...a);
    };
    void page.api.recordPractice(3);
    await vi.advanceTimersByTimeAsync(1_000);
    let loaded = false;
    void page.api.loadState().then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(1_000);
    void page.api.saveState({ a: 2 }, { keep: false });
    await vi.advanceTimersByTimeAsync(8_000);
    expect(loaded).toBe(false);
    page.go[0]?.();
    await vi.advanceTimersByTimeAsync(100);
    expect(loaded).toBe(true);
  });

  it('a load that gives back a kept state still writes after the given-up change lands', async () => {
    const page = await held();
    page.db.line.refuse = 2;
    await expect(page.api.saveSession({ state: { a: 2 }, xp: 2 })).rejects.toThrow('refused');
    void page.api.saveState({ a: 1 }, { keep: false });
    await vi.advanceTimersByTimeAsync(16_000);
    const load = page.api.loadState();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await load).toEqual({ a: 2 });
    page.go[0]?.();
    await vi.advanceTimersByTimeAsync(100);
    page.db.store.saveState = page.real;
    await page.api.saveState({ a: 3 }, { keep: false });
    expect(await stored(page.db)).toEqual({ a: 3 });
    expect(page.api.behind()).toBe(false);
  });

  it('a given-up change that lands while the progress is read: the next is written', async () => {
    const page = await held();
    void page.api.saveState({ a: 1 }, { keep: false });
    await vi.advanceTimersByTimeAsync(16_000);
    const read = page.db.store.loadState;
    page.db.store.loadState = async (id) => {
      const before = await read(id);
      page.go[0]?.();
      await new Promise((done) => setTimeout(done, 100));
      return before;
    };
    const load = page.api.loadState();
    await vi.advanceTimersByTimeAsync(5_000);
    await load;
    page.db.store.saveState = page.real;
    await page.api.saveState({ a: 2 }, { keep: false });
    expect(await stored(page.db)).toEqual({ a: 2 });
    expect(page.api.behind()).toBe(false);
  });

  it('minutes that were answered in time count for nothing later', async () => {
    const page = await held();
    await page.api.recordPractice(3);
    await vi.advanceTimersByTimeAsync(16_000);
    void page.api.saveState({ a: 1 }, { keep: false });
    let loaded = false;
    void page.api.loadState().then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(loaded).toBe(false);
  });

  it('a round that hangs doesn’t hold a load back behind a change that has arrived', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    db.store.saveSession = () => new Promise<never>(() => {});
    const write = db.store.saveState;
    db.store.saveState = async (...a) => {
      await new Promise((done) => setTimeout(done, 6_000));
      return write(...a);
    };
    vi.useFakeTimers();
    void page.api.saveSession({ xp: 1 });
    await vi.advanceTimersByTimeAsync(100);
    void page.api.saveState({ a: 2 }, { keep: false });
    let loaded = false;
    void page.api.loadState().then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(loaded).toBe(true);
  });

  it('a hung change that a newer one dropped from the queue holds no load back either', async () => {
    const db = database();
    db.line.up = true;
    const page = await visit(db);
    await page.api.loadState();
    const write = db.store.saveState;
    let sends = 0;
    db.store.saveState = async (...a) => {
      if (++sends === 1) return new Promise<never>(() => {});
      if (sends === 3) await new Promise((done) => setTimeout(done, 6_000));
      return write(...a);
    };
    vi.useFakeTimers();
    void page.api.saveState({ a: 1 });
    await vi.advanceTimersByTimeAsync(100);
    void page.api.saveState({ a: 2 });
    await vi.advanceTimersByTimeAsync(100);
    void page.api.saveState({ a: 3 }, { keep: false });
    let loaded = false;
    void page.api.loadState().then(() => (loaded = true));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(loaded).toBe(true);
  });
});
