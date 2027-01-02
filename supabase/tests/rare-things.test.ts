import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GRAND } from '../../src/core/home/layouts.fixture.ts';
import { HOUR, migratedDatabase, passTime } from './randomPlayers.ts';

// The grand furniture for sale (#1909, ADR 0079), on two different days of the real SQL.

let database: Awaited<ReturnType<typeof migratedDatabase>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  database = await migratedDatabase();
});

interface Thing {
  id: string;
  price: number;
  owned: boolean;
  affordable: boolean;
}
const PRICES: [string, number][] = [
  ['home-fountain', 3000],
  ['home-canopy-bed', 2500],
  ['home-divan', 2000],
  ['home-pearl-cabinet', 1800],
  ['home-lamp-tree', 1500],
  ['home-screen', 1200],
  ['home-lemon-tree', 1000],
  ['home-loom', 1000],
];

async function shopper(gold: number | null, name: string) {
  const user = await database.newPlayer(new Date('2027-03-01T12:00:00Z'), name);
  if (gold === null) await database.owner(`delete from wallets where user_id = $1`, [user]);
  else
    await database.owner(
      `insert into wallets (user_id, gold) values ($1, $2)
       on conflict (user_id) do update set gold = excluded.gold`,
      [user, gold],
    );
  const one = async <T>(sql: string, params: unknown[] = []) =>
    ((await database.rows<{ r: T }>(`select ${sql} as r`, params))[0] as { r: T }).r;
  return {
    user,
    stall: () => one<{ day: string; wares: Thing[]; rare: Thing[] }>('market_today()'),
    buy: (id: string | null) =>
      one<{ item: string; wallet: { gold: number } }>('buy_item($1)', [id]),
    /** Every table a purchase could touch. */
    saved: () =>
      Promise.all(
        ['wallets', 'owned_items', 'chests'].map((t) =>
          database.owner(`select to_jsonb(x) as row from ${t} x order by 1`),
        ),
      ),
  };
}

describe('rare things at the Market (#1909)', () => {
  it('has a price here for each grand piece', () => {
    expect(PRICES.map(([id]) => id).sort()).toEqual(GRAND.map((g) => g.id).sort());
  });

  it('lists all eight, dearest first then by id, with what is owned and affordable', async () => {
    const p = await shopper(1800, 'list');
    const first = (await p.stall()).rare;
    expect(first?.map((t) => [t.id, t.price])).toEqual(PRICES);
    expect(first[0]).toEqual({
      id: 'home-fountain',
      kind: 'treasure',
      slot: null,
      rarity: 'epic',
      price: 3000,
      owned: false,
      affordable: false,
    });
    expect(first.map((t) => t.affordable)).toEqual(PRICES.map(([, price]) => price <= 1800));
    await p.buy('home-loom');
    expect((await p.stall()).rare.filter((t) => t.owned).map((t) => t.id)).toEqual(['home-loom']);
  });

  it('sells each for its price, on two different days, and holds it once', async () => {
    const p = await shopper(30_000, 'two-days');
    let gold = 30_000;
    const days = new Set<string>();
    for (const half of [PRICES.slice(0, 4), PRICES.slice(4)]) {
      days.add((await p.stall()).day);
      for (const [id, price] of half) {
        gold -= price;
        expect(await p.buy(id)).toMatchObject({ item: id, wallet: { gold } });
      }
      passTime(24 * HOUR);
    }
    expect(days.size).toBe(2);
    // The next day, and again: nothing is taken twice.
    const before = await p.saved();
    for (const [id] of PRICES) await expect(p.buy(id)).rejects.toThrow('already owned');
    expect(await p.saved()).toEqual(before);
    expect(
      await database.owner(
        `select item_id, count(*)::int as n, min(source) as source from owned_items
         where user_id = $1 group by 1 order by 1`,
        [p.user],
      ),
    ).toEqual(
      PRICES.map(([item_id]) => item_id)
        .sort()
        .map((item_id) => ({ item_id, n: 1, source: 'market' })),
    );
  });

  it.each([
    ['one gold short', 999],
    ['a player with no wallet yet', null],
  ])('refuses %s, and changes nothing', async (name, gold) => {
    const p = await shopper(gold, name);
    const before = await p.saved();
    await expect(p.buy('home-loom')).rejects.toThrow('too little gold');
    expect(await p.saved()).toEqual(before);
  });

  it('still refuses a gear, dye or piece of furniture that isn’t on the day’s stall', async () => {
    const p = await shopper(30_000, 'off-stall');
    const today = new Set((await p.stall()).wares.map((w) => w.id));
    const others = await database.owner<{ id: string; kind: string }>(
      `select distinct on (kind) id, kind from items
       where kind in ('gear', 'color', 'furniture', 'style') and id <> all ($1)
       order by kind, id`,
      [[...today]],
    );
    expect(others).toHaveLength(4);
    const before = await p.saved();
    for (const id of [...others.map((o) => o.id), 'no-such-ware', null])
      await expect(p.buy(id)).rejects.toThrow('not for sale today');
    expect(await p.saved()).toEqual(before);
  });
});
