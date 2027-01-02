import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import { memoryStore, Unreachable, type ProgressStore } from '../progress/store.ts';
import { subjectApi } from '../progress/subjectApi.ts';
import { supabaseStore } from '../progress/supabaseStore.ts';
import { createPlayer, priceChanged } from './player.ts';
import { reportError } from '../errorReport.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));

describe('player', () => {
  it('loads the wallet, follows awards and holds a level-up until it is dismissed', async () => {
    const store = memoryStore();
    const player = createPlayer(store, () => 'Asia/Jerusalem');
    let changes = 0;
    player.subscribe(() => changes++);
    await player.load();
    expect(player.getSnapshot()).toMatchObject({
      wallet: { xp: 0, gold: 0, gems: 0 },
      today: { minutes: 0, goalMinutes: 15, goalReached: false, streak: 0 },
      error: null,
      levelUp: null,
      goalReached: null,
    });

    const morse = subjectApi({ id: 'morse' }, store, player.applyAward);
    await morse.awardXP(10);
    expect(player.getSnapshot().levelUp).toBeNull();
    await morse.awardXP(40); // 50 XP: level 3
    await morse.awardXP(5); // no level-up: the celebration stays, covering levels 1 -> 3
    const s = player.getSnapshot();
    expect(s.wallet?.xp).toBe(55);
    expect(s.levelUp).toMatchObject({ levelBefore: 1, level: 3 });
    player.dismissLevelUp();
    expect(player.getSnapshot().levelUp).toBeNull();
    expect(changes).toBe(5);
  });

  it('merges two level-ups that arrive before the first is celebrated', async () => {
    const store = memoryStore();
    const player = createPlayer(store);
    const morse = subjectApi({ id: 'morse' }, store, player.applyAward);
    await morse.awardXP(20); // level 2: 4 + 10 gold
    await morse.awardXP(120); // level 5: 24 + 15 + 20 + 25 gold, 1 gem
    expect(player.getSnapshot().levelUp).toMatchObject({
      levelBefore: 1,
      level: 5,
      xpEarned: 140,
      goldEarned: 98,
      gemsEarned: 1,
    });
  });

  it('reports a wallet that fails to load', async () => {
    const store = { ...memoryStore(), wallet: () => Promise.reject(new Error('offline')) };
    // A failing time-zone save doesn't block loading.
    store.setTimeZone = () => Promise.reject(new Error('ignored'));
    const player = createPlayer(store);
    await player.load();
    expect(player.getSnapshot()).toMatchObject({ wallet: null, error: 'offline' });
  });

  it('celebrates the daily goal once, follows the streak and lets the goal change', async () => {
    const store = memoryStore({ today: () => '2026-11-02' });
    const player = createPlayer(store);
    await player.load();
    const morse = subjectApi({ id: 'morse' }, store, player.applyAward);

    await morse.recordPractice(10);
    expect(player.getSnapshot().goalReached).toBeNull();
    await morse.recordPractice(5);
    expect(player.getSnapshot().goalReached).toMatchObject({
      day: '2026-11-02',
      minutes: 15,
      goalReachedNow: true,
      streak: 1,
      chestGold: 20,
      chestGems: 0,
    });
    player.dismissGoal();
    await morse.recordPractice(5); // already reached today: no second chest
    expect(player.getSnapshot().goalReached).toBeNull();
    expect(player.getSnapshot().wallet?.gold).toBe(20);

    // Six more goal days: the 7th day's chest holds a gem.
    for (let d = 2; d <= 7; d++) {
      store.travel(1);
      await morse.recordPractice(15);
    }
    expect(player.getSnapshot().today?.streak).toBe(7);
    expect(player.getSnapshot().goalReached).toMatchObject({ chestGems: 1 });

    // Lowering the goal below today's minutes reaches it at once.
    store.travel(1);
    await morse.recordPractice(6);
    await player.setDailyGoal(5);
    expect(player.getSnapshot().today).toMatchObject({
      goalMinutes: 5,
      goalReached: true,
      streak: 8,
    });

    // Missing a day resets the streak.
    store.travel(2);
    await player.load();
    expect(player.getSnapshot().today?.streak).toBe(0);
  });
});

describe('loading at once (#137)', () => {
  it('keeps the contracts’ purse when they answer before the wallet', async () => {
    let answerWallet = () => {};
    const base = memoryStore();
    const store = {
      ...base,
      // The wallet answers last, with gold read before the contracts paid.
      wallet: () =>
        new Promise<Awaited<ReturnType<typeof base.wallet>>>((res) => {
          answerWallet = () => void base.wallet().then((w) => res({ ...w, gold: 5 }));
        }),
      todaysContracts: async () => ({ day: 'd', contracts: [], paidNow: [], gold: 35 }),
    };
    const player = createPlayer(store, () => 'UTC');
    const loading = player.load();
    await player.loadContracts();
    answerWallet();
    await loading;
    expect(player.getSnapshot().wallet?.gold).toBe(35);
  });
});

