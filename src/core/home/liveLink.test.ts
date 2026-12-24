import type { Db } from '../auth/db.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Gathering,
  GONE_AFTER_MS,
  heardSpot,
  HERE_EVERY_MS,
  MISSED_MS,
  MOST_LINES,
  said,
  SAY_AGAIN_MS,
  supabaseLive,
  visitTopic,
  type LiveLink,
  type Mate,
  type Standing,
} from './liveLink.ts';
import { isPageAccount } from '../auth/pageAccount.ts';

const AT: Standing = { room: 'home', at: [3, 2], seat: null };

describe('a visit’s line (task 9.1)', () => {
  it('has the same name from both sides', () => {
    expect(visitTopic('b', 'a')).toBe('visit:a:b');
    expect(visitTopic('a', 'b')).toBe('visit:a:b');
  });

  it('says only whose house, which room, the cell and the seat, and reads it back', () => {
    const sitting: Standing = { room: 'roof', at: [4, 1], seat: { point: [812.4, 700.6], row: 2 } };
    expect(said('h', sitting)).toEqual({ h: 'h', r: 'roof', c: [4, 1], s: [812, 701, 2] });
    expect(heardSpot(said('h', AT))).toEqual({ house: 'h', spot: AT });
    expect(heardSpot(said('h', sitting))?.spot.seat).toEqual({ point: [812, 701], row: 2 });
  });

  it('ignores anything else a friend might send', () => {
    for (const p of [
      null,
      'here',
      { h: 1, r: 'home', c: [1, 1] },
      { h: 'h', r: 'cellar', c: [1, 1] },
      { h: 'h', r: 'home', c: [1] },
      { h: 'h', r: 'home', c: [-1, 1] },
      { h: 'h', r: 'home', c: [1.5, 1] },
      { h: 'h', r: 'home', c: [1, 1], s: [1, 2] },
      { h: 'h', r: 'home', c: [1, 1], s: [Infinity, 2, 1] },
      { h: 'x'.repeat(65), r: 'home', c: [1, 1] },
    ]) {
      expect(heardSpot(p)).toBeNull();
    }
  });
});

// #1026: the seat's square and facing go beside the point, as `q` and `f`. The corner view reads
// those and not the point, which is a point of today's picture; today's view reads the point.
describe('a seat’s square and facing (#1026)', () => {
  const PLACE = { point: [812, 701] as [number, number], row: 2 };
  const ON = { square: [3, 4] as [number, number], facing: [0, -1] as [number, number] };
  const SITTING = { room: 'home', at: [2, 4], seat: { ...PLACE, ...ON } } as Standing;
  const OLD = { h: 'h', r: 'home', c: [2, 4], s: [812, 701, 2] };
  const NEW = { ...OLD, q: [3, 4], f: [0, -1] };
  const seat = (p: unknown) => heardSpot(p)?.spot.seat;
  const square = (p: unknown) => (seat(p) as { square?: unknown } | null | undefined)?.square;

  it('says them beside the point, and the new view reads them back', () => {
    expect(said('h', SITTING)).toEqual(NEW);
    expect(heardSpot(said('h', SITTING))).toEqual({ house: 'h', spot: SITTING });
  });

  it('is read by today’s parser as the same cell and point', () => {
    // What a tab from before this change takes from a message: `heardSpot` as it was.
    const today = (p: unknown) => {
      const { h, r, c, s } = p as { h: string; r: string; c: number[]; s: number[] };
      const whole = (n: number | undefined) =>
        Number.isInteger(n) && Number(n) >= 0 && Number(n) < 64;
      if (r !== 'home' && r !== 'roof') return null;
      if (c.length !== 2 || !c.every(whole)) return null;
      if (s.length !== 3 || !s.slice(0, 2).every(Number.isFinite) || !whole(s[2])) return null;
      return { house: h, room: r, at: c, point: [s[0], s[1]], row: s[2] };
    };
    const message = said('h', SITTING);
    expect(message).toEqual(NEW);
    expect(today(message)).toEqual({ house: 'h', room: 'home', at: [2, 4], ...PLACE });
  });

  it('takes an old tab’s message as a point with no square', () => {
    expect(seat(NEW)).toEqual({ ...PLACE, ...ON });
    expect(heardSpot(OLD)).toEqual({ house: 'h', spot: { room: 'home', at: [2, 4], seat: PLACE } });
  });

  it('never takes nonsense for a square or a facing', () => {
    expect(square(NEW)).toEqual([3, 4]);
    for (const bad of [
      { q: 'here' },
      { q: [3] },
      { q: [3, 4, 5] },
      { q: [1.5, 4] },
      { q: [-1, 4] },
      { q: [Infinity, 4] },
      { q: undefined },
      { f: 'away' },
      { f: [0, 0] },
      { f: [1, 1] },
      { f: [2, 0] },
      { f: [0] },
    ]) {
      expect(square({ ...NEW, ...bad }), JSON.stringify(bad)).toBeUndefined();
    }
  });

  it('drops a square outside the room', () => {
    expect(square({ ...NEW, q: [17, 12] })).toEqual([17, 12]);
    expect(square({ ...NEW, q: [18, 0] })).toBeUndefined();
    expect(square({ ...NEW, q: [0, 13] })).toBeUndefined();
  });
});

