import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { HOUR, migratedDatabase, passTime } from './randomPlayers.ts';

// Haggle (#1961, ADR 0079): once a day, over one of today's wares, 20% off if won.

let database: Awaited<ReturnType<typeof migratedDatabase>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  database = await migratedDatabase();
});

interface Ware {
  id: string;
  price: number;
  now?: number;
  owned: boolean;
  affordable: boolean;
}
interface Stall {
  wares: Ware[];
  rare: Ware[];
  haggle: {
    prices: number;
    need: number;
    off: number;
    done: { item: string; won: boolean } | null;
  };
}
const SHIELD = 'streak-shield';

/** A ware of each price the stall sells: [price, id]. */
const priced = async () =>
  (
    await database.owner<{ price: number; id: string }>(
      `select distinct on (price) price, id from items
       where kind <> 'treasure' and not is_rank_gear(milestone)
       order by price, id`,
    )
  ).map((r) => [r.price, r.id] as const);

/** The stall sells these, every day. */
const stock = (...ids: string[]) =>
  database.owner(
    `create or replace function public.market_stock(p_day date) returns text[]
     language sql stable set search_path = '' as $$ select array[${ids.map((i) => `'${i}'`).join()}] $$`,
  );

async function shopper(gold: number | null, name: string = randomUUID()) {
  const user = await database.newPlayer(new Date('2027-03-01T12:00:00Z'), name);
  await database.owner(`delete from wallets where user_id = $1`, [user]);
  if (gold !== null)
    await database.owner(`insert into wallets (user_id, gold) values ($1, $2)`, [user, gold]);
  const one = async <T>(sql: string, params: unknown[] = []) => {
    // Another shopper may have been made since.
    await database.owner(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    return ((await database.rows<{ r: T }>(`select ${sql} as r`, params))[0] as { r: T }).r;
  };
  return {
    user,
    stall: () => one<Stall>('market_today()'),
    haggle: (item: string | null, caught: number | null, key: string | null = randomUUID()) =>
      one<{ item: string; won: boolean; now: number | null }>('finish_haggle($1, $2, $3)', [
        key,
        item,
        caught,
      ]),
    buy: (item: string, shown?: number | null) =>
      shown === undefined
        ? one<{ wallet: { gold: number } }>('buy_item($1)', [item])
        : one<{ wallet: { gold: number } }>('buy_item($1, $2)', [item, shown]),
    give: (friend: string, item: string) => one<number>('give_item($1, $2)', [friend, item]),
    gold: async () =>
      (
        await database.owner<{ gold: number }>(`select gold from wallets where user_id = $1`, [
          user,
        ])
      )[0]?.gold,
  };
}

/** Every row of every table. */
async function everything() {
  const tables = await database.owner<{ t: string }>(
    `select tablename as t from pg_tables where schemaname = 'public' order by 1`,
  );
  const all: Record<string, unknown> = {};
  for (const { t } of tables)
    all[t] = await database.owner(`select to_jsonb(x) as row from ${t} x order by 1`);
  return all;
}

describe('haggling (#1961)', () => {
  it('has wares at 60, 120, 180 and 450, and every ware’s lower price is whole', async () => {
    expect((await priced()).map(([price]) => price)).toEqual([60, 120, 180, 450]);
    expect(
      await database.owner(
        `select i.id from items i, haggle_rules() r
         where i.kind <> 'treasure' and not is_rank_gear(i.milestone)
           and i.price * (100 - r.off) % 100 <> 0`,
      ),
    ).toEqual([]);
  });

  it.each([
    [0, false],
    [1, false],
    [2, false],
    [3, true],
    [4, true],
    [5, true],
  ])('catching %i of the prices wins: %s', async (caught, won) => {
    const [, id] = (await priced())[2] as readonly [number, string];
    await stock(id);
    const p = await shopper(1000);
    expect(await p.haggle(id, caught)).toEqual({ item: id, won, now: won ? 144 : null });
    expect((await p.stall()).haggle).toEqual({
      prices: 5,
      need: 3,
      off: 20,
      done: { item: id, won },
    });
    expect((await p.stall()).wares[0]?.now).toBe(won ? 144 : undefined);
    await p.buy(id);
    expect(await p.gold()).toBe(1000 - (won ? 144 : 180));
  });

  it('shows and takes 48, 96, 144 and 360', async () => {
    for (const [price, id] of await priced()) {
      const now = (price * 4) / 5;
      await stock(id);
      const p = await shopper(now);
      expect((await p.stall()).haggle.done).toBeNull();
      expect((await p.stall()).wares[0]).toMatchObject({ price, affordable: false });
      expect((await p.haggle(id, 3)).now).toBe(now);
      expect((await p.stall()).wares[0]).toMatchObject({ price, now, affordable: true });
      await p.buy(id);
      expect(await p.gold()).toBe(0);
      expect((await p.stall()).wares[0]).toMatchObject({ price, owned: id !== SHIELD });
      expect((await p.stall()).wares[0]).not.toHaveProperty('now');
    }
  });

  it('lowers only the ware that was won', async () => {
    const [a, b] = (await priced()).map(([, id]) => id) as [string, string];
    await stock(a, b);
    const p = await shopper(1000);
    await p.haggle(b, 5);
    expect((await p.stall()).wares.map((w) => w.now)).toEqual([undefined, 96]);
    await p.buy(a);
    expect(await p.gold()).toBe(940);
  });

  it('a shield is lower once; the second costs the full price', async () => {
    await stock(SHIELD);
    const p = await shopper(1000);
    await p.haggle(SHIELD, 3);
    await p.buy(SHIELD);
    expect(await p.gold()).toBe(904);
    expect((await p.stall()).wares[0]).not.toHaveProperty('now');
    await p.buy(SHIELD);
    expect(await p.gold()).toBe(784);
  });

  it('yesterday’s win lowers nothing today, and today can be haggled', async () => {
    await stock(SHIELD);
    const p = await shopper(1000);
    await p.haggle(SHIELD, 3);
    passTime(24 * HOUR);
    expect((await p.stall()).haggle.done).toBeNull();
    expect((await p.stall()).wares[0]).not.toHaveProperty('now');
    await p.buy(SHIELD);
    expect(await p.gold()).toBe(880);
    expect((await p.haggle(SHIELD, 1)).won).toBe(false);
  });

  it('the same key again answers the same and changes nothing, also after midnight', async () => {
    await stock(SHIELD);
    const p = await shopper(1000);
    const key = randomUUID();
    const first = await p.haggle(SHIELD, 3, key);
    await p.buy(SHIELD);
    const before = await everything();
    expect(await p.haggle(SHIELD, 0, key)).toEqual(first);
    passTime(24 * HOUR);
    expect(await p.haggle('gone', 0, key)).toEqual(first);
    expect(await everything()).toEqual(before);
  });

  it('two players may use one key, and neither sees the other’s haggle', async () => {
    await stock(SHIELD);
    const [a, b] = [await shopper(500), await shopper(500)];
    const key = randomUUID();
    await a.haggle(SHIELD, 3, key);
    expect((await b.stall()).haggle.done).toBeNull();
    expect((await b.stall()).wares[0]).not.toHaveProperty('now');
    expect((await b.haggle(SHIELD, 0, key)).won).toBe(false);
  });

  it('a player with no wallet yet may haggle', async () => {
    await stock(SHIELD);
    const p = await shopper(null);
    expect((await p.haggle(SHIELD, 3)).now).toBe(96);
    expect((await p.stall()).wares[0]).toMatchObject({ now: 96, affordable: false });
  });

  it('a second haggle that day is refused, won or lost', async () => {
    await stock(SHIELD);
    for (const caught of [0, 5]) {
      const p = await shopper(1000);
      await p.haggle(SHIELD, caught);
      const before = await everything();
      await expect(p.haggle(SHIELD, 5)).rejects.toThrow('haggled today');
      expect(await everything()).toEqual(before);
    }
  });

  it('refuses what can’t be haggled over, and changes nothing', async () => {
    const [[, mine], , [, other]] = (await priced()) as [
      readonly [number, string],
      readonly [number, string],
      readonly [number, string],
    ];
    await stock(mine, SHIELD);
    const p = await shopper(null);
    const q = await shopper(5000);
    await q.buy(mine);
    await database.owner(`update wallets set streak_shields = 2 where user_id = $1`, [q.user]);
    const chest = 'wooden';
    const before = await everything();
    for (const [who, item, caught, key, why] of [
      [p, other, 5, randomUUID(), 'not for sale today'],
      [p, 'home-loom', 5, randomUUID(), 'not for sale today'],
      [p, chest, 5, randomUUID(), 'not for sale today'],
      [p, null, 5, randomUUID(), 'not for sale today'],
      [p, mine, -1, randomUUID(), 'no such haggle'],
      [p, mine, 6, randomUUID(), 'no such haggle'],
      [p, mine, null, randomUUID(), 'no such haggle'],
      [p, mine, 5, null, 'no such haggle'],
      [q, mine, 5, randomUUID(), 'already owned'],
      [q, SHIELD, 5, randomUUID(), 'already owned'],
    ] as const)
      await expect(who.haggle(item, caught, key), why).rejects.toMatchObject({
        message: why,
        code: '22023',
      });
    expect(await everything()).toEqual(before);
  });

  it('a buy refused for too little gold keeps the lower price', async () => {
    await stock(SHIELD);
    const p = await shopper(95);
    await p.haggle(SHIELD, 3);
    await expect(p.buy(SHIELD)).rejects.toThrow('too little gold');
    expect(await p.gold()).toBe(95);
    expect((await p.stall()).wares[0]?.now).toBe(96);
  });

  it('one player’s purchase doesn’t use up another’s lower price', async () => {
    await stock(SHIELD);
    const [a, b] = [await shopper(500), await shopper(500)];
    await a.haggle(SHIELD, 3);
    await b.haggle(SHIELD, 3);
    await a.buy(SHIELD);
    expect((await b.stall()).wares[0]?.now).toBe(96);
  });

  it('a gift takes the full price and leaves the lower one', async () => {
    const [, id] = (await priced())[2] as readonly [number, string];
    await stock(id);
    const [a, friend] = [await shopper(1000), await shopper(0)];
    await database.owner(
      `insert into friendships (low, high, asked_by, accepted_at)
       values (least($1::uuid, $2), greatest($1::uuid, $2), $1, now())`,
      [a.user, friend.user],
    );
    await a.haggle(id, 3);
    expect(await a.give(friend.user, id)).toBe(820);
    expect((await a.stall()).wares[0]?.now).toBe(144);
  });

  it('a price shown lower than it is by now is refused, and nothing is taken', async () => {
    await stock(SHIELD);
    // Bought on another device, and a day that ended: both screens still show 96.
    const used = await shopper(1000);
    await used.haggle(SHIELD, 3);
    await used.buy(SHIELD, 96);
    const over = await shopper(1000);
    await over.haggle(SHIELD, 3);
    passTime(24 * HOUR);
    for (const p of [used, over]) {
      const before = await everything();
      await expect(p.buy(SHIELD, 96)).rejects.toMatchObject({
        message: 'price changed',
        code: '22023',
      });
      expect(await everything()).toEqual(before);
    }
  });

  it('the price shown, a higher one or none buys at the price it costs', async () => {
    await stock(SHIELD);
    for (const shown of [120, 150, null]) {
      const p = await shopper(1000);
      await p.buy(SHIELD, shown);
      expect(await p.gold()).toBe(880);
    }
  });

  it('with an old price, not for sale and owned come first, too little gold after', async () => {
    const [[, mine], , [, other]] = (await priced()) as [
      readonly [number, string],
      readonly [number, string],
      readonly [number, string],
    ];
    await stock(mine);
    const p = await shopper(5000);
    await p.buy(mine);
    await expect(p.buy(other, 1)).rejects.toThrow('not for sale today');
    await expect(p.buy(mine, 1)).rejects.toThrow('already owned');
    const poor = await shopper(0);
    await expect(poor.buy(mine, 1)).rejects.toThrow('price changed');
  });

  it('a visitor can’t haggle', async () => {
    await database.owner(`select set_config('request.jwt.claim.sub', '', false)`);
    await expect(
      database.rows(`select finish_haggle(gen_random_uuid(), 'x', 3)`),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