describe('a purse read before a purchase (review, 2026-11-19)', () => {
  it('doesn’t undo the purchase when it answers after it', async () => {
    let answerContracts = () => {};
    const base = memoryStore();
    const store = {
      ...base,
      // Read before the purchase, answered after it: 100 gold, not yet spent.
      todaysContracts: () =>
        new Promise<Awaited<ReturnType<typeof base.todaysContracts>>>((res) => {
          answerContracts = () => res({ day: 'd', contracts: [], paidNow: [], gold: 100 });
        }),
      buyItem: async () => ({ gold: 40, gems: 0, shields: 0 }),
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const contracts = player.loadContracts();
    expect(await player.buy('cloak')).toBeNull();
    answerContracts();
    await contracts;
    expect(player.getSnapshot().wallet?.gold).toBe(40);
    // A wallet read later is the newest purse: shown as it is, not the contracts’ old 100.
    expect(player.getSnapshot().contracts?.gold).toBe(100);
    await player.load();
    expect(player.getSnapshot().wallet?.gold).toBe(0);
  });
});

describe('a purchase answered after a save’s award (third review, 2026-11-19)', () => {
  it('shows the purchase’s purse, which the database reached last', async () => {
    let answerBuy = () => {};
    const base = memoryStore();
    const store = {
      ...base,
      buyItem: () =>
        new Promise<{ gold: number; gems: number; shields: number }>((res) => {
          answerBuy = () => res({ gold: 440, gems: 0, shields: 0 });
        }),
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const morse = subjectApi({ id: 'morse' }, base, player.applyAward);
    const buying = player.buy('cloak');
    await morse.awardXP(10);
    answerBuy();
    await buying;
    expect(player.getSnapshot().wallet?.gold).toBe(440);
  });
});

describe('the player’s chests (ADR 0033)', () => {
  it('loads chests with the contracts, and opening one pays it and takes it off the shelf', async () => {
    const chest = { id: 'c1', kind: 'brass', source: 'trial' as const, sourceKey: 'morse:1' };
    const base = memoryStore();
    const store = {
      ...base,
      chests: async () => [chest],
      openChest: async () => ({
        kind: 'brass',
        gold: 50,
        gems: 1,
        item: 'cloak',
        itemGold: 0,
        shield: true,
        shieldGold: 0,
        wallet: { gold: 50, gems: 1, shields: 1 },
      }),
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadContracts();
    expect(player.getSnapshot().chests).toEqual([chest]);
    const contents = await player.openChest('c1');
    expect(contents).toMatchObject({ gold: 50, item: 'cloak' });
    const s = player.getSnapshot();
    expect(s.chests).toEqual([]);
    expect(s.wallet).toMatchObject({ gold: 50, gems: 1 });
    expect(s.today?.shields).toBe(1);
    expect(s.profile?.owned).toEqual(['cloak']);
  });

  it('reports a chest that fails to open and keeps it on the shelf', async () => {
    const chest = { id: 'c1', kind: 'wooden', source: 'contracts' as const, sourceKey: 'd' };
    const store = { ...memoryStore(), chests: async () => [chest] };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadContracts();
    expect(await player.openChest('c1')).toBeNull();
    // The shelf says so; the HUD stays (review, 2026-11-15).
    expect(player.getSnapshot()).toMatchObject({ chests: [chest], error: null });
  });
});

describe('a place that fails to load (review, 2026-11-15)', () => {
  it('says so to that place and keeps the HUD and what was shown', async () => {
    let up = true;
    const base = memoryStore();
    const store = {
      ...base,
      market: async () => {
        if (!up) throw new Error('down');
        return base.market();
      },
      achievements: async () => {
        if (!up) throw new Error('down');
        return base.achievements();
      },
      setDailyGoal: async (m: number) => {
        if (!up) throw new Error('down');
        return base.setDailyGoal(m);
      },
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    expect(await player.loadMarket()).toBe(true);
    expect(await player.loadAchievements()).toBe(true);
    const { market, achievements, today } = player.getSnapshot();
    up = false;
    expect(await player.loadMarket()).toBe(false);
    expect(await player.loadAchievements()).toBe(false);
    expect(await player.setDailyGoal(60)).toBe(false);
    expect(player.getSnapshot()).toMatchObject({ error: null, market, achievements, today });
  });
});

describe('the Market (#49)', () => {
  const ware = (id: string, kind: 'gear' | 'functional', price: number) => ({
    id,
    kind,
    slot: kind === 'gear' ? 'head' : null,
    rarity: 'common',
    price,
    owned: false,
    affordable: true,
  });
  const stall = {
    day: '2026-11-09',
    wares: [ware('tarboosh', 'gear', 60), ware('streak-shield', 'functional', 120)],
  };

  it('buys a ware: the purse, the wardrobe and the stall follow', async () => {
    const store = {
      ...memoryStore(),
      market: async () => stall,
      buyItem: async () => ({ gold: 70, gems: 0, shields: 0 }),
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadMarket();
    expect(await player.buy('tarboosh')).toBeNull();
    const s = player.getSnapshot();
    expect(s.wallet?.gold).toBe(70);
    expect(s.profile?.owned).toEqual(['tarboosh']);
    expect(s.market?.wares.map((w) => [w.id, w.owned, w.affordable])).toEqual([
      ['tarboosh', true, true],
      ['streak-shield', false, false],
    ]);
  });

  it('keeps the newer purse when an earlier purchase answers last (review, 2026-11-15)', async () => {
    const answers: Record<string, (w: { gold: number; gems: number; shields: number }) => void> =
      {};
    const store = {
      ...memoryStore(),
      market: async () => stall,
      buyItem: (id: string) =>
        new Promise<{ gold: number; gems: number; shields: number }>((r) => (answers[id] = r)),
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadMarket();
    const first = player.buy('tarboosh');
    const second = player.buy('streak-shield');
    // The second purchase answers first, with the purse after both.
    answers['streak-shield']?.({ gold: 20, gems: 0, shields: 1 });
    await second;
    answers['tarboosh']?.({ gold: 140, gems: 0, shields: 0 });
    await first;
    const s = player.getSnapshot();
    expect(s.wallet?.gold).toBe(20);
    expect(s.today?.shields).toBe(1);
    expect(s.profile?.owned).toEqual(['tarboosh']);
    expect(s.market?.wares.every((w) => !w.affordable)).toBe(true);
  });

  it('says plainly why a ware could not be bought', async () => {
    const store = {
      ...memoryStore(),
      market: async () => stall,
      buyItem: async () => {
        throw new Error('Couldn’t buy it: too little gold');
      },
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadMarket();
    expect(await player.buy('tarboosh')).toBe('Not enough gold yet.');
    expect(player.getSnapshot().profile?.owned).toEqual([]);
  });

  it.each([
    ['too little gold', 'Not enough gold yet.'],
    ['not for sale today', 'That’s gone; the stall has new wares today.'],
  ])('reads the purse and the stall again after “%s” (#1418)', async (why, says) => {
    let moved = false;
    const base = memoryStore();
    const player = createPlayer(
      {
        ...base,
        market: async () => ({ ...stall, day: moved ? '2026-11-10' : stall.day }),
        wallet: async () => ({ xp: 0, gold: moved ? 10 : 500, gems: 0 }),
        buyItem: async () => {
          moved = true;
          throw new Error(`Couldn’t buy it: ${why}`);
        },
      },
      () => 'UTC',
    );
    await player.load();
    await player.loadMarket();
    expect(await player.buy('tarboosh')).toBe(says);
    expect(player.getSnapshot().wallet?.gold).toBe(10);
    expect(player.getSnapshot().market?.day).toBe('2026-11-10');
  });

  describe('a buy whose answer is lost (#1305)', () => {
    const lost = 'We couldn’t reach the Market. Check your connection and try again.';
    const wares = stall.wares
      .slice(0, 1)
      .flatMap((w) => [w, { ...w, id: 'streak-shield', kind: 'functional' as const, price: 60 }]);
    /** A server that keeps what it did; `net` says what gets through. */
    async function shop() {
      const server = { gold: 500, shields: 1, owned: [] as string[], calls: 0 };
      const net = {
        buy: 'lost' as 'lost' | 'ok' | 'never',
        reads: true,
        /** Held back: the answer to `buy_item`, or to the next read of the stall. */
        buyHeld: null as Promise<void> | null,
        stallHeld: null as Promise<void> | null,
      };
      const take = (id: string) => {
        if (server.owned.includes(id)) throw new Error('Couldn’t buy it: already owned');
        server.gold -= 60;
        if (id === 'streak-shield') server.shields++;
        else server.owned.push(id);
      };
      const read = async <T>(value: T) => {
        if (!net.reads) throw new Error('offline');
        return value;
      };
      const base = memoryStore();
      const player = createPlayer(
        {
          ...base,
          market: async () => {
            const held = net.stallHeld;
            net.stallHeld = null;
            const seen = await read({
              ...stall,
              wares: wares.map((w) => ({
                ...w,
                owned: w.kind === 'functional' ? server.shields >= 2 : server.owned.includes(w.id),
              })),
            });
            await held;
            return seen;
          },
          openChest: async () => {
            server.shields++;
            return {
              kind: 'brass',
              gold: 0,
              gems: 0,
              item: null,
              itemGold: 0,
              shield: true,
              shieldGold: 0,
              wallet: { gold: server.gold, gems: 0, shields: server.shields },
            };
          },
          wallet: () => read({ xp: 0, gold: server.gold, gems: 0 }),
          today: async () => read({ ...(await base.today()), shields: server.shields }),
          profile: async () => read({ ...(await base.profile()), owned: [...server.owned] }),
          buyItem: async (id) => {
            server.calls++;
            await net.buyHeld;
            if (net.buy !== 'never') take(id);
            if (net.buy !== 'ok') throw new Unreachable('Couldn’t buy it: TypeError');
            return { gold: server.gold, gems: 0, shields: server.shields };
          },
        },
        () => 'UTC',
      );
      await player.load();
      await player.loadMarket();
      return { player, server, net, take, state: () => player.getSnapshot() };
    }

    for (const id of ['tarboosh', 'streak-shield'])
      it(`shows the ${id} as bought when it went through`, async () => {
        const { player, server, state } = await shop();
        expect(await player.buy(id)).toBeNull();
        expect(server.calls).toBe(1);
        expect(state().wallet?.gold).toBe(440);
        expect(state().today?.shields).toBe(server.shields);
        expect(state().profile?.owned).toEqual(server.owned);
        expect(state().market?.wares.find((w) => w.id === id)?.owned).toBe(true);
      });

    it('reads before a second shield buy, when the first couldn’t be read back', async () => {
      const { player, server, net, state } = await shop();
      net.reads = false;
      expect(await player.buy('streak-shield')).toBe(lost);
      expect(state().wallet?.gold).toBe(500);
      // Still offline: nothing is asked of the Market.
      expect(await player.buy('streak-shield')).toBe(lost);
      net.reads = true;
      expect(await player.buy('streak-shield')).toBeNull();
      expect(server.calls).toBe(1);
      expect(state().wallet?.gold).toBe(440);
    });

    it('does not buy twice when the first lands late', async () => {
      const { player, server, net, take } = await shop();
      net.buy = 'never';
      expect(await player.buy('streak-shield')).toBe(lost);
      take('streak-shield');
      expect(await player.buy('streak-shield')).toBeNull();
      expect(server.calls).toBe(1);
      expect(server.shields).toBe(2);
    });

    it('buys on the next press when the first never went through', async () => {
      const { player, server, net, state } = await shop();
      net.buy = 'never';
      expect(await player.buy('streak-shield')).toBe(lost);
      net.buy = 'ok';
      expect(await player.buy('streak-shield')).toBeNull();
      expect(server.calls).toBe(2);
      expect(state().wallet?.gold).toBe(440);
    });

    const gate = () => {
      let open = () => {};
      const held = new Promise<void>((done) => (open = done));
      return { held, open };
    };

    it('sends one buy for a second press while the first runs', async () => {
      const { player, server, net } = await shop();
      const answer = gate();
      net.buyHeld = answer.held;
      net.buy = 'ok';
      const both = [player.buy('streak-shield'), player.buy('streak-shield')];
      answer.open();
      expect(await Promise.all(both)).toEqual([null, null]);
      expect(server.calls).toBe(1);
      // Settled: the next press is a new buy.
      await player.buy('streak-shield');
      expect(server.calls).toBe(2);
    });

    it('pays once when pressed again while a lost buy is read back', async () => {
      const { player, server, net } = await shop();
      const stallRead = gate();
      net.stallHeld = stallRead.held;
      const first = player.buy('streak-shield');
      await vi.waitFor(() => expect(net.stallHeld).toBeNull());
      const second = player.buy('streak-shield');
      stallRead.open();
      expect(await Promise.all([first, second])).toEqual([null, null]);
      expect(server.calls).toBe(1);
      expect(server.gold).toBe(440);
    });

    it('keeps a newer buy when a slow read answers after it', async () => {
      const { player, net, state } = await shop();
      const stallRead = gate();
      net.stallHeld = stallRead.held;
      const slow = player.reread();
      net.buy = 'ok';
      await player.buy('tarboosh');
      stallRead.open();
      await slow;
      expect(state().market?.wares[0]?.owned).toBe(true);
      expect(state().profile?.owned).toEqual(['tarboosh']);
    });

    it('still shows a lost buy when a newer purse arrives during the read', async () => {
      const { player, net, state } = await shop();
      const stallRead = gate();
      net.stallHeld = stallRead.held;
      const buying = player.buy('tarboosh');
      await vi.waitFor(() => expect(net.stallHeld).toBeNull());
      player.purse()(440);
      stallRead.open();
      expect(await buying).toBeNull();
      expect(state().market?.wares[0]?.owned).toBe(true);
    });

    it('doesn’t take a chest’s shield for the lost buy', async () => {
      const { player, server, net } = await shop();
      server.shields = 0;
      await player.load();
      net.buy = 'never';
      expect(await player.buy('streak-shield')).toBe(lost);
      await player.openChest('c1');
      net.buy = 'ok';
      expect(await player.buy('streak-shield')).toBeNull();
      expect(server.calls).toBe(2);
    });

    it('brings the button and purse up to date on “already have this”', async () => {
      const { player, net, take, state } = await shop();
      take('tarboosh');
      net.buy = 'ok';
      expect(await player.buy('tarboosh')).toBe('You already have this.');
      expect(state().wallet?.gold).toBe(440);
      expect(state().market?.wares[0]?.owned).toBe(true);
    });
  });

  it('never shows a buy’s raw error, lost or answered (#1288)', async () => {
    let fail = new Error();
    const store = {
      ...memoryStore(),
      market: async () => stall,
      buyItem: async () => {
        throw fail;
      },
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadMarket();
    fail = new Unreachable('Couldn’t buy it: TypeError: Load failed');
    expect(await player.buy('tarboosh')).toBe(
      'We couldn’t reach the Market. Check your connection and try again.',
    );
    expect(reportError).not.toHaveBeenCalled();
    fail = new Error('Couldn’t buy it: permission denied for table wallets');
    expect(await player.buy('tarboosh')).toBe(
      'The Market couldn’t do that. Try again in a moment.',
    );
    expect(reportError).toHaveBeenCalledExactlyOnceWith(fail);
  });
});

describe('opening the roof with no connection (#1283)', () => {
  it('says what to do, never the browser’s error, and takes nothing', async () => {
    const offline = supabaseStore({
      rpc: async () => ({
        data: null,
        error: { message: 'TypeError: Failed to fetch' },
        status: 0,
      }),
    } as unknown as Parameters<typeof supabaseStore>[0]);
    const store = { ...memoryStore(), openRoof: offline.openRoof };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const before = player.getSnapshot().wallet;
    expect(await player.openRoof()).toBe(
      'We couldn’t reach Waymark. Check your connection and try again.',
    );
    expect(player.getSnapshot().wallet).toEqual(before);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('paid with the answer lost: shows the gems as they are, or says they can’t be read (#1387)', async () => {
    let gems = 20;
    let offline = false;
    const store = {
      ...memoryStore(),
      wallet: async () => {
        if (offline) throw new Unreachable('Couldn’t read your wallet: TypeError: Load failed');
        return { xp: 0, gold: 0, gems };
      },
      openRoof: async () => {
        gems -= 15;
        throw new Unreachable('Couldn’t open your roof: TypeError: Load failed');
      },
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    expect(await player.openRoof()).toMatch(/^We couldn’t reach Waymark/);
    expect(player.getSnapshot().wallet?.gems).toBe(5);
    offline = true;
    // '': the roof’s offer then shows no number (useRoof.ts; the journey in corner-roof.spec.ts).
    expect(await player.openRoof()).toBe('');
  });

  it('already open: shows the purse as it is now, after a reread that failed', async () => {
    const base = memoryStore();
    let gems = 20;
    const store = {
      ...base,
      wallet: async () => ({ xp: 0, gold: 0, gems }),
      openRoof: async () => {
        throw new Error('Couldn’t open your roof: already open');
      },
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    gems = 5;
    expect(await player.openRoof()).toBeNull();
    expect(player.getSnapshot().wallet?.gems).toBe(5);
  });

  it('a refusal it can’t name is said plainly, and the report keeps the raw text', async () => {
    const fail = new Error('Couldn’t open your roof: permission denied');
    const store = {
      ...memoryStore(),
      openRoof: async () => {
        throw fail;
      },
    };
    const player = createPlayer(store, () => 'UTC');
    expect(await player.openRoof()).toBe('Your roof couldn’t be opened. Try again in a moment.');
    expect(reportError).toHaveBeenCalledWith(fail);
  });
});

describe('the player’s name', () => {
  it('loads with the profile, saves trimmed, and refuses names over 40 characters', async () => {
    const store = memoryStore();
    await store.setDisplayName('Adam');
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    expect(player.getSnapshot().profile).toEqual({
      displayName: 'Adam',
      avatar: DEFAULT_LOOK,
      owned: [],
      title: '',
      guideSeen: [],
      subjectsOff: [],
    });
    expect(await player.setDisplayName('  Adam   Zvulun ')).toBe(true);
    expect(player.getSnapshot().profile).toEqual({
      displayName: 'Adam Zvulun',
      avatar: DEFAULT_LOOK,
      owned: [],
      title: '',
      guideSeen: [],
      subjectsOff: [],
    });
    expect(await store.profile()).toEqual({
      displayName: 'Adam Zvulun',
      avatar: DEFAULT_LOOK,
      owned: [],
      title: '',
      guideSeen: [],
      subjectsOff: [],
    });
    expect(await player.setDisplayName('x'.repeat(41))).toBe(false);
    expect(player.getSnapshot().profile).toEqual({
      displayName: 'Adam Zvulun',
      avatar: DEFAULT_LOOK,
      owned: [],
      title: '',
      guideSeen: [],
      subjectsOff: [],
    });
  });

  it('puts the old name back if saving fails', async () => {
    const store = memoryStore();
    const player = createPlayer(
      { ...store, setDisplayName: () => Promise.reject(new Error('offline')) },
      () => 'UTC',
    );
    await player.load();
    expect(await player.setDisplayName('Adam')).toBe(false);
    expect(player.getSnapshot().profile).toEqual({
      displayName: '',
      avatar: DEFAULT_LOOK,
      owned: [],
      title: '',
      guideSeen: [],
      subjectsOff: [],
    });
  });
});

describe('name saves that overlap', () => {
  /** Saves each name at once; each waits for its own answer. The stored name starts as ''. */
  async function slow(...names: string[]) {
    const answers: ((ok: boolean) => void)[] = [];
    const player = createPlayer(
      {
        ...memoryStore(),
        setDisplayName: () =>
          new Promise<void>((ok, no) =>
            answers.push((yes) => (yes ? ok() : no(new Error('offline')))),
          ),
      },
      () => 'UTC',
    );
    await player.load();
    const saves = names.map((n) => player.setDisplayName(n));
    const answer = async (i: number, ok: boolean) => {
      answers[i]?.(ok);
      await saves[i];
    };
    return { answer, name: () => player.getSnapshot().profile?.displayName };
  }

  // Which saves work, and the name the server then holds (it gets them in the order typed).
  it.each([
    { works: [true, true], held: 'Fast' },
    { works: [false, false], held: '' },
    { works: [false, true], held: 'Fast' },
    { works: [true, false], held: 'Slow' },
  ])('ends on the stored name, answers in either order: $works', async ({ works, held }) => {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const { answer, name } = await slow('Slow', 'Fast');
      for (const i of order) await answer(i, works[i] ?? false);
      expect(name(), `answered ${order.join()}`).toBe(held);
    }
  });

  it('ends on the stored name after three in a row, whatever works and in any order', async () => {
    const typed = ['One', 'Two', 'Three'];
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    for (let mask = 0; mask < 8; mask++) {
      const works = typed.map((_, i) => (mask & (1 << i)) !== 0);
      const held = typed.filter((_, i) => works[i]).at(-1) ?? '';
      for (const order of orders) {
        const { answer, name } = await slow(...typed);
        for (const i of order) await answer(i, works[i] ?? false);
        expect(name(), `${works.join()} answered ${order.join()}`).toBe(held);
      }
    }
  });

  it('shows the older name, still saving, as soon as the newer one fails', async () => {
    const { answer, name } = await slow('Slow', 'Fast');
    await answer(1, false);
    expect(name()).toBe('Slow');
  });
});

describe('the player’s look', () => {
  it('saves a new look and keeps the old one if saving fails', async () => {
    const store = memoryStore();
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const look = { ...DEFAULT_LOOK, hair: 'curly' as const };
    expect(await player.setAvatar(look)).toBe(true);
    expect((await store.profile()).avatar).toEqual(look);

    const offline = createPlayer(
      { ...store, setAvatar: () => Promise.reject(new Error('offline')) },
      () => 'UTC',
    );
    await offline.load();
    expect(await offline.setAvatar(DEFAULT_LOOK)).toBe(false);
    expect(offline.getSnapshot().profile?.avatar).toEqual(look);
  });

  it('keeps a newer saved look when an older save fails after it', async () => {
    const store = memoryStore();
    let fail = () => {};
    vi.spyOn(store, 'setAvatar').mockImplementationOnce(
      () => new Promise((_, no) => (fail = () => no(new Error('offline')))),
    );
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const older = player.setAvatar({ ...DEFAULT_LOOK, hair: 'curly' });
    await player.setAvatar({ ...DEFAULT_LOOK, hair: 'long' });
    fail();
    expect(await older).toBe(false);
    expect(player.getSnapshot().profile?.avatar.hair).toBe('long');
  });

  /** Saves the looks one after another, each left to be answered by hand. */
  async function slow(...hairs: Look['hair'][]) {
    const store = memoryStore();
    const answers: ((ok: boolean) => void)[] = [];
    vi.spyOn(store, 'setAvatar').mockImplementation(
      () =>
        new Promise(
          (done, no) => void answers.push((ok) => (ok ? done() : no(new Error('offline')))),
        ),
    );
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const saves = hairs.map((hair) => player.setAvatar({ ...DEFAULT_LOOK, hair }));
    const answer = async (i: number, ok: boolean) => {
      answers[i]?.(ok);
      await saves[i];
    };
    return { answer, hair: () => player.getSnapshot().profile?.avatar.hair };
  }

  it('keeps a name saved while the look was out, when the look fails', async () => {
    const store = memoryStore();
    let fail = () => {};
    vi.spyOn(store, 'setAvatar').mockImplementationOnce(
      () => new Promise((_, no) => (fail = () => no(new Error('offline')))),
    );
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const saving = player.setAvatar({ ...DEFAULT_LOOK, hair: 'curly' });
    await player.setDisplayName('Adam');
    fail();
    expect(await saving).toBe(false);
    expect(player.getSnapshot().profile?.displayName).toBe('Adam');
  });

  it('goes back to the saved look when the newer save fails and then the older', async () => {
    const { answer, hair } = await slow('curly', 'long');
    await answer(1, false);
    expect(hair()).toBe('curly');
    await answer(0, false);
    expect(hair()).toBe(DEFAULT_LOOK.hair);
  });

  it('ends on the stored look after three saves, whatever works and in any order', async () => {
    const picked = ['curly', 'long', 'bun'] as const;
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    for (let mask = 0; mask < 8; mask++) {
      const works = picked.map((_, i) => (mask & (1 << i)) !== 0);
      const held = picked.filter((_, i) => works[i]).at(-1) ?? DEFAULT_LOOK.hair;
      for (const order of orders) {
        const { answer, hair } = await slow(...picked);
        for (const i of order) await answer(i, works[i] ?? false);
        expect(hair(), `${works.join()} answered ${order.join()}`).toBe(held);
      }
    }
  });
});

describe('what the guide has shown (#407)', () => {
  it('saves new ids once, and keeps them for this visit even if saving fails', async () => {
    const store = memoryStore();
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.markGuideSeen(['welcome']);
    await player.markGuideSeen(['welcome', 'intro:board']);
    expect((await store.profile()).guideSeen).toEqual(['intro:board', 'welcome']);
    expect(player.getSnapshot().profile?.guideSeen).toEqual(['welcome', 'intro:board']);

    const calls: (readonly string[])[] = [];
    const offline = createPlayer(
      {
        ...store,
        markGuideSeen: (ids) => {
          calls.push(ids);
          return Promise.reject(new Error('offline'));
        },
      },
      () => 'UTC',
    );
    await offline.load();
    // Only what's new is sent, and a failure doesn't throw or take the line back.
    await offline.markGuideSeen(['welcome', 'card:market']);
    expect(calls).toEqual([['card:market']]);
    expect(offline.getSnapshot().profile?.guideSeen).toContain('card:market');
  });

  it('does nothing before the profile has loaded', async () => {
    const store = memoryStore();
    const player = createPlayer(store, () => 'UTC');
    await player.markGuideSeen(['welcome']);
    expect((await store.profile()).guideSeen).toEqual([]);
  });
});

describe('the player’s achievements and title (#177)', () => {
  it('reads the wall, and wears only an earned title', async () => {
    const store = memoryStore();
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadAchievements();
    const wall = player.getSnapshot().achievements;
    expect(wall?.achievements.every((a) => a.earnedAt === null)).toBe(true);
    expect(await player.setTitle('the Quick-Eared')).toBe(false);
    expect(player.getSnapshot().profile?.title).toBe('');

    store.earnAchievement('overspeed');
    await player.loadAchievements();
    expect(
      player.getSnapshot().achievements?.achievements.find((a) => a.id === 'overspeed')?.earnedAt,
    ).not.toBeNull();
    expect(await player.setTitle('the Quick-Eared')).toBe(true);
    expect((await store.profile()).title).toBe('the Quick-Eared');
    expect(await player.setTitle('')).toBe(true);
    expect(player.getSnapshot().profile?.title).toBe('');
  });

  it('shows a purse paid elsewhere, unless a newer one has answered (task 3.5)', async () => {
    const store = memoryStore();
    const player = createPlayer(store);
    await player.load();
    const older = player.purse();
    const newer = player.purse();
    newer(120);
    older(80);
    expect(player.getSnapshot().wallet?.gold).toBe(120);
  });
});

it('a save paid while the records load stays on the screen (#1698)', async () => {
  const store = memoryStore();
  const before = await store.wallet();
  const stale = { ...before };
  let answer = () => {};
  const player = createPlayer({
    ...store,
    wallet: () => new Promise((done) => (answer = () => done({ ...stale }))),
  });
  const loading = player.load();
  player.applyAward(await store.record('morse', 7, 0));
  answer();
  await loading;
  expect(player.getSnapshot().wallet?.xp).toBe(stale.xp + 7);
});

describe('a haggled price (#1962)', () => {
  const ware = (id: string, kind: 'gear' | 'functional', price: number, now?: number) => ({
    id,
    kind,
    slot: null,
    rarity: 'common',
    price,
    ...(now !== undefined && { now }),
    owned: false,
    affordable: true,
  });
  async function shop(buyItem: ProgressStore['buyItem'], gold = 300) {
    let wares = [ware('robe', 'gear', 180, 144), ware('streak-shield', 'functional', 120, 96)];
    const base = memoryStore();
    const store = {
      ...base,
      wallet: async () => ({ ...(await base.wallet()), gold }),
      market: vi.fn(async () => ({ day: '2027-01-02', wares })),
      buyItem: vi.fn(buyItem),
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    await player.loadMarket();
    const shown = (id: string) => player.getSnapshot().market?.wares.find((w) => w.id === id);
    return { player, store, shown, newStall: () => (wares = [ware('robe', 'gear', 180)]) };
  }

  it('is sent with the buy, and used up by it', async () => {
    const { player, store, shown } = await shop(async () => ({ gold: 100, gems: 0, shields: 1 }));
    expect(await player.buy('streak-shield')).toBeNull();
    expect(store.buyItem).toHaveBeenCalledWith('streak-shield', 96);
    // The next shield is at the full price, and judged on it.
    expect(shown('streak-shield')).not.toHaveProperty('now');
    expect(shown('streak-shield')?.affordable).toBe(false);
    // Another ware's lower price stays, and is judged on it.
    expect(shown('robe')).toMatchObject({ now: 144, affordable: false });
    player.purse()(150);
    expect(shown('robe')?.affordable).toBe(true);
  });

  it('that has gone is said plainly, and the stall read again', async () => {
    const { player, store, shown, newStall } = await shop(async () => {
      throw new Error('Couldn’t buy it: price changed');
    });
    newStall();
    expect(await player.buy('robe')).toBe(priceChanged(180));
    expect(store.buyItem).toHaveBeenCalledWith('robe', 144);
    expect(shown('robe')).not.toHaveProperty('now');
  });

  it('comes to the screen by reading the stall afresh, null when it can’t', async () => {
    const { player, store, newStall, shown } = await shop(async () => ({
      gold: 0,
      gems: 0,
      shields: 0,
    }));
    newStall();
    expect((await player.haggle.stall())?.wares).toHaveLength(1);
    expect(shown('robe')).not.toHaveProperty('now');
    store.market.mockRejectedValueOnce(new Error('offline'));
    expect(await player.haggle.stall()).toBeNull();
    expect(player.getSnapshot().market?.wares).toHaveLength(1);
  });
});

describe('a game of Pairs (#1913)', () => {
  it('puts the gold it paid in the purse, through the subject’s api', async () => {
    const base = memoryStore();
    const finishPairs = vi.fn(async () => ({
      paid: 10,
      wallet: { gold: 41, gems: 2, shields: 1 },
    }));
    const store = { ...base, finishPairs };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const api = subjectApi(
      { id: 'morse' },
      store,
      player.applyAward,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      player.finishPairs,
    );
    await expect((async () => api.finishPairs('k'))()).resolves.toMatchObject({ paid: 10 });
    expect(finishPairs).toHaveBeenCalledWith('k');
    const s = player.getSnapshot();
    expect([s.wallet?.gold, s.wallet?.gems, s.today?.shields]).toEqual([41, 2, 1]);
  });

  it('leaves the purse alone when the answer is lost', async () => {
    const store = {
      ...memoryStore(),
      finishPairs: async () => {
        throw new Unreachable('down');
      },
    };
    const player = createPlayer(store, () => 'UTC');
    await player.load();
    const before = player.getSnapshot().wallet;
    await expect(player.finishPairs('k')).rejects.toThrow('down');
    expect(player.getSnapshot().wallet).toEqual(before);
  });
});