describe('who is in the house', () => {
  const gather = () => {
    const seen: Mate[][] = [];
    return { g: new Gathering('h', (m) => seen.push(m)), seen };
  };

  it('a friend heard in this house comes in once, and moves', () => {
    const { g, seen } = gather();
    expect(g.hear('b', 'h', AT, 0)).toBe(true);
    expect(g.hear('b', 'h', AT, 100)).toBe(false);
    g.hear('b', 'h', { ...AT, at: [4, 2] }, 200);
    expect(seen).toEqual([[{ id: 'b', ...AT }], [{ id: 'b', ...AT, at: [4, 2] }]]);
  });

  it('a friend in another house isn’t here, and leaving for one takes them out', () => {
    const { g } = gather();
    expect(g.hear('b', 'elsewhere', AT, 0)).toBe(false);
    expect(g.has('b')).toBe(false);
    g.hear('b', 'h', AT, 0);
    g.hear('b', 'elsewhere', AT, 10);
    expect(g.mates).toEqual([]);
  });

  it('goodbye, or silence too long, means they’ve gone', () => {
    const { g } = gather();
    g.hear('b', 'h', AT, 0);
    g.hear('c', 'h', AT, 0);
    g.left('b');
    expect(g.mates.map((m) => m.id)).toEqual(['c']);
    g.tick(GONE_AFTER_MS - 1);
    expect(g.has('c')).toBe(true);
    g.tick(GONE_AFTER_MS);
    expect(g.has('c')).toBe(false);
  });
});

