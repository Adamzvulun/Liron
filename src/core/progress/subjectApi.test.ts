import type { ContentSource } from '../content/privateContent.ts';
import { describe, expect, it, vi } from 'vitest';
import { Refused, memoryStore, type Award } from './store.ts';
import { subjectApi } from './subjectApi.ts';
import { leaveResult, onResult, paidLine } from '../player/paidContracts.ts';
import { createPlayer } from '../player/player.ts';

describe('subjectApi', () => {
  it('is bound to one subject', async () => {
    const store = memoryStore();
    const morse = subjectApi({ id: 'morse' }, store);
    const arabic = subjectApi({ id: 'arabic' }, store);
    await morse.awardXP(7);
    await arabic.recordPractice(4);
    expect(morse.subjectId).toBe('morse');
    expect(await morse.progressSummary()).toEqual({ xp: 7, minutes: 0 });
    expect(await arabic.progressSummary()).toEqual({ xp: 0, minutes: 4 });
    expect((await store.wallet()).xp).toBe(7);
  });

  it('drops a state saved with keep: false that doesn’t get through (#1549)', async () => {
    const store = memoryStore();
    await store.saveState('morse', { unlocked: 2 });
    const save = vi.spyOn(store, 'saveState').mockRejectedValueOnce(new Error('offline'));
    const api = subjectApi({ id: 'morse' }, store);
    await expect(api.saveState({ unlocked: 17 }, { keep: false })).rejects.toThrow('offline');
    expect(save).toHaveBeenCalledOnce();
    expect(await api.loadState()).toEqual({ unlocked: 2 });
  });

  it('refuses invalid subject ids', () => {
    expect(() => subjectApi({ id: 'Morse' }, memoryStore())).toThrow(/Invalid subject id/);
  });

  it('only awards whole, positive, sane XP', async () => {
    const api = subjectApi({ id: 'morse' }, memoryStore());
    for (const bad of [0, -5, 1.5, 10_001, Number.NaN]) {
      await expect(api.awardXP(bad)).rejects.toThrow(RangeError);
    }
    expect(await api.progressSummary()).toEqual({ xp: 0, minutes: 0 });
  });

  it('rounds practice to whole minutes and ignores under half a minute', async () => {
    const api = subjectApi({ id: 'morse' }, memoryStore());
    await api.recordPractice(0.4);
    await api.recordPractice(2.6);
    expect(await api.progressSummary()).toEqual({ xp: 0, minutes: 3 });
    for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(api.recordPractice(bad)).rejects.toThrow(RangeError);
    }
    await api.recordPractice(600); // a screen left open: counted as the 240-minute maximum
    expect(await api.progressSummary()).toEqual({ xp: 0, minutes: 243 });
  });

  it('keeps state per subject and returns copies', async () => {
    const store = memoryStore();
    const api = subjectApi<{ level: number }>({ id: 'morse' }, store);
    expect(await api.loadState()).toBeNull();
    const state = { level: 2 };
    await api.saveState(state);
    state.level = 99;
    expect(await api.loadState()).toEqual({ level: 2 });
    expect((await store.loadState('arabic')).state).toBeNull();
    await expect(api.saveState([] as unknown as { level: number })).rejects.toThrow(TypeError);
  });
});

describe('saving, then loading (review, 2026-11-15)', () => {
  it('a load waits for a save still on its way, even a failed one', async () => {
    const base = memoryStore();
    let release = () => {};
    const slow = new Promise<void>((r) => (release = r));
    const store = {
      ...base,
      saveSession: async (...args: Parameters<typeof base.saveSession>) => {
        await slow;
        return base.saveSession(...args);
      },
    };
    const api = subjectApi<{ n: number }>({ id: 'morse' }, store);
    await api.saveState({ n: 1 });
    const saved = api.saveSession({ state: { n: 2 } });
    const loaded = api.loadState();
    release();
    await saved;
    expect(await loaded).toEqual({ n: 2 });
  });

  it('a save that failed is what the next load gets, until a save gets through', async () => {
    const base = memoryStore();
    let online = false;
    const store = {
      ...base,
      saveSession: async (...args: Parameters<typeof base.saveSession>) => {
        if (!online) throw new Error('offline');
        return base.saveSession(...args);
      },
    };
    const api = subjectApi<{ n: number }>({ id: 'morse' }, store);
    await api.saveState({ n: 2 });
    await expect(api.saveSession({ state: { n: 3 } })).rejects.toThrow('offline');
    // Leaving and opening another door: it builds on the run that didn't save.
    expect(await api.loadState()).toEqual({ n: 3 });
    online = true;
    await api.saveSession({ state: { n: 4 } });
    expect(await api.loadState()).toEqual({ n: 4 });
    expect((await base.loadState('morse')).state).toEqual({ n: 4 });
  });
});

