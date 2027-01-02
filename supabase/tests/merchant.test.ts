// The merchant at the Market (#1949): what he brings, what he takes, one swap a day, and that a
// refusal changes nothing.
import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { STARTER } from '../../src/core/home/layout.ts';
import { preparedDatabase } from './database.ts';

const A = '00000000-0000-4000-8000-00000000000a';

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows;

async function as<T = unknown>(uid: string, sql: string, params: unknown[] = []): Promise<T> {
  await db.exec('savepoint call');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
  await db.exec('set role authenticated');
  try {
    const got = await rows(sql, params);
    await db.exec('reset role');
    await db.exec('release savepoint call');
    return Object.values(got[0] ?? {})[0] as T;
  } catch (e) {
    await db.exec('rollback to savepoint call');
    throw e;
  }
}

interface Thing {
  id: string;
  price: number;
  fee: number;
  owned: boolean;
}
interface Stall {
  day: string;
  swapped: { gave: string; got: string; fee: number } | null;
  things: Thing[];
  mine: { id: string; price: number; why: string | null }[];
}
const stall = () => as<Stall>(A, 'select merchant_today()');
const swap = (give: string | null, get: string | null) =>
  as<{ gave: string; got: string; fee: number; gold: number }>(A, 'select swap_item($1, $2)', [
    give,
    get,
  ]);
const own = (item: string, source = 'market') =>
  rows('insert into owned_items (user_id, item_id, source) values ($1, $2, $3)', [A, item, source]);
const gold = (n: number) => rows('update wallets set gold = $2 where user_id = $1', [A, n]);
const refusal = async (give: string | null, get: string | null) => {
  try {
    await swap(give, get);
    return 'ok';
  } catch (e) {
    const { code, hint } = e as { code: string; hint: string };
    return code === 'P0001' ? hint : code;
  }
};
/** Every table a swap could touch. */
const everything = async () =>
  JSON.stringify([
    await rows('select * from wallets order by user_id'),
    await rows('select user_id, item_id, source from owned_items order by 1, 2'),
    await rows('select * from merchant_swaps order by user_id, day'),
    await rows('select * from homes order by user_id, room'),
    await rows('select * from profiles order by id'),
  ]);
/** His thing of the day at a price. */
const his = async (price: number) =>
  (await stall()).things.find((t) => t.price === price)?.id ?? '';
/** Things of a price that aren't his today, that a player can own and give. */
const others = async (price: number) =>
  (
    await rows<{ id: string }>(
      `select id from items where price = $1 and milestone is null
         and kind in ('gear', 'color', 'furniture', 'style') and id <> all ($2) order by id`,
      [price, (await stall()).things.map((t) => t.id)],
    )
  ).map((r) => r.id);

beforeAll(async () => {
  db = await preparedDatabase();
});
beforeEach(async () => {
  await db.exec('begin');
  await rows('insert into auth.users (id, email) values ($1, $2)', [A, 'a@x.test']);
  await rows('insert into wallets (user_id) values ($1) on conflict do nothing', [A]);
  await gold(1000);
});
afterEach(async () => {
  await db.exec('rollback');
});

