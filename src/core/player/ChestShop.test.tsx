import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK } from '../avatar/looks.ts';
import { setMessageOpen } from '../messages/open.ts';
import { memoryStore, Refused, Unreachable, type BoughtChest } from '../progress/store.ts';
import { supabaseStore } from '../progress/supabaseStore.ts';
import { ChestShop } from './ChestShop.tsx';
import { Market } from './Market.tsx';
import { CHEST_UNANSWERED, createPlayer } from './player.ts';
import { ignoredTap } from './tapGuard.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));

// Chests to buy at the Market (#1898).
const KINDS = [
  { kind: 'wooden', gold: 60, gems: 0 },
  { kind: 'brass', gold: 180, gems: 0 },
  { kind: 'jeweled', gold: 0, gems: 5 },
];

const guard = { move: () => {}, list: {} } as never;

type Shown = {
  gold?: number;
  gems?: number;
  left?: number;
  tries?: object;
  buying?: string;
  bought?: BoughtChest;
  covered?: boolean;
};

const board = (more: Shown) =>
  renderToStaticMarkup(
    <ChestShop
      shop={{ left: more.left ?? 3, kinds: KINDS }}
      day="d"
      gold={more.gold ?? 0}
      gems={more.gems ?? 0}
      guard={guard}
      tries={(more.tries ?? {}) as Record<string, string>}
      buying={more.buying ?? null}
      bought={more.bought}
      covered={more.covered ?? false}
      onBuy={async () => null}
      onCollect={() => {}}
    />,
  );

/** The board's buttons, in order: whether each can be pressed. */
const buttons = (more: Shown) =>
  [...board(more).matchAll(/<button[^>]*>/g)].map(([tag]) => !tag.includes('disabled=""'));

describe('the chest board', () => {
  it('opens each button at exactly its price, in gold and in gems', () => {
    expect(buttons({ gold: 59, gems: 4 })).toEqual([false, false, false]);
    expect(buttons({ gold: 60, gems: 5 })).toEqual([true, false, true]);
    expect(buttons({ gold: 180 })).toEqual([true, true, false]);
  });

  it('turns all off with none left, but not a try still waiting for its answer', () => {
    expect(buttons({ gold: 500, gems: 9, left: 0 })).toEqual([false, false, false]);
    expect(buttons({ left: 0, tries: { brass: 'k' } })).toEqual([false, true, false]);
  });

  // Also for a player who left the Market and came back: the press is still on its way.
  it('says no answer came only once the press is no longer waited for', () => {
    const waiting = board({ gold: 60, tries: { wooden: 'k' }, buying: 'wooden' });
    expect(waiting).not.toContain('No answer came');
    expect(waiting).toContain('aria-busy="true"');
    expect(board({ gold: 60, tries: { wooden: 'k' } })).toContain('No answer came');
  });

  it('is not there on a database that sells no chests', () => {
    const market = (chests?: { left: number; kinds: typeof KINDS }) =>
      renderToStaticMarkup(
        <Market
          stall={{ day: 'd', wares: [], chests }}
          look={DEFAULT_LOOK}
          gold={100}
          gems={0}
          onLoad={async () => true}
          onBuy={async () => null}
          onRoom={async () => null}
          chests={{
            tries: {},
            buying: null,
            bought: undefined,
            covered: false,
            onBuy: async () => null,
            onCollect: () => {},
          }}
        />,
      );
    expect(market({ left: 3, kinds: KINDS })).toContain('Buy Wooden chest for 60 gold');
    expect(market()).not.toContain('chest');
  });

  // Mounted under another window it would be unseen, and Back would close it.
  it('opens a bought chest only when nothing is drawn over the Market', () => {
    const bought = chest();
    expect(board({ bought })).toContain('Chest opened');
    expect(board({ bought, covered: true })).not.toContain('Chest opened');
    setMessageOpen(true);
    try {
      expect(board({ bought })).not.toContain('Chest opened');
    } finally {
      setMessageOpen(false);
    }
  });

  it('takes no tap right after something moved; keys work', () => {
    const at = { moved: { current: 1000 }, seen: { current: -Infinity } };
    const tap = (timeStamp: number, detail = 1) =>
      ignoredTap({ detail, timeStamp, target: null }, at);
    expect(tap(1100, 0)).toBe(false);
    expect(tap(1200)).toBe(true);
    // The ignored one starts the moment again.
    expect(tap(1500)).toBe(true);
    expect(tap(2000)).toBe(false);
  });
});

