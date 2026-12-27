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
      if (line.refuse && a[1].xp === line.refuse) throw new Error('refused');
      sent.push(a[1]);
      return base.saveSession(...a);
    },
  };
  return { base, store, line, sent };
};
type Database = ReturnType<typeof database>;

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

  it('is kept before it is answered, so closing during a slow send loses nothing', async () => {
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

  it('goes on demand, and counts once from two tabs', async () => {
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
    return { db, state, write: db.sent[0] as SessionWrite };
  };

  it('goes with the round when the database still has what it was built on', async () => {
    const { write, state } = await late();
    expect(write.state).toEqual({ a: 2, b: 1 });
    expect(write.reviews).toHaveLength(1);
    expect(state).toEqual({ a: 2, b: 1 });
  });

  it('whatever order the database gives its keys in', async () => {
    const { write } = await late({ b: 1, a: 1 });
    expect(write.state).toEqual({ a: 2, b: 1 });
  });

  it('is left out when the database has it already', async () => {
    const { write } = await late({ b: 1, a: 2 });
    expect(write.state).toBeNull();
    expect(write.reviews).toHaveLength(1);
  });

  it('gives way to newer progress: the XP alone goes', async () => {
    const { db, write, state } = await late({ a: 9 });
    expect(write).toMatchObject({ state: null, reviews: [], results: [], xp: 7 });
    expect(state).toEqual({ a: 9 });
    expect(await xp(db)).toBe(7);
  });

  it('gives way at once, also when the XP can’t go yet', async () => {
    const db = database();
    await offlineRound(db);
    await db.base.saveState('morse', { a: 9 });
    db.line.up = true;
    db.line.refuse = 7;
    const next = await visit(db);
    expect(await next.api.loadState()).toEqual({ a: 9 });
    expect(device.get(KEY)).not.toContain('"state"');
  });

  it('is not forgotten when a round without state goes through first', async () => {
    const db = database();
    const first = await offlineRound(db);
    db.line.up = true;
    await first.api.saveSession({ xp: 1 });
    expect(await db.base.loadState('morse')).toEqual({ a: 2, b: 1 });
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

describe('whose it is', () => {
  it('another account never gets it, and its own still has it', async () => {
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
  it.each(['saveSession', 'saveState'] as const)(
    'the next %s gives way to progress made on another device meanwhile',
    async (how) => {
      const db = database();
      const first = await offlineRound(db);
      await db.base.saveState('morse', { a: 9 });
      db.line.up = true;
      const state = { a: 3, b: 1 };
      await (how === 'saveState'
        ? first.api.saveState(state)
        : first.api.saveSession({ state, xp: 1 }));
      expect(await db.base.loadState('morse')).toEqual({ a: 9 });
      expect(db.sent.flatMap((w) => (w.xp === 7 ? w.reviews : []))).toEqual([]);
    },
  );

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
    expect(await db.base.loadState('morse')).toEqual({ a: 5 });
  });

  it('an older save of its own that arrived unanswered is no one else’s progress', async () => {
    const db = database();
    const first = await offlineRound(db);
    await expect(first.api.saveSession({ state: { a: 3, b: 1 }, xp: 5 })).rejects.toThrow();
    await db.base.saveState('morse', { a: 2, b: 1 }); // the first round's, its answer lost
    db.line.up = true;
    const next = await visit(db);
    expect(await next.api.loadState()).toEqual({ a: 3, b: 1 });
    expect(await db.base.loadState('morse')).toEqual({ a: 3, b: 1 });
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
      expect(await db.base.loadState('morse')).toEqual({ a: 9 });
    },
  );
});

describe('an open screen after its state gave way', () => {
  it.each(['the resend found it', 'its own next save found it'])(
    'writes no old progress over the other device’s: %s',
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
      expect(await db.base.loadState('morse')).toEqual(newer);
      expect(db.sent.at(-1)).toMatchObject({ state: null, reviews: [], results: [], xp: 2 });
      // A screen that opens afresh holds the newest, is told so, and saves as ever.
      first.api.catchUp();
      expect(first.status()).toBe('newest');
      expect(await first.api.loadState()).toEqual(newer);
      await first.api.saveSession({ state: { a: 10, b: 9 }, xp: 1 });
      expect(await db.base.loadState('morse')).toEqual({ a: 10, b: 9 });
      expect(first.status()).toBe('saved');
    },
  );
});