describe('the merchant (#1949)', () => {
  it('sets out three things, dearest first, before any swap', async () => {
    await expect(stall()).resolves.toMatchObject({
      swapped: null,
      things: [
        { price: 450, fee: 75, owned: false },
        { price: 180, fee: 30, owned: false },
        { price: 60, fee: 10, owned: false },
      ],
      mine: [],
    });
  });

  it('takes one of your things for one of his of the same price, and the fee', async () => {
    const [give, kept] = await others(180);
    await own(give);
    await own(kept);
    const get = await his(180);
    expect(await swap(give, get)).toEqual({ gave: give, got: get, fee: 30, gold: 970 });
    expect(await rows('select item_id, source from owned_items order by item_id')).toEqual(
      [
        { item_id: get, source: 'trade' },
        { item_id: kept, source: 'market' },
      ].sort((x, y) => x.item_id.localeCompare(y.item_id)),
    );
    const now = await stall();
    expect(now.swapped).toEqual({ gave: give, got: get, fee: 30 });
    expect(now.things.map((t) => [t.price, t.fee, t.owned])).toEqual([
      [450, 75, false],
      [180, 30, true],
      [60, 10, false],
    ]);
    // The same pair again: the same answer, nothing taken.
    const before = await everything();
    expect(await swap(give, get)).toEqual({ gave: give, got: get, fee: 30, gold: 970 });
    expect(await everything()).toBe(before);
    // Any other swap is tomorrow's.
    expect(await refusal(kept, get)).toBe('one-a-day');
    expect(await refusal(null, null)).toBe('one-a-day');
    expect(await everything()).toBe(before);
    await rows(`update merchant_swaps set day = day - 1`);
    expect((await stall()).swapped).toBeNull();
    await own((await others(60))[0]);
    expect(await refusal((await others(60))[0], await his(60))).toBe('ok');
  });

  it('refuses with the reason, and changes nothing', async () => {
    const get = await his(60);
    const spare = await others(60);
    const worn = spare.find((i) => !i.includes('-')) as string;
    const placed = spare.find((i) => i.startsWith('home-')) as string;
    const free = spare.find((i) => i !== worn && i !== placed) as string;
    for (const item of [worn, placed, free, 'breeches', 'streak-shield']) await own(item);
    await rows('update profiles set avatar = $2 where id = $1', [
      A,
      JSON.stringify({ gear: { head: worn } }),
    ]);
    await rows('insert into homes (user_id, layout) values ($1, $2)', [
      A,
      JSON.stringify({
        ...STARTER,
        pieces: [...STARTER.pieces, { id: placed, at: [1, 7], facing: 'right' }],
      }),
    ]);
    const before = await everything();
    const cases: [string | null, string | null, string][] = [
      [free, 'tarboosh-nobody-has', 'not-here'],
      [free, null, 'not-here'],
      [free, spare.at(-1) as string, 'not-here'],
      [free, await his(180), 'other-price'],
      ['streak-shield', get, 'other-price'],
      [worn, get, 'worn'],
      [placed, get, 'placed'],
      ['breeches', get, 'earned'],
      ['nothing', get, 'gone'],
      [null, get, 'gone'],
    ];
    for (const [give, want, why] of cases)
      expect(await refusal(give, want), `${give} for ${want}`).toBe(why);
    expect(await everything()).toBe(before);
    await gold(9);
    expect(await refusal(free, get)).toBe('gold');
    await own(get);
    expect(await refusal(free, get)).toBe('owned');
    expect((await stall()).things.find((t) => t.id === get)?.owned).toBe(true);
    await rows('delete from owned_items where item_id = $1', [get]);
    await gold(10);
    expect(await swap(free, get)).toMatchObject({ gold: 0 });
  });

  it('lists what of yours he could take, dearest first', async () => {
    await rows('delete from owned_items');
    for (const item of ['tarboosh', 'home-bookcase', 'breeches', 'streak-shield']) await own(item);
    await rows('update profiles set avatar = $2 where id = $1', [
      A,
      JSON.stringify({ gear: { head: 'tarboosh' } }),
    ]);
    expect((await stall()).mine).toEqual([
      { id: 'home-bookcase', price: 450, why: null },
      { id: 'tarboosh', price: 60, why: 'worn' },
    ]);
  });

  it('neither takes nor brings a rare thing, whatever it costs', async () => {
    // The kind comes with #1908/#1909; one at each of his prices, and one at its own.
    await db.exec(`
      alter table items drop constraint items_kind_check;
      insert into items (id, kind, rarity, price)
        select 'rare-' || p || '-' || n, 'treasure', 'epic', p
        from unnest(array[60, 180, 450, 1000]) p, generate_series(1, 40) n;`);
    await own('rare-180-1');
    const brought = await rows<{ id: string }>(
      `select distinct unnest(merchant_stock(date '2027-01-01' + d)) as id
       from generate_series(0, 365) d`,
    );
    expect(brought.filter((r) => r.id.startsWith('rare-'))).toEqual([]);
    expect((await stall()).mine).toEqual([]);
    expect(await refusal('rare-180-1', await his(180))).toBe('other-price');
  }, 60_000);

  it('brings one of each price every day of two years, never a ware of the day', async () => {
    const [bad] = await rows(
      `select count(*)::int as days,
         count(*) filter (where s && market_stock(d))::int as on_sale,
         count(*) filter (where (
           select array_agg(i.price order by u.n)
           from unnest(s) with ordinality u(id, n) join items i on i.id = u.id
           where i.milestone is null and i.kind in ('gear', 'color', 'furniture', 'style')
         ) is distinct from array[450, 180, 60])::int as wrong
       from (select d::date as d, merchant_stock(d::date) as s
             from generate_series(timestamp '2027-01-01', timestamp '2028-12-31', '1 day') d) x`,
    );
    expect(bad).toEqual({ days: 731, on_sale: 0, wrong: 0 });
  }, 60_000); // Two years of days: seconds on a busy machine.

  it('charges the fees in content/core/merchant.json', async () => {
    const pack = JSON.parse(
      readFileSync(join(import.meta.dirname, '../../content/core/merchant.json'), 'utf8'),
    ) as { items: { data: { fees: Record<string, number> } }[] };
    const charged = await rows<{ price: number; fee: number }>(
      `select p as price, merchant_fee(p) as fee from generate_series(1, 5000) p
       where merchant_fee(p) is not null`,
    );
    expect(Object.fromEntries(charged.map((c) => [c.price, c.fee]))).toEqual(
      pack.items[0].data.fees,
    );
  });

  it('adds nothing to coziness with what came from him', async () => {
    await own('home-chair');
    // A day when he brings furniture, made so by the test.
    await db.exec(`create or replace function public.merchant_stock(p_day date) returns text[]
      language sql stable set search_path = '' as $$ select array['home-cushion'] $$`);
    await swap('home-chair', 'home-cushion');
    await as(A, 'select save_home($1)', [
      JSON.stringify({
        ...STARTER,
        pieces: [...STARTER.pieces, { id: 'home-cushion', at: [1, 7], facing: 'right' }],
      }),
    ]);
    expect(await rows('select held from homes')).toEqual([{ held: [] }]);
  });
});