describe('the lines of a house', () => {
  type Handlers = Map<string, (m: { payload: unknown }) => void>;
  /** `line` joins several tabs: what one sends, the others on its topic hear, but not itself. */
  function fakeClient(
    user = 'a',
    line = new Map<string, Set<Handlers>>(),
    deliver = (get: () => void) => get(),
  ) {
    const channels = new Map<
      string,
      {
        handlers: Map<string, (m: { payload: unknown }) => void>;
        onStatus: (s: string) => void;
        sent: { event: string; payload: unknown }[];
        state: string;
        removed: boolean;
      }
    >();
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: user } } } }) },
      live: async () => ({
        setAuth: async () => {},
        channel: (topic: string) => {
          const c = {
            handlers: new Map<string, (m: { payload: unknown }) => void>(),
            onStatus: (() => {}) as (s: string) => void,
            sent: [] as { event: string; payload: unknown }[],
            state: 'joining',
            removed: false,
          };
          channels.set(topic, c);
          const tabs = line.get(topic) ?? new Set<Handlers>();
          line.set(topic, tabs.add(c.handlers));
          const ch = {
            get state() {
              return c.state;
            },
            on: (
              _t: string,
              { event }: { event: string },
              f: (m: { payload: unknown }) => void,
            ) => {
              c.handlers.set(event, f);
              return ch;
            },
            subscribe: (f: (s: string) => void) => {
              c.onStatus = (s) => {
                c.state = s === 'SUBSCRIBED' ? 'joined' : 'closed';
                f(s);
              };
              return ch;
            },
            send: async ({ event, payload }: { event: string; payload: unknown }) => {
              c.sent.push({ event, payload });
              // A tab that has died says nothing and hears nothing.
              if (!tabs.has(c.handlers)) return 'ok';
              for (const tab of tabs)
                if (tab !== c.handlers)
                  deliver(() => {
                    if (tabs.has(tab)) tab.get(event)?.({ payload });
                  });
              return 'ok';
            },
            topic,
          };
          return ch;
        },
        removeChannel: async (ch: { topic: string }) => {
          const c = channels.get(ch.topic);
          if (!c) return;
          c.removed = true;
          line.get(ch.topic)?.delete(c.handlers);
        },
      }),
    };
    return { client: client as unknown as Db, channels };
  }

  it('a host opens a line to each friend, answers a newcomer and walks for them', async () => {
    const { client, channels } = fakeClient();
    const seen: Mate[][] = [];
    const link = supabaseLive(client).join('a', ['b', 'c', 'a'], (m) => seen.push(m));
    await vi.waitFor(() => expect([...channels.keys()]).toEqual(['visit:a:b', 'visit:a:c']));
    const b = channels.get('visit:a:b');
    const c = channels.get('visit:a:c');
    if (!b || !c) throw new Error('no lines');
    b.onStatus('SUBSCRIBED');
    c.onStatus('SUBSCRIBED');
    link.move(AT);
    // The first place you stand goes to every line.
    expect(b.sent).toEqual([
      { event: 'here', payload: { ...said('a', AT), u: 'a', t: expect.any(Number) } },
    ]);
    expect(c.sent).toHaveLength(1);
    // b comes in: they're answered at once, and see each move; c, elsewhere, doesn't.
    b.handlers.get('here')?.({ payload: said('a', { ...AT, at: [0, 4] }) });
    expect(seen.at(-1)).toEqual([{ id: 'b', ...AT, at: [0, 4] }]);
    expect(b.sent).toHaveLength(2);
    c.handlers.get('here')?.({ payload: said('c', AT) });
    link.move({ ...AT, at: [3, 3] });
    expect(b.sent.at(-1)).toEqual({
      event: 'at',
      payload: { ...said('a', { ...AT, at: [3, 3] }), u: 'a', t: expect.any(Number) },
    });
    expect(c.sent).toHaveLength(1);
    link.close();
    expect(b.sent.at(-1)?.event).toBe('bye');
    expect(b.removed && c.removed).toBe(true);
    // Nothing reaches the screen once it has closed.
    const before = seen.length;
    b.handlers.get('at')?.({ payload: said('a', AT) });
    expect(seen).toHaveLength(before);
  });

  it('an empty house costs nothing: beats go only to friends in it (review, 2026-11-23)', async () => {
    vi.useFakeTimers();
    try {
      const { client, channels } = fakeClient();
      const link = supabaseLive(client).join('a', ['b', 'c'], () => {});
      await vi.waitFor(() => expect(channels.size).toBe(2));
      const b = channels.get('visit:a:b');
      const c = channels.get('visit:a:c');
      if (!b || !c) throw new Error('no lines');
      link.move(AT);
      b.onStatus('SUBSCRIBED');
      c.onStatus('SUBSCRIBED');
      // Joining says "here" once, and once more in case the friend joined at the same moment.
      expect(b.sent).toHaveLength(1);
      vi.advanceTimersByTime(SAY_AGAIN_MS);
      expect(b.sent).toHaveLength(2);
      // Then nothing, however long nobody comes.
      vi.advanceTimersByTime(HERE_EVERY_MS * 10);
      expect(b.sent).toHaveLength(2);
      expect(c.sent).toHaveLength(2);
      // b comes in: answered, then kept up to date every beat; c still hears nothing.
      b.handlers.get('here')?.({ payload: said('a', AT) });
      expect(b.sent).toHaveLength(3);
      vi.advanceTimersByTime(HERE_EVERY_MS);
      expect(b.sent).toHaveLength(4);
      expect(c.sent).toHaveLength(2);
      link.close();
    } finally {
      vi.useRealTimers();
    }
  });

  /** Tabs on one line, joined and standing in `house`, each with who it last saw there. */
  async function tabs(house: string, ...users: string[]) {
    const line = new Map<string, Set<Handlers>>();
    const open: { link: LiveLink; here: () => string[]; sent: () => { event: string }[] }[] = [];
    for (const user of users) {
      const { client, channels } = fakeClient(user, line);
      let mates: Mate[] = [];
      const link = supabaseLive(client).join(house, [user === 'a' ? 'b' : 'a'], (m) => (mates = m));
      await vi.waitFor(() => expect(channels.size).toBe(1));
      const ch = channels.get('visit:a:b');
      if (!ch) throw new Error('no line');
      ch.onStatus('SUBSCRIBED');
      link.move(AT);
      open.push({ link, here: () => mates.map((m) => m.id), sent: () => ch.sent });
    }
    return open as [(typeof open)[0], (typeof open)[0], (typeof open)[0]];
  }

  // #1270: a second tab's "here" was taken for the friend, and the two kept the ghost alive.
  it.each([
    ['their own house', 'a'],
    ['a friend’s house', 'b'],
  ])('two tabs of one player see nobody in %s, and don’t answer each other', async (_, house) => {
    vi.useFakeTimers();
    try {
      const [one, two] = await tabs(house, 'a', 'a');
      vi.advanceTimersByTime(HERE_EVERY_MS * 3);
      expect(one.here()).toEqual([]);
      expect(two.here()).toEqual([]);
      // Each says it on standing, the newer once more 3 s later, the older now quiet: no answers, no beats.
      expect(one.sent().length + two.sent().length).toBe(3);
      one.link.close();
      two.link.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['their own house', 'a'],
    ['a friend’s house', 'b'],
  ])('a friend in %s shows in both tabs at once, and goes when they leave', async (_, house) => {
    const [one, two, friend] = await tabs(house, 'a', 'a', 'b');
    expect([one.here(), two.here()]).toEqual([['b'], ['b']]);
    // Closing one of your own tabs says goodbye for you, not for your friend.
    one.link.close();
    expect(two.here()).toEqual(['b']);
    friend.link.close();
    expect(two.here()).toEqual([]);
    two.link.close();
  });

  // #1303: several tabs a side, on a line that takes a while to deliver, on fake time.
  describe('several tabs (#1303)', () => {
    const LAG = 100;
    const UP: Standing = { room: 'roof', at: [1, 1], seat: null };
    const STEP: Standing = { ...AT, at: [5, 5] };

    function world() {
      vi.useFakeTimers({
        toFake: [
          'setTimeout',
          'clearTimeout',
          'setInterval',
          'clearInterval',
          'Date',
          'performance',
        ],
      });
      const line = new Map<string, Set<Handlers>>();
      let count = 0;
      /** A tab of `user` in `house`, its line not yet up. */
      async function open(user: 'a' | 'b', house: 'a' | 'b') {
        const { client, channels } = fakeClient(user, line, (get) => void setTimeout(get, LAG));
        const seen: Mate[][] = [];
        const link = supabaseLive(client).join(house, [user === 'a' ? 'b' : 'a'], (m) =>
          seen.push(m),
        );
        await vi.waitFor(() => expect(channels.size).toBe(1));
        const ch = channels.get('visit:a:b');
        if (!ch) throw new Error('no line');
        const send = ch.sent.push.bind(ch.sent);
        ch.sent.push = (m) => (count++, send(m));
        // Nothing arrives on a line until it's joined.
        const tab = line.get('visit:a:b');
        tab?.delete(ch.handlers);
        return {
          link,
          seen,
          sent: ch.sent,
          room: () => seen.at(-1)?.[0]?.room,
          at: () => seen.at(-1)?.[0]?.at,
          up: (spot: Standing = AT) => {
            link.move(spot);
            tab?.add(ch.handlers);
            ch.onStatus('SUBSCRIBED');
          },
          /** Gone with no goodbye: a browser tab shut, or a phone put away. */
          die: () => {
            tab?.delete(ch.handlers);
            link.close();
          },
        };
      }
      const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
      return { open, wait, count: () => count };
    }

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    it('two friends, each at home and visiting, don’t answer each other for ever', async () => {
      const w = world();
      const four = [
        await w.open('a', 'a'),
        await w.open('a', 'b'),
        await w.open('b', 'b'),
        await w.open('b', 'a'),
      ];
      for (const t of four) t.up();
      await w.wait(10_000);
      // Joining and the answers already on their way: the old code had sent over 200 by now.
      const settled = w.count();
      expect(settled).toBeLessThanOrEqual(20);
      // A quiet tab's "who" shows nobody anything (#1324); everything else does.
      const shows = () => four.map((t) => t.sent.filter((m) => m.event !== 'who').length);
      const asks = () => four.flatMap((t) => t.sent.filter((m) => m.event === 'who')).length;
      const each = shows();
      const asked = asks();
      await w.wait(60_000);
      // Then one tab a player at most, and no faster than its beat.
      const talked = shows().map((n, i) => n - (each[i] ?? 0));
      // Both home tabs still show the friend, who is in the other room of each: they ask.
      expect(asks() - asked).toBeLessThanOrEqual(2 * Math.ceil(60_000 / MISSED_MS));
      expect(talked.slice(0, 2).filter(Boolean).length).toBeLessThanOrEqual(1);
      expect(talked.slice(2).filter(Boolean).length).toBeLessThanOrEqual(1);
      expect(w.count() - settled).toBeLessThanOrEqual(2 * (60_000 / HERE_EVERY_MS));
    });

    it.each([
      ['rooms', UP],
      ['squares', STEP],
    ])('a host with tabs in two %s stays in the one used last', async (_, other) => {
      const w = world();
      const old = await w.open('a', 'a');
      old.up();
      await w.wait(1_000);
      const late = await w.open('a', 'a');
      late.up(other);
      await w.wait(1_000);
      const guest = await w.open('b', 'a');
      guest.up();
      await w.wait(1_000);
      const before = guest.seen.length;
      await w.wait(30_000);
      expect(guest.seen).toHaveLength(before);
      expect([guest.room(), guest.at()]).toEqual([other.room, other.at]);
      // Both of the host's tabs still show the friend.
      expect(old.at()).toEqual(AT.at);
      expect(late.at()).toEqual(AT.at);
      // Something done in the older tab: you're there at once, and no beat takes you back.
      old.link.move({ ...AT, at: [6, 6] });
      await w.wait(LAG);
      expect(guest.at()).toEqual([6, 6]);
      const moved = guest.seen.length;
      await w.wait(30_000);
      expect(guest.seen).toHaveLength(moved);
      // The same place told again is nothing done: the other tab keeps quiet.
      const n = late.sent.length;
      late.link.move(other);
      await w.wait(1_000);
      expect(late.sent).toHaveLength(n);
    });

    it('closing either tab never loses you to your friend', async () => {
      for (const which of [0, 1]) {
        const w = world();
        const mine = [await w.open('a', 'a'), await w.open('a', 'a')] as const;
        const guest = await w.open('b', 'a');
        for (const t of [...mine, guest]) {
          t.up();
          await w.wait(1_000);
        }
        mine[which]?.link.close();
        await w.wait(2 * LAG);
        expect(guest.seen.at(-1)?.map((m) => m.id)).toEqual(['a']);
        await w.wait(30_000);
        expect(guest.seen.at(-1)?.map((m) => m.id)).toEqual(['a']);
        // The one left says goodbye when it goes.
        mine[1 - which]?.link.close();
        await w.wait(LAG);
        expect(guest.seen.at(-1)).toEqual([]);
        vi.useRealTimers();
      }
    });

    it('two tabs joining at once leave one speaking, whichever line is up first', async () => {
      for (const order of [
        [0, 1],
        [1, 0],
      ]) {
        const w = world();
        const mine = [await w.open('a', 'a'), await w.open('a', 'a')] as const;
        mine[0].link.move(AT);
        await w.wait(10);
        mine[1].link.move(STEP);
        // The second line comes up after the first tab's "here" has already gone by.
        for (const i of order) {
          mine[i]?.up(i ? STEP : AT);
          // Longer than the repeat 3 s after joining: a slow tab.
          await w.wait(SAY_AGAIN_MS + 1_000);
        }
        // Then nothing from either, however long the house stays empty.
        const n = w.count();
        await w.wait(60_000);
        expect(w.count()).toBe(n);
        const guest = await w.open('b', 'a');
        guest.up();
        await w.wait(30_000);
        expect(guest.seen).toEqual([[{ id: 'a', ...STEP }]]);
        vi.useRealTimers();
      }
    });

    it('two quiet tabs that wake together on a slow clock don’t answer each other', async () => {
      const w = world();
      const fast = await w.open('a', 'a');
      fast.up();
      vi.setSystemTime(Date.now() - 60_000);
      const one = await w.open('a', 'a');
      one.up();
      await w.wait(1_000);
      const two = await w.open('a', 'a');
      two.up();
      await w.wait(1_000);
      const before = w.count();
      one.link.move({ ...AT, at: [2, 2] });
      two.link.move({ ...AT, at: [3, 3] });
      await w.wait(10_000);
      expect(w.count() - before).toBeLessThanOrEqual(6);
    });

    it('a tab that dies with no goodbye is taken over by the one left', async () => {
      const w = world();
      const old = await w.open('a', 'a');
      old.up();
      await w.wait(1_000);
      const late = await w.open('a', 'a');
      late.up(STEP);
      await w.wait(1_000);
      const guest = await w.open('b', 'a');
      guest.up();
      await w.wait(30_000);
      late.die();
      await w.wait(GONE_AFTER_MS + HERE_EVERY_MS);
      expect(guest.at()).toEqual(AT.at);
    });

    // #1324: the friend beats only to someone in their house, so a quiet tab has to ask.
    it('a quiet tab keeps a friend who is still there, and drops one who has gone', async () => {
      const w = world();
      const home = await w.open('a', 'a');
      home.up();
      await w.wait(1_000);
      const visiting = await w.open('a', 'b');
      visiting.up();
      await w.wait(1_000);
      const friend = await w.open('b', 'a');
      friend.up();
      await w.wait(1_000);
      const seen = home.seen.length;
      const n = w.count();
      await w.wait(60_000);
      expect(home.seen.slice(seen)).toEqual([]);
      expect(home.at()).toEqual(AT.at);
      // A question and its answer every two beats or so, and your friend still sees you elsewhere.
      expect(w.count() - n).toBeLessThanOrEqual(12);
      expect(friend.seen).toEqual([]);
      friend.die();
      await w.wait(GONE_AFTER_MS + HERE_EVERY_MS);
      expect(home.seen.at(-1)).toEqual([]);
    });

    // #1324: both gave up after the same silence, each on its own one-second tick.
    it.each([0, 250, 500, 750])(
      'a friend never loses you while another tab takes over (ticks %i ms apart)',
      async (apart) => {
        const w = world();
        const old = await w.open('a', 'a');
        old.up();
        await w.wait(1_000);
        const late = await w.open('a', 'a');
        late.up(STEP);
        await w.wait(1_000 + apart);
        const guest = await w.open('b', 'a');
        guest.up();
        await w.wait(30_000);
        const seen = guest.seen.length;
        late.die();
        await w.wait(GONE_AFTER_MS + HERE_EVERY_MS);
        expect(guest.seen.slice(seen).map((m) => m[0]?.at)).toEqual([AT.at]);
      },
    );

    it('a friend who comes after the speaking tab died is answered too', async () => {
      const w = world();
      const old = await w.open('a', 'a');
      old.up();
      await w.wait(1_000);
      const late = await w.open('a', 'a');
      late.up();
      await w.wait(1_000);
      late.die();
      await w.wait(60_000);
      const guest = await w.open('b', 'a');
      guest.up();
      await w.wait(GONE_AFTER_MS + HERE_EVERY_MS);
      expect(guest.seen.at(-1)?.map((m) => m.id)).toEqual(['a']);
    });

    it('a tab left quiet by one that died elsewhere speaks again when you look at it', async () => {
      let shown = () => {};
      const page = {
        visibilityState: 'hidden',
        addEventListener: (_: string, f: () => void) => (shown = f),
        removeEventListener: () => {},
      };
      vi.stubGlobal('document', page);
      const w = world();
      const old = await w.open('a', 'a');
      old.up();
      const lookedAt = shown;
      await w.wait(1_000);
      const away = await w.open('a', 'b');
      away.up();
      await w.wait(1_000);
      away.die();
      const guest = await w.open('b', 'a');
      guest.up();
      await w.wait(30_000);
      expect(guest.seen).toEqual([]);
      lookedAt();
      await w.wait(1_000);
      expect(guest.seen).toEqual([]);
      page.visibilityState = 'visible';
      lookedAt();
      await w.wait(LAG);
      expect(guest.seen.at(-1)?.map((m) => m.id)).toEqual(['a']);
    });

    it('a friend who never answers, as on an older build, is asked once and goes', async () => {
      world();
      const { client, channels } = fakeClient();
      let mates: Mate[] = [];
      const link = supabaseLive(client).join('a', ['b'], (m) => (mates = m));
      await vi.waitFor(() => expect(channels.size).toBe(1));
      const b = channels.get('visit:a:b');
      if (!b) throw new Error('no line');
      b.onStatus('SUBSCRIBED');
      link.move(AT);
      b.handlers.get('here')?.({ payload: said('a', AT) });
      // Your other tab, used later, is in their house.
      b.handlers.get('here')?.({ payload: { ...said('b', AT), u: 'a', t: Date.now() + 1_000 } });
      await vi.advanceTimersByTimeAsync(GONE_AFTER_MS + HERE_EVERY_MS);
      expect(b.sent.filter((m) => m.event === 'who')).toEqual([
        { event: 'who', payload: { u: 'a' } },
      ]);
      expect(mates).toEqual([]);
      link.close();
    });

    it('a question due while the line is down goes when it’s back, once, in time', async () => {
      world();
      const { client, channels } = fakeClient();
      let mates: Mate[] = [];
      const link = supabaseLive(client).join('a', ['b'], (m) => (mates = m));
      await vi.waitFor(() => expect(channels.size).toBe(1));
      const b = channels.get('visit:a:b');
      if (!b) throw new Error('no line');
      b.onStatus('SUBSCRIBED');
      link.move(AT);
      b.handlers.get('here')?.({ payload: said('a', AT) });
      b.handlers.get('here')?.({ payload: { ...said('b', AT), u: 'a', t: Date.now() + 1_000 } });
      const asks = () => b.sent.filter((m) => m.event === 'who').length;
      b.onStatus('CLOSED');
      await vi.advanceTimersByTimeAsync(13_000);
      b.onStatus('SUBSCRIBED');
      await vi.advanceTimersByTimeAsync(2_000);
      expect(asks()).toBe(1);
      // A line that flaps asks no more for the same message.
      b.onStatus('CLOSED');
      await vi.advanceTimersByTimeAsync(500);
      b.onStatus('SUBSCRIBED');
      await vi.advanceTimersByTimeAsync(500);
      expect(asks()).toBe(1);
      // 16 s of silence not yet up: still shown, and the answer keeps them.
      expect(mates.map((m) => m.id)).toEqual(['b']);
      b.handlers.get('here')?.({ payload: said('a', AT) });
      await vi.advanceTimersByTimeAsync(HERE_EVERY_MS);
      expect(mates.map((m) => m.id)).toEqual(['b']);
      link.close();
    });

    it('an older build’s tab, which can’t fall quiet, silences nobody', async () => {
      const { client, channels } = fakeClient();
      const link = supabaseLive(client).join('a', ['b'], () => {});
      await vi.waitFor(() => expect(channels.size).toBe(1));
      const b = channels.get('visit:a:b');
      if (!b) throw new Error('no line');
      b.onStatus('SUBSCRIBED');
      link.move(AT);
      for (const t of [undefined, 'now', Infinity, NaN, 2 ** 53]) {
        b.handlers.get('here')?.({ payload: { ...said('a', AT), u: 'a', t } });
        const n = b.sent.length;
        // A friend coming in is still answered.
        b.handlers.get('here')?.({ payload: said('a', AT) });
        expect(b.sent.length, String(t)).toBeGreaterThan(n);
        b.handlers.get('bye')?.({ payload: said('a', AT) });
      }
      // A device whose clock runs ahead can't keep this one quiet once you do something here.
      const ahead = Date.now() + 3_600_000;
      b.handlers.get('here')?.({ payload: { ...said('a', AT), u: 'a', t: ahead } });
      link.move({ ...AT, at: [1, 1] });
      expect((b.sent.at(-1)?.payload as { t: number }).t).toBeGreaterThan(ahead);
      link.close();
    });
  });

  it('takes a message with no sender, from an older tab, and none from a third one', async () => {
    const { client, channels } = fakeClient();
    let mates: Mate[] = [];
    const link = supabaseLive(client).join('a', ['b'], (m) => (mates = m));
    await vi.waitFor(() => expect(channels.size).toBe(1));
    const b = channels.get('visit:a:b');
    if (!b) throw new Error('no line');
    for (const u of ['a', 'c', null, 7, ['b']]) {
      b.handlers.get('here')?.({ payload: { ...said('a', AT), u } });
      expect(mates, JSON.stringify(u)).toEqual([]);
    }
    b.handlers.get('here')?.({ payload: said('a', AT) });
    expect(mates.map((m) => m.id)).toEqual(['b']);
    b.handlers.get('bye')?.({ payload: { ...said('a', AT), u: 'c' } });
    expect(mates).toHaveLength(1);
    b.handlers.get('bye')?.({ payload: said('a', AT) });
    expect(mates).toEqual([]);
    link.close();
  });

  it('listens for at most MOST_LINES friends', async () => {
    const { client, channels } = fakeClient();
    const many = Array.from({ length: MOST_LINES + 5 }, (_, i) => `f${String(i).padStart(3, '0')}`);
    const link = supabaseLive(client).join('a', many, () => {});
    await vi.waitFor(() => expect(channels.size).toBe(MOST_LINES));
    link.close();
  });
});