describe('a save that failed goes again (review, 2026-11-19)', () => {
  const flaky = () => {
    const base = memoryStore();
    const line = { online: false, broken: false };
    const sent: { id: string; xp: number; events: string[]; state: unknown; reviews: number }[] =
      [];
    const store = {
      ...base,
      saveSession: async (...args: Parameters<typeof base.saveSession>) => {
        const [, w] = args;
        if (line.broken && w.xp === 13) throw new Refused('refused');
        if (!line.online) throw new Error('offline');
        sent.push({
          id: w.sessionId,
          xp: w.xp,
          events: w.events.map((e) => e.kind),
          state: w.state,
          reviews: w.reviews.length,
        });
        return base.saveSession(...args);
      },
      reviewCards: async (...args: Parameters<typeof base.reviewCards>) => {
        if (!line.online) throw new Error('offline');
        return base.reviewCards(...args);
      },
    };
    return { base, line, sent, api: subjectApi<{ n: number }>({ id: 'morse' }, store) };
  };

  it('with its XP and events, before the next save, and without its old state', async () => {
    const { base, line, sent, api } = flaky();
    const id = 'b5d3c7a0-0000-4000-8000-00000000000a';
    await expect(
      api.saveSession({ state: { n: 1 }, xp: 40, events: [{ kind: 'trial-1' }], sessionId: id }),
    ).rejects.toThrow('offline');
    line.online = true;
    await api.saveSession({ state: { n: 2 }, xp: 5 });
    expect(sent.map((s) => [s.id === id, s.xp, s.events, s.state])).toEqual([
      [true, 40, ['trial-1'], null],
      [false, 5, [], { n: 2 }],
    ]);
    expect(await base.summary('morse')).toMatchObject({ xp: 45 });
    // Sent again by now; the database would ignore it if it came a third time (ADR 0031).
    await api.saveSession({ xp: 1 });
    expect(sent.filter((s) => s.id === id)).toHaveLength(1);
  });

  it('even when it failed reading what it builds on, and keeps that state', async () => {
    const { line, sent, api } = flaky();
    const reviews = [{ itemId: 'a', grade: 'good' as const }];
    await expect(api.saveSession({ state: { n: 7 }, xp: 9, reviews })).rejects.toThrow('offline');
    expect(await api.loadState()).toEqual({ n: 7 });
    line.online = true;
    await api.saveSession({ xp: 1 });
    expect(sent.map((s) => s.xp)).toEqual([9, 1]);
  });

  it('being offline for many runs never lets one go, however many wait', async () => {
    const { line, sent, api } = flaky();
    await expect(api.saveSession({ xp: 40, events: [{ kind: 'trial-1' }] })).rejects.toThrow();
    for (let i = 0; i < 25; i++) await expect(api.saveSession({ xp: 1 })).rejects.toThrow();
    line.online = true;
    await api.saveSession({ xp: 2 });
    expect(sent[0]).toMatchObject({ xp: 40, events: ['trial-1'] });
    expect(sent.map((s) => s.xp)).toEqual([40, ...Array<number>(25).fill(1), 2]);
  });

  it('after a newer save has gone through, an older one still brings its reviews', async () => {
    const { line, sent, api } = flaky();
    line.online = true;
    line.broken = true;
    const reviews = [{ itemId: 'a', grade: 'good' as const }];
    await expect(api.saveSession({ xp: 13, reviews })).rejects.toThrow('refused');
    await api.saveSession({ xp: 1, reviews });
    line.broken = false;
    await api.saveSession({ xp: 2 });
    // The database leaves out what is older than what it holds, not the page.
    expect(sent.map((s) => [s.xp, s.reviews])).toEqual([
      [1, 1],
      [13, 1],
      [2, 0],
    ]);
  });

  it('a resend that gets through while another save rebuilt the list is let go (third review)', async () => {
    const base = memoryStore();
    let tries13 = 0;
    let openB = () => {};
    let openC = () => {};
    const gateB = new Promise<void>((r) => (openB = r));
    const gateC = new Promise<void>((r) => (openC = r));
    const store = {
      ...base,
      saveSession: async (...args: Parameters<typeof base.saveSession>) => {
        const [, w] = args;
        if (w.xp === 13) {
          tries13 += 1;
          if (tries13 === 1) throw new Error('offline');
          if (tries13 === 2) throw new Error('refused');
          if (tries13 === 3) await gateC;
        }
        if (w.xp === 7) await gateB;
        return base.saveSession(...args);
      },
    };
    const api = subjectApi<{ n: number }>({ id: 'morse' }, store);
    const ticks = async () => {
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
    };
    await expect(api.saveSession({ xp: 13 })).rejects.toThrow('offline');
    // B: its resend of 13 is refused, then B's own save waits.
    const b = api.saveSession({ xp: 7 });
    await ticks();
    // C: resends 13, which waits; meanwhile B gets through and rebuilds what's held.
    const c = api.saveSession({ xp: 1 });
    await ticks();
    openB();
    await b;
    openC();
    await c;
    expect(tries13).toBe(3);
    // Delivered by C's resend: not sent again before the next save.
    await api.saveSession({ xp: 2 });
    expect(tries13).toBe(3);
    expect(await base.summary('morse')).toMatchObject({ xp: 23 });
  });

  it('two saves that share one refused resend count it once; a slow one isn’t counted', async () => {
    const { line, sent, api } = flaky();
    line.online = true;
    line.broken = true;
    await expect(api.saveSession({ xp: 13 })).rejects.toThrow('refused');
    // Two pairs of saves at once: two refusals, not four, so it's still held (3 let it go).
    for (let i = 0; i < 2; i++)
      await Promise.all([api.saveSession({ xp: 1 }), api.saveSession({ xp: 1 })]);
    line.broken = false;
    await api.saveSession({ xp: 2 });
    expect(sent.map((s) => s.xp)).toEqual([1, 1, 1, 1, 13, 2]);
  });

  it('an item whose review waits is not due, until the review is saved (#1318)', async () => {
    const { line, api } = flaky();
    const reviews = [{ itemId: 'a', grade: 'again' as const }];
    await expect(api.saveSession({ xp: 1, reviews })).rejects.toThrow('offline');
    // Reading works again; the save hasn't been sent yet.
    line.online = true;
    const later = new Date(Date.now() + 365 * 86_400_000);
    const waits = await api.reviewStatus(['a', 'b']);
    expect([...waits.keys()]).toEqual(['a']);
    expect(waits.get('a')).toMatchObject({ waiting: true });
    expect(waits.get('a')?.due.getTime()).toBeGreaterThan(later.getTime());
    expect(await api.reviewStatus(['b'])).toEqual(new Map());
    await api.saveSession({ xp: 2 });
    const saved = (await api.reviewStatus(['a'])).get('a');
    expect(saved).toMatchObject({ reps: 1 });
    expect(saved?.waiting).toBeUndefined();
    expect(saved?.due.getTime()).toBeLessThan(later.getTime());
  });

  it('dueItems leaves out what waits, and still fills its limit (#1335)', async () => {
    const { line, api } = flaky();
    line.online = true;
    const good = (...ids: string[]) =>
      api.saveSession({ reviews: ids.map((itemId) => ({ itemId, grade: 'good' as const })) });
    await good('a');
    await good('b');
    await good('c');
    const later = new Date(Date.now() + 365 * 86_400_000);
    const due = async (limit?: number) =>
      (await api.dueItems({ now: later, limit })).map((d) => d.itemId);
    expect((await due()).sort()).toEqual(['a', 'b', 'c']);
    line.online = false;
    await expect(good('a')).rejects.toThrow('offline');
    line.online = true;
    expect((await due()).sort()).toEqual(['b', 'c']);
    expect((await due(2)).sort()).toEqual(['b', 'c']);
    expect(await api.dueItems({ now: later, only: ['a'] })).toEqual([]);
    await good();
    expect((await due()).sort()).toEqual(['a', 'b', 'c']);
  });

  it('dueItems leaves out a save that ends or starts during its read (#1335)', async () => {
    const base = memoryStore();
    let gate: Promise<void> | null = null;
    let stall = false;
    const api = subjectApi(
      { id: 'morse' },
      {
        ...base,
        saveSession: (...args: Parameters<typeof base.saveSession>) =>
          stall ? new Promise<never>(() => {}) : base.saveSession(...args),
        // The gated read answers late, with what the database held when it was asked.
        dueCards: async (...args: Parameters<typeof base.dueCards>) => {
          const wait = gate;
          gate = null;
          const cards = await base.dueCards(...args);
          await wait;
          return cards;
        },
      },
    );
    const good = (itemId: string) => api.saveSession({ reviews: [{ itemId, grade: 'good' }] });
    await good('a');
    await good('b');
    const later = new Date(Date.now() + 365 * 86_400_000);
    const slowRead = async (during: () => unknown) => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      const due = api.dueItems({ now: later });
      await during();
      open();
      return (await due).map((d) => d.itemId);
    };
    // On its way before the read, through before the answer.
    const save = good('a');
    expect(await slowRead(() => save)).toEqual(['b']);
    // Started during the read, and still on its way at the answer.
    stall = true;
    expect(await slowRead(() => void good('b'))).toEqual(['a']);
  });

  it('an item is offered again once its refused round is let go (#1318)', async () => {
    const { line, api } = flaky();
    line.online = true;
    line.broken = true;
    await expect(
      api.saveSession({ xp: 13, reviews: [{ itemId: 'a', grade: 'good' }] }),
    ).rejects.toThrow('refused');
    for (let n = 0; n < 2; n++) await api.saveSession({ xp: 1 });
    expect((await api.reviewStatus(['a'])).get('a')).toMatchObject({ waiting: true });
    await api.saveSession({ xp: 1 });
    expect(await api.reviewStatus(['a'])).toEqual(new Map());
  });

  it('answers at once while a save is on its way, its items waiting (#1318)', async () => {
    const base = memoryStore();
    let hang = true;
    const api = subjectApi(
      { id: 'morse' },
      {
        ...base,
        saveSession: (...args: Parameters<typeof base.saveSession>) =>
          hang ? new Promise<never>(() => {}) : base.saveSession(...args),
      },
    );
    const reviews = [{ itemId: 'a', grade: 'good' as const }];
    void api.saveSession({ reviews });
    const answer = () =>
      Promise.race([
        api.reviewStatus(['a']),
        new Promise<'no answer'>((r) => setTimeout(r, 100, 'no answer')),
      ]);
    await expect(answer()).resolves.toEqual(
      new Map([['a', expect.objectContaining({ waiting: true })]]),
    );
    // A second save of it gets through: the first is still on its way, and the card is real now.
    hang = false;
    await api.saveSession({ reviews });
    await expect(answer()).resolves.toEqual(
      new Map([['a', expect.objectContaining({ waiting: true, reps: 1, due: new Date(8.64e15) })]]),
    );
  });

  it('keeps an item waiting when its save ends or starts during the read (#1318)', async () => {
    const base = memoryStore();
    let gate: Promise<void> | null = null;
    let stall = false;
    const api = subjectApi(
      { id: 'morse' },
      {
        ...base,
        saveSession: (...args: Parameters<typeof base.saveSession>) =>
          stall ? new Promise<never>(() => {}) : base.saveSession(...args),
        // The gated read answers late, with what the database held when it was asked.
        reviewCards: async (...args: Parameters<typeof base.reviewCards>) => {
          const wait = gate;
          gate = null;
          const cards = await base.reviewCards(...args);
          await wait;
          return cards;
        },
      },
    );
    const reviews = (itemId: string) => [{ itemId, grade: 'good' as const }];
    const slowRead = (during: () => Promise<unknown>, before = () => {}) => {
      let open = () => {};
      gate = new Promise<void>((r) => (open = r));
      before();
      const status = api.reviewStatus(['a', 'b']);
      return during().then(() => {
        open();
        return status;
      });
    };
    // On its way before the read, through before the answer.
    let save = Promise.resolve();
    const landed = await slowRead(
      () => save,
      () => (save = api.saveSession({ reviews: reviews('a') })),
    );
    expect(landed.get('a')).toMatchObject({ waiting: true });
    // Started during the read, and still on its way at the answer.
    stall = true;
    const started = await slowRead(async () => {
      void api.saveSession({ reviews: reviews('b') });
    });
    expect(started.get('b')).toMatchObject({ waiting: true });
    // The one that got through is not waiting any more.
    expect((await api.reviewStatus(['a'])).get('a')?.waiting).toBeUndefined();
  });

  it('lets go of one the database keeps refusing, and never blocks a new save', async () => {
    const { line, sent, api } = flaky();
    line.online = true;
    line.broken = true;
    await expect(api.saveSession({ xp: 13 })).rejects.toThrow('refused');
    for (let i = 0; i < 4; i++) await api.saveSession({ xp: 1 });
    line.broken = false;
    await api.saveSession({ xp: 2 });
    expect(sent.map((s) => s.xp)).toEqual([1, 1, 1, 1, 2]);
  });
});