const chest = (more: Partial<BoughtChest> = {}): BoughtChest => ({
  id: 'c1',
  kind: 'wooden',
  gold: 25,
  gems: 1,
  item: 'boots',
  itemGold: 0,
  shield: false,
  shieldGold: 0,
  wallet: { gold: 165, gems: 3, shields: 1 },
  left: 2,
  ...more,
});

async function shop() {
  const keys: string[] = [];
  const server = {
    buy: async (): Promise<BoughtChest> => chest(),
    reads: 0,
  };
  const base = memoryStore();
  const player = createPlayer(
    {
      ...base,
      market: async () => {
        server.reads++;
        return { day: 'd', wares: [], chests: { left: 3, kinds: KINDS } };
      },
      buyChest: (_kind, key) => {
        keys.push(key);
        return server.buy();
      },
    },
    () => 'UTC',
  );
  await player.load();
  await player.loadMarket();
  return { player, server, keys, state: player.getSnapshot };
}

describe('buying a chest', () => {
  it('pays it, shows it once and follows into the purse, shields and wardrobe', async () => {
    const { player, state } = await shop();
    expect(await player.buyChest('wooden')).toMatchObject({ kind: 'wooden' });
    expect(state().bought).toMatchObject([{ id: 'c1' }]);
    expect(state().wallet).toMatchObject({ gold: 165, gems: 3 });
    expect(state().today?.shields).toBe(1);
    expect(state().profile?.owned).toEqual(['boots']);
    expect(state().market?.chests?.left).toBe(2);
    expect(state().chestTries).toEqual({});
    player.collectChest();
    expect(state().bought).toEqual([]);
  });

  it('keeps the key while no answer has come, and makes a new one after', async () => {
    const { player, server, keys, state } = await shop();
    server.buy = async () => {
      throw new Unreachable('lost');
    };
    expect(await player.buyChest('wooden')).toBe(CHEST_UNANSWERED);
    expect(Object.keys(state().chestTries)).toEqual(['wooden']);
    server.buy = async () => chest();
    expect(await player.buyChest('wooden')).toMatchObject({ kind: 'wooden' });
    expect(state().bought).toHaveLength(1);
    server.buy = async () => chest({ id: 'c2' });
    await player.buyChest('wooden');
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it('opens a late answer, once, though the same try was sent twice', async () => {
    const { player, server, keys, state } = await shop();
    const waiting: ((c: BoughtChest) => void)[] = [];
    server.buy = () => new Promise((res) => waiting.push(res));
    const first = player.buyChest('wooden');
    const second = player.buyChest('wooden');
    expect(keys[1]).toBe(keys[0]);
    waiting.forEach((res) => res(chest()));
    expect(await Promise.all([first, second])).toEqual([chest(), null]);
    expect(state().bought).toHaveLength(1);
  });

  it('says one of two presses added a chest, though the other failed', async () => {
    const { player, server, state } = await shop();
    const waiting: [(c: BoughtChest) => void, (e: Error) => void][] = [];
    server.buy = () => new Promise((res, rej) => waiting.push([res, rej]));
    const first = player.buyChest('wooden');
    const second = player.buyChest('wooden');
    waiting[1]?.[0](chest());
    expect(await second).toMatchObject({ id: 'c1' });
    // Refused late: nothing new to say, and no sound to play.
    waiting[0]?.[1](new Refused("Couldn't buy the chest: too little gold"));
    expect(await first).toBeNull();
    expect(state().bought).toHaveLength(1);
  });

  it('doesn’t take how many are left from an answer older than the one shown', async () => {
    const { player, server, state } = await shop();
    const waiting: ((c: BoughtChest) => void)[] = [];
    server.buy = () => new Promise((res) => waiting.push(res));
    const wooden = player.buyChest('wooden');
    const brass = player.buyChest('brass');
    waiting[1]?.(chest({ id: 'c2', kind: 'brass', left: 1 }));
    await brass;
    waiting[0]?.(chest({ left: 2 }));
    await wooden;
    expect(state().market?.chests?.left).toBe(1);
    expect(state().bought).toHaveLength(2);
  });

  it('counts the chest though a ware pressed after it was answered first', async () => {
    const base = memoryStore();
    let answer: (c: BoughtChest) => void = () => {};
    const player = createPlayer(
      {
        ...base,
        market: async () => ({ day: 'd', wares: [], chests: { left: 3, kinds: KINDS } }),
        buyChest: () => new Promise<BoughtChest>((res) => (answer = res)),
        buyItem: async () => ({ gold: 105, gems: 3, shields: 1 }),
      },
      () => 'UTC',
    );
    await player.load();
    await player.loadMarket();
    const chestBuy = player.buyChest('wooden');
    await player.buy('tarboosh');
    answer(chest());
    await chestBuy;
    expect(player.getSnapshot().market?.chests?.left).toBe(2);
    // The ware’s purse is the newer one, and stands.
    expect(player.getSnapshot().wallet?.gold).toBe(105);
  });

  it('waits for a press for ten seconds, whether or not the board is on the screen', async () => {
    const { player, server, keys, state } = await shop();
    vi.useFakeTimers();
    try {
      const waiting: ((c: BoughtChest) => void)[] = [];
      server.buy = () => new Promise((res) => waiting.push(res));
      const first = player.buyChest('wooden');
      await vi.advanceTimersByTimeAsync(6000);
      expect(state().chestBuying).toBe('wooden');
      await vi.advanceTimersByTimeAsync(4000);
      expect(state().chestBuying).toBeNull();
      // Pressed again: waited for again, with the same key.
      const second = player.buyChest('wooden');
      expect(state().chestBuying).toBe('wooden');
      expect(keys[1]).toBe(keys[0]);
      waiting.forEach((res) => res(chest()));
      await Promise.all([first, second]);
      expect(state().chestBuying).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['too little gold', 'Not enough gold yet.'],
    ['too few gems', 'Not enough gems yet.'],
    ['enough for today', 'You’ve bought all of today’s chests.'],
    ['not for sale', 'That chest isn’t for sale now.'],
  ])('says why at “%s”, reads the board again and drops the key', async (message, why) => {
    const { player, server, state } = await shop();
    server.buy = async () => {
      throw new Refused(`Couldn't buy the chest: ${message}`);
    };
    expect(await player.buyChest('wooden')).toBe(why);
    expect(server.reads).toBe(2);
    expect(state().chestTries).toEqual({});
    expect(state().bought).toEqual([]);
  });

  it('doesn’t add what came as gold to the wardrobe', async () => {
    const { player, server, state } = await shop();
    server.buy = async () => chest({ itemGold: 60, shield: true, shieldGold: 120 });
    await player.buyChest('wooden');
    expect(state().profile?.owned).toEqual([]);
  });

  const row = {
    id: 'c1',
    kind: 'brass',
    gold: 40,
    gems: 0,
    item: null,
    item_gold: 0,
    shield: true,
    shield_gold: 0,
    already_open: true,
    left: 1,
    wallet: { gold: 5, gems: 2, streak_shields: 1 },
  };
  const ok = { data: null, error: null, status: 204 };

  it('buys with the kind and the key, then reads the chest with the key', async () => {
    const rpc = vi.fn(async (fn: string) =>
      fn === 'buy_chest' ? ok : { data: row, error: null, status: 200 },
    );
    const got = await supabaseStore({ rpc } as never).buyChest('brass', 'key');
    expect(rpc.mock.calls).toEqual([
      ['buy_chest', { p_kind: 'brass', p_key: 'key' }],
      ['bought_chest', { p_key: 'key' }],
    ]);
    expect(got).toMatchObject({ id: 'c1', left: 1, wallet: { gold: 5, gems: 2, shields: 1 } });
  });

  it.each([
    ['its answer is lost', { data: null, error: { message: 'fetch failed' }, status: 0 }],
    ['it is refused', { data: null, error: { code: '22023', message: 'no' }, status: 400 }],
    ['it answers nothing', { data: null, error: null, status: 200 }],
  ])('keeps the try when the chest was bought but, reading it, %s', async (_, second) => {
    const rpc = vi.fn<(fn: string, args: object) => Promise<object>>(async (fn) =>
      fn === 'buy_chest' ? ok : second,
    );
    const base = memoryStore();
    const player = createPlayer(
      { ...base, buyChest: supabaseStore({ rpc } as never).buyChest },
      () => 'UTC',
    );
    expect(await player.buyChest('wooden')).toBe(CHEST_UNANSWERED);
    expect(Object.keys(player.getSnapshot().chestTries)).toEqual(['wooden']);
    expect(player.getSnapshot().bought).toEqual([]);
    await player.buyChest('wooden');
    const buys = rpc.mock.calls.filter(([fn]) => fn === 'buy_chest');
    expect(buys[1]?.[1]).toEqual(buys[0]?.[1]);
  });
});