it('makes no channel for a house left while the live part was loading (#1063)', async () => {
  const channel = vi.fn();
  let arrive: (live: unknown) => void = () => {};
  const live = vi.fn(() => new Promise((done) => (arrive = done)));
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'a' } } } }) },
    live,
  };
  const link = supabaseLive(client as unknown as Db).join('a', ['b'], () => {});
  await vi.waitFor(() => expect(live).toHaveBeenCalled());
  link.close();
  arrive({ setAuth: async () => {}, channel });
  await new Promise((done) => setTimeout(done));
  expect(channel).not.toHaveBeenCalled();
});

describe('a seat’s square on the roof (#1027)', () => {
  const on = (room: 'home' | 'roof', square: [number, number]) =>
    heardSpot(
      said('h', { room, at: [1, 1], seat: { point: [1, 1], row: 1, square, facing: [0, 1] } }),
    )?.spot.seat;

  it('is checked against the roof’s 18 × 13: past it, only the square and facing go', () => {
    expect(on('roof', [17, 12])?.square).toEqual([17, 12]);
    for (const past of [
      [18, 2],
      [3, 13],
    ] as [number, number][])
      expect(on('roof', past)).toEqual({ point: [1, 1], row: 1 });
  });
});

it('joins no visit as another account than the page’s (#1146)', async () => {
  isPageAccount('a');
  const live = vi.fn();
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'other' } } } }) },
    live,
  };
  const link = supabaseLive(client as unknown as Db).join('a', ['b'], () => {});
  await new Promise((done) => setTimeout(done));
  link.close();
  expect(live).not.toHaveBeenCalled();
});
