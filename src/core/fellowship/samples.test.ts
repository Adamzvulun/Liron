import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../auth/db.ts';
import { supabaseLive } from '../home/liveLink.ts';
import { parseLayout } from '../home/layout.ts';
import { noteById } from '../home/notes.ts';
import { supabaseChallenges, takenOn, takeOn } from './challenges.ts';
import { supabaseFellowship } from './fellowship.ts';
import { localDay } from '../road/road.ts';
import { makeWorld } from './sampleData.ts';
import { isSample, SAMPLE_PREFIX, samplesFor, samplesShown, setSamples } from './samples.ts';
import { giftProblem, supabaseTogether } from './together.ts';
import { supabaseWire } from './wire.ts';

const ME = '11111111-1111-4111-8111-111111111111';
const FRIEND = '22222222-2222-4222-8222-222222222222';
const SAMPLE = `${SAMPLE_PREFIX}000000000001`;

const storage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};
beforeEach(() => {
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('sessionStorage', storage());
});
afterEach(() => vi.unstubAllGlobals());

/** A client that writes down everything sent through it. */
function fake({ keeper = true, account = ME, rows = {} as Record<string, unknown> } = {}) {
  const sent: unknown[] = [];
  const who = { id: account };
  const channel = () => {
    const ch = {
      state: 'closed',
      on: () => ch,
      subscribe: () => ch,
      send: async (m: unknown) => void sent.push(m),
    };
    return ch;
  };
  const client = {
    rpc: async (fn: string, args?: unknown) => {
      sent.push([fn, args]);
      return { data: fn === 'admin_listed' ? keeper : (rows[fn] ?? null), error: null };
    },
    from: (table: string) => {
      sent.push(table);
      const q = {
        select: () => q,
        update: () => q,
        eq: async () => ({ error: null }),
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return q;
    },
    auth: { getSession: async () => ({ data: { session: { user: { id: who.id } } } }) },
    live: async () => ({
      setAuth: async () => {},
      channel: (topic: string) => {
        sent.push(topic);
        return channel();
      },
      removeChannel: async () => {},
    }),
  } as unknown as Db;
  return { client, sent, who };
}

function sources(client: Db) {
  const samples = samplesFor(client);
  return {
    fellowship: samples.fellowship(supabaseFellowship(client)),
    challenges: samples.challenges(supabaseChallenges(client, async () => [])),
    together: samples.together(supabaseTogether(client)),
    wire: samples.wire(supabaseWire(client, async () => [])),
    live: samples.live(supabaseLive(client)),
  };
}
const on = (account = ME) => localStorage.setItem(`waymark:samples:${account}`, '1');
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('who sees the samples', () => {
  it('a player who isn’t a keeper sees none, even with the flag set by hand', async () => {
    on();
    const { client } = fake({ keeper: false });
    const s = sources(client);
    expect(await s.fellowship.cards()).toEqual([]);
    expect(await s.fellowship.requests()).toEqual([]);
    expect(await s.challenges.list()).toEqual([]);
    expect(await s.together.quest()).toBeNull();
    expect(await s.together.league()).toBeNull();
  });

  it('a keeper without the flag sees none, and the server is asked nothing extra', async () => {
    const { client, sent } = fake();
    const s = sources(client);
    expect(await s.fellowship.cards()).toEqual([]);
    expect(await s.challenges.list()).toEqual([]);
    expect(sent.map((c) => (c as unknown[])[0])).toEqual(['fellowship', 'my_challenges']);
  });

  it('a keeper with the flag sees them, and another account in this browser doesn’t', async () => {
    const { client, who } = fake();
    await setSamples(client, true);
    const s = sources(client);
    expect((await s.fellowship.cards()).map((c) => c.name)).toContain('Sample Basma');
    who.id = FRIEND;
    expect(await samplesShown(client)).toBe(false);
    expect(await s.fellowship.cards()).toEqual([]);
    who.id = ME;
    await setSamples(client, false);
    expect(await s.fellowship.cards()).toEqual([]);
  });

  it('real friends, challenges and quests stay beside the samples', async () => {
    on();
    const card = { id: FRIEND, name: 'Real Rami', me: false };
    const quest = { id: 'inn-talk', metric: 'event', target: 5, gold: 40, total: 5, mine: 1 };
    const { client } = fake({ rows: { fellowship: [card], fellowship_quest: quest } });
    const s = sources(client);
    const names = (await s.fellowship.cards()).map((c) => c.name);
    expect(names[0]).toBe('Real Rami');
    expect(names).toHaveLength(4);
    expect((await s.together.quest())?.id).toBe('inn-talk');
  });
});

describe('a sample never reaches the server', () => {
  for (const flagged of [true, false]) {
    it(`no method of any source sends a sample’s id (samples ${flagged ? 'on' : 'off'})`, async () => {
      if (flagged) on();
      const { client, sent } = fake();
      const handlers = Object.assign(() => {}, { onState: () => {}, onEdge: () => {} });
      for (const [name, source] of Object.entries(sources(client))) {
        const argSets: unknown[][] =
          name === 'live'
            ? [
                [SAMPLE, [SAMPLE], handlers],
                [FRIEND, [SAMPLE], handlers],
                [FRIEND, [SAMPLE, FRIEND], handlers],
              ]
            : [
                [SAMPLE, handlers, SAMPLE],
                [SAMPLE.toUpperCase(), handlers, 1],
              ];
        for (const method of Object.values(source) as ((...a: unknown[]) => unknown)[]) {
          for (const args of argSets) {
            const out = method(...args) as { close?: () => void } | Promise<unknown>;
            if (out instanceof Promise) await out.catch(() => {});
            else {
              await settle();
              out.close?.();
            }
          }
        }
      }
      await settle();
      expect(JSON.stringify(sent).toLowerCase()).not.toContain(SAMPLE_PREFIX);
    });
  }

  it('refuses a method added later', async () => {
    const later = vi.fn(async () => {});
    const real = { ...supabaseTogether(fake().client), later } as never;
    const wrapped = samplesFor(null).together(real) as unknown as { later: typeof later };
    await expect((wrapped.later as (id: string) => Promise<void>)(SAMPLE)).rejects.toThrow(
      'sample',
    );
    expect(later).not.toHaveBeenCalled();
  });

  it('a round played to answer a sample is saved, and the sample answered here only', async () => {
    on();
    const { client, sent } = fake();
    const s = sources(client);
    const open = (await s.challenges.list()).find((c) => !c.mine && c.state === 'open');
    if (!open) throw new Error('no open sample');
    const theirs = open.from.score ?? 0;
    takeOn({ id: open.id, kind: open.kind, name: open.from.name, theirs });
    const done = await s.challenges.record('session-1', open.kind, 30);
    expect(done).toEqual({ answered: { name: open.from.name, theirs } });
    const called = sent.filter((c) => Array.isArray(c)).map((c) => (c as unknown[])[0]);
    expect(called).toContain('record_round_score');
    expect(called).not.toContain('answer_challenge');
    expect(takenOn()).toBeNull();
    const after = (await s.challenges.list()).find((c) => c.id === open.id);
    expect([after?.state, after?.to.score]).toEqual(['answered', 30]);
  });

  it('a round that couldn’t be saved keeps the sample taken on', async () => {
    on();
    const { client } = fake();
    const real = supabaseChallenges(client, async () => []);
    const wrapped = samplesFor(client).challenges({ ...real, record: async () => null });
    takeOn({ id: SAMPLE, kind: 'rush', name: 'Sample Basma', theirs: 1 });
    expect(await wrapped.record('s', 'rush', 5)).toBeNull();
    expect(takenOn()?.id).toBe(SAMPLE);
  });

  it('taking the samples away forgets a sample taken on', async () => {
    const { client } = fake();
    takeOn({ id: SAMPLE, kind: 'rush', name: 'Sample Basma', theirs: 1 });
    await setSamples(client, false);
    expect(takenOn()).toBeNull();
  });
});

describe('what a sample does on screen', () => {
  it('lets go, accepts, removes and keeps a note, all here', async () => {
    on();
    const { client } = fake();
    const s = sources(client);
    const [first] = await s.challenges.list();
    await s.challenges.decline(first?.id ?? '');
    expect((await s.challenges.list())[0]?.state).toBe('declined');
    const [asked] = await s.fellowship.requests();
    if (!asked) throw new Error('no sample request');
    await s.fellowship.answer(asked.id, true);
    expect(await s.fellowship.requests()).toEqual([]);
    expect((await s.fellowship.cards()).map((c) => c.name)).toContain(asked.name);
    await s.fellowship.remove(asked.id);
    expect((await s.fellowship.cards()).map((c) => c.name)).not.toContain(asked.name);
    await s.fellowship.leaveNote(SAMPLE, 'tea');
    expect(await s.fellowship.noteFor(SAMPLE)).toBe('tea');
  });

  it('a gift or a challenge to a sample says nothing was sent or paid', async () => {
    const s = sources(fake().client);
    const gift = await s.together.give(SAMPLE, 'tarboosh').catch((e: unknown) => e);
    expect(giftProblem(gift, 'Sample Basma')).toContain('only a sample');
    await expect(s.challenges.send(SAMPLE, 'x')).rejects.toMatchObject({ problem: 'sample' });
  });

  const keeperSources = (rows: Record<string, unknown> = {}) => {
    on();
    return sources(fake({ rows }).client);
  };
  const day = (ago: number) => {
    const d = new Date();
    return localDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ago));
  };

  it('puts notes in your letterbox and a gift by your door', async () => {
    const s = keeperSources();
    expect((await s.fellowship.notes()).map((n) => n.name)).toEqual([
      'Sample Basma',
      'Sample Omar',
    ]);
    expect((await s.together.gifts()).map((g) => g.name)).toEqual(['Sample Lina']);
  });

  it('merges the feed with yours, newest first', async () => {
    const mine = { id: 7, who: ME, me: true, kind: 'streak', detail: '7', day: day(1) };
    const s = keeperSources({ fellowship_feed: [mine] });
    const feed = await s.fellowship.feed();
    expect(feed.map((m) => m.day)).toEqual([day(0), day(1), day(1), day(2)]);
    expect(feed.map((m) => m.id)).toContain(7);
  });

  it('shows the sample quest, with no gold in it', async () => {
    const quest = await keeperSources().together.quest();
    expect(quest).toMatchObject({ id: 'sample', gold: 0 });
  });

  it('puts your row and the three samples in the league, highest XP first', async () => {
    const card = { id: ME, name: 'Adam', me: true };
    const league = await keeperSources({ fellowship: [card] }).together.league();
    expect(league?.rows.map((r) => [r.name, r.me])).toEqual([
      ['Sample Basma', false],
      ['Sample Omar', false],
      ['Sample Lina', false],
      ['Adam', true],
    ]);
    expect(league?.reward).toBeNull();
  });

  it('a real league with someone else in it is shown as it is', async () => {
    const rows = [
      { id: ME, name: 'Adam', xp: 50, me: true },
      { id: FRIEND, name: 'Real Rami', xp: 10, me: false },
    ];
    const s = keeperSources({ fellowship_league: { rows, last_week_mine: 0 } });
    expect((await s.together.league())?.rows).toEqual(rows);
  });

  it('removing a sample takes everything of theirs with them', async () => {
    const s = keeperSources();
    const basma = (await s.fellowship.cards()).find((c) => c.name === 'Sample Basma');
    if (!basma) throw new Error('no Basma');
    const open = (await s.challenges.list()).find((c) => c.from.id === basma.id);
    if (!open) throw new Error('no challenge');
    takeOn({ id: open.id, kind: open.kind, name: basma.name, theirs: 1 });
    await s.fellowship.leaveNote(basma.id, 'tea');
    await s.fellowship.remove(basma.id);
    const left = [
      await s.fellowship.cards(),
      await s.challenges.list(),
      await s.fellowship.feed(),
      await s.fellowship.notes(),
      (await s.together.league())?.rows,
    ];
    expect(JSON.stringify(left)).not.toContain(basma.id);
    expect(await s.fellowship.noteFor(basma.id)).toBeNull();
    expect(takenOn()).toBeNull();
  });

  it('with every sample removed, no gift, quest or league is left', async () => {
    const s = keeperSources();
    for (const c of await s.fellowship.cards()) await s.fellowship.remove(c.id);
    expect(await s.together.gifts()).toEqual([]);
    expect(await s.together.quest()).toBeNull();
    expect(await s.together.league()).toBeNull();
  });

  it('a sample’s line waits, as for a friend who is away', async () => {
    const onState = vi.fn();
    sources(fake().client).wire.open(SAMPLE, { onState, onEdge: () => {} });
    await settle();
    expect(onState.mock.calls).toEqual([['waiting']]);
  });

  it('is well made: a room that reads, notes that exist, no gold to collect', () => {
    const w = makeWorld(ME, new Date(2027, 0, 4));
    expect(parseLayout(w.room)).not.toBeNull();
    for (const n of w.notes) expect(noteById(n.note)).toBeDefined();
    expect(w.quest.total).toBeLessThan(w.quest.target);
    expect(w.quest.week).toBe('2027-01-04');
    for (const c of w.cards) {
      expect(isSample(c.id)).toBe(true);
      expect(c.name).toMatch(/^Sample /);
      expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(new Set(w.challenges.map((c) => c.state))).toEqual(
      new Set(['open', 'answered', 'declined', 'expired']),
    );
  });
});