describe('awards', () => {
  it('tell the platform about every award, including level-ups and what they paid', async () => {
    const awards: unknown[] = [];
    const api = subjectApi({ id: 'morse' }, memoryStore(), (a) => awards.push(a));
    await api.awardXP(25);
    await api.recordPractice(3);
    expect(awards).toEqual([
      expect.objectContaining({
        xp: 25,
        gold: 15, // 5 for 25 XP + 10 for reaching level 2
        gems: 0,
        xpEarned: 25,
        goldEarned: 15,
        gemsEarned: 0,
        levelBefore: 1,
        level: 2,
      }),
      expect.objectContaining({ xp: 25, xpEarned: 0, goldEarned: 0, level: 2 }),
    ]);
  });
});

describe('private content (ADR 0023)', () => {
  const fakeContent = () => {
    const asked: string[] = [];
    const source: ContentSource = {
      async pack(subject, from) {
        asked.push(`${subject}/${from}`);
        if (from === 'broken') throw new Error('offline');
        return {
          items: [
            {
              id: 'pcav:0001',
              subject,
              type: 'vocab',
              data: {},
              media: [{ kind: 'audio', store: 'private', path: `${from}/pcav01-1.mp3` }],
              tags: [],
            },
          ],
          lessons: [],
        };
      },
      mediaUrl: async (path) => `https://media.test/${path}`,
    };
    return { source, asked };
  };

  it("loads this subject's pack once, and asks again after a failure", async () => {
    const { source, asked } = fakeContent();
    const api = subjectApi({ id: 'arabic' }, memoryStore(), undefined, source);
    const [a, b] = await Promise.all([
      api.privateContent('lingualism-pcav'),
      api.privateContent('lingualism-pcav'),
    ]);
    expect(a).toBe(b);
    expect(a.items[0]?.subject).toBe('arabic');
    await expect(api.privateContent('broken')).rejects.toThrow('offline');
    await expect(api.privateContent('broken')).rejects.toThrow('offline');
    expect(asked).toEqual(['arabic/lingualism-pcav', 'arabic/broken', 'arabic/broken']);
  });

  it('refuses odd sources and paths, and works only with a content source', async () => {
    const { source } = fakeContent();
    const api = subjectApi({ id: 'arabic' }, memoryStore(), undefined, source);
    await expect(api.privateContent('../profiles')).rejects.toThrow(RangeError);
    await expect(api.mediaUrl('../../secret')).rejects.toThrow(RangeError);
    await expect(api.mediaUrl('lingualism-pcav/../x')).rejects.toThrow(RangeError);
    for (const source of ['A-deck', 'a', 'a'.repeat(41), 7 as unknown as string]) {
      await expect(api.privateContent(source)).rejects.toThrow(/Invalid content source/);
    }
    for (const path of ['/a.mp3', 'a b.mp3', 'a'.repeat(257), ['a.mp3'] as unknown as string]) {
      await expect(api.mediaUrl(path)).rejects.toThrow(/Invalid media path/);
    }
    // Only files a loaded pack of this subject names (security review L2).
    await expect(api.mediaUrl('lingualism-pcav/pcav01-1.mp3')).rejects.toThrow(/doesn't name/);
    await api.privateContent('lingualism-pcav');
    await expect(api.mediaUrl('lingualism-pcav/other.mp3')).rejects.toThrow(/doesn't name/);
    await expect(api.mediaUrl('another-deck/pcav01-1.mp3')).rejects.toThrow(/doesn't name/);
    expect(await api.mediaUrl('lingualism-pcav/pcav01-1.mp3')).toBe(
      'https://media.test/lingualism-pcav/pcav01-1.mp3',
    );
    const bare = subjectApi({ id: 'arabic' }, memoryStore());
    await expect(bare.privateContent('lingualism-pcav')).rejects.toThrow(/No content source/);
    await expect(bare.mediaUrl('lingualism-pcav/a.mp3')).rejects.toThrow(/No content source/);
  });

  it('signs several named files in one request, and refuses any unnamed one (#124)', async () => {
    const { source } = fakeContent();
    const batches: string[][] = [];
    const api = subjectApi({ id: 'arabic' }, memoryStore(), undefined, {
      ...source,
      mediaUrls: async (paths) => {
        batches.push([...paths]);
        return new Map(paths.map((p) => [p, `https://media.test/${p}`]));
      },
    });
    await api.privateContent('lingualism-pcav');
    const ok = 'lingualism-pcav/pcav01-1.mp3';
    expect(await api.mediaUrls([ok, ok])).toEqual(new Map([[ok, `https://media.test/${ok}`]]));
    expect(batches).toEqual([[ok]]);
    await expect(api.mediaUrls([ok, 'lingualism-pcav/other.mp3'])).rejects.toThrow(/doesn't name/);
    await expect(api.mediaUrls([ok, '../x'])).rejects.toThrow(RangeError);
    await expect(api.mediaUrls(Array(101).fill(ok))).rejects.toThrow(/at most 100/);
    expect(batches).toHaveLength(1);
    // A source without batches is asked one path at a time.
    const single = subjectApi({ id: 'arabic' }, memoryStore(), undefined, source);
    await single.privateContent('lingualism-pcav');
    expect(await single.mediaUrls([ok])).toEqual(new Map([[ok, `https://media.test/${ok}`]]));
  });
});

describe('saveSession (ADR 0031)', () => {
  it('saves state, reviews, ratings, XP and time in one write, chaining repeats', async () => {
    const store = memoryStore();
    const writes: unknown[] = [];
    const saveSession = store.saveSession.bind(store);
    store.saveSession = (subject, s) => {
      writes.push(s);
      return saveSession(subject, s);
    };
    const awards: Award[] = [];
    const api = subjectApi({ id: 'morse', skills: ['receive'] }, store, (a) => awards.push(a));
    const at = new Date('2026-11-04T10:00:00Z');
    await api.saveSession({
      state: { runs: 1 },
      reviews: [
        { itemId: 'char:K', grade: 'good' },
        { itemId: 'char:K', grade: 'good' },
      ],
      results: [
        { skill: 'receive', itemId: 'char:K', score: 1 },
        { skill: 'receive', itemId: 'char:K', score: 1 },
      ],
      xp: 12,
      minutes: 2.4,
      at,
    });
    expect(writes).toHaveLength(1);
    expect(await api.loadState()).toEqual({ runs: 1 });
    expect(store.reviewLog).toHaveLength(2);
    expect((await api.reviewStatus(['char:K'])).get('char:K')?.reps).toBe(2);
    // The second answer builds on the first: two games played.
    expect((await api.skillRatings()).get('receive')?.games).toBe(2);
    expect((await api.itemRatings('receive', ['char:K'])).get('char:K')?.games).toBe(2);
    expect(await api.progressSummary()).toEqual({ xp: 12, minutes: 2 });
    expect(awards).toHaveLength(1);
  });

  it('applies a session id once', async () => {
    const store = memoryStore();
    const api = subjectApi({ id: 'morse' }, store);
    const report = { state: { n: 1 }, xp: 5, sessionId: 'b5d3c7a0-0000-4000-8000-000000000001' };
    await api.saveSession(report);
    await api.saveSession(report);
    expect(await api.progressSummary()).toEqual({ xp: 5, minutes: 0 });
  });

  it('checks the whole report before sending anything', async () => {
    const store = memoryStore();
    const api = subjectApi({ id: 'morse', skills: ['receive'] }, store);
    await expect(
      api.saveSession({ state: { n: 1 }, results: [{ skill: 'send', itemId: 'x', score: 1 }] }),
    ).rejects.toThrow(/no skill "send"/);
    await expect(api.saveSession({ xp: 2.5 })).rejects.toThrow(/whole number/);
    await expect(
      api.saveSession({
        reviews: Array.from({ length: 201 }, () => ({ itemId: 'a', grade: 'good' as const })),
      }),
    ).rejects.toThrow(/at most 200/);
    expect(await api.loadState()).toBeNull();
  });

  it('sends events for daily contracts, each counted 1 to 100 (ADR 0032)', async () => {
    const store = memoryStore();
    const events: unknown[] = [];
    const saveSession = store.saveSession.bind(store);
    store.saveSession = (subject, s) => {
      events.push(s.events);
      return saveSession(subject, s);
    };
    const api = subjectApi({ id: 'morse' }, store);
    await api.saveSession({ events: [{ kind: 'run' }, { kind: 'run-90', count: 2 }] });
    expect(events).toEqual([
      [
        { kind: 'run', count: 1 },
        { kind: 'run-90', count: 2 },
      ],
    ]);
    await expect(api.saveSession({ events: [{ kind: 'Run!' }] })).rejects.toThrow(/event kind/);
    await expect(api.saveSession({ events: [{ kind: 'run', count: 0 }] })).rejects.toThrow(
      /counts 1 to 100/,
    );
    await expect(
      api.saveSession({ events: Array.from({ length: 51 }, () => ({ kind: 'run' })) }),
    ).rejects.toThrow(/at most 50 events/);
    expect(events).toHaveLength(1);
  });
});

describe('what is due today (review, 2026-11-15)', () => {
  it('a card in long-term review is due all of its day; a learning step waits its minutes', async () => {
    const api = subjectApi({ id: 'morse' }, memoryStore());
    const evening = new Date(2026, 10, 2, 21, 0);
    const { due } = await api.recordReview('char:K', 'easy', evening);
    expect(due.getTime()).toBeGreaterThan(evening.getTime() + 86_400_000 / 2);
    const morning = new Date(due);
    morning.setHours(0, 30, 0, 0);
    expect((await api.dueItems({ now: morning })).map((d) => d.itemId)).toEqual(['char:K']);
    const dayBefore = new Date(morning.getTime() - 86_400_000);
    expect(await api.dueItems({ now: dayBefore })).toEqual([]);

    const step = await api.recordReview('char:M', 'again', evening);
    expect(step.phase).not.toBe('review');
    const soon = new Date(evening.getTime() + 10_000);
    expect((await api.dueItems({ now: soon })).map((d) => d.itemId)).not.toContain('char:M');
    expect((await api.dueItems({ now: step.due })).map((d) => d.itemId)).toContain('char:M');
  });

  it('can ask about some items only, so others due can’t crowd them out (review, 2026-11-19)', async () => {
    const api = subjectApi({ id: 'arabic' }, memoryStore());
    const then = new Date(2026, 10, 2, 9, 0);
    for (const id of ['w1', 'w2', 'w3', 'p1']) await api.recordReview(id, 'again', then);
    const later = new Date(2026, 10, 9, 9, 0);
    expect((await api.dueItems({ now: later, limit: 2 })).map((d) => d.itemId)).not.toContain('p1');
    expect(
      (await api.dueItems({ now: later, limit: 2, only: ['p1', 'p9'] })).map((d) => d.itemId),
    ).toEqual(['p1']);
    expect(await api.dueItems({ now: later, only: [] })).toEqual([]);
    await expect(api.dueItems({ only: [''] })).rejects.toThrow(RangeError);
  });
});

describe('the limits on XP, time and what’s due', () => {
  const api = () => subjectApi({ id: 'morse' }, memoryStore());
  const took = (p: Promise<unknown>) =>
    p.then(
      () => true,
      () => false,
    );
  const many = <T>(n: number, x: T) => Array.from({ length: n }, () => x);

  it('takes each limit itself and nothing past it', async () => {
    const cases: [string, () => Promise<unknown>, boolean][] = [
      ['10,000 XP at once', () => api().awardXP(10_000), true],
      ['1 XP', () => api().awardXP(1), true],
      ['no minutes', () => api().recordPractice(0), true],
      ['a session of 10,000 XP', () => api().saveSession({ xp: 10_000 }), true],
      ['of 10,001 XP', () => api().saveSession({ xp: 10_001 }), false],
      ['of -1 XP', () => api().saveSession({ xp: -1 }), false],
      ['of -1 minutes', () => api().saveSession({ minutes: -1 }), false],
      ['of endless minutes', () => api().saveSession({ minutes: Infinity }), false],
      [
        '200 reviews',
        () => api().saveSession({ reviews: many(200, { itemId: 'a', grade: 'good' }) }),
        true,
      ],
      [
        '200 results',
        () => api().saveSession({ results: many(200, { skill: 'listen', itemId: 'a', score: 1 }) }),
        true,
      ],
      [
        '201 results',
        () => api().saveSession({ results: many(201, { skill: 'listen', itemId: 'a', score: 1 }) }),
        false,
      ],
      ['50 events', () => api().saveSession({ events: many(50, { kind: 'run' }) }), true],
      [
        'an event counted 100 times',
        () => api().saveSession({ events: [{ kind: 'run', count: 100 }] }),
        true,
      ],
      ['101 times', () => api().saveSession({ events: [{ kind: 'run', count: 101 }] }), false],
      ['500 due', () => api().dueItems({ limit: 500 }), true],
      ['501 due', () => api().dueItems({ limit: 501 }), false],
      ['200 asked about', () => api().dueItems({ only: many(200, 'a') }), true],
      ['201 asked about', () => api().dueItems({ only: many(201, 'a') }), false],
    ];
    for (const [name, call, ok] of cases) expect.soft(await took(call()), name).toBe(ok);
    // Refused here, before the store is asked (which would refuse it too, with a plain Error).
    await expect(api().saveSession({ xp: 10_001 })).rejects.toThrow(RangeError);
  });

  it('pays the award of a save that went through on the second try', async () => {
    const base = memoryStore();
    let online = false;
    const paid: number[] = [];
    const store = {
      ...base,
      saveSession: async (...args: Parameters<typeof base.saveSession>) => {
        if (!online) throw new Error('offline');
        return base.saveSession(...args);
      },
    };
    const late = subjectApi({ id: 'morse' }, store, (a) => paid.push(a.xpEarned));
    await expect(late.saveSession({ xp: 40 })).rejects.toThrow('offline');
    online = true;
    await late.saveSession({ xp: 5 });
    expect(paid).toEqual([40, 5]);
  });
});

describe('a page left behind by a switch (#1146)', () => {
  it('says so once, and never answers the save as made or as failed', async () => {
    vi.resetModules();
    vi.stubGlobal('window', { location: { assign: vi.fn() } });
    const page = await import('../auth/pageAccount.ts');
    const { subjectApi: fresh } = await import('./subjectApi.ts');
    const { unsentWork } = await import('../staleTab.ts');
    const store = memoryStore();
    store.saveState = vi.fn(async () => {
      throw new Error('This page is for another account');
    });
    const api = fresh({ id: 'morse' }, store);
    await expect(api.saveState({ a: 1 })).rejects.toThrow(); // a plain failure still says so
    page.isPageAccount('A');
    page.isPageAccount('B');
    const answered = vi.fn();
    void api.saveState({ a: 2 }).then(answered, answered);
    await new Promise((done) => setTimeout(done, 20));
    expect(page.lostRound()).toBe('morse');
    expect(answered).not.toHaveBeenCalled();
    expect(unsentWork()).toBe(false); // nothing here can be saved, so a reload costs nothing
    vi.unstubAllGlobals();
  });
});

describe('minutes alone, on a page left behind (#1532)', () => {
  it('are not recorded for the other account', async () => {
    vi.resetModules();
    vi.stubGlobal('window', { location: { assign: vi.fn() } });
    const page = await import('../auth/pageAccount.ts');
    const { subjectApi: fresh } = await import('./subjectApi.ts');
    const store = memoryStore();
    const record = vi.spyOn(store, 'record');
    const api = fresh({ id: 'morse' }, store);
    page.isPageAccount('A');
    page.isPageAccount('B');
    void api.recordPractice(5);
    await new Promise((done) => setTimeout(done, 20));
    expect(record).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('unsent work a screen holds (#1412)', () => {
  it('counts as unsaved, and other tabs are told, until every hold is released once', async () => {
    vi.resetModules();
    const locks: string[] = [];
    vi.stubGlobal('navigator', {
      locks: {
        request: async (name: string, _: unknown, run: () => Promise<void>) => {
          locks.push(name);
          await run();
          locks.splice(locks.indexOf(name), 1);
        },
      },
    });
    const { subjectApi: fresh } = await import('./subjectApi.ts');
    const { unsentPlaces } = await import('../staleTab.ts');
    const api = fresh({ id: 'arabic', place: 'Caravanserai' }, memoryStore());
    const told = () => new Promise((done) => setTimeout(done));
    const held = async () => {
      await told();
      expect(unsentPlaces()).toEqual(['Caravanserai']);
      expect(locks).toEqual([expect.stringMatching(/^waymark:unsaved:.*:Caravanserai$/)]);
    };
    const free = async () => {
      await told();
      expect(unsentPlaces()).toEqual([]);
      expect(locks).toEqual([]);
    };
    await free();
    // Called with `?.`, so on code without it an assertion fails, not the call (CI.md).
    const first = api.holdUnsaved?.();
    await held();
    const second = api.holdUnsaved?.();
    first?.();
    first?.(); // twice: the other hold stays
    await held();
    second?.();
    await free();
    api.holdUnsaved?.();
    await held(); // the count didn't drop below what is held
    vi.unstubAllGlobals();
  });
});

describe('a contract the save paid is told with its award (#1414, 99)', () => {
  const paying = () => {
    const base = memoryStore();
    const line = { online: true, wait: Promise.resolve() };
    const store = {
      ...base,
      saveSession: async (...args: Parameters<typeof base.saveSession>) => {
        if (!line.online) throw new Error('offline');
        await line.wait;
        const said = await base.saveSession(...args);
        return { ...said, contractsPaid: said.duplicate ? [] : [`c${args[1].xp}`] };
      },
    };
    const awards: Award[] = [];
    const api = subjectApi({ id: 'morse' }, store, (a) => awards.push(a));
    return { api, line, told: () => awards.map((a) => a.contractsPaid) };
  };

  it('on the round’s own save, once however often it’s sent', async () => {
    const { api, told } = paying();
    await api.saveSession({ xp: 1, sessionId: '00000000-0000-4000-8000-000000000001' });
    await api.saveSession({ xp: 1, sessionId: '00000000-0000-4000-8000-000000000001' });
    expect(told()).toEqual([['c1']]);
  });

  it('not for a round kept and sent later, beside the next one', async () => {
    const { api, line, told } = paying();
    line.online = false;
    await expect(api.saveSession({ xp: 1 })).rejects.toThrow('offline');
    line.online = true;
    await api.saveSession({ xp: 2 });
    expect(told()).toEqual([undefined, ['c2']]);
  });

  it('not once the result was left before the answer', async () => {
    const { api, line, told } = paying();
    let answer = () => {};
    line.wait = new Promise<void>((done) => (answer = done));
    const saving = api.saveSession({ xp: 1 });
    leaveResult();
    answer();
    await saving;
    expect(told()).toEqual([undefined]);
  });
});

describe('a contract paid by a round that earns no award (#1414)', () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000001${n}`;
  const quiet = async (contractsPaid = ['c0']) => {
    leaveResult();
    const base = memoryStore();
    const line = { online: true, wait: Promise.resolve() };
    const seen = new Set<string>();
    const store = {
      ...base,
      todaysContracts: async () => ({
        day: '2026-12-29',
        contracts: [
          { id: 'c0', subject: null, text: '', progress: 1, target: 1, gold: 10, paid: true },
        ],
        paidNow: [],
        gold: 10,
      }),
      saveSession: async (...[, session]: Parameters<typeof base.saveSession>) => {
        if (!line.online) throw new Error('offline');
        await line.wait;
        const duplicate = seen.has(session.sessionId);
        seen.add(session.sessionId);
        const paid = duplicate ? [] : contractsPaid;
        return { duplicate, award: null, contractsPaid: paid, stateKept: null, saveId: null };
      },
    };
    const player = createPlayer(store);
    await player.loadContracts();
    const tell = vi.fn(player.tellContracts);
    const api = subjectApi(
      { id: 'morse' },
      store,
      player.applyAward,
      null,
      null,
      null,
      undefined,
      undefined,
      null,
      tell,
    );
    return { api, line, player, tell };
  };

  it('is told on the round’s own save, and the purse and today stay', async () => {
    const { api, player, tell } = await quiet();
    const { wallet, today } = player.getSnapshot();
    await api.saveSession({ sessionId: id(1) });
    expect(tell.mock.calls).toEqual([[['c0']]]);
    expect(paidLine()).toBe('Daily contract done: +10 gold.');
    expect(player.getSnapshot().wallet).toBe(wallet);
    expect(player.getSnapshot().today).toBe(today);
  });

  it('is not told once the result was left before the answer', async () => {
    const { api, line, tell } = await quiet();
    let answer = () => {};
    line.wait = new Promise<void>((done) => (answer = done));
    const saving = api.saveSession({ sessionId: id(2) });
    leaveResult();
    answer();
    await saving;
    expect(tell).not.toHaveBeenCalled();
    expect(paidLine()).toBe('');
  });

  it('is not told for a round kept and sent later', async () => {
    const { api, line, tell } = await quiet();
    line.online = false;
    await expect(api.saveSession({ sessionId: id(3) })).rejects.toThrow('offline');
    line.online = true;
    await api.saveNow();
    expect(tell).not.toHaveBeenCalled();
    expect(paidLine()).toBe('');
  });

  it('is told once for the same session sent twice', async () => {
    const { api, tell } = await quiet();
    const off = onResult(); // the round’s result is up
    await api.saveSession({ sessionId: id(4) });
    await api.saveSession({ sessionId: id(4) });
    expect(tell.mock.calls).toEqual([[['c0']]]);
    expect(paidLine()).toBe('Daily contract done: +10 gold.');
    off();
  });

  it('paid with no result up, is not said on a later round’s', async () => {
    const { api } = await quiet();
    await api.saveSession({ sessionId: id(6) }); // a line kept, say
    await api.saveSession({ sessionId: id(6) }); // the next round, which pays nothing
    expect(paidLine()).toBe('');
  });

  it('says nothing when nothing was paid', async () => {
    const { api, tell } = await quiet([]);
    await api.saveSession({ sessionId: id(5) });
    expect(tell).not.toHaveBeenCalled();
    expect(paidLine()).toBe('');
  });
});
